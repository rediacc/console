# fork-upgrades state

Program state that survives compaction. Nothing here is a rule; rules live in `../02-decisions.md` and the plans.

| Path | Content |
|---|---|
| `MANIFEST.md` | one line per round: date, plans and waves touched, boxes ticked with the landed sha |
| `rounds/<UTC-date>-<n>.md` | round log: writers started (agent id, box, Owns, lease id), reports landed, controls observed red then green, gates run and skipped with their exit codes |
| `measurements/<date>-<topic>.md` | measured numbers: shard sizes, rehearsal and replay times, measured pauses, pool reserve readings, scan durations, each with the command that produced it |
| `reports/<wave>-<box>-<agent>.md` | writer and planner reports kept verbatim, including proposed English i18n splices for the single locale owner |
| `live/<target>-<box>-<date>.md` | live evidence notes for bench, hostinger and the KVM fleet: the r4 section 4 test results (FSL0, FSL1, FDL1, RHL0, UM6), live-proof receipts, and what each result decided |

Every count, measurement or live result names the command that produced it and the target it ran on, so a later round can re-run it. Evidence about unfixed holes stays at defect-id level, as everywhere in this public repository.
