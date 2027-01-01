# Consult: run Details page when locked, and "Run again" without stored arguments

Read-only consult for ux-rulings.md Q3. Paths are under `private/account/` unless noted.

## What the code already settles

- Only the output tail is sealed. State, exit code, error code, last step, timed steps, times, command, machine, repo and user are plaintext on the row (`src/db/schema.ts:850-880`). A locked page can show nearly everything.
- A locked browser cannot run anything either: `useJobStream` requests nothing while locked (`web/src/hooks/useJobStream.ts:64-68,128`). "Run again" therefore always needs an unlock, whatever is stored.
- Masked arguments are already stored, per user: `console_command_history` keeps the last 200 commands with secrets replaced by `__redacted__` (`src/services/console-run.service.ts:36,272-289`, `packages/shared/src/cli-contract/mask.ts:15`). The dock recalls them as lines and never sends the placeholder as a value (`web/src/components/console/command-line/route.ts:70`, `history-lines.ts:15-26`). Nothing links a history entry to a run id, and a teammate cannot read it.
- Runs are purged 30 days after start (`console-run.service.ts:38,322`).
- Destructive runs already pass a typed-target dialog and a passkey tap, and a "Dangerously allow" window still asks for deletes and grand repos (`web/src/components/console/ConfirmRun.tsx:1-10,45-53`, `src/services/console-stepup.ts:30`, `DangerousAllowBanner.tsx:7`).

## Question 1: the Details page while the config is locked

### Option A: lock wall
The whole page is replaced by a lock icon and "Unlock to view this run", as 1Password and Bitwarden do for a vault.
- For: one state, trivial to build.
- Against: hides facts the server already returned in plaintext. A shared link from a teammate answers nothing until a passkey is at hand, which on a phone it often is not. An admin triaging ten failed runs unlocks before learning which one failed.

### Option B: full summary, sealed output panel in place (recommended)
The page renders completely. Header: the command as its title (`rdc repo up`), a state badge with text, machine, repo, who ran it, start time and duration. Below: the step timeline with durations, the error translated into a sentence with the raw code small beside it, and exit code. The Output section keeps its place and height and shows: "Output is encrypted. Unlock the config to read it." with one "Unlock" button that opens the existing unlock dialog and decrypts in place, with no navigation.
- This is what GitHub Actions does for expired logs (job summary and steps stay, the log area says why it is empty) and what Vercel and Netlify do when a deploy log is unavailable: status first, log second.
- Run in flight: state and steps come from the stored row, re-read on a timer; the live log area shows the same sealed panel. Unlocking switches it to the live stream.
- Truncated output: a line above the text, "Showing the last 8 KB of output", so the cut is stated before it is read. This needs a truncated bit on the row, or the client infers it from the tail size; that was not verified here.
- Purged, unknown or not visible: one neutral page for all three, "This run is not available. Runs are kept for 30 days.", with a link to Runs. One answer for all cases leaks nothing about other teams' runs.
- A user with no key slot for this config sees "This account cannot unlock this config. Ask an owner." instead of a button that would fail.
- Mobile: the summary stacks, steps collapse to a count that expands, the Unlock button is full width, and the output scrolls inside its own box.
- Accessibility: the sealed panel is a labelled region whose text carries the meaning (the icon is decoration); after unlock, focus moves to the output heading and a polite live region announces "Output unlocked"; state is never colour alone.
- Against: two renderings of the Output section to test, and the summary must hold up without the output.

### Option C: B, with a passkey prompt opened automatically on page load
- For: one click fewer for the owner of the run.
- Against: a passkey sheet appearing on a shared link reads as phishing, browsers want a user gesture for WebAuthn, and on mobile it covers the summary that answered the question.

**Recommendation: B.** The page's first job is "what happened", and the server can answer that without the key. Encryption then costs one click on the one section it protects. A and C make every visitor pay for the output even when the state badge was all they came for.

## Question 2: "Run again" when arguments are not stored

### Option A: prefill from the row only
The button opens the dock's Terminal tab with `rdc <command> <repo>@<machine>`, built from pathKey, machine and repo.
- For: no schema change, nothing new at rest.
- Against: every flag is lost, so "again" is false for any run that had one. The user must remember what a teammate typed.

### Option B: exact replay, full arguments sealed under the CEK, one click
- For: fastest; identical rerun.
- Against: secrets (tokens, passwords) sit at rest for 30 days and become replayable by every teammate who can open the run. One click re-runs a destructive command nobody re-read. A changed contract or a missing repo fails after submit instead of before. It needs a second exec path beside the dock.

### Option C: sealed masked arguments, prefilled into the dock, run through the normal path (recommended)
Storage: one new sealed column on `console_runs` holding the arguments after `maskParams`, capped (1 KiB suggested), written with the first event. Secrets never reach it; the seal keeps the rest (paths, names) out of server plaintext, which matters now that teammates and admins open the row.
UX: "Run again" opens the dock on Terminal with the full line typed, focus in the input, and each masked secret as an empty field marked "enter again". Nothing runs until Enter. From there every existing gate applies unchanged, as the clicking user: their permissions, the caution or typed-target dialog, the passkey tap, the dangerous-allow rules. After submit, the page moves to the new run's Details.
- Locked: the button reads "Unlock to run again" and opens the same unlock dialog.
- Disabled, each with a reason in a tooltip and in `aria-describedby`: the source run has not answered yet (the ruling); a run started from this page is still in flight; the command is not in the current contract ("This command no longer exists in this version").
- Contract changed: the stored arguments are parsed against today's contract; an option that no longer exists is dropped and named in a note above the input ("--foo was removed and is left out").
- Machine or repo gone: the line is still prefilled and the dock's own diagnostics mark the unknown name before Enter.
- AI-originated runs (`ai.task`, `console-run.service.ts:43`): no "Run again"; a link to the conversation instead.
- Runs recorded before the column exists fall back to Option A's line, with "Options were not recorded for this run".
- Budget: the row grows by up to 1 KiB beside a 12 KiB tail cap (`console-run.service.ts:40`), so the change needs the `docs/d1-scaling-review.md` review (`CLAUDE.md:195`); the existing 30-day purge already bounds it.
- Known gap carried over: a secret typed as a positional with an innocuous name is not masked (`mask.ts:7-9`). Sealing limits the exposure to key holders; the gap itself is worth closing separately.

### Option D: C, plus a "Run now" shortcut for the run's own author on non-destructive commands
- For: one click for the common case, the author retrying a failed `repo up`.
- Against: two behaviours behind one label, and a severity rule to keep in step with the confirm policy. Worth revisiting only if the prefill proves slow in use.

**Recommendation: C.** It reuses the one path that already carries permission checks, confirmation and step-up, so replaying another person's run cannot skip any of them. It stores no secret. Every failure case (missing command, changed contract, missing target) surfaces in the input before anything is queued, which also serves the ruling against flooding the executor.
