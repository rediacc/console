# Principles

These rules apply to every command animation. The decisions in `02-decisions.md` explain how we arrived at them.

## 1. Tell the truth

- **Driven by real events.** Each step starts when the backend says it has started and ends when the backend says it has ended. If a step runs longer than its animation, the animation loops quietly until the step ends. Nothing plays on a fixed script.
- **Show only real numbers.** Bytes, speed and time left appear only when the backend reports them. Without them, show an indeterminate state, such as "Sending 4.2 GB on disk…" with a moving stripe, and no time estimate.
- **Every visible step maps to at least one timed internal step.** A step with no real timing is merged into a neighbor as a sub-beat (as the fork's "new identity" became part of its reflink step), unless users would look for it by name. In that case the backend gets a real event for it.
- **Show data moving only when data really moves.** A copy-on-write fork shows the source and the fork sharing the same blocks, with "0 B copied". A push shows packets on a wire and a byte counter.
- **Use one size format everywhere:** "6.0 GB image · 4.2 GB on disk". The prototype once showed a 6.0 GB image on a 5.9 GB disk, which looked impossible.
- **Claims about what's left behind must be checked.** "Left behind" and "removed" in failure and cancel frames come from a backend check after the run, never from the spec.

## 2. Show what's coming and what's left

- **All steps are listed up front,** numbered, in plain language. Group the internal steps into 3–6 that a user would recognize; for example "Register mail:falcon" covers License, Step claim, Account server and Routing.
- **Pending, active, done, retrying, failed, not run and cancelled** each look different (see `04-families.md`).
- **There is one progress model.** The step list is the default view. Each step can be expanded to show its internal steps with their real timings. The old colored timeline bar and the JSON output move into "Details".
- **Two progress levels when a task needs several commands.** The AI's plan owns one task header for the whole task, such as "✓ fork → ● push → ○ restore". Each card shows its own steps.

## 3. Use real data in the picture

- **Use real names everywhere:** machine names and addresses, repo `name:tag`, short GUIDs, sizes, container counts, other forks of the same repo, route URLs, ports.
- **A missing field is a finding, not a reason to invent a value.** If a command's output lacks data the animation needs (the fork output today has no network ID, IP range or route URL), record it in the spec under `backendGaps`.

## 4. End precisely

- **The final frame names the exact end state,** for example "stopped", "image only", "read-only", "partial · 2.1 GB" or "removed".
- **It names the next command,** as a "Continue: …" button that opens the prefilled confirmation form. It never runs the command automatically.
- **Once the next run in the conversation starts,** the finished card collapses into a one-line result, such as "mail:falcon created on hostinger · stopped · 0 B copied · 8.5 s", with "Show animation" to replay it. Don't collapse on a timer, because that moves the layout while someone is reading.

## 5. Failure, cancel and retry are first-class

- **On failure,** freeze on the failing step: red marker, the internal step that failed, and the error inline. Later steps show as "not run", and the JSON expands. Offer "Retry" for the whole command, or "Retry from here" only where the backend can really resume.
- **Each family defines a partial-failure frame:** what's left behind (from a backend check) and the cleanup command.
- **Show Cancel only where the backend can really abort.** A cancelled run has its own frame, such as "Cancelled at step 3 · partial image removed (checked)".
- **Retries are visible:** "attempt 2 of 3" with an amber marker, shown from the second attempt on.

## 6. Before the run

The confirmation form shows a faded preview of the end state, for destructive and cross-machine commands only. For example: "mail:falcon will be deleted · 4.2 GB freed", with the parts that will go outlined in red.

## 7. Visual system

- **Objects keep fixed colors.** For example: original repo = teal, fork = purple, image-only / partial-but-safe = amber, deleted or failed = red. Progress uses one neutral color for every step, and the step's number tells steps apart.
- **Tokens and contrast:** use light and dark tokens. Graphics need 3:1 contrast against the panel; text needs 4.5:1.
- **Text lives in HTML, not inside SVG,** so it wraps, can be translated and can be read by screen readers.
- **Narrow layout:** below about 400 px (the side panel or mobile), drop the picture and show only the step list, with a small animation on the active row (a filling bar for transfers, for example).

## 8. Several commands in a row

Only one picture animates at a time. Queued commands show as rows with live status ("next: repo push…, waiting").

## 9. Accessibility and performance (release criteria)

- **Screen readers:** one `aria-live` announcement per step change, never per frame.
- **Reduced motion:** the picture still changes between steps on live events, as instant swaps without motion. Don't jump straight to the end, because that would hide live progress.
- **Performance:** animate only `transform` and `opacity`. Pause pictures that are off screen, and stop every loop when the run ends.
- **Tests:** each family is a pure function from run events to a frame. It's snapshot-tested at every step against real run fixtures, in light, dark, narrow, reduced-motion and failure variants.

## 10. Security

The console uses Trusted Types, and assigning `innerHTML` throws. Render through the app's framework. Never put secret values in a picture (`repo secret` shows digests only), and never put tokens or passwords in animation data.
