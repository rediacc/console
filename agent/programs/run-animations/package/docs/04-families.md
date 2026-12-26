# Animation families

Each command belongs to one family. A family is one component that draws any of its commands from that command's spec and run events. The machine-readable version is `specs/families.json`.

Shared building blocks used by every family:

- **Machine box:** a dashed box with the machine's name and address.
- **Repo card:** `name:tag`, a short GUID, "6.0 GB image · 4.2 GB on disk", container dots, and a state badge.
- **Step list, progress bar, task header and one-line result.**
- **State colors.** These are object colors, not step colors: original = teal, fork or copy = purple, image only / partial-but-safe = amber, deleted / failed = red, cancelled = grey.

| Family | Commands (approx.) | Picture | Real data it needs | Partial-failure frame |
|---|---|---|---|---|
| `cow-clone` | fork, replicate | The source and the new card(s) linked to one shared block row; nothing flies | name:tag, machine, new GUID / network / IP range, route URL, bytes shared vs copied | Fork created but not registered → cleanup command |
| `transfer` | push, pull, migrate, sync, tunnel, backup download/upload | A card or files travel along a wire between two boxes (machine, local, drive) | Source and target names and addresses, real bytes and speed, what stays behind | Partial image on the target (checked) → cleanup |
| `history` | checkout, commit, branch, merge, log | Small commit graph: nodes, branch flags, lanes | Commit ids, branch names, file counts | Merge stopped with conflicts → list of conflicts |
| `lifecycle` | create, up, down, freeze, thaw, converge, restart-services, backup cancel | Card with container dots that light up or go dark; frost for frozen | Services, container count, health result | Some containers up, some not → which ones |
| `traffic` | promote, canary, route switch/reset | A route arrow from the domain to a card; it swings, splits or pauses | Domain, target fork, split percentages | Route unchanged (checked) |
| `storage` | expand, resize, trim, prune, gc, policy set, machine prune, backup reconcile | Disk bar on the card; blocks return to the machine pool | Old and new size, bytes reclaimed | Size unchanged or offline → state |
| `backup-vault` | backup run, restore, schedule, snapshot, undelete | A vault beside the machine; chunks stream in or are assembled out | Snapshot id, new vs reused bytes, retention | Partial snapshot / partial restore (checked) |
| `machine-lifecycle` | provision, deprovision, setup, add, remove, infra set/push | A row of machine boxes; a box is assembled, gets layers, or leaves | Provider, machine name, IP, installed versions | Half-provisioned machine (checked) → cleanup |
| `health-check` | health, repair, fsck, validate, verify, check | A checklist that ticks green / amber / red; a wrench for repair | The real check names and results | Which fixes applied, which failed |
| `access` | secret, gpu grant/revoke, privilege, ownership, scan-keys, access keys, immutability | Small badges (key, chip, lock) that move into or out of a card or machine | Key or device names, **never secret values** | Grant not applied (checked) |
| `destructive` | delete, purge, snapshots delete (also a modifier on other families) | Red outline in the preview; the object breaks apart | Exactly what goes away and whether it can come back | Partly deleted (checked) |
| `inspect` | list, status, logs, cat, flows, opens, browse, usage… | No action animation: a short loading state, then a clear result view | The result itself | Error view |

## Step states (shared)

| State | Marker | Row | Segment |
|---|---|---|---|
| pending | number, grey ring | faded | grey |
| active | number, accent ring | highlighted | accent, half-filled |
| done | ✓, filled accent | normal, with real time | accent |
| retrying | number, amber ring | amber background, "attempt 2 of 3" | amber |
| failed | !, filled red | red background, error inline | red |
| not run | number, light ring | struck through, "Not run" | grey |
| cancelled | ■, filled grey | "Cancelled at …" | grey |

## Destructive modifier

Any family can be destructive (`"destructive": true` in the spec). Then:
- The confirmation form shows a preview with the parts that will go outlined in red.
- The final frame says exactly what is gone and whether it can come back (for example, delayed deletion when immutability is on).
