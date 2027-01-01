# UX rulings for the findings plan (Part D questions, agent/d778be9d/ui-findings-partD-ux.md)

- Q1/Q2 (earlier, "Dock + Runs history"): the command input lives in the dock; Runs is the history.
- Q4 Retry (ASKED:2026-12-03T09:47Z): "Reload" re-reads; a separate "Run again" re-runs after a confirmation, and the button stays disabled until the run's answer comes back so it cannot flood the executor queue.
- Q5 Drawer (same answer): the Runs drawer closes on navigation.
- Q3 Run details: operator asked to examine the edge cases and ask again.
- Q6 Suggestion popup: operator asked for a fixed size proportional to the screen (mobile may differ), with no height jumps while typing; ask again with a concrete proposal.
- Q3 visibility (ASKED:2026-12-03T09:53Z): a member opens their own runs and their team's runs; owners and admins open every run in the org.
- Q6 popup (ASKED:2026-12-03T09:53Z): desktop height fixed at about 40% of the window (6 to 12 rows), the same whatever the match count so it never jumps; the detail card beside it at the same height with "View docs" pinned; the FIRST row is highlighted at once (operator: "as proposed + highlight first row"); mobile is a bottom sheet over the lower half with the detail card below the list.
- Q3 locked view and Run again without stored arguments: operator unsure; a Fable consult runs (agent/d778be9d/consult-run-details.md), then ask again.
- Q7 typo timing (ASKED:2026-12-03T10:00Z): an unknown command word is reported only after a space or Enter, never while it is still a prefix of a real command.
- Q8 usage line (same answer): a generic `<machine>` placeholder; real names only in suggestions and examples.
- Q9 group descriptions (same answer): one human-written line per CLI group in the CLI source, read by the popup, `rdc --help` and the docs, translated like every string.
- Q10 feedback flow: operator wants something balanced between hidden and visible; and asks whether the bottom-right feedback popup appears on errors or only on click. Investigate, then ask again.
- Q10 feedback flow (ASKED:2026-12-03T10:05Z): one collapsed grey chip ("Feedback interview started") that expands to show the exact instruction, then the assistant's question cards.
- Q10b error offer (same answer): errors (failed runs, page crashes) trigger the bottom-right feedback card, rate-limited (once per error type per session, Not now / Don't ask again), but only for software bugs: a precheck first separates bugs from connection or environment errors (how the precheck runs is asked separately, since customer AI tokens are never spent without consent).
- Q11 missing tool (same answer): a read-only "describe command" tool serving the CLI contract's --help text, and the assistant states a missing capability in its first sentence.
- Q12 credits tile (same answer): `Using your own provider`, with no request link, when the org is not on credits.
- Q10c bug precheck (ASKED:2026-12-03T10:08Z): a fixed classifier over the error code catalog decides first (network, timeout, auth, quota are not bugs; internal, contract mismatch, unhandled exception are); only an unknown code gets a small model call on Rediacc's own credits, never the customer's provider.
- Q13 Settings (same answer): keep the modal; two labelled groups, `Your account` and "Organization".
- Q14 Language (same answer): the user menu switch plus one Settings tab with a heading and docs link; the duplicate mention is removed.
- Q15 labels: operator recalls earlier naming rulings; check the history, then ask again.
- Q15 labels (ASKED:2026-12-03T10:12Z): "Notifications" in the menu and as the page title (retires the 2026-11-19 "Communication preferences"); every page title equals the menu label that opens it ("Account", "Usage"), kept by a gate check.
- Q16 Account page (same answer): tabs Profile, Security (password, passkeys, 2FA, devices), Preferences, each with its own URL.
- Q17 events (same answer): a readable sentence with relative time; the raw code in a hover tooltip.
- Q3 locked view (ASKED:2026-12-03T10:15Z, answer "Full-page lock wall"): a run's Details page shows nothing until the config is unlocked (the consult's seal-only-output option was declined); the neutral "not available" page for purged, unknown or not-permitted runs still applies.
- Q3 Run again (same answer, "Prefill + 'Run now'"): each run stores its masked arguments sealed under the CEK (secrets removed, about 1 KB cap, 30-day purge); "Run again" prefills the dock with the full line and empty fields for removed secrets; PLUS a one-click "Run now" for the author's own non-destructive commands, built in this plan, not later (operator: "stop saying later, plan and implement everything now"). "Run again"/"Run now" stay disabled until the previous run answers.

## Other rulings of 2026-12-03 (operator questions after the docs wave)

- OAuth apps (ASKED:2026-12-03T10:36Z): the session drives the four providers' developer consoles in the operator's Chrome; the operator signs in where needed and stores each secret in the vault personally (no secret passes through the session).
- Hub access (same answer): an empty allowed-groups list refuses everyone and explains at startup how to set it (fail closed).
- Release channels (ASKED:2026-12-03T10:45Z): one consistency plan now (edge = public service, stable = enterprise and self-hosted line, by audience); Docker `:latest` and the GitHub "Latest" badge move to edge; `release:local --channel stable` is allowed behind RELEASE_ASKED.
- Landing tooling (ASKED:2026-12-03T10:22Z): all eight fixes in one plan (PLAN-landing-all.md).
