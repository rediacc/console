# ui-refresh state

Program state that survives compaction. Nothing here is a rule; rules live in `../02-decisions.md` and the four plans.

| Path | Content |
|---|---|
| `MANIFEST.md` | one line per round: date, boxes started, boxes ticked with the landed sha |
| `rounds/<UTC-date>-<n>.md` | round log: writers started (agent id, box, Owns), reports landed, controls observed red then green, gates run and skipped |
| `run-result-size-report.md` | RS2's size report: D1 bytes per run before and after the tail moves, R2 bytes per run at the cap, the per-org budget |
| `screenshots/themes/` | THL1: the 12 Theme entries on one chat |
| `screenshots/chrome/` | ACL1: sidebar, user menu, Theme submenu, Install app, the config chip |
| `screenshots/chat/` | CSL1: the run card states, the composer, approvals, "Runs in this chat" |
| `reports/<box>-<agent>.md` | writer reports kept verbatim, including the English i18n splices for the namespace owners |

`.gitignore:136` ignores every `screenshots/` directory, so screenshots are committed with `git add -f` (seeded bench data only; the repository is public). Every count or measurement names the command that produced it, so a later round can re-run it.
