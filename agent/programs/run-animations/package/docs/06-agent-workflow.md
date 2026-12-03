# Agent workflow

## Phase 0: discovery (one agent, before anything else)

Find these in the real code and write the answers into `specs/DISCOVERY.md` in the repo.

1. **Command registry.** Where are commands defined, and how can CI list them all? (A `--help --json` style dump, a TypeScript registry, generated docs…) Note the renames compared with `data/command-inventory.tsv`.
2. **Async execution model.** How a run becomes a job (the Runs panel, `job` commands, the Executor Service). How step timings are recorded, and how they reach the UI (websocket, SSE or polling). Whether runs can be concurrent.
3. **Step names.** Where internal steps such as "Cow reflink" or "Renet run" are emitted, and how a command declares them.
4. **Run card.** The component that renders run cards in the AI chat, plus the Runs panel and the "Used in this session" side panel. Note the framework, design tokens, dark mode and Trusted Types/CSP rules.
5. **Confirmation form.** Where the AI's prefilled form is rendered. The preview (Q12) and the "Continue" button (Q13) attach there.
6. **Cancel and resume.** Which jobs can be aborted, and which steps can resume.
7. **Unexplored subcommands:** `repo admin archive / autostart / orphan / template`, `machine infra tls`, `machine provider`, `backup strategy`, `backup toc-key`. They exist in the docs or the terminal but have no spec yet.

## Phase 1: shared foundation (one or two agents)

1. **CI coverage check.** Wire `ci/check-animation-coverage.mjs` to the real registry and commit the first baseline (every command is missing at that point). From then on, the baseline may only shrink.
2. **Event contract.** Extend the existing step-timing path with the events in `03-event-contract.md`. Start with `run.planned`, `step.started` and `step.ended`, then add the rest. Store the events with the job.
3. **Timeline reducer.** A pure function from events to a frame, with fixtures from real runs. See `reference/code/timeline-reducer.ts`.
4. **Shared UI:** step list, progress bar, task header, one-line result, failure / cancel / retry states, narrow layout, aria-live, reduced motion.
5. **Replace the current "Working" placeholder** with the step list for every command, even before its family exists. This alone already helps users.

## Phase 2: families and commands (several agents in parallel)

Split the work **by family**. One agent owns one family component and all its commands, so the visual language stays consistent. Suggested parallel tracks, P1 commands first:

| Track | Families | P1 commands |
|---|---|---|
| A | `cow-clone`, `history` | repo fork, replicate, checkout, commit |
| B | `transfer` | repo push, migrate |
| C | `lifecycle`, `traffic` | repo create, up, down, freeze, promote, canary create, route switch |
| D | `backup-vault`, `destructive` | backup run, restore, repo delete |
| E | `machine-lifecycle` | machine provision, deprovision, setup |
| F | `health-check`, `access`, `storage`, `inspect` | (P2/P3 only, start once A–E are under way) |

Coordination rules:
- **One spec file per command**, owned by its track. Never edit another track's spec; open a question instead.
- **Shared components (phase 1) have one owner.** Other tracks ask for changes and don't fork them.
- **Backend changes** (new events or data) go in small separate PRs, linked from the spec's `backendGaps`.
- **One PR per command,** or per small group, so review stays manageable.

## Per-command loop

1. Read the command's real code: arguments, internal steps, output and failure paths.
2. Update its spec from `predicted` to `verified`: steps, internal names, data sources, end states and failure frames, `decisions` (where it departs from the defaults) and `backendGaps`.
3. Add or extend backend events if needed, or accept the indeterminate state for now.
4. Record a real run as a fixture (events plus the final JSON), plus a failure fixture if you can trigger one safely on a test machine.
5. Render it through the family component. Add snapshot tests for each step in light, dark, narrow, reduced-motion and failure variants.
6. Set the status to `implemented` and remove the command from the CI baseline.

## Definition of done (per command)

- [ ] The spec is `implemented` and validates.
- [ ] All steps are visible up front; each maps to real internal steps.
- [ ] No invented numbers; the indeterminate state works when progress data is missing.
- [ ] Success, failure and (where it applies) cancel and retry frames all exist; "left behind" comes from a backend check.
- [ ] End state and next command are shown; the card collapses when the next run starts.
- [ ] The narrow layout works, plus dark mode, reduced motion and one aria-live message per step.
- [ ] Snapshot tests pass; a recorded fixture exists.

## Safety while testing

Use test machines and throwaway forks. Never run destructive commands (`delete`, `purge`, `deprovision`, `gc`, `prune`, `resize`) against production repos to record fixtures.
