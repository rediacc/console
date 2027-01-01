# settings-ui state

Program state that survives compaction. Nothing here is a rule; rules live in `../02-decisions.md` and the plan.

| Path | Content |
|---|---|
| `MANIFEST.md` | one line per round: date, waves touched, boxes ticked with landed sha |
| `rounds/<UTC-date>-<n>.md` | round log: writers started (agent id, box, Owns), reports landed, controls observed red then green, gates run and skipped |
| `inventory-<date>.json` | count snapshot per pattern (raw table, button, select, checkbox, inline style, arbitrary values, card margins) with the exact grep that produced it |
| `measurements/<date>-<viewport>.json` | measured dialog geometry: content width per section, card gaps and padding, overflowing elements |
| `screenshots/before/`, `screenshots/after/` | one image per section and tab at 1280x900, seeded data only |
| `reports/<wave>-<agent>.md` | writer and planner reports kept verbatim, including proposed English i18n splices for the single owner |
| `providers/` | the downloaded provider logos before optimization, with the fetch command and source URL |

Every count or measurement names the command that produced it, so a later round can re-run it.
