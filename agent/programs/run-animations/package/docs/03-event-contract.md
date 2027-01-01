# Run-event contract (proposal)

The animations need a stream of facts about the run. This is a **proposal**: it was written from outside, by looking at what the console already shows. Build it on top of the async execution model that already exists. Don't build a second one next to it.

## What already exists (as seen on bench)

- **Per-step timings.** Run cards show internal steps with durations (Config, SSH connect, Renet provision, Machine verify, Renet run, Cow sync, Cow reflink, License, Step claim, Account server, Routing, Executor start, AI turn), so something records step start and end times.
- **Jobs.** The "Runs" panel shows jobs with a status and age (for example "repo fork on hostinger · Succeeded · 19m · 21s"), with "Job details" and "Show output". The docs also list "Detached Jobs" (`rdc job …`) and an "Executor Service".
- **A final JSON result.** For example `{"success":true,"command":"repo fork","data":{"repository":"mail:falcon","repositoryGuid":"87fed63a-…","machine":"hostinger","parent":"mail"},"errors":null,"warnings":[…]}`.
- **Running status.** The card shows "Running" while the job runs, and its timeline bar grows, so some step information reaches the UI live or is polled.

**Discovery task:** find where these step timings are produced (CLI, renet, the executor) and how they reach the UI: websocket, SSE or polling. The contract below should extend that path.

## Proposed events

All events carry `runId` and `seq` (a monotonic counter per run) and `ts` (ISO time). The UI reduces them, in order, into a frame (see `reference/code/timeline-reducer.ts`).

| Event | Fields | Purpose |
|---|---|---|
| `run.planned` | `command`, `args`, `steps: [{id, internal: [names]}]` | Lists all steps up front (principle 2). It can come from the spec if the backend can't plan |
| `step.started` | `stepId`, `internal?` | Starts that step's animation |
| `step.internal` | `stepId`, `internal`, `status: started/ended`, `ms?` | Nested timings under each step |
| `step.progress` | `stepId`, `bytesDone?`, `bytesTotal?`, `itemsDone?`, `itemsTotal?`, `rateBps?` | Real progress only. Without it the UI is indeterminate |
| `step.retry` | `stepId`, `attempt`, `maxAttempts`, `reason` | Shows "attempt 2 of 3" |
| `step.ended` | `stepId`, `ms` | Done |
| `step.failed` | `stepId`, `internal`, `error: {code, message}`, `resumable: bool` | Failure frame; Retry vs "Retry from here" |
| `run.cancellable` | `stepId`, `cancellable: bool` | Show or hide Cancel |
| `run.cancelled` | `atStepId`, `bytesDone?` | Cancelled frame |
| `run.data` | `key`, `value` | Real values that appear during the run: new GUID, network ID, IP range, route URL, container count |
| `run.leftBehind` | `checked: bool`, `items: [{machine, object, size?, state}]`, `cleanup?: command` | Result of a backend check after failure or cancel. The UI only says "left behind" or "removed" when `checked` is true |
| `run.finished` | `status: succeeded/failed/cancelled`, `result` (the JSON above), `endState` | Final frame and the one-line result |

## Rules

- **Never invent missing data.** If `step.progress` never comes, the UI stays indeterminate.
- **Events can arrive late or be replayed.** The reducer must be pure and idempotent per `seq`, so the same events always give the same frame. That makes "Show animation" a replay of stored events, and makes snapshot tests easy.
- **Store events with the job,** so a run can be redrawn after a reload or on another device. This is the same data the Runs panel already keeps.
- **Commands that can't emit some events yet** say so in their spec, under `backendGaps`. CI reports them.

## Gaps already seen

- The `repo fork` result lacks the new network ID, IP range and auto-route URL. The docs say a fork gets all three.
- Push, pull, migrate, backup and restore need byte progress for an honest progress bar.
- No step timing for "new identity" in a fork. It probably happens inside "Renet run".
- Registration is the slowest part of a fork: License took 4.2 s, while the copy-on-write work took under 2 s. Worth a look, separately from the animations.
