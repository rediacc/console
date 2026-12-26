# Chat: the run card, tables, input footer, approvals

Screenshots: `reference/screenshots/chat/` (00 is before, 01–05 after).

## Run card anatomy (finished, succeeded)

```
┌────────────────────────────────────────────────────────────────┐
│ rdc machine status hostinger --repositories   (Succeeded) 19 rows │  ← command, status, count
│ Result   Steps · 9.9s   Output                    ◷ Breakdown  │  ← tablist (+ Copy on Output)
│────────────────────────────────────────────────────────────────│
│ Repo                 State                    Used             │
│ mautic               ● Running · 4 containers ▬▬▭ 5.9 / 12 GB · 51% │
│ nextcloud            ● Running · 9 containers ▬▬▬ 22.9 / 32 GB · 73% │ ← near full: warning colour
│ ops                  ● Mounted · idle         ▭▭▭ <0.1 / 1 GB · 0% │
│ demo-heartbeat       ○ Not mounted            ▭▭▭ — / 2 GB         │
│ ⑂ mail:falcon        ○ Fork · not mounted     ▭▭▭ — / 6 GB         │ ← fork marker
└────────────────────────────────────────────────────────────────┘
```

- **Removed:** the repeated user question and the "Ask" badge (the bubble above already shows it), the always-on multicolor timing bar and its 9-item legend (also shown on collapsed cards after a reload), and the chevron "Show/Hide output".
- **Tabs (always visible):** `Result` (default) · `Steps · <total>` · `Output`. Use `role="tablist"` and `tab`, with ArrowLeft/Right, Home and End.
- **Result:** the command's result, rendered for its shape (a table, a value, a short text, or the run animation while running).
- **Steps:** the StepList (RA12) with state icons, labels, duration bars in **one neutral color**, and durations. There is no legend.
- **Output:** the raw output in a scroll box. A **Copy** button sits at the right of the tab row and shows only on this tab. If the output isn't complete (today: the 8 KB tail after a reload), it reads **"Copy (partial)"** and its tooltip and accessible name say why.
- **Breakdown (◷):** opens the existing **Step timings** dialog (Timeline · By place · Steps), which holds the "By place" pie showing where the time went. It's one click from the card. It used to open only from the timing bar and from the removed side panel.

## States

| State | Default tab | Folding | Notes |
|---|---|---|---|
| Running | Result | never | The Result tab plays the family animation (PLAN-run-animations); Steps shows live steps |
| Succeeded, latest | Result | no | as above |
| Succeeded, older | n/a | folds to one line when a newer run starts | `mail:falcon created on hostinger · stopped · 0 B copied · 8.5 s`, plus "Show" to expand. Never folds on a timer |
| Failed | **Steps**, scrolled to the failing step, error inline | **never** | Output is one click away; "Retry" or "Retry from here" only where resumable |
| Retrying / cancelled | **Steps** | **never** | "attempt 2 of 3"; the cancelled frame shows what was left behind (checked) |
| Destructive, awaiting confirmation | n/a | **never** | Unchanged: the confirmation form with a preview |

Announce once on completion (`aria-live="polite"`), e.g. "Succeeded, 19 rows, 9.9 s". Don't announce per step on a card nobody is watching.

## Result tables

- **Merge columns** so a 450px chat column needs no sideways scroll. For `machine status --repositories`:
  - **Repo:** the name, with ⑂ for forks.
  - **State:** "Running · N containers" (success dot), "Mounted · idle" (muted dot), "Not mounted" or "Fork · not mounted" (hollow dot).
  - **Used:** a bar plus "used / size GB · pct%". At ≥ 70% the bar and percentage use `--warning`. Without data it reads "— / size GB".
- **All rows**, no "top N".
- **One unit and one source.** Today Used shows `5.9G` (GiB?) while Size shows `12 GB`. SU7 settled the unit for Settings; apply the same formatter here (see `docs/06-findings.md`).
- Build it on the shared **DataTable** (SU3), not a raw `<table>` (the SU8b gate forbids raw tables).
- Merged-column definitions are per result type. Keep them next to the command's animation overlay or contract entry (data, not `.tsx` per command, per the console rule that no `.tsx` names a command).

## Assistant prose after a table

An instruction change, not UI: **interpret, don't restate.** One line of counts, the exceptions, and a suggested next step:

> 19 repos on hostinger: 8 running, 3 mounted but idle, 1 not mounted, 7 forks. nextcloud (73%) and mail (72%) are nearly full. Want me to check what's using the space?

## Input footer

```
Model submenu (opens left)       Settings menu
┌─────────────────────────┐      ┌──────────────────────────────────┐
│ ✓ Default (Sonnet 5.5)  │      │ Profile                 Default ›│
│   Fable 5.2             │ ◀─── │ Model     Default (Sonnet 5.5) › │
│   Haiku 5.5             │      │──────────────────────────────────│
│   Sonnet 5.5            │      │ Approvals are asked in the chat  │
│   Opus 5.5              │      │ when a command needs one.        │
│ ─────────────────────── │      └──────────────────────────────────┘
│   Older models (10)   ⌄ │
└─────────────────────────┘
[+]  Ask the assistant …                         [⚙] [🎙] [^] [➤]
```
- One square **settings** button (sliders icon) replaces the "Profile default ▾" (effort) and model dropdowns. Its accessible name and tooltip give the current values: "Chat settings: Profile default · Default (Claude Sonnet 5.5)". A small dot shows when either is not the default.
- The menu has two rows. **Profile ›** and **Model ›** open side submenus, toward the left when the button is at the screen edge. The Model list shows the current generation, and older models fold under "Older models (n)".
- Drop the "Claude " prefix in item labels (the context makes it clear).

## Approvals

- **Asked in the chat** when a command needs approval, with the choices *Allow once · Always here · Deny*. **Never for read-only commands**; today the "Remember approvals…" row shows above the input even for `machine status`.
- After "Always here", a **chip** appears next to the settings button: `Auto-approve: 2 commands`. Clicking it lists the commands, each with a ✕ to revoke, plus "Stop all". The chip disappears when the list is empty.
- The always-visible "Remember approvals of this command in this conversation [Only this time ▾]" row is **deleted**.
- Not previewed, because no approval data was available in the session.
