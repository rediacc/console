# Design decisions

A UI/UX reviewer agent raised these 18 decisions after looking at the prototypes. A second reviewer agent then scored each option from 0 to 10, weighing user value, honesty, implementation cost and risk. The product owner then asked for all the winners to be simulated (see `reference/prototypes/push-v2.js`).

**Status: proposed defaults.** The implementing agent checks each one against the real code, per command. Any departure goes into that command's spec under `decisions`, with the reason. A default that needs backend support goes into the spec's `backendGaps` until that support exists.

The winner is in **bold**. The column on the right shows where the second reviewer amended the winner.

## Timing and data honesty

| # | Decision | Options (score) | Amendment |
|---|---|---|---|
| Q1 | How animation timing works | **a. Live step events, quiet loop while a step runs long (9)** · b. Script, then wait on the last frame (4) · c. End state only, replay afterwards (5) | |
| Q2 | Progress data | **a. Backend contract with bytes; indeterminate state without them (9)** · b. Estimate from elapsed time and size (3) · c. Hide byte counters (6) | |
| Q3 | Steps without real timing | **a. Merge into a neighbor as a sub-beat (8)** · b. Backend emits a real event (7) · c. Keep with "–" (4) | Use (b) where users would look for the step by name |
| Q15 | Size format | **a. "6.0 GB image · 4.2 GB on disk" everywhere (8)** · b. Used size only (5) | |

## Layout and information hierarchy

| # | Decision | Options (score) | Amendment |
|---|---|---|---|
| Q4 | Relation to the existing timeline bar | **a. Step list by default, internal steps nested, old bar under Details (8)** · b. Keep both (4) · c. Keep the bar, drop durations from the list (5) | |
| Q5 | "Step 3 of 5" header text | **a. Drop it from view; keep it for screen readers only (8)** · b. Keep the bar, list and header (4) | |
| Q6 | After success | **a. Collapse to a one-line result with "Show animation" (7)** · b. Keep every final frame (3) · c. Manual collapse (5) | Collapse only when the next run starts. No 10 s timer |
| Q7 | Several commands in a row | **a. One active picture; queued commands as rows (8)** · b. Every card animates (3) | Queued rows need live status if runs can be concurrent |
| Q13 | Next-command footer | **a. Pinned task header owned by the AI plan, plus a "Continue: …" button (7)** · b. Plain text (6) | The button opens the prefilled form and never runs anything automatically |
| Q16 | Narrow screens (under 400 px) | **a. Two layouts per family; text in HTML (7)** · b. Scale the SVG (2) · c. Stack the machines (5) | |

## Failure, cancel, retry, preview

| # | Decision | Options (score) | Amendment |
|---|---|---|---|
| Q8 | Failure | **a. Freeze on the failing step, show the error inline, later steps "not run", JSON expanded (9)** · b. Generic error box (3) | "Retry from here" only where the backend can resume; otherwise "Retry" for the whole command |
| Q9 | Partial-failure end state | **a. Each family defines a "left behind" frame plus a cleanup command (8)** · b. Generic failure (3) | "Left behind" must come from a backend check |
| Q10 | Cancel | **a. Only where the backend can abort; its own cancelled frame (8)** · b. Never (4) | "Removed" must come from a backend check |
| Q11 | Automatic retries | **a. "attempt 2 of 3" with an amber marker (8)** · b. Hidden (3) | |
| Q12 | Preview in the confirmation form | **a. Destructive and cross-machine commands only (8)** · b. Every command (4) · c. Never (5) | |

## Colors, architecture, release

| # | Decision | Options (score) | Amendment |
|---|---|---|---|
| Q14 | Colors | **a. Fixed colors for objects; one progress color for steps; light and dark tokens (9)** · b. Allow mixing (2) | Graphics 3:1 contrast, text 4.5:1 |
| Q17 | Architecture | **a. About 12 family components plus a declarative spec per command, checked in CI (8)** · b. Generated code per command (2) · c. Specs plus custom code for a few exceptions (7) | Every exception becomes a new spec field or family, never custom code inline |
| Q18 | Release criteria | **a. Adopt all of them: aria-live per step, reduced motion as instant swaps, transform/opacity only, snapshot tests (8)** · b. Decide per family (4) | |

## What the reviewers flagged

- Honesty runs through Q1, Q2, Q3 and Q15. Each removes something the first prototypes invented.
- The backend event contract (Q1, Q2, Q9, Q10) is the critical dependency. Where it doesn't exist yet, ship the indeterminate state, not an invented one.
- The biggest costs are the per-family failure frames (Q9) and the two layouts (Q16). Both are judged worth it.
