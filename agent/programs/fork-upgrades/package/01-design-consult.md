# Fork-based upgrades: design consultation (2026-12-07)

Scope: Q1 the production apply step (F3-pending), Q2 secrets in rehearsal forks (F8-pending).
Read-only work. Paths are relative to /home/developer/console unless absolute. "Verified" means I read the code at the cited lines; "not verified" means I did not run it or did not read far enough.

---

## 0. Findings that change the question

These came out of reading the code and they shape both answers.

1. **`repo merge` cannot run against a running production repo.** It refuses a mounted or running target, and `--force` shuts the target down first (private/renet/cmd/renet/repository_merge.go:124-129, 216-240). The result is built in a reflink clone and swapped in (same file:131-178, 194-214). So "three-way merge onto production while it runs" does not exist. A merge is a full stop, a build, a swap and a start.

2. **The three-way merge reads every file of all three trees in full.** `repomerge.ThreeWay` walks the whole `theirs` tree and the whole `base` tree and loads each file into memory to compare (private/renet/pkg/repomerge/merge.go:55-70, 98-108, `readFileMaybe` at :168). It does not use repodiff. Cost follows repository size, not changed blocks, and a 50 GB database file is read into RAM three times. Symlinks and mode/owner changes are out of scope (merge.go:7-11). It is not usable on a large production repository as built.

3. **The database-volume guard is not wired.** `PlanMerge` and `IsDatabasePath` have no caller outside their own file and test (grep over private/renet and packages/cli/src). The real merge path calls `repomerge.ThreeWay` only (repository_merge_threeway.go:75-78), which has no database check. The guard described in merge_plan.go:19-21 is a plan, not behaviour. The docs page repo-branching-merge.md does not mention it either.

4. **The guard's heuristic is weak where it matters.** `IsDatabasePath` matches host-side path components such as `var/lib/postgresql` or `data/db` (merge_plan.go:88-97, 116-124). A compose bind mount `./pgdata:/var/lib/postgresql/data` has the host path `pgdata` and is not matched.

5. **Docker's data root is inside the repository at `.rediacc/docker/data`** (private/renet/pkg/daemon/setup.go:119) and `.rediacc` is excluded from both diff and merge (private/renet/pkg/repodiff/filter.go:21-28; merge passes the same list, repository_merge_threeway.go:77). Consequences:
   - named Docker volumes, container writable layers and pulled images are invisible to `repo diff` and are never carried by a three-way merge;
   - a database in a named volume is neither detected nor touched;
   - only bind-mounted paths and plain files in the repo root show up in a diff. That is a good fit for "config diff": compose files, Rediaccfile, `.env`, bind-mounted config.

6. **`repo diff` works against a live repo.** It opens both sides read-only and reuses live mounts (private/renet/pkg/repodiff/engine.go:22-26), and its cost follows changed blocks (docs repo-diff.md). So "what did production change since the fork point" can be computed while production runs. This is the piece of the git-like set that is ready for the apply step.

7. **Freeze pauses containers; it does not stop them.** Freeze = a 503 Traefik overlay for the repo's HTTP routers, then `docker pause` of every write-capable container, then a self-thaw timer (private/renet/pkg/repository/freeze.go:7-27). Three effects on the design:
   - a recipe replay must stop and recreate containers, so the pause half of freeze is of no use to it; a paused database also cannot flush for a clean backup point;
   - the overlay covers HTTP routers only (freeze.go `writeOverlay` reports false when no HTTP route exists; no TCP/UDP handling in freeze.go or pkg/proxy/freeze.go), so TCP/UDP entry points are blocked only by the pause;
   - the self-thaw fires at `--max` (default 30 min, freeze.go:44-48) and on reconcile after a reboot. If an apply crashed half-way through a migration, a blind thaw would publish a half-migrated application.
   Thaw also has a fixed 6 s route-settle wait (freeze.go:49-53), which is a floor on any freeze-based pause.

8. **Commits are the natural rollback point and recipe carrier.** `repo commit` makes an immutable reflink copy with message/author/parent (repository_commit.go:103-190); the CLI refuses only an already-immutable target (packages/cli/src/commands/repo-branching.ts:62-64). Committing a grand (production) repo looks allowed but I did not prove it live.

9. **Promote swaps images and keeps the grand's identity** (packages/cli/src/commands/repo-promote.ts:17-22, 91-92). The catalogue already rates promote without freeze as certain data loss (packages/shared/src/advisory/strategies.ts:83-94) and promote with freeze as none (S3a, :95-107). S3b, the merge catch-up, is rated possible loss and off for database volumes (:108-120).

10. **Per-repo secrets come from the CLI at deploy time.** `SecretSet`: "Values arrive only through this parameter; a runtime never reads the CLI config itself" (private/renet/pkg/reporuntime/reporuntime.go:104-110). Ruling F1 says rehearsals run on the machine as a detached job with no browser. So a scheduled or air-gapped rehearsal has no config-managed secrets unless something seals them to the machine, the way schedule timers seal the repo password (private/renet/cmd/renet/schedule.go:4-8). This turns Q2 from "should the fork get secrets" into "what must be built to give it any".

---

## 1. Question 1: the production apply step

### 1.1 Recommendation in one paragraph

Keep the operator's loop and the recorded-recipe ruling (F5). Use the git-like features for what they are good at: **commit** for the fork point, the result and the rollback point; **diff** to derive the recipe's file part, to prove the recipe is complete, to detect production drift, and to size the disk need; **the three-way rule** (`PlanMerge`, the pure planner) to decide whether the file changes still apply cleanly to live production. Do **not** use the image-level `repo merge` on production. Apply the small set of config files in place, then restart under a short stop. That is option (a) with option (b)'s diff as its proof and safety check. Option (c), promote, stays as a human-approved exit for changes that cannot be replayed.

The operator-facing story becomes four git words: **commit, fork, diff, apply**.

### 1.2 The recommended flow ("diff-derived recipe, applied under a short stop")

Rehearsal loop (no production impact, repeats freely):

1. `commit` production -> immutable base **B**. This is the fork point and gives the three-way merge its common ancestor.
2. `checkout B` -> experiment fork **E**. The AI works on E. On failure: delete E, go to 1.
3. On success renet builds the recipe from facts, not from the AI's account:
   - **file part** = `diff(B -> E)` restricted to config paths (section 1.5), each path with its before and after content hash;
   - **image part** = image references resolved to digests, so production pulls the exact bytes rehearsed;
   - **command part** = the migration commands, each as "service + argv", in order;
   - **health part** = the checks that passed.
4. **Completeness proof:** fresh `checkout` of current production -> **E2**, replay the recipe only, run health. renet runs the replay; the AI has no shell in E2. renet commits after every recipe step, so each diff entry is attributed to one step (section 1.10). Every entry must be classified as carried file, produced by a command, runtime churn, or it blocks. A hand edit the AI forgot to record fails here. This run is also the dress rehearsal: it measures the pause on this machine with this data, and `diff --stat` gives the bytes the change rewrites. Its per-step diff signature is what production is checked against after the apply.
5. `commit E2` -> immutable result **R**. The recipe hash covers B, R, the path hashes, image digests, commands and health spec. renet signs the rehearsal result with the machine key. The file contents stay inside R, inside the encrypted repository; the recipe carries hashes only, so a changed `.env` never leaves LUKS.

Apply to production:

6. **No pause yet.** Verify the admin-signed limits and the recipe signature. Pull the pinned images into production's own Docker daemon (a pull does not disturb running containers). Check disk (section 1.7). Run the three-way check: `diff(B -> production live)` against the recipe's file part through `PlanMerge`. A conflict means production's config moved; abort and rehearse again. If the rehearsal is older than the admin's freshness limit, repeat step 4 first.
7. **Pause begins.** Put up the maintenance answer on the routes. Stop the containers gracefully (databases flush). `commit` production -> rollback point **P**. Re-check the file hashes (closes the window since step 6). Write the config files from R. `compose up` with the new images. Run the commands. Run health through the service's loopback address, since the public route still answers 503. Then `diff(P -> production)` and compare it with the rehearsal's signature (section 1.10.5); an entry the rehearsal did not predict counts as a failed check.
8. **Health passes:** remove the maintenance answer. Pause ends. Keep P for the admin's retention period, then `gc`.
9. **Health fails, or any command fails, or the job crashes:** stop, restore P (`checkout P` + promote swap), start, remove the maintenance answer. No write was accepted after P was taken, so nothing is lost. Never retry a failed migration in place.

A **no-pause lane** covers the simplest case: the recipe has no commands, and every changed service has no writable mount (a proxy, a static front end). Restart those services one by one with no maintenance answer; rollback is the file revert plus the old image, which is still on disk. Only the admin can enable this lane.

### 1.3 Options compared

| | (a) Recipe replay under freeze | (b) Diff-derived recipe + three-way check (recommended, includes a) | (b') Image-level `repo merge` onto production | (c) Promote the fork under freeze | (d) Route switch / blue-green |
|---|---|---|---|---|---|
| What the pause contains | stop, up, migrate, health, thaw | same as (a); file apply adds under a second | stop, mount 4 scratch images, read all files of 3 trees, swap, start, migrate | freeze, fork, redo the change on the fork, health, image swap, start | freeze, final fork, redo change, health, route flip; promote later needs another stop |
| Pause length driver | migration time on real data; container stop/start; health wait; 6 s settle | same | repository size (finding 2) | how long the change takes to redo; unbounded for manual work | same as (c), plus a second window |
| Data loss on success | none | none | none if stopped; possible on both-changed files | none with freeze; certain without (S3) | certain unless frozen from fork to switch |
| Rollback | restore backup fork | `checkout P` + swap; lossless until the pause ends | `.merge-backup` is deleted on success (repository_merge.go:212), so a separate commit is needed | promote back the pre-promote backup (repo-promote.ts:135) | `route reset`, then discard fork writes |
| Proof the recipe is complete | AI's word | diff equality on a fresh fork | n/a | n/a | n/a |
| Detects production config drift | no | yes, three-way rule | yes, but only after stopping | no | no |
| Fits secrets model | yes | yes | yes | yes, the grand keeps identity | no: the fork serves without the grand's secrets, custom domains or backup chain |
| renet must add | recorder, replayer, journal | (a) plus recipe-from-diff, in-place file apply, `PlanMerge` wiring, data-path classifier | diff-driven merge, streaming compare, symlink/mode support | catch-up under freeze | data catch-up; nothing exists |
| Autonomous under admin limits | yes, bounded | yes, bounded (section 1.6) | no | no, human only | no |

Why not (b') even after fixing it: a merge replaces the whole image, so production must be stopped for the entire build, and it carries file changes that config replay does not need carried. The planner's rules are the valuable part and they work on two diff results without any mount.

Why (c) stays in the catalogue: some changes cannot be recorded (interactive repair, a vendor installer). Then the honest choices are "promote and lose the writes since the fork point" (human only, the gap shown in minutes, as S3 says) or "freeze, redo on a fresh fork, promote" (S3a, pause as long as the redo). One cheap extra: under a brief freeze, `diff(B -> production)` restricted to data paths tells whether production wrote anything since the fork point. If it did not (a static or read-mostly site), promote is lossless and provably so.

CRIU `--checkpoint` does not help an upgrade: it stores the old version's process memory, which cannot be restored into a new image. It is of use only for S7 (checkpointed stop). Canary (S5) is cluster only.

### 1.4 Failure modes

| Failure | Handling in the recommended flow |
|---|---|
| Migration not idempotent | Every rehearsal starts from a fresh fork and production runs it once. A failure always goes to P; no in-place retry. |
| New schema unreadable by the old version | Old and new never run together: all containers stop before the change. This is the main reason not to default to rolling or blue-green. |
| Auto-migration on container start (e.g. an entrypoint upgrade) | Counts as a data change even with zero commands. So the no-pause lane requires "no writable mount on the changed service", not "no commands". |
| External side effects (mail, webhooks, licence calls during migration) | The rehearsal runs with egress sealed; the egress chain records every refused destination (private/renet/pkg/egress/policy.go:15-18). The signed result lists them. Any refused destination during the command phase blocks autonomous apply, because production will reach that host for real. |
| Data drift between rehearsal and apply | Freshness limit forces a new dress rehearsal; a failure on production still rolls back without loss. |
| Config drift on production | Three-way check before the pause and hash re-check inside it. |
| Disk headroom | Section 1.7; refused before the pause. |
| Crash or reboot mid-apply | An apply journal on the machine. Reconcile must restore P and only then lift the maintenance answer. The freeze self-thaw (finding 7) must not be the recovery path. |
| Health passes, problem appears later | After the pause ends production accepts writes; restoring P now loses them. That rollback needs a human, with the gap shown. |
| Merge's database-volume guard | Not relied on. Data paths are never copied by file in this flow, with no force flag. `IsDatabasePath` stays as a second tripwire. |
| Rollback duration unknown | The image swap needs unmount, remount and daemon start. Not measured. Needs a live timing. |

### 1.5 Deciding data path vs config path

Decide from what containers can write, not from directory names.

1. **Runtime truth:** `docker inspect` of production's containers, the same source the freeze already uses for `WriteCapable` (freeze.go, lines 127-143 region). Every writable bind-mount source inside the repo is DATA. Named volumes and container layers live under `.rediacc` and are already outside diff and merge (finding 5).
2. **Compose truth:** the resolved compose configuration, for services not running now (profiles, one-shot jobs). Their writable mounts are DATA too.
3. **Database subclass:** a DATA mount whose container-side destination is a known database directory (the `databaseDirs` list, matched on the destination, not the host path). These require a graceful stop before any commit used as a rollback point.
4. **Owner override in the Rediaccfile:** a declared `data=` / `config=` list fixes wrong guesses, for example a config directory mounted writable. An override that moves a path from DATA to CONFIG is itself a config change a human approves.
5. **Everything else** in the repo root is CONFIG: compose files, Rediaccfile, `.env`, scripts, read-only mounted config. Managed names stay ignored.

Rule: the recipe's file part may contain CONFIG paths only. A change under DATA must come from a command. The completeness proof in step 4 checks sufficiency, so renet never has to explain data bytes.

### 1.6 What may run without a human

All limits are in the admin-signed settings, verified by renet offline (F6). Suggested fields: autonomous apply off / no-pause lane only / standard lane; maximum pause in seconds; allowed time windows; rehearsal freshness; retention of rollback commits; allowed command sources.

Autonomous apply requires all of:
- the file part consists only of image tag or digest changes in compose files, checked by parsing the YAML before and after (not by text diff);
- commands come only from a source that existed before the AI touched the fork: a hook in the Rediaccfile whose hash is unchanged from B, or the signed template catalogue. AI-written commands need a human;
- measured pause times a margin is within the admin's maximum;
- no refused egress destination during the command phase;
- disk and memory preflight pass; three-way check clean; rehearsal fresh.

Always a human: any other file change (shown with `repo diff --content`), AI-written commands, promote, restoring P after the pause ended, deleting a rollback commit inside retention, any `--force`.

### 1.7 Cost note

- **Executor time:** none. One detached renet job; CLI, web and AI only read the signed result.
- **CPU and memory:** a rehearsal runs a second copy of the application beside production. Forks inherit the parent's limits (repository_fork.go:346-350 region, `inheritForkLimits`). Run one rehearsal per machine at a time, at low CPU and IO weight, and refuse when free memory is below the repo's limit.
- **Disk:** forks and commits are copy-on-write, so they cost only what changes. Three real costs: new image layers (inside each repo that pulls them, twice during rehearsal and once on production); blocks the migration rewrites (a full table rewrite costs up to the table size and stays pinned while P exists); the repository image's own fixed size (`repo expand` may be needed first, cve-patch.md:63). The dress rehearsal's `diff --stat` total plus the image size, times a safety factor, is a measured preflight figure for both the datastore and the inside of the image.
- **Retention:** B, R and P pin blocks until `repo gc`. Give them a default lifetime and show the pinned size.

### 1.8 Security review of the apply step

1. **Recipe integrity.** Hash covers base, result, per-path hashes, image digests, argv and health spec; signed by the machine; apply refuses any mismatch. R is immutable, so there is no window between check and use.
2. **Rehearsal evasion.** A recipe can behave well on a fork and badly on production, where secrets exist and egress is open (a grand is never restricted, policy.go:28-30). A fork is easy to detect from inside (`REDIACC_ROLE`, empty secrets). Passing a rehearsal is therefore not proof of benign intent. Controls: digest pinning; structural "tag change only" check; pre-existing or catalogue commands only for autonomous runs; commands run as `compose exec` in an existing service, never a host shell; compose validation runs again at `up`.
3. **Policy.** Fail closed when the signed settings are missing or invalid. The signed result names the settings version it ran under. How long a cached copy stays valid offline is undecided (section 3).
4. **Rollback point.** P is immutable; deleting it within retention is a data-loss class action and needs a human.
5. **Secrets in diffs.** `repo diff --content` on `.env` prints secrets. Content for known secret files must be redacted before it reaches an AI or the account server; the recipe holds hashes only.
6. **Recovery.** Apply holds the repo lock and journals each stage; recovery is deterministic (restore P, then open). The maintenance answer must never lift on a timer during an apply.
7. **Audit.** Each stage and each decision input goes into the signed result.

### 1.9 What renet must add

1. `PlanMerge` wired to two repodiff results, with the data-path classifier replacing name heuristics (and matching database directories on the container side).
2. Recipe builder from `diff(B -> E)`, image digest resolution, completeness check.
3. In-place apply of CONFIG files from an immutable commit to a live mount, with hash preconditions.
4. A maintenance mode without the container pause, covering TCP/UDP entry points by stopping the containers, and without a blind self-thaw while an apply journal is open.
5. Health through loopback during maintenance.
6. Apply journal and reconcile-driven rollback.
7. Live proof that a grand repo can be committed while running, and a timing of `checkout P` + swap.
8. For the diff oracle (section 1.10): a content hash and a binary flag on every diff entry; a diff scope that reaches named volumes; a commit per recipe step; the classifier and the signature comparison; redaction of secret-file content; metadata, symlink and rename operations in the in-place apply.

### 1.10 The diff as the oracle for the recipe

#### 1.10.1 What `repo diff` reports today (verified)

- **How a change is found.** FIEMAP on the two encrypted image files gives the changed block ranges with no data read. A walk of both mounts gives added, deleted and renamed paths by inode identity. The block ranges are mapped to files, and each candidate is confirmed by SHA-256 of that one file on both sides (private/renet/pkg/repodiff/types.go:4-18; confirm.go:46-69; engine.go:73-125).
- **`content_changed`** is hash-confirmed in normal mode. With `--fast` it is the block filter only, which can report an unchanged file as modified (types.go:72-75). The oracle must never use `--fast`.
- **Binary is not a property of a diff entry.** An entry has status, type, sizes, changed bytes, mode/uid/gid flags and symlink targets (types.go:44-76). "Binary files differ" appears only for `--content <path>`, and the test is "a NUL byte inside the capped read window" (content.go:95-121; packages/cli/src/commands/repo-diff.ts:190). UTF-16 text counts as binary; a binary file with no NUL in the window counts as text.
- **The hash is computed and then thrown away.** `DiffEntry` has no content hash field. A recipe needs one.
- **Timestamps are not compared.** The diff's node record has no modification time (types.go, comment above `BrowseEntry`). A touch with no content change produces no entry. Mode, uid and gid changes do produce entries, with `content_changed` false.
- **Degraded mode.** If the two images differ in size (after `repo expand`) or share no extents, every shared path is hashed in full (engine.go:79-90). Cost then follows repository size.
- **Blind spot.** Everything under `.rediacc` is skipped (filter.go:21-28): image layers, container writable layers and named volumes.
- **No redaction.** `--content` prints file text as is; I found no secret handling in repo-diff.ts.

#### 1.10.2 The operator's rule: "nothing binary in the recipe"

The rule is right in intent and should be the default. Its test should be the path class, not the NUL heuristic.

- **What the rule protects against:** a file made in an AI-controlled fork landing on production where no human can read it. That is a sound reason.
- **Where "binary" is the wrong test:** a 40 MB SQL dump is text and must not be carried; a 2 KB favicon is binary and harmless. So the recipe rule is: **carry only files on CONFIG paths, text by a full-file check (valid UTF-8, no NUL), under a size cap.** Everything else must be reproduced by other means or it blocks.
- **Exception:** some configuration is binary (a PKCS12 or JKS keystore, a GeoIP database, a licence blob, a logo). First choice is a command that produces it. If none exists, a "binary carry" by hash from the result commit is possible with human approval only, never autonomous.

How each kind of binary change is reproduced:

| Binary change on the fork | Visible in diff today | Reproduced on production by | Accounted for by |
|---|---|---|---|
| Image layers (Docker data root) | No (`.rediacc`) | Pull by digest | Digest of each service's image equal in rehearsal and on production |
| Container writable layer (e.g. `apt install` inside a container) | No | Nothing; it is lost when the container is recreated | A replay that needs it fails health. Correct fix is a new image |
| Database files on a bind mount | Yes | Application start or a migration command | Attributed to the step that wrote them; never carried |
| Named volume content (databases, and application code for images that keep it in a volume) | No | Application start or a command | Needs the volume-scope diff (renet addition 8). Until then such repos are human-approval only |
| SQLite files | Yes | Command | Detected by file header, treated as database |
| Uploaded assets | Yes | Normally nothing: a change is test activity on the fork. A real transform (thumbnail rebuild) is a command | Churn if only the health test wrote them; otherwise command-attributed |
| Compiled caches (opcache, `__pycache__`, bootstrap cache, built front-end assets) | Yes | Regenerated at start, or a recorded build/clear command | Churn if the control run shows them; otherwise command-attributed |
| Vendor trees (`vendor/`, `node_modules/`, plugins) | Yes | Package manager command; the lock file travels as a carried text file | Tree hash equal between the AI's fork and the replay fork; unequal means the command is not deterministic and blocks autonomy |
| Certificates and keys | Yes | Should not change in a sealed fork | Blocks. A private key generated in an AI-controlled fork is never carried |

#### 1.10.3 Classifying every diff entry

The AI proposes; renet decides from evidence. Six classes:

| Class | Meaning | Evidence renet requires | Reaches production as |
|---|---|---|---|
| **FILE** | Text on a CONFIG path | Hash in the recipe; appears in the "write files" step and nowhere else | The file, from the result commit |
| **META** | Mode, owner, rename, symlink, delete | Same as FILE; listed as an operation | The operation |
| **COMMAND** | Written by a recorded step (application start counts as a step) | Appears in the diff of exactly that step; inside the command's allowed write scope | The command's own effect |
| **CHURN** | Runtime noise | Also changes in a control run with no upgrade, or matches the signed churn list | Nothing |
| **DROPPED** | The AI did it but decided not to keep it | Listed by path; the replay passes health without it | Nothing |
| **UNEXPLAINED** | None of the above | n/a | Blocks the apply |

Three mechanisms make this checkable instead of declared:

1. **One commit per recipe step.** Commits are reflink copies and near-instant. The replay commits after "write files", after "up", and after each command. `diff(step n-1 -> step n)` attributes every entry to one step. `repo log` then shows the recipe as history, which is the git-like view the operator asked for. Diffs run commit to commit, so both sides are stopped-in-time and synced.
2. **A control run for churn.** Fork the same base, start it with the old images, run the same health check, change nothing. Its diff is the measured churn of this application: logs, WAL, sessions, pid files, caches. Churn is then an observation, not the AI's opinion. The result can be cached per repository as a churn profile.
3. **Write scopes for commands.** A catalogue entry for a tool (`occ upgrade`, `bench migrate`, doctrine migrations, `gitlab-ctl reconfigure`) names the paths it may write. An entry outside the scope is UNEXPLAINED even though a command wrote it. Without this, COMMAND would accept anything, since `sh -c "echo ... > x.php"` is also a command.

On the AI discarding parts of the diff in favour of the application's own tools: this is the right instinct and the design should reward it. A file the tool regenerates (a config rewritten at start, a schema, a cache) moves from FILE to COMMAND, and the recipe holds the command. Discarding is safe in one direction: something left out of the recipe cannot reach production, and the replay shows whether the application works without it.

#### 1.10.4 Does the replay reproduce the diff?

Two comparisons, with different jobs.

**A. AI's fork (E) against the replay fork (E2): did the recipe capture the work?**
- FILE and META: same paths, same hashes, exact.
- COMMAND on CONFIG paths: same paths. Same hash where the tool is deterministic. Where it is not (a generated file with a timestamp or random salt), the recipe marks the path "path only"; that weakening needs a catalogue entry or a human.
- COMMAND on DATA paths: bytes are not comparable (a database never writes the same pages twice). Compare the set of top-level data paths touched, and compare **state probes**: commands whose output must match, such as the schema version, migration status or the application's own status command.
- CHURN: ignored.
- Anything in E and not in E2 is listed. The AI must mark each as DROPPED or fix the recipe.

**B. Replay fork (E2) against production after the apply: did production do what the rehearsal did?** See 1.10.5.

E2 is the authority, not E. E2 was built by renet from the recipe alone, so the signed signature describes exactly what the recipe does. This also settles "the recipe drifts from what the AI actually did": whatever the AI did by hand and did not record is absent from E2, and either health fails or the entry shows up in comparison A.

#### 1.10.5 Check on production before reopening

Inside the pause, after health: `diff(P -> production)`, attributed by step in the same way, compared with E2's signature. Same FILE hashes, COMMAND entries inside the same scopes, same state probe outputs, no entry outside predicted classes. A mismatch is a failed check and restores P.

This is the main defence against a step that behaves differently on production than on the fork. It catches different files written. It does not catch a network call, which is why the command source rules in section 1.6 stay.

Cost: the diff follows changed blocks and its duration was measured in the dress rehearsal, so it is part of the announced pause.

#### 1.10.6 Edge cases

| Case | Handling |
|---|---|
| `.env` or another secret file in the diff | Content stays in the result commit inside LUKS; the recipe has the hash. Content is redacted in any output to an AI or the account server. A changed secret file always needs a human. |
| Mode / uid / gid only | META entry. The current merge engine skips these (repomerge/merge.go:7-11), so the in-place apply must implement them. A setuid bit, a world-writable mode or a change to root ownership needs a human. |
| Timestamps only | Not reported by the diff; nothing to do. |
| Rename | Inode identity gives a rename entry; carried as a rename. Delete-plus-add is equivalent. |
| Symlink | Carried as an operation. A target outside the repository blocks. |
| Device node, new executable, file in a cron or `.ssh` directory | Blocks or needs a human, whichever class it was attributed to. |
| Production changed the same file meanwhile | Three-way rule on whole files: conflict, rehearse again from current production. No line merge. |
| Production changed a different file | No conflict; listed in the result. |
| Non-idempotent command | Each replay starts from a fresh fork; production runs it once; failure restores P. |
| Command needs egress (package download) | The sealed fork cannot fetch. Either the artefact comes in through an image, or the step declares hosts that an admin has signed for that tool. The lock file is a carried file, and the tree hash must match between E and E2. |
| Fork identity in a carried file (fork hostname, fork addresses, fork GUID, role) | renet scans carried text for the fork's own identity strings and blocks on a hit. |
| Tool output that legitimately differs between fork and production (hostnames in a generated config) | "Path only" comparison for that path, by catalogue or human. |
| Application behaves differently when `REDIACC_ROLE` is not primary | Parked schedulers write less on the fork. Production's check may then show extra churn; the control-run profile from production-like roles covers it, otherwise the check fails closed and a human looks. |
| `repo expand` during the rehearsal | Puts the diff into full-hash mode. Expand production before taking the base commit so image sizes match. |
| Very large diff (vendor tree, asset rebuild) | Signature stores per-directory tree hashes above a threshold, not every path. |
| Health test wrote data on the fork (test user, test upload) | Appears in E and E2 alike, attributed to the health step; never applied. Production's health step must be read-only or it writes the same test data for real. |

#### 1.10.7 Security: who may say "this is churn"

- Marking an entry of the AI's own fork as churn hides nothing dangerous by itself, because churn is never copied. The exposure is on production: a command writes something bad and the check waves it through as churn or as command output.
- So the lists that widen what the check accepts must not be writable by the AI:
  - **built-in churn patterns and tool write scopes** ship with renet and are signed with the release;
  - **organisation additions** are in the admin-signed settings;
  - **repository additions** live in the Rediaccfile and count only if that file's hash is unchanged from the base commit, which means the owner wrote them before the AI started;
  - **the control run** adds measured churn automatically, limited to DATA paths and known log/cache locations. It cannot classify a new file on a CONFIG path as churn.
- An AI-proposed churn pattern or write scope is a recipe change that needs a human, and the reviewer sees the entries it would cover.
- The signed result lists the count and total size per class and every UNEXPLAINED and DROPPED path, so a reviewer reads a short table, not a raw diff.

#### 1.10.8 Decisions for the operator

1. Carry rule: text on config paths only, with binary carry as a human-approved exception (recommended), or strictly no binary ever.
2. Control run: once per repository and cached as a churn profile (recommended), every rehearsal, or signed pattern list only.
3. Production check before reopening (1.10.5): on by default with its time counted in the pause (recommended), or off.
4. Named volumes: build the volume-scope diff first and keep such repositories human-approval only until then (recommended), or accept the blind spot.
5. Tool catalogue ownership: Rediacc signs entries for the shipped templates and customers add their own in the Rediaccfile (recommended), or customers only.
6. Step commits: keep them with the result for the retention period as evidence (recommended), or delete after the result is signed.

---

## 2. Question 2: secrets in rehearsal forks

### 2.1 Facts checked

| Claim | Result |
|---|---|
| Forks do not inherit config-managed secrets | Documented (docs repositories-secrets.md "Isolation rules"; ai-agents-safety-secrets.md). Consistent with secrets arriving from the CLI at deploy (reporuntime.go:104-110). Not tested live. |
| On-disk `.env` files are copied | Documented (ai-agents-safety.md:54; ai-agents-safety-secrets.md "What Rediacc does not isolate"). Follows from the whole-image reflink. |
| tutorial-forking.mdx:83 | Says a fork "starts with no API keys, no database passwords, no Stripe tokens". That is false for any repo with secrets in `.env` or in a volume. The page overstates the guarantee. |
| ai-agents-safety-secrets.md | Says "Per-fork egress allowlists are not available yet". Stale: `hosts` mode exists (policy.go:60-68, 186-226). |
| Fork egress defaults to `registry` | Verified: `ForkDefault` policy.go:170; seeded at repository_fork.go:546 (the line number in DECISIONS.md, 330, is the lineage seed; the egress seed is at 546). |
| `registry` is a tight seal | No. It allows the listed registries, mirrors and DNS to the resolvers (policy.go:21-24). The list includes shared CDN names (policy.go:102-112) and rules are by resolved address, so other sites on the same CDN addresses are reachable; DNS itself is a slow exfiltration path; a registry push is an upload path. Inference from the code, not tested. |
| Fork gets a public route | Verified: routes.go:303-322. The fork serves real data, with production's user accounts, on a guessable public hostname. |
| Tier-1 custom domains are guarded for forks | Verified: `info.Domain != "" && !isFork`, routes.go:282. |
| Tier-2 label routes have no fork check | Verified: `GenerateTier2Routes` routes.go:478-560 never reads the fork labels; call site private/renet/pkg/router/docker.go:219-223 does not either. A fork whose compose carries `traefik.http.routers.x.rule=Host(prod.example.com)` registers that rule under a different router name. Which router Traefik then serves is not settled by this code; it needs a live test. |
| Fork status comes from container labels | Verified: routes.go:242, labels injected by the compose wrapper (private/renet/pkg/compose/wrapper.go:827-841) and reserved in compose validation (validate.go:73-80). Whether a container started straight through the Docker API can omit them, I did not verify. |
| TCP/UDP routes for forks | `GenerateTCPRoutes` (routes.go:353-390) has no fork handling; a fork is allocated its own external ports. Not analysed further. |
| Cross-repo loopback | Egress accepts all of 127.0.0.0/8 (private/renet/pkg/egress/rules.go:124). A comment says eBPF blocks cross-repo connects (private/renet/pkg/compose/exec.go:402-404). I did not verify the eBPF side. |
| `REDIACC_ROLE` | Exported to lifecycle hooks; the enum already has `rehearsal` (private/renet/pkg/reporuntime/reporuntime.go:74-86; env.go:29-36). Nothing consumes it for scheduler parking. Parking is manual (cve-patch.md:69). |

### 2.2 Hardening needed whatever the secrets choice

`.env` secrets are in every fork today, so these are not optional.

1. **Tier-2 route guard.** For a fork, drop or rewrite any label router whose host is not under the fork's own name space. Decide fork status from the daemon's repository state, not from container labels.
2. **Rehearsal routes private by default.** No public route for a rehearsal fork. Health runs over loopback. A human who wants to look opens a route on purpose, with a time limit.
3. **Egress `none` after pull.** Pull with `registry`, then switch to `none` before the first container starts. Better: pull on the host or in production's daemon and load, as the `none` mode comment already suggests (policy.go:27).
4. **DNS.** With `none`, resolver access goes too. Confirm that port 53 is closed in `none` and that no host-side resolver on loopback forwards queries for the fork.
5. **Scheduler parking by the platform.** A dedicated role (`rehearsal`) plus a compose profile convention, applied by renet, so crons, workers and mailers do not start. Manual parking by the AI is not a control.
6. **Loopback isolation proof.** A test that a fork cannot connect to production's service addresses or another repo's.
7. **Refused-destination report.** Put the egress chain's refused set into the signed rehearsal result. It tells the customer what the application tried to reach.
8. **Correct the two docs pages** (tutorial-forking.mdx:83 and the stale egress sentence).
9. **Time limit and cleanup.** A rehearsal fork is deleted when the job ends, also on failure.

Remaining risk after all nine: an `.env` credential for an external database or bucket still works from any host that egress allows. With `none` it cannot be used. That is why item 3 carries most of the weight.

### 2.3 Policy options

**Option A: sealed rehearsal, no config secrets (recommended default).**
The fork gets no config-managed secrets, egress `none` after pull, no public route, schedulers parked. Applications that read `${REDIACC_SECRET_X}` see empty values.
- Preferred by: security teams, regulated customers, anyone letting an AI act alone.
- Risk: some applications will not start or will fail health without a value (a licence key, an OAuth client secret checked at boot). The rehearsal then proves less, or fails for a reason unrelated to the upgrade.
- Build: the hardening list; a clear "failed because a secret was missing" result, distinct from "upgrade broke it".
- Air-gapped / on-prem: identical; needs nothing from outside.

**Option B: sealed rehearsal with placeholder values.**
As A, but each secret key gets a generated stand-in of the same shape (same length and character class, or a customer-supplied dummy). The application starts; outside calls would fail, and egress is `none` anyway.
- Preferred by: teams that want high rehearsal success with no real credential in the fork.
- Risk: an application may validate a key against a remote service at boot and fail anyway; a placeholder can be written into the database by the app (harmless, the fork is discarded, and the recipe carries no data).
- Build: A plus a placeholder generator and a per-key "dummy value" field. Key names must be available on the machine; values need not be.
- Air-gapped / on-prem: identical.

**Option C: customer-provided test credentials per repo.**
The customer stores a second secret set, "rehearsal", with sandbox keys (payment test mode, a mail sink, a test bucket). Egress is `hosts` with exactly the hosts those services need.
- Preferred by: teams with real integration tests who already hold sandbox accounts.
- Risk: customers put live keys in the rehearsal set by mistake; `hosts` egress is by address, and a test host often shares addresses with the live one, so on-disk live keys from `.env` could reach it; more setup, so few will do it.
- Build: a second secret set sealed to the machine key, since no CLI is present for a scheduled run (finding 10); a per-repo egress host list set by an admin; UI for both.
- Air-gapped / on-prem: works if the test services are inside the customer's network; hosts are then internal addresses.

**Option D: per-secret "fork-safe" marking.**
Each production secret carries a flag. Flagged secrets are delivered to rehearsals; the rest are empty or placeholders. Egress stays `none` unless an admin lists hosts.
- Preferred by: pragmatic teams ("the internal database password is fine, the payment key is not").
- Risk: the marking is a human judgement and it ages; one wrong flag puts a live credential in a fork an AI controls. With egress `none` the damage is bounded to what the fork itself can reach, which is nothing outside.
- Build: the flag in the secret record, covered by the admin-signed settings so the account server cannot switch it on; sealing of flagged values to the machine; audit of every delivery.
- Air-gapped / on-prem: identical once sealed.

**Option E: production secrets in a sealed fork.**
All secrets delivered; egress `none`; no public route; schedulers parked. The seal is the only barrier.
- Preferred by: teams whose application will not boot otherwise and who trust the seal.
- Risk: highest. Any gap in the seal (a route, a DNS path, a shared CDN address, a missed cron) makes the fork act as production against real services. It also puts every production secret at rest on the machine in sealed form, which changes the current model where secrets arrive only at deploy. Not suitable for unattended AI use.
- Build: everything in D for all secrets, plus proof tests for the seal on every release.
- Air-gapped / on-prem: identical.

**The admin chooses per organisation, with a per-repo override that can only tighten** unless the admin signs a looser one. That is the delivery mechanism for A-E, not a sixth option.

### 2.4 Recommended default

**A as the platform default, B as the first thing to offer when a rehearsal fails for a missing secret, C and D as admin-signed opt-ins per repo, E not offered for autonomous runs.** Reasons: A and B need no secret on the machine, so they match F1 (machine-side, air-gapped) without new key handling; they keep the published promise that a fork cannot act as production; and the hardening list is needed anyway because of `.env`.

Autonomy link: an autonomous apply (section 1.6) should be allowed only from rehearsals run under A or B. A rehearsal under C or D can inform a human decision.

---

## 3. Questions to put to the operator (recommended answer first)

**Q-apply-1. How does a rehearsed change reach production?**
1. Diff-derived recipe, applied in place under a short stop, rollback to a commit (recommended).
2. Same, without the diff proof (the earlier proposal).
3. Stop production and merge the fork's image into it.
4. Promote the fork under a freeze.

**Q-apply-2. What may the AI apply alone?**
1. Image tag changes only, with commands that already existed in the repo or the signed catalogue, inside the admin's pause limit and time window (recommended).
2. Only services with no writable storage, restarted without a pause.
3. Anything that passed a rehearsal.
4. Nothing; a human approves every apply.

**Q-apply-3. A problem appears after production is open again. Restoring the rollback commit loses the writes since.**
1. A human decides, with the gap shown (recommended).
2. The AI may restore within N minutes if the admin allowed it.

**Q-apply-4. When a change cannot be recorded as a recipe?**
1. Human-approved promote, lossless only if the diff shows production wrote nothing since the fork point, otherwise with the loss stated (recommended).
2. Freeze production while the AI redoes the work on a fresh fork, then promote.
3. Refuse.

**Q-apply-5. What may a recipe carry as a file?**
1. Text files on config paths only; a binary config file needs a human; everything else must come from a recorded command or an image (recommended).
2. No binary file ever, with no exception.
3. Any file the diff shows on a config path.

**Q-apply-6. Who decides that a diff entry is runtime noise?**
1. A measured control run plus signed lists (Rediacc release, org admin, pre-existing Rediaccfile); an AI proposal needs a human (recommended).
2. Signed lists only.
3. The AI, with the list shown in the result.

**Q-apply-7. Before production reopens, compare what the apply changed with what the rehearsal predicted, and roll back on a mismatch?**
1. Yes, with the time counted in the pause (recommended).
2. Report only, no automatic rollback.
3. No.

**Q-apply-8. Repositories that keep data or code in named volumes, which the diff cannot see today?**
1. Human approval for every apply until the diff reaches named volumes (recommended).
2. Treat like any other repository.

**Q-secrets-1. Default for rehearsal forks?**
1. Sealed, no config secrets; placeholders offered when the app will not start (recommended, A then B).
2. Customer test credentials per repo (C).
3. Per-secret fork-safe marking (D).
4. Production secrets in a sealed fork (E).

**Q-secrets-2. Rehearsal fork routes?**
1. Private; a human opens a time-limited route on purpose (recommended).
2. Public as today.

**Q-secrets-3. May an autonomous apply rely on a rehearsal that held real or test credentials?**
1. No, only sealed rehearsals (recommended).
2. Yes, if the admin signs it.

**Q-secrets-4. Should the fork-isolation fixes (Tier-2 route guard, egress `none` after pull, platform scheduler parking, docs correction) ship ahead of the program as security fixes?**
1. Yes (recommended; the Tier-2 gap affects every fork today).
2. With the program.

### Questions the code cannot settle

1. Which router Traefik serves when a fork registers the same `Host()` rule as production through labels. Needs a live test.
2. Whether a container started through the Docker API without the compose wrapper lacks the fork labels and so is treated as a grand by the router.
3. Whether the eBPF cross-repo connect block holds for fork-to-parent traffic on loopback.
4. Whether `none` egress closes DNS completely, and whether `registry` mode reaches unrelated sites on shared CDN addresses.
5. Whether `repo commit` works on a running grand repository, and how long `checkout` + image swap + start takes on a real application.
6. How production's secrets survive a reboot for autostart repos (a comment at private/renet/cmd/renet/runtime_commands.go:431-434 suggests file secrets persist in `net-<N>/secrets`). If they already rest on the machine, option E's "new exposure at rest" objection is weaker.
7. How long a cached admin-signed settings copy stays valid offline before renet refuses autonomous work.
8. What share of the ~30 templates start and pass health with empty or placeholder secrets. This decides how often option A fails in practice and is cheap to measure on a test machine.
9. Whether customers accept a default maximum pause, and what number.
10. Whether a diff between two immutable commits is fully flushed and stable in practice, and how long the per-step diffs take on a real application (they add to rehearsal time and, for the production check, to the pause).
11. How much the churn of a real application varies between two identical control runs. If it varies widely on config paths, the control run is a weaker oracle than assumed.

---

## 4. Follow-up: changes that cannot be recorded as a recipe (F17-pending)

Written after rulings F3, F8, F9, F13, F14, F15. Engine behaviour below (PostgreSQL, MySQL, MongoDB, Elasticsearch, GitLab) is from general knowledge, not from this repository; each catalogue entry must be checked against the vendor's documentation for the exact version pair.

### 4.1 What "cannot be recorded" really covers

The five examples fall into two groups, and the groups need different answers.

| Group | Examples | What is actually missing |
|---|---|---|
| **A. Recordable, but not a short stop** | Data directory rebuild (`pg_upgrade`, dump and restore, reindex); hours-long migration; a tool that is not idempotent or depends on the clock | Nothing is unrecordable. The command is known. The rehearsal cannot compare data bytes, and the stop is long. F3 already compares data paths by state probes, not bytes (section 1.10.4), and runs each command once on production. |
| **B. Not replayable by renet** | Vendor installer with no silent mode; interactive repair; a step that needs an outside service the sealed fork cannot reach; a tool that consumes outside state (a licence activation) | The rehearsal cannot prove the step, or no command exists to replay. |

Most of the operator's list is group A. That matters: group A keeps the lossless rollback to commit P, group B does not automatically.

Facts from the code that the options rest on:
- A read-only fork exists: its containers read the fork's data and write into a RAM overlay that vanishes when the daemon stops (private/renet/pkg/repository/readonly.go:16-22).
- `repo route switch` points a grand repository's routes at one of its forks on the same machine (packages/cli/src/commands/repo-freeze.ts:229-262).
- A grand repository's egress is never restricted (private/renet/pkg/egress/policy.go:28-30); a rehearsal fork is sealed (F8).
- A fork and its parent are on separate loopback ranges, and a comment says cross-repo connects are blocked (private/renet/pkg/compose/exec.go:402-404, not verified).
- The templates ship these engines: postgresql, mysql, mariadb, percona, mssql, cassandra, couchdb, crate, influxdb, neo4j, arangodb, rethinkdb, solr, elasticsearch; platforms gitlab, nextcloud-aio, wordpress (packages/json/templates; I listed three of the nine category folders). There is no MongoDB template in any folder. No template sets replication options (no `wal_level`, binlog or replica-set setting found).

### 4.2 Strategies

#### S-A. Rebuild step inside the recipe, under a longer measured stop (candidate f; recommended first for group A)

The recipe gains a step kind "rebuild": a command sequence run on production while it is stopped, for example stop the old engine, run `pg_upgrade`, start the new image, run the post-upgrade commands. Multi-hop upgrades (an engine that must pass through each major version) are a chain of such stages in one recipe. Dump-and-restore and application export/import (candidate e) are variants of the same step kind.

- **Data loss:** none. Production accepts no writes from the stop until health passes; any failure restores P.
- **Pause drivers:** data size and the tool's mode (a hard-link or in-place mode takes minutes, a copy or dump and restore takes time proportional to data); index rebuilds; the post-upgrade statistics run. The dress rehearsal measures it on the same machine with the same data, though beside a running production, so the figure is an upper estimate.
- **Fits:** PostgreSQL major versions, MySQL/MariaDB majors, MongoDB feature-compatibility steps, Elasticsearch upgrades that need no reindex, any tool that is non-idempotent or clock-dependent (it runs once; the check is state probes, not byte equality).
- **Variant, application export/import:** fits skipped majors, engine changes and vendors whose only supported path is backup and restore. Its weakness is coverage: an application export often leaves out sessions, tokens, queues or some file stores. So data loss is "possible by omission", and the result must show row and object counts on both sides. Always a person.
- **To add:** the rebuild step kind and its journal; signed catalogue playbooks per engine and version pair, each with state probes, write scope and a disk formula; a preflight that expands the repository image first (a rebuild can need twice the data size inside the image, and P pins the old blocks on the datastore).
- **Autonomous under F9:** only a Rediacc-signed playbook, inside the admin's maximum pause and time window. A stop longer than the admin's maximum always needs a person, who approves the measured window.
- **Security:** same as the F3 recipe. A rebuild tool rewrites the whole data directory, so its write scope is wide and the production check (1.10.5) says little; the playbook's signature and the state probes carry the weight.
- **Cost:** CPU and IO for the rebuild twice (rehearsal and production); disk as above. No executor time.

#### S-B. Online preparation on running production, then a short-stop recipe (new; expand, then switch)

Many long migrations are long only because of work the vendor designed to run while the application serves: reindexing old Elasticsearch indices in the old version before the upgrade, GitLab's batched background migrations finishing before the next version, building an index concurrently, a batched backfill. The change splits into an online preparation phase and a normal F3 recipe.

- **Data loss:** none on the normal path. But the preparation writes to production outside a stop, so P cannot undo it without losing user writes. The preparation must therefore be additive and reversible by the tool itself.
- **Pause drivers:** only the final recipe; the hours happen online.
- **Fits:** Elasticsearch and Solr reindex, GitLab, large table or index builds, any vendor with a documented "finish these before upgrading" step.
- **To add:** a "prepare" phase in the change case with its own completion probe (for example "no pending background migrations"); catalogue entries; load limits so the preparation does not starve production.
- **Autonomous under F9:** no by default. It changes production data while running, which is outside "image tag change under a stop". A signed playbook plus an explicit admin setting could allow it later.
- **Security:** the preparation command runs on production with secrets and open egress; signed playbooks or a person only.
- **Cost:** hours of CPU and IO on the live machine, and often a temporary doubling of index or table size.

#### S-C. Read-only stand-in during a long stop (candidate d; a modifier for S-A and S-D)

While production is stopped for the rebuild, a read-only fork of P serves reads on production's routes. Writes are refused at the proxy with a maintenance message.

- **Data loss:** none, on one condition. A read-only fork does not refuse writes; it accepts them into RAM and drops them (readonly.go:20-22). So the proxy must refuse every non-read request, or users will believe a lost write succeeded. Reads that write as a side effect (sessions, counters) are harmless to lose.
- **Pause drivers:** the write pause is the whole rebuild; the read pause is two route switches.
- **Fits:** read-heavy applications: content sites, wikis, documentation, dashboards, catalogues. Poor fit for anything where reading requires a write the user cares about.
- **To add:** a proxy rule that passes only read methods and answers others with the maintenance page; a way for the stand-in to run with production's secrets and domain routes (F8 gives forks none, so this needs the owner's "copy" policy or a dedicated stand-in role); memory preflight, since the stand-in runs beside the rebuild.
- **Autonomous under F9:** no. It needs the secrets copy and is a visible service mode; a person enables it per repository, after which it may accompany any approved long stop.
- **Security:** a second running copy of production data with production secrets and a public route. It must be egress-sealed, scheduler-parked, and deleted at the end.
- **Cost:** one more application copy in memory for the length of the stop.

#### S-D. Stop writes, do the work on a fresh fork, promote (candidate b; recommended first for group B)

Production stops (or serves through S-C). A fresh fork is taken at that moment. A person, or the AI with a person watching, does the unrecordable work on the fork. Health passes, the fork is promoted, production reopens.

- **Data loss:** none. Nothing is written to production after the fork point.
- **Pause drivers:** the time to do the work, which for interactive work is human speed. A rehearsal on a throwaway fork first tells how long, and usually turns part of the work into a script.
- **Advantage over S-A:** the unreplayable tool never touches the production image. Giving up is instant: delete the fork and start production again, with no restore.
- **Fits:** vendor installers, interactive repairs, tools that cannot be trusted to fail cleanly.
- **To add:** a "work session" mode of the rehearsal verb that holds the stop open with a deadline and an explicit decision at the end (promote or abandon); promote already exists; the pre-promote backup already exists (packages/cli/src/commands/repo-promote.ts:135).
- **Autonomous under F9:** no.
- **Security:** if the work needs an outside service, the fork needs egress to admin-signed hosts while holding real data. That is a deliberate exception to the F8 seal and must be per run, per host and logged.
- **Cost:** machine only; the fork costs what the work rewrites.

#### S-E. Promote with a proven lossless window (candidate a)

The change was already made on a fork taken earlier. If production has written nothing since that fork point, promoting the fork loses nothing.

- **Data loss:** none when the proof holds; otherwise this becomes the existing lossy promote with the gap shown, a person's decision (as F13).
- **How to prove it:** stop production briefly and compare with the fork point. A file diff alone is not enough for a database, which rewrites files with no logical change; the F14 churn profile removes log and cache noise, and an engine write counter (rows inserted, updated, deleted since the fork point) settles the rest. The proof is cheap, a few seconds of stop.
- **Pause drivers:** the check plus the image swap and start.
- **Fits:** static sites, file-only applications, internal tools idle at night, anything with a real quiet period. Rarely true for a busy application.
- **To add:** engine write-counter probes in the catalogue; the comparison in the apply verb.
- **Autonomous under F9:** no; promote is a person's exit under F3. With the proof attached the approval is quick.
- **Security:** promoting a fork puts everything the AI did there into production, reviewed only through the diff. The per-class diff summary (1.10.7) is the review material.
- **Cost:** negligible.

#### S-F. Replication catch-up, then a seconds-long switch (candidate c)

The upgraded fork follows production through the engine's own replication, and the switch happens when the lag is zero.

- **Data loss:** none for what the engine replicates. Each engine leaves gaps: PostgreSQL logical replication does not carry schema changes or sequence values, and needs a key on every table; files outside the database (uploads) are not covered at all and need a separate file catch-up for non-database data paths.
- **Pause drivers:** final lag, sequence sync, image swap and start. Seconds to a minute.
- **Fits:** PostgreSQL and MySQL/MariaDB with data too large for any acceptable stop. Not needed for MongoDB or Elasticsearch in the common case (S-A or S-B serve them).
- **What it needs, and why it is expensive here:**
  - production must first be reconfigured for replication (for PostgreSQL a setting that needs a restart), which is itself a recipe apply;
  - the replication position must line up exactly with the fork point, which needs a short stop to create the slot and commit;
  - a network path from the fork to production's database port, and production's replication credentials inside the fork. Both cut through the fork isolation F8 just established;
  - production keeps write-ahead log for as long as the fork lags, inside a fixed-size image; a stalled fork can fill production's disk;
  - a playbook per engine and version pair, tested on every release.
- **Autonomous under F9:** no.
- **Security:** the weakest of the set, for the two isolation exceptions above.
- **Cost:** two full engines running for hours or days; the largest build cost of all strategies.

#### S-G. Route switch plus write replay (candidate g) — not recommended

A general replay of HTTP writes is not possible, and the applications with a true idempotent write log are ingestion services whose senders already retry (metrics agents, log shippers, mail servers, webhook senders with redelivery). For those, a plain stop with a "retry later" answer loses nothing. The useful product feature is a per-repository setting "senders retry; a long stop is acceptable", which raises the admin's maximum pause for that repository and makes S-A sufficient.

#### S-H. Refuse, with a prepared runbook and guarded tools (candidate h; always the last rung)

When nothing above qualifies, the system declines and hands a person a runbook built from the rehearsal: what was tried, the measured times, the disk need, the destinations the step tried to reach, the reason each strategy was ruled out. The person runs the steps; renet still supplies the guard rails as single verbs: commit P, maintenance answer, health, compare, restore.

- **Data loss:** the person's choice, with the same lossless path available.
- **To add:** runbook generation in the signed result; the guard-rail verbs usable outside an automated apply.
- **Autonomous:** no. **Cost:** none beyond the rehearsal.

#### Supporting piece: a data-less fetch stage

For "needs egress during migration". The download runs in a scratch container with no production data mounted, with egress to admin-signed hosts. The artefacts are hashed, recorded in the recipe, and carried into the sealed fork and later to production. The F8 seal stays intact and the step becomes replayable. It covers package downloads and vendor bundles. It does not cover a step that must talk to an outside service with production data or identity (a licence activation, an online registration); that goes to S-D or S-H.

### 4.3 Summary table

| Strategy | Lossless | Write pause | Read pause | Person needed | Build size |
|---|---|---|---|---|---|
| S-A rebuild step in recipe | yes | measured rebuild | same | only beyond admin limits or without a signed playbook | medium |
| S-B online preparation + recipe | yes | short | short | yes (for the preparation) | medium |
| S-C read-only stand-in (with A or D) | yes, if writes are refused at the proxy | measured rebuild | seconds | yes, to enable per repo | medium |
| S-D stop, work on fork, promote | yes | length of the work | same, or seconds with S-C | yes | small |
| S-E promote with proven quiet window | yes when proven | seconds | seconds | yes | small |
| S-F replication catch-up | yes for replicated data | seconds | seconds | yes | large, per engine |
| S-G write replay | n/a | n/a | n/a | n/a | not recommended |
| S-H runbook | person's choice | person's choice | person's choice | yes | small |

### 4.4 Recommended ladder and how the system picks

Inputs, all available on the machine after a rehearsal: engines detected per data path (foundation wave, F15); the version jump read from image tags; data size per data path; measured rebuild time; free space in the image and on the datastore; whether a signed playbook exists for the engine pair; destinations refused during the rehearsal; the admin's maximum pause and window; per-repository flags ("read-only stand-in allowed", "senders retry").

1. **Try to make it a recipe.** A silent-install flag, a signed playbook, or the fetch stage often turns group B into group A or into a plain F3 recipe.
2. **Playbook has an online preparation phase** -> S-B, then the F3 recipe.
3. **Recordable and the measured stop fits the admin's maximum** -> S-A, autonomous if the playbook is signed, else a person approves.
4. **Recordable but the stop is too long** -> S-A in a window a person approves; add S-C if the repository allows a stand-in.
5. **Not replayable** -> S-E if the quiet-window proof holds, else S-D (with S-C where allowed).
6. **Database too large for any acceptable stop, engine supported** -> S-F, once it exists.
7. **Otherwise** -> S-H.

Suggested build order: S-A, the fetch stage, S-D, S-E and S-H with the main program (they reuse the F3 machinery); S-B and S-C in a second wave; S-F per engine later, only on customer demand; S-G not built, replaced by the "senders retry" setting.

### 4.5 Questions for the operator (recommended first)

**Q-norecipe-1. Which strategies does the program build for changes that are not a plain recipe?**
1. The ladder: rebuild step in the recipe (S-A) with the fetch stage, stop-work-promote (S-D), proven-quiet promote (S-E) and the runbook (S-H) now; online preparation (S-B) and read-only stand-in (S-C) in a second wave; replication (S-F) later on demand (recommended).
2. Only S-A and S-H now; everything else later.
3. Everything including replication in the first program.
4. Keep the earlier three: promote, freeze-redo-promote, refuse.

**Q-norecipe-2. May a rebuild step from a Rediacc-signed playbook run without a person?**
1. Yes, when the measured stop is inside the admin's maximum pause and window; anything longer needs a person to approve the window (recommended; consistent with F9).
2. Never; every rebuild needs a person.
3. Yes, and the AI may also pick a window on its own.

**Q-norecipe-3. Read-only stand-in during a long stop?**
1. Offered per repository, enabled by the owner, with writes refused at the proxy; second wave (recommended).
2. Not built; a long stop shows the maintenance page.
3. On by default for every long stop.

**Q-norecipe-4. A migration step that needs an outside service?**
1. Fetch stage with no production data for downloads; anything that needs production data or identity outside goes to a person (recommended).
2. Allow admin-signed hosts on the rehearsal fork for such steps.
3. Always a person.

**Q-norecipe-5. Replication catch-up (S-F)?**
1. Not in this program; record it as a later option per engine (recommended, because it needs a path and credentials from the fork into production).
2. PostgreSQL only, in the second wave.
3. Not at all.

### 4.6 What the code and this consultation cannot settle

1. Real rebuild times and disk peaks for each engine on a customer-sized repository; the ladder's thresholds depend on them.
2. Whether a read-only fork can be given production's routes and secrets cleanly through the existing route switch, and how each template behaves with a RAM overlay under real read traffic.
3. Whether reliable write counters exist for every shipped engine for the quiet-window proof.
4. How many of the shipped templates have a vendor-documented online preparation step.
5. Whether customers on small machines have the memory for a rehearsal or stand-in beside production during a rebuild.

---

## 5. Follow-up: tools that reach the internet by themselves during an upgrade

Tool switches and vendor host names in this section (offline flags, update servers) are from general knowledge and must be checked per tool version before they enter a signed catalogue.

### 5.1 Principle

**Data or internet, never both.** The fork that holds production data gets no route to the internet. The component that talks to the internet (a fetcher or cache on the machine) holds no production data. Everything below follows from that, and it keeps ruling F8 intact.

### 5.2 What exists today for seeing attempted destinations (verified)

| Source | Exists | What it gives | Limits |
|---|---|---|---|
| **Egress denied set** (nftables) | Yes | Per repository: address, protocol, port of every refused attempt (private/renet/pkg/egress/rules.go:148-150); read by `Denials` and `Tracker` (apply.go:354, 442-463) | Addresses, not names. No process, no byte count, no link to a recipe step. Entries expire after 1 h and the set holds 4096 (rules.go:16-23); beyond that an attempt is refused but not recorded. Exists only while a policy is restricting, so never for a grand repository (the chain is removed in `open`, policy.go:22). |
| **Flow capture** (eBPF, pkg/netaudit, pkg/ebpf/netaudit.c) | Yes | Flow records with process and DNS name at the Standard level (netaudit/level.go:24-31); a `Denied` flag on refused attempts (netaudit/record.go:75-78) | Tied to a forensics plan entitlement; a repo without it records nothing (netaudit/entitlement.go:25-26, 56). `rdc repo flows` reads from the account store, not from the machine (packages/cli/src/commands/repo-flows.ts, `ForensicsClient`), so it is not a machine-local, air-gapped source as built. |
| **DNS** | Partly | Names are learned from DNS **responses** the BPF program copies (netaudit/dns.go:24-31) | A query that gets no answer is not seen. No query log. |

Two findings about DNS under `none`:

1. In `none` the non-loopback resolvers are not allowed (apply.go:167-173). A tool then fails at the name lookup. The denied set shows only "resolver address, port 53". **The rehearsal learns that something was wanted, not what.**
2. A resolver on loopback stays reachable in every mode through the loopback rule (rules.go:123-124; comment at apply.go:243-244). On a host with a local stub resolver, a sealed fork can still resolve names. That is an open DNS tunnelling path, and it makes sealed forks behave differently from host to host. Not tested live.

Also verified: zot is used for clusters only (private/renet/pkg/kube/registry/zot.go). Repository daemons already copy the host's registry mirrors (private/renet/pkg/daemon/systemd.go:684, registry_settings.go:27), and loopback is always allowed, so a pull-through image mirror on the machine would work for docker repos, sealed forks included, with little new plumbing. renet has no HTTP proxy support anywhere (no `HTTP_PROXY` handling found).

### 5.3 What to add for detection

A **rehearsal resolver**: a small resolver renet runs on loopback for rehearsal forks, the only one they can reach.
- It logs every name asked, with a time stamp, so each name is attributed to a recipe step.
- It never forwards a name that is not allowed, which closes the tunnelling path.
- For a refused name it answers with a sink address owned by renet. A listener there records the port and, for TLS, the server name, then closes. The tool fails as before, but the result now says "step 3 tried packages.example.com:443".

The denied set stays as the second witness for attempts made by address with no lookup. Neither source needs the forensics entitlement, the account server or the network.

Limit: a tool usually stops at its first failed fetch, so one sealed pass reveals one destination per failure. The catalogue (5.5) supplies the rest up front; the resolver finds what the catalogue missed.

### 5.4 Destination classes

| Class | Examples | Kind of call | On the rehearsal fork | On production during apply |
|---|---|---|---|---|
| 1. Image registries | Docker Hub, ghcr, quay | Download | Through the pull before sealing, or a machine mirror | Pre-pulled by digest |
| 2. Package registries and mirrors | apt, apk, PyPI, npm, Packagist, RubyGems, vendor package hosts, application stores, plugin directories, Git hosts used as package sources | Download | Through the machine fetch cache only | Same objects from the cache |
| 3. Vendor update and version checks | "is a newer version available" | Read, but reveals version and instance identity | Refused; the tool is expected to carry on | As today |
| 4. Licence and activation | Seat activation, licence validation | **Side effect** | Never. A fork could consume a seat or register a second instance | Expected; listed for the approver |
| 5. ACME | Certificate issue or renewal from inside the app | **Side effect**, rate limited | Never; the fork has no public route to pass a challenge | Expected |
| 6. Telemetry | Usage reporting | Upload | Refused silently; not a finding | As today |
| 7. Customer's own outside services | SMTP, payment, object storage, external database, directory or sign-on, external cache | **Side effect with real identity** | Never, unless the owner set a test value for that key (F8) and an admin signed the host | Expected |
| 8. Outbound webhooks and notifications | Chat, paging, partner callbacks | **Side effect on real people** | Never | Will fire for real; listed for the approver |
| 9. Remote configuration and feature flags | Flag services, remote config at start | Read, but changes behaviour | Refused by default; the result warns that the rehearsal ran with different settings than production will | As today |
| 10. Unknown | Anything unclassified | Unknown | Refused; needs a person to classify | Stops an autonomous apply |

One case deserves its own warning. If a migration changes an **external database** or other outside state (class 7), the fork cannot rehearse it, and the rollback commit P cannot undo it. Such a change is outside the lossless guarantee whatever strategy is used. The system should detect it (a refused class 7 destination during a command step) and hand it to a person.

For every refused attempt the result records whether the tool **carried on and health passed** (tolerated) or **the step failed**. Only the first kind counts as a valid rehearsal.

### 5.5 Options

| Option | What it is | Strength | Weakness | Verdict |
|---|---|---|---|---|
| **O1. Learning pass** | A rehearsal that records attempted destinations and proposes an allow-list | Finds what nobody listed | With real egress it lets a fork holding real data talk to anything. Without real egress it sees one destination per failure | Use only in the sealed form (5.3). The proposal goes to a person, as F14 does for churn patterns |
| **O2. Rediacc-signed catalogue** per template and tool | Hosts by class, which are needed, and the tool's offline switches | Works offline; nothing for the customer to configure; reviewed once for everyone | Ongoing upkeep for about 30 templates; customers' own apps are not covered | Build. This is the base layer |
| **O3. Org-admin-signed allow-list** | The admin adds hosts: internal mirrors, test endpoints | Covers customer-specific needs; uses the F6 signing path | An admin can sign a host that accepts uploads | Build, limited to the cache's upstream list and to class 7 test endpoints |
| **O4. Fetch cache on the machine** | The fork reaches only a cache on loopback; the cache reaches only class 2 hosts from O2 and O3 | Implements "data or internet, never both". Allows by name, which fixes the shared-address weakness of the current `hosts` mode. Records every object and its hash. Air-gapped sites pre-seed it | TLS: see below. Tools that ignore proxy settings still fail | Build in two steps (below) |
| **O5. Fetch stage plus offline mode** | Pre-download with no data mounted (section 4), then run the tool with its offline switch | Strongest and fully repeatable | Only where the tool has an offline mode and the catalogue knows it | Prefer wherever the catalogue says it works |
| **O6. Proxy that allows only GET to registries** | Method filtering | Would stop uploads to allowed hosts | Not possible for HTTPS without the proxy decrypting traffic with its own certificate authority inside the fork's containers. That is invasive and breaks tools that pin certificates | Do not build as stated. Use an upload byte budget per connection instead |
| **O7. Read-only versus side-effecting** | The class decides | Simple rule people understand | Needs the classes maintained | Adopt as policy: classes 4, 5, 7, 8 never from a fork |

On the cache and TLS, two realistic steps:
- **Step 1, name-based pass-through.** renet injects proxy settings into the rehearsal containers. The proxy allows a connection by host name against the signed lists, logs host and bytes each way, and enforces a small upload budget. No caching and no object hashes yet. Image pulls use a pull-through mirror (zot or similar) through the mirror setting that already exists.
- **Step 2, protocol-aware caches** for the registries that matter most (apt, npm, PyPI, Packagist). These record each object with its hash, so production can use the very same bytes, and they can be pre-seeded.

### 5.6 Production apply

Production has open egress and real secrets, so calls are expected. Three additions:

1. **Before approval, the result lists what will happen for real** on production that was refused on the fork: licence calls, mail, webhooks, external services, by class and host.
2. **During the command phase of an autonomous apply, enforce, do not just observe.** Production runs under a temporary policy that allows its normal destinations (a baseline measured beforehand in observe-only mode) plus the destinations the rehearsal attempted and the lists allow. A destination outside that set is refused, the step fails, P is restored. This is the network control that was missing against a recipe that behaves well on the fork and differently on production (section 1.8, item 2). It needs two changes: today a grand repository can never be restricted (policy.go:253-258), and an observe-only mode does not exist.
3. **For a person-approved apply, observe and flag** rather than enforce, unless the admin chose otherwise.

Autonomous apply (F9) should additionally require: no class 4, 5, 7, 8 or 10 destination attempted during a command step in the rehearsal, unless the admin has signed that host as expected. Otherwise a person approves, seeing the list from point 1.

Addresses are a weak key because large hosts rotate them. The enforcement set should be built from names, using the DNS answer parser that already exists, for the length of the apply window.

### 5.7 Air-gapped and on-premises

- No internet exists for production either, so a tool that needs it is already broken or already pointed at an internal mirror. The catalogue's offline switches matter most here.
- Internal mirrors enter through the admin-signed list (O3) as cache upstreams or direct class 2 hosts.
- The cache is pre-seeded from the offline bundle or from the on-premises account server, the same channel ruling F2 uses for detection data.
- The catalogue ships inside the renet release. The rehearsal resolver, the denied set and the production baseline need no network.
- Classes 4, 5 and 7 point at internal services there; the same class rules apply.

### 5.8 Security

| Threat | Control |
|---|---|
| **Exfiltration through an allowed host.** Many "download" hosts accept uploads (a package publish, a push to a Git host, an image push) | The fork never reaches them; only the cache does, and the cache holds no data. In step 1 of the cache, an upload byte budget per connection and per rehearsal. Forks hold no real secrets (F8), but they do hold real data, so the budget matters. |
| **Data hidden in requested names or URLs** | Low value against reputable registries, since the attacker cannot read their logs. Higher for hosts where anyone can own a path (Git hosts): keep those in the fetch stage, where no data is mounted. Rate and count limits on distinct requests. |
| **DNS tunnelling** | The rehearsal resolver never forwards a name that is not allowed. Fix the loopback stub resolver path (5.2). |
| **Compromised package through an allowed registry** | Lock files travel as carried files; every fetched object is recorded by hash in the rehearsal; production uses the same bytes from the cache, so nothing can be swapped between rehearsal and apply. The F4 malware and package check runs on the cached objects and on the list of packages that are new compared with the base commit, before production may use them. Optional admin setting: refuse package versions published less than N days ago, with an override for urgent security fixes. |
| **Installs at container start on production that bypass the cache** | They fetch bytes the rehearsal never saw. For an autonomous apply, production's fetches during the window go through the same cache; otherwise the apply needs a person. |
| **Allow-list growth by the AI** | A proposed destination is a recipe change that needs a person. Lists are signed by the Rediacc release or the org admin, never by the AI. |
| **Side effects from a fork** | Classes 4, 5, 7, 8 are refused by class, not by trust in the tool. |

### 5.9 Cost

- **Machine:** the resolver and pass-through proxy are one small process, running only during rehearsals. An image mirror costs disk for the layers it holds and saves repeated pulls. Protocol-aware caches cost disk for the fetched objects, typically tens to hundreds of megabytes per application, cleaned up with the rehearsal's retention.
- **No executor time.**
- **Build:** step 1 (resolver, pass-through proxy, class rules, result reporting) is modest. Step 2 caches are a separate piece of work per protocol. Production enforcement needs the egress changes in 5.6.
- **Ongoing:** the catalogue. Keeping host lists and offline switches right for about 30 templates is the real recurring cost and belongs with the template freshness work.

### 5.10 Questions for the operator (recommended first)

**Q-net-1. A tool on the rehearsal fork needs the internet. What is the rule?**
1. The fork stays sealed. Attempts are recorded by name. Downloads go through a fetch cache on the machine, limited to a Rediacc-signed catalogue plus org-admin hosts. Licence, ACME, customer services and webhooks are never reachable from a fork (recommended).
2. Allow listed hosts directly on the fork.
3. Run a learning pass with open egress, then lock down to what it used.
4. Strictly nothing; any need goes to a person.

**Q-net-2. Who may add a destination?**
1. The signed catalogue and the org admin; an AI or learning-pass proposal needs a person (recommended).
2. The org admin only.
3. The AI, shown in the result.

**Q-net-3. During an autonomous production apply, a tool calls a destination that neither the rehearsal nor production's normal traffic ever showed.**
1. Refuse the call, fail the step, restore P (recommended).
2. Let it through and flag it.
3. No check.

**Q-net-4. The rehearsal shows the migration will call a licence server, send mail or fire webhooks on production.**
1. List them before approval; the AI may apply alone only if there are none, or the admin signed those hosts as expected (recommended).
2. Always a person.
3. Always allowed.

**Q-net-5. Packages fetched during a rehearsal.**
1. Record by hash, run the F4 check on them, and make production use the same bytes; an optional minimum package age set by the admin (recommended).
2. Check only; production fetches again.
3. No extra handling.

**Q-net-6. Build depth for the cache.**
1. Name-based pass-through proxy and image mirror first; protocol-aware caches later, starting with the registries the templates use most (recommended).
2. Protocol-aware caches from the start.
3. No proxy; fetch stage and offline switches only.

### 5.11 What the code cannot settle

1. Whether hosts in the field use a loopback stub resolver, and so whether sealed forks can resolve names today.
2. How many shipped templates fetch at start or during their upgrade tool, and which have a working offline switch. A sealed test run over the templates would answer it.
3. Whether common tools inside the shipped images honour injected proxy settings.
4. How stable production's normal destination set is; if it varies a lot, enforcement during apply will fail too often.
5. Whether zot's pull-through mode serves the repository daemons through the existing mirror setting without further change.

---

## 6. Follow-up: plain explanations and a realism check (F17-pending, after F19 and F20)

### 6.1 Plain explanations for the animated popup

Words used: **production** is the live app visitors use. A **copy** is an instant duplicate of the whole app with its data. The **safety copy** is a frozen copy taken just before a change, used to undo it. A **closure** is a period when visitors see a "back soon" page.

#### S-A. Rebuild during a planned closure

Story: **shop**, an online store, moves from PostgreSQL 15 to 17. The database must be rebuilt in the new format.

1. **Practice run.** The system makes a copy of shop and rebuilds the database there. It measures the time: 12 minutes. Visitors notice nothing.
2. **Closing.** At the chosen hour, visitors see "back soon". Production stops cleanly. The system takes a safety copy.
3. **Rebuilding.** The database's own upgrade tool rebuilds the data on production. A timer counts against the measured time plus a margin.
4. **Checking.** The new version starts. The system tests it privately, while visitors still see "back soon".
5. **Reopening.** The checks pass and the shop opens. The safety copy is kept for some days.

- **What can go wrong:** the rebuild fails, runs past the time limit, or the checks fail. The system puts the safety copy back and reopens. Nothing is lost, because no orders were accepted during the closure. The closure just lasted longer for no result.
- **Advantages:** no data is ever lost; the closure length is known before it starts; the database's own tool does all the work.
- **Disadvantages:** the shop is closed for the whole rebuild; a big database means a long closure; it needs spare disk space.
- **When the system picks it:** the upgrade has a known tool and the measured closure fits the limit the admin set. Longer closures need a person to approve the time slot.

#### S-D. Close, do the work on a copy, then swap

Story: **clinic**, a booking system. The vendor's installer asks questions on screen and cannot be run automatically.

1. **Practice run.** A person tries the installer on a throwaway copy first. They learn the answers and how long it takes: 25 minutes.
2. **Closing.** Visitors see "back soon". Production stops and stays untouched from this moment.
3. **Working on a copy.** The system makes a fresh copy. The person runs the installer there. Production sits safely beside it, switched off.
4. **Checking.** The copy is tested privately.
5. **Swapping.** The checks pass, so the copy becomes production. Visitors return. The old production is kept as the safety copy.

- **What can go wrong:** the installer fails or the checks fail. The copy is thrown away and the old production starts again within moments. Nothing is lost. If the work takes longer than planned, the closure is longer.
- **Advantages:** no data is lost; the risky tool never touches production; giving up is instant.
- **Disadvantages:** the closure lasts as long as a person needs; a person must be present; it cannot run unattended.
- **When the system picks it:** the change cannot be run automatically, such as a hands-on installer or a repair done by hand.

#### S-E. Swap in the finished copy, only if nothing changed meanwhile

Story: **brochure**, a company website made of pages and pictures. There is no database. A redesign was already finished on a copy made yesterday.

1. **The copy is ready.** The work was done on a copy made yesterday. Production kept serving visitors as usual.
2. **Short stop and compare.** Production stops for a few seconds. The system compares it with yesterday's starting point, file by file.
3. **Nothing changed.** Production has no new or changed files since yesterday. So the copy is missing nothing.
4. **Swapping.** The copy becomes production. Visitors return after under a minute. The old production is kept as the safety copy.

- **What can go wrong:** the comparison finds changes on production. Then the swap is not offered as safe. The person sees exactly which files would be lost and chooses another way.
- **Advantages:** a very short closure; no work is repeated.
- **Disadvantages:** it only works when production truly stood still; that is rare for busy apps; it is not offered for apps with a database.
- **When the system picks it:** the work is already done on a copy, the app keeps no database, and the comparison shows no change at all.

#### S-H. Hand over to a person with a prepared checklist

Story: **ledger**, an accounting app. Its upgrade must contact the vendor's licence server, which a practice copy is not allowed to reach.

1. **Practice run stops.** The system tries the upgrade on a copy. One step cannot be tested safely. The system stops there.
2. **Checklist written.** The system writes down what it tried, what worked, how long each part took, and why it stopped.
3. **A person takes over.** The person follows the checklist at a time they choose.
4. **Safety tools stay available.** One button each: close, take a safety copy, test, put the safety copy back.

- **What can go wrong:** whatever the person's steps cause. If they took the safety copy first, they can undo everything done during the closure.
- **Advantages:** a person judges what the system cannot; nothing risky runs unattended.
- **Disadvantages:** it is slow and depends on the person's skill and time.
- **When the system picks it:** no other way qualifies. It is always the last step of the ladder.

#### S-B. Prepare while open, then a short closure

Story: **code**, a GitLab server. The new version needs hours of data conversion. The vendor built that conversion to run while people keep working.

1. **Preparing while open.** The app's own background job converts old data. People keep working. This can take hours.
2. **Waiting for "done".** The system asks the app: is the conversion finished? It waits until the answer is yes.
3. **Short closure.** Visitors see "back soon" for a few minutes. The system takes a safety copy and switches to the new version.
4. **Checking and reopening.** The system tests privately, then reopens.

- **What can go wrong:** the preparation slows the app while it runs. If it fails halfway, production holds half-converted data. The safety copy cannot undo that without losing the hours of work people did meanwhile. Only the app's own tool can undo it.
- **Advantages:** hours of conversion cause no closure; the final closure is short.
- **Disadvantages:** it changes live data while people use it; only the first part lacks a clean undo; it exists only for apps whose vendor designed it.
- **When the system picks it:** only when the vendor documents such a step and a tested, signed procedure exists for that exact app and version.

#### S-F. A live copy that follows production, then a quick switch

Story: **bigshop**, a store with a 400 GB PostgreSQL database. A rebuild would mean six hours of closure.

1. **Upgrade a copy.** The system makes a copy and rebuilds its database to the new version. Production keeps selling.
2. **Following.** The database on production sends every new order to the copy, live. The copy slowly catches up.
3. **Caught up.** The copy is seconds behind production.
4. **Quick switch.** Visitors see "back soon" for under a minute. The last changes arrive. The copy becomes production.

- **What can go wrong:** some things do not travel over the live link, such as uploaded files and some counters. If one is missed, the new production lacks data, and nobody may notice at once. If the copy falls behind, production's disk fills up.
- **Advantages:** almost no closure, even for a very large database.
- **Disadvantages:** it is complicated; it works differently for every database product; the copy needs a link into production and production's passwords.
- **When the system picks it:** not offered in this program (see 6.2).

### 6.2 Realism check

#### Does anything merge or copy database files one by one?

Three different operations exist. Only the third matches the operator's worry.

1. **Whole-app copy** (copy, safety copy, put back, swap). The entire encrypted image is duplicated or exchanged as one unit. The database finds every file exactly as it left it. Nothing is merged. For the safety copy, production is stopped cleanly first.
2. **Config file apply** (the F3 recipe). Only small text files outside data folders are written. Data folders are never written by file; they change only when the app or its tool runs (section 1.5).
3. **File-level merge** (`repo merge --resolve`). This copies individual files from one side into the other, **including database files, with no check today**. The guard in merge_plan.go (`PlanMerge`, `IsDatabasePath`) has no caller (finding 3 in section 0), and its test misses renamed data folders (finding 4). The strategy catalogue lists a "no database volumes" precondition for the merge-based strategy S3b (packages/shared/src/advisory/strategies.ts:108-120), but that is data in a table; nothing in renet enforces it.

**No strategy in this program uses operation 3.** F3 rejected image-level merge on production. So the operator's fear is correct about the merge command and does not apply to S-A, S-D, S-E or S-H.

Two honest exceptions in what I proposed earlier:
- **S-F** needs uploaded files carried from production to the copy by file, because the database link does not carry them. For arbitrary apps, "not a database" is exactly where the classification can be wrong: a search index, an embedded SQLite file or a Git repository in an uploads folder breaks the same way a database does. This is a real instance of the operator's concern.
- **F15's foundation wave** wires the guard. I recommend it be a hard refusal with no override for anything detected as a database or unknown binary store, and that detection use the container-side folder and file headers, not folder names.

A smaller point: copies made while production runs (the practice copies) are like a power cut for the database inside the copy. The engine recovers on start. This affects only the quality of a practice run, never production.

#### Which strategies work only through the engine's or app's own tools?

| Strategy | How data changes | File-level copy of data? |
|---|---|---|
| F3 recipe | App start and recorded commands | No |
| S-A rebuild | The engine's own upgrade tool, on stopped production | No |
| S-D close, work on copy, swap | The vendor's tool on a copy; then a whole-app swap | No |
| S-E swap if nothing changed | Whole-app swap | No |
| S-H checklist | Whatever the person runs | No, unless the person uses the merge command |
| S-B prepare while open | The app's own background job | No |
| S-F live copy | The engine's own replication for the database | **Yes, for files outside the database** |
| S-G write replay | Re-sending requests to the app | No, but there is no general way to do it |

#### Are S-B, S-F and S-G realistic for customers running arbitrary apps?

- **S-B: not a general strategy.** Its risk is not file merging. Its risk is changing live data with no clean undo, and it exists only where a vendor designed it. Realistic form: the system **checks** the vendor's precondition ("background conversion finished?") and tells the person to run or wait for it. Running the preparation itself should come later, per app, with a signed and tested procedure. Residual risk in the reduced form: almost none, since the system only reads a status.
- **S-F: drop.** It breaks the sealed-copy rule (F8) by needing a link and passwords into production. It differs per engine and version. It silently misses what the link does not carry. It can fill production's disk. A customer who truly needs this runs the database vendor's own replication between two repositories as part of their application design; Rediacc should not automate it.
- **S-G: drop.** No general mechanism exists. The per-repo setting "senders retry, a longer closure is fine" covers the real cases.

#### S-E re-checked: are engine write counters good enough?

No. I proposed them in section 4 and withdraw that.
- Counters are statistics. They can be reset by an admin, and several engines reset them at restart or after a crash.
- They miss some kinds of change, such as sequence values and bulk table clears.
- A wrong "nothing changed" means silent data loss, which is the worst kind of failure.
- The same worry that sank S-C applies: sessions, logins and audit lines written since the copy would vanish in the swap. So the measured "noise" list (F14) must **not** be used here either.

What remains sound: for an app with **no database engine detected**, an exact file comparison is real proof. Allow only a small Rediacc-signed list of pure runtime leftovers (process id files, sockets). Any other difference means "not safe", and the person sees the list. For apps with a database, S-E is not offered; S-D does the same job safely.

### 6.3 Verdict table

| Strategy | Touches database files by file | Uses only engine/app tools | Realistic for arbitrary apps | Verdict |
|---|---|---|---|---|
| S-A rebuild during closure | No | Yes | Yes, with a signed procedure per engine | **Keep** (F19) |
| S-D close, work on copy, swap | No | Yes | Yes | **Keep**; the default for changes that cannot be automated |
| S-H checklist | No | n/a | Yes | **Keep**; always last |
| S-E swap if nothing changed | No | Yes | Only for apps without a database | **Keep, narrowed**: exact file comparison, no counters, no noise list |
| S-B prepare while open | No | Yes | Only per app | **Reduce**: precondition check now; running it later with a signed procedure |
| S-C read-only stand-in | No | n/a | No | Rejected (F20) |
| S-F live copy with catch-up | Yes, for non-database files | Partly | No | **Drop** |
| S-G write replay | No | n/a | No | **Drop**; replace with the "senders retry" setting |

### 6.4 Recommended list

- **Build:** S-A, S-D, S-H, and S-E in its narrowed form.
- **Build as a check only:** S-B's precondition ("is the vendor's preparation finished?").
- **Do not build:** S-C, S-F, S-G.
- **Foundation wave (F15):** make the file-level merge refuse database and unknown binary stores with no override, and enforce the catalogue's "no database volumes" precondition in renet rather than in a table.

Resulting ladder: make it a recipe if possible; else S-A when a signed procedure exists and the time fits; else S-E for apps without a database when nothing changed; else S-D; else S-H.

### 6.5 Question for the operator (recommended first)

**Q-norecipe-final. Which ways does the program build for changes that are not a plain recipe?**
1. Rebuild during closure (S-A), close-work-on-copy-swap (S-D), checklist (S-H), and swap-if-nothing-changed (S-E) only for apps without a database; S-B as a status check only; no live-copy catch-up and no write replay (recommended).
2. As 1, without S-E.
3. As 1, plus S-B run by the system for apps with a signed procedure.
4. Only S-D and S-H.

---

## 7. Follow-up: where the host knowledge lives, and whether to encrypt it (F24-pending)

List sizes and source licences below are from memory unless marked verified. Each must be measured and read before it is relied on, as was done for the detection data in round 2.

### 7.1 Short answer

The operator's instinct is right for two of the three kinds of data and wrong for the third.

- The catalogue and the public reputation data belong on R2 (data.rediacc.com), **signed, not encrypted**, deduplicated by content hash. They are small, far smaller than "long" suggests.
- What a customer's rehearsals reached is private and tiny. It should **stay on the customer's machine** and travel with the rehearsal result. It does not belong in a public bucket, encrypted or not.

### 7.2 What data exists

| | Content | Size (estimate) | Sensitivity |
|---|---|---|---|
| **(a) Catalogue** | Per app and tool: hosts, each with a class (section 5.4), whether needed, the tool's offline switch | About 30 templates, a few hundred distinct hosts: tens of KB | Public |
| **(b) Reputation** | Class table for well-known hosts; threat and malware hosts; popularity or age signal; public suffix list | Class table: a few thousand rows, about 100 KB. Threat lists: tens of thousands to about a million names. Whole set under 20 MB | Public, but bound by each source's licence |
| **(c) Observations** | Per org, repo, step: host, port, class, decision, bytes, first and last seen | Hundreds of rows per org | **Private.** Reveals the customer's stack, vendors and internal host names |

Sources for (b), with what I recall of their terms. **All to be verified before use.**

| Source | Gives | Terms as I recall them | Note |
|---|---|---|---|
| Public Suffix List | Registrable-domain grouping | MPL 2.0 | Safe to embed |
| URLhaus, ThreatFox (abuse.ch) | Malware distribution and command hosts | Data published as CC0; abuse.ch has since added an access key and terms for commercial use | Read the current terms; this is the likeliest blocker |
| OSV malicious-packages (OpenSSF) | Malicious **package** names, not hosts | Apache 2.0 repository, OSV format | Belongs to the F4 package check, not the host decision |
| Tranco | Popularity ranking, about 1 million names, roughly 20 MB uncompressed | Free with citation, but built from inputs with their own terms, one of them non-commercial as I recall | Do not redistribute without checking |
| Majestic Million | Popularity | CC BY 3.0 | Simplest licence of the popularity lists |
| Community blocklists (aggregates) | Hundreds of thousands of names | Mixed, per upstream | Redistribution is unclear; avoid as a base |
| Domain age | Registration date | No free bulk source I know of. RDAP is per-domain and rate limited; zone file access forbids redistribution; ready-made feeds are commercial | See 7.6 |

Two honest limits. A threat list catches yesterday's bad hosts, not a domain an attacker registered this morning. And "domain younger than 30 days" has no free, redistributable data behind it. So the budgets from section 5, not the lists, carry most of the weight.

### 7.3 Placement

| Data | Where | Why |
|---|---|---|
| (a) Catalogue | data.rediacc.com under its own prefix, in the pkg/models layout: `objects/<sha256>`, `manifests/<version>.json` and `channels/<channel>.json`, each with a detached Ed25519 signature (verified: private/renet/pkg/models/bundle.go:6-13). Also a snapshot built into each renet release as a floor. The on-premises account server serves the same path. The offline bundle carries a snapshot | Same path F2 chose for detection data; one verification code path; works air-gapped |
| (b) Reputation | Same origin, separate objects, only for sources whose licence allows redistribution. A source that forbids it cannot go in a public bucket; encryption does not change that | Keeps licence problems per source |
| (c) Observations | On the machine, in the repository's root-only state area, and inside the signed rehearsal result that the CLI, web and AI already read from the machine (F1). **No copy on the account server by default** | The machine makes the decision and must work offline. The people entitled to see it already have a channel to the machine. Nothing new to protect on the server |
| Admin's choices | The admin-signed settings (F6): auto-approval on or off, budgets, per-host allow and deny, maximum data age | Already the trust path for limits |

Optional later: a fleet view across machines. Then each machine sends its observations encrypted so that only the org's members can open them, and the account server stores ciphertext it cannot read, like other config. The machine does not hold the org's content key (it is unlocked by a member's passkey: packages/shared/src/config-crypto/hkdf.ts:5-6), so this needs a public encryption key for the org that machines can seal to. I did not verify whether one exists; the constants name a machine-secret slot (config-crypto/constants.ts:15-16), which may be reusable.

**Crowd-sourcing observations into the public catalogue: not automatically.**
- Privacy: a set of hosts identifies a customer's vendors, and internal names appear in it.
- Poisoning: a tenant could "observe" a host on purpose to get it approved for everyone.
- Consent: it would need contract terms and an opt-in.
- Most of the value is available without it: Rediacc runs its own sealed test over the shipped templates and records what they reach. That is Rediacc's data.
- A safe addition: a "suggest for the catalogue" action. A person at the customer chooses to send one public host name; a person at Rediacc reviews it before it is signed.

One privacy detail for the public data: a machine should download the whole small database, not pieces chosen by which apps it runs. Otherwise the request pattern tells the storage provider what the customer runs. Detection data in F2 is fetched per operating system because it is large; this is not.

### 7.4 Deduplication and compute

- **One host table.** Each host appears once, with an id, its registrable domain, its class and flags. Apps and tools refer to ids. A host shared by twenty apps is stored once.
- **Content-addressed objects.** An unchanged object keeps its hash across versions, so it is stored once and never downloaded again. A new version is a new manifest listing hashes; the machine fetches only the objects it lacks. That is the delta update, with no patch format to maintain.
- **Threat names as sorted hash arrays.** Each name is reduced to an 8-byte hash, sorted, and split into 256 objects by first byte. One million names is about 8 MB; a daily change touches a few objects. Lookup is a binary search.
- **Filters only if needed.** A compact filter (xor or fuse type) holds one million names in about 1.1 MB at roughly 0.4 % false positives, or about 2.3 MB at near zero. A false positive only blocks a good host, which is the safe direction. But a filter must be rebuilt and re-downloaded whole on every change, so sorted arrays are the better default at this size.
- **Lookup rule.** Normalise the name (lower case, punycode, no trailing dot). Check the exact name, then each parent up to the registrable domain from the public suffix list.
- **On the machine.** The catalogue and class table sit in memory (a few thousand entries); the arrays are mapped from disk. A decision is a handful of lookups, in microseconds, with no network call.
- **Observations held as distinct rows.** One row per repository, host, port and class, with counters and first and last seen, rather than one row per attempt. This is the operator's "distinct" idea applied where it helps. The per-step detail already lives in the rehearsal result.

### 7.5 Encryption

**Catalogue and reputation: signed, not encrypted.**
- The content is public knowledge. A key shipped to every machine protects nothing.
- What matters is that the data is genuine and current. A signature and a version rule give that.
- Plain objects are cached and deduplicated by the storage layer and are simple to carry into an air-gapped site.

**Observations: private.**
- At rest on the machine: sealed to the machine key, the way schedule jobs seal the repository password (verified: private/renet/pkg/schedule/store.go:62, 156). This protects against a copied disk or backup. It does not protect against root on that machine, who can see the traffic anyway.
- In transit: inside the signed rehearsal result over the existing channel to the machine.
- On the account server: nothing by default. If the fleet view is built, ciphertext only.

| Who | Catalogue and reputation | An org's observations | Admin settings |
|---|---|---|---|
| Anyone on the internet | Read | No | No |
| Rediacc | Write (signing key) | No | No |
| Account server (cloud or on-premises) | Serve | No (ciphertext at most) | Store and serve; cannot forge |
| The org's machine | Read, verify | Read and write | Read, verify |
| Org members with access to the repo | Read | Read, through the rehearsal result | Read |
| Org admin | Read | Read | Write (signs) |
| The AI | Read | Reads the result; cannot edit decisions | Cannot write |

### 7.6 Security

| Threat | Control |
|---|---|
| **Catalogue poisoning at Rediacc** | Catalogue kept as reviewed source; a signing key separate from the model and detection keys, used only by the release process; two-person review of changes. |
| **Limit of what a poisoned catalogue can do** | The catalogue can only classify hosts and let the cache download from class 2 hosts. renet itself refuses licence, mail, payment and webhook classes from a fork (F21); no data can switch that off. Worst case is a bad download source, bounded by the budgets and the F4 check on fetched objects. |
| **Replay of an old list** that no longer marks a host as bad | The models scheme already has replay and downgrade rules (bundle.go:1-4): versions only move forward. Add a signed date and a maximum age. When reputation data is older than the admin's limit, unknown hosts are no longer auto-approved; catalogue hosts still work. |
| **An earlier approval outliving new knowledge** | An approval is a cached decision tied to the data version, not a grant. Every rehearsal and every apply re-checks each host against current data. A threat match wins over an earlier approval. |
| **Auto-approval as a leak path.** The cache fetches addresses the fork asks for, so the address itself can carry data to a host the attacker owns | Per-connection budget is not enough. Add a total per rehearsal for unknown hosts: request bytes including addresses, number of requests, number of distinct unknown hosts. Unknown hosts get the smallest allowance; catalogue hosts a normal one. |
| **Account server compromise** | It can withhold updates, not forge Rediacc-signed or admin-signed data. The maximum-age rule turns withholding into "unknown hosts held", not into a wider opening. |
| **Trust split (F6)** | Rediacc-signed data adds knowledge: classes, threats, catalogue. Admin-signed settings decide policy. Machine observations are evidence only and never widen anything. An admin allowing a threat-listed host must name that host in a signed override. |
| **Domain age without data** | Do not promise "under 30 days" until a source exists. Interim rule: a host that is in neither the catalogue nor a popularity list is "unknown" and gets the smallest allowance. A per-domain RDAP lookup by a Rediacc service is possible later; it does not work air-gapped. |

### 7.7 Cost

- **Storage and transfer:** the whole public set is under 20 MB; R2 does not charge for downloads. A machine polls a pointer of a few hundred bytes and fetches objects only on change. Round 2 found the free tier covers 10 000 machines polling four times a day.
- **Machine:** a few MB of memory, under 50 MB of disk, microseconds per decision.
- **Build:** a scheduled job that assembles and signs the data daily. The signing step must stay off shared build runners.
- **Recurring human cost:** reading and tracking source licences, reviewing catalogue changes, and possibly a paid feed for domain age. This is the real cost, not the storage.

### 7.8 Questions for the operator (recommended first)

**Q-host-1. Where does each kind of host data live?**
1. Catalogue and public reputation data signed on data.rediacc.com, with a snapshot in each release and in the offline bundle. A customer's own observations stay on their machine and are read with the rehearsal result (recommended).
2. As 1, plus an encrypted copy of observations on the account server for a view across machines.
3. Everything on the account server.

**Q-host-2. Encryption?**
1. Public data signed, not encrypted. Observations sealed to the machine key at rest and never stored readable on a server (recommended).
2. Encrypt everything, public data included.
3. Sign only; observations in plain files readable by root.

**Q-host-3. May observations from customers feed the shared catalogue?**
1. Not automatically. The catalogue grows from Rediacc's own template test runs and from single host names a customer chooses to suggest, reviewed by a person (recommended).
2. Opt-in automatic sharing of public host names.
3. On by default.

**Q-host-4. The reputation data on a machine is older than the admin's limit (for example 7 days, or an air-gapped site).**
1. Unknown hosts are held for a person; catalogue hosts keep working (recommended).
2. Keep auto-approving.
3. Stop all downloads.

**Q-host-5. Reputation sources to start with?**
1. Catalogue, class table and only lists whose licence clearly allows redistribution; "unknown host" gets the smallest allowance instead of a domain-age rule; paid age or threat feeds later if needed (recommended).
2. Buy a commercial threat and domain-age feed from the start.
3. No reputation lists; budgets and classes only.

### 7.9 What this consultation cannot settle

1. The current licence and commercial-use terms of each threat and popularity source.
2. Real sizes of the lists after reduction to host names; whether sorted arrays suffice.
3. Whether the org already has a public encryption key that machines can seal to, for the optional fleet view.
4. How many hosts a typical rehearsal reaches that are in neither the catalogue nor a popularity list. This decides how often auto-approval falls back to "unknown".

---

## 8. Follow-up: keeping observations, results and recipes portable (F27-pending)

### 8.1 Verdict

The operator is right. My "on the machine" placement in section 7 ignored that repositories move. The fix is not a single place but a split by **what the data is used for**:

- **History and observations** (what was reached, what was decided, what was applied): in a file inside the repository. It travels everywhere the repository goes.
- **Anything this machine acts on as authority** (the valid recipe, the measured pause, the normal-traffic baseline used to restrict production during an apply, the apply journal): outside the repository, on the machine. It is deliberately not portable and is rebuilt by a new rehearsal after a move.

The second half is not a loss. After a move the hardware, disk and image cache differ, so the measured pause is wrong anyway and a new rehearsal is required before any apply.

### 8.2 Facts checked

| Question | Finding |
|---|---|
| Is `.rediacc` left out of diff and merge? | Yes (private/renet/pkg/repodiff/filter.go:21-28; the three-way merge passes the same list, cmd/renet/repository_merge_threeway.go:77). A file there creates no diff noise and is never merged. |
| Does it travel with push, pull, fork, commit, backup? | A repository is one encrypted image and these operations move or copy the whole image, so everything inside travels. I did not trace each transfer path line by line. |
| Do forks inherit it? | Yes; a fork is a copy of the whole image (docs repo-diff.md; repodiff/types.go:4-8). |
| Is the out-of-volume state area portable? | No. It sits at `<datastore>/.interim/state/<name>` on the machine (pkg/repository/state.go:497-504) and is rewritten from the in-volume file on each mount. The egress policy is kept there on purpose so that "a container cannot relax it" (pkg/egress/policy.go:30-32). |
| Do commits travel with a push? | Each commit is its own image; the docs say a push ships the commit, not the branch name (docs repo-branching.md, Limitations). A recipe's result commit and a rollback commit do not follow the working repository unless pushed separately. |
| Can repository content write under `.rediacc`? | Not verified. The Rediaccfile and anything working in a fork have the repository mount. Treat an in-repository file as writable by the repository's own content. |
| Kubernetes repositories | A cluster repository's root is a folder on the datastore, `<ds-mount>/repos/<repo>`, with one encrypted image per declared volume (pkg/reporuntime/reporuntime.go, `RepoPath` and `VolumeSpec` comments). Cluster fork and migrate move it by storage snapshot and clone (packages/cli/src/services/cluster/cluster-fork.ts:1-10). Whether that folder itself is encrypted, I did not verify. |

### 8.3 The placements

| | (a) Machine only | (b) Inside the repository | (c) Config, under the org key | (d) Hybrid (recommended, refined) |
|---|---|---|---|---|
| Follows push, pull, fork, restore, migrate | No | Yes | Yes, with the config | Yes for history; authority rebuilt |
| Written by an unattended machine job (F1) | Yes | Yes | **No.** The machine does not hold the org key; a client must be present | Yes |
| Protection at rest | Machine key | The repository's own encryption; no extra key (settles F25) | Org key | Repository encryption, plus root-only machine state |
| Readable while the repository is locked | Yes | No | Yes | Machine part yes |
| Who can tamper | Root on the machine | Root, **and the repository's own content, including an AI working in a fork** | Config holders | In-repository part is never trusted |
| Survives a rollback to the safety copy | Yes | **No.** Restoring the image restores the old file | Yes | Yes: the machine journal re-adds the entry |
| Air-gapped | Yes | Yes | Needs the account server or a local config | Yes |

Why not (b) alone: two real problems.
1. **Tampering.** If the file could widen anything, an attacker who controls a fork edits it. So nothing in it may be an authority.
2. **Rollback erases it.** Restoring the safety copy puts back the file as it was before the apply, and the record of the failed apply is gone. The machine must keep its own journal and write the entry again after a restore.

Why not (c) as the base: it contradicts F1. It is fine as an optional copy a client makes when it reads a result, for a view across machines.

### 8.4 Recommended design

**In the repository: `.rediacc/rehearsal/`** (root-owned; not mountable by containers, to be confirmed in the foundation wave)
- Observations as distinct rows: host, port, class, decision, counters, first and last seen.
- Each rehearsal and apply result, with the signature of the machine that produced it and that machine's identity.
- The recipe text of past changes, as history.

**On the machine, outside the repository** (the existing root-only state area)
- The currently valid recipe pointer and its binding to the base commit and result commit.
- Measured pause and disk figures.
- The normal-traffic baseline that F22 uses to restrict production during an apply.
- The apply journal.

**Rules**
1. **The file is evidence, never a grant.** Every host decision is recomputed from the Rediacc-signed data and the admin-signed settings each time. The file can only make the report richer.
2. **The baseline is the one grant-like item**, because it widens what production may reach during an apply. It therefore lives outside the repository and is measured by the machine that will use it.
3. **Rehearsal forks never write the parent's file.** renet collects observations from outside the fork (firewall, resolver, cache), keeps them in the job, and writes them into the parent's file itself. The copy a fork inherited is ignored and dies with the fork.
4. **After a move**, renet sees results signed by another machine. It shows them as history, marks all recipes as needing a new rehearsal, and measures a new baseline before any autonomous apply.
5. **After a rollback**, renet re-adds the failed apply's entry from its journal.
6. **Optional, later:** a client that reads a result may copy a summary into the config under the org key, for a fleet view. Trust across machines could also be added later through an org-signed list of machine keys, so a new machine can verify the old one's results. Neither is needed for the first version.

**Recipes and results travel the same way.** The result and recipe text travel in the file. The commits a recipe points to (base, result, safety copy) are separate images and do not follow a push. So a recipe is valid only on the machine that rehearsed it. That is the correct rule, not a gap: an apply needs a fresh rehearsal on the machine that will run it.

**Kubernetes.** The same file under the repository's folder on the datastore, which cluster fork and migrate carry. Not in a ConfigMap or Secret: those are reachable by workloads and are rewritten on fork. Two open points: whether that folder is encrypted (if not, the file needs sealing), and how observations are collected, since cluster repositories do not use the same per-repository firewall. Both belong to the cluster plan.

**Privacy.** A fork or backup carries the observations to wherever the repository goes. That matches the protection of the data itself: whoever can open the repository can already see far more.

### 8.5 Question for the operator (recommended first)

**Q-host-place. Where do a repository's observations, results and recipes live?**
1. History and observations in a file inside the repository, so they travel with it; the items a machine acts on stay on that machine and are rebuilt by a new rehearsal after a move (recommended).
2. Everything in the repository file, trusted on other machines through an org-signed list of machine keys.
3. Machine only; nothing travels.
4. In the config under the org key, written only when a client is connected.

### 8.6 Not settled by the code

1. Whether containers or the Rediaccfile can write under `.rediacc/`, and whether compose validation blocks mounting it.
2. Whether each transfer path (push, pull, backup, restore, migrate) carries the whole image unchanged, including `.rediacc/`.
3. Whether a cluster repository's folder on the datastore is encrypted.
4. How a machine recognises "this repository came from another machine" reliably (machine key in the result, or a datastore identity).

---

## 9. Follow-up: approvals across machines, and the fork rules (F28, F29 pending)

### 9.1 F28: what should travel, and what should not

The operator's point stands: a person's approval is about the **repository and the change**, not about a machine. My earlier proposal tied too much to the machine. The clean split is between three things that were lumped together.

| Thing | What it is | Signed by | Portable |
|---|---|---|---|
| **Approval** | A person's "yes" to one recipe for one repository | The approver, under the org's authority (the F6 path) | **Yes**, to any machine the org trusts |
| **Recipe** | The change itself: files, image digests, commands, checks | Its hash is inside the approval | **Yes**, once it is self-contained (9.2) |
| **Evidence** | The rehearsal result: "this recipe worked on this data", plus measurements | The machine that ran it | As information always; as proof only under 9.4 |

#### 9.2 Making the recipe self-contained

Today's design ties a recipe to commits (base, result) that exist only on the machine that made them; a push does not carry them (docs repo-branching.md, Limitations). Two changes remove that tie:

1. **The recipe carries its own file contents.** The "after" version of each config file is stored beside the recipe in `.rediacc/rehearsal/`, inside the repository's encryption. Each is checked against the hash in the recipe. The result commit is then no longer needed to apply.
2. **The starting point is described by content, not by a commit.** The recipe already lists a "before" hash per file. The three-way check becomes "does each file on this production still have its before-hash". That works on any machine, with no base commit present.

A useful side effect: a recipe cannot be applied twice. After one apply, the files no longer match the before-hashes.

Image digests should be recorded at the multi-platform index level. If the new machine has a different processor type and only a platform-specific digest was recorded, a new rehearsal is required.

#### 9.3 What an approval is bound to

Signed fields: org, repository identity (GUID), recipe hash, the summary the person saw, expiry, and "any machine of this org" or one named machine.

- **Verified offline by renet** against the org's authority, the same trust root a machine already uses for the org-signed SSH notice (private/renet/pkg/sshca/notice.go:15).
- **Limits are not frozen into it.** The admin-signed limits in force on the applying machine at apply time always win (maximum pause, window, classes).
- **Void when:** expired; the recipe's before-hashes no longer match; an apply of it failed; its hash is on the admin's signed revocation list.

#### 9.4 Evidence on another machine

| Fact | Depends on the machine? | How to carry it |
|---|---|---|
| The recipe works on this data | No | Carry. The data on the new machine is the same or older (a restore). A failure still restores the safety copy. |
| Disk needed (bytes rewritten, image size) | No | Carry the number; compare with the new machine's free space. |
| Normal-traffic baseline, by host name | Hardly | Carry, if the evidence signature can be verified (below); otherwise measure again. |
| Pause | **Yes** | Carry as an estimate. Scale by a short speed test renet runs before the apply (seconds of disk and processor work, compared with figures stored in the result). The hard limit from F19 is the real protection: past the admin's maximum, abort and restore. |

So a full new rehearsal is **not** required for an approved recipe. The worst case of a wrong estimate is a wasted closure no longer than the admin's maximum, with nothing lost. A quick replay is needed only when the scaled estimate comes close to that maximum.

Trust in a machine's signature on another machine needs an **org-signed list of machine keys**. Round 2 noted a machine key card in the org settings, so the data may exist; I did not verify it.

One distinction keeps this safe:
- **Person-approved change:** the approval is the gate, and it is org-signed. It travels. Evidence is supporting material.
- **Change the AI may apply alone (F9):** there is no approval; the evidence is the only gate. A compromised machine could forge evidence. So the new machine proves it again with its own quick replay. These are image-tag changes, the replay is short, and nobody is waiting.

#### 9.5 Emergencies: keep failover and upgrade separate

Recommendation: **an upgrade never runs as part of a failover.**

- During a failover the goal is the same service back, with the fewest changes. Two changes at once make any failure impossible to attribute.
- Right after a restore the new machine has no backup chain of its own yet. The safety copy would be the only copy.
- The operator's need is still met: once the repository is healthy on the new machine, the approved upgrade is still valid there and runs in the next window, with no new approval and no full new rehearsal.
- Exception, with a person: the old version cannot run on the new machine at all, or the failure was caused by the flaw the upgrade fixes.

For a future AI that moves repositories by itself, the same order applies: move, confirm health, then the normal queue.

#### 9.6 Replay and tampering

| Risk | Outcome |
|---|---|
| Repository file copied to an attacker's machine | They can read the history, as they can read everything else in a repository they can open. They cannot forge approvals or evidence. Their machine is not bound by renet's rules anyway. |
| Approval replayed onto another repository | Fails: the GUID is in the signed approval. |
| Approval replayed in another org | Fails: the machine trusts only its own org's authority. |
| Approval replayed on a copy restored under a new name | Fails if the copy gets a new GUID. To be confirmed (9.10). |
| Old approval re-used after a deliberate rollback | Possible until expiry, because the files match the before-hashes again. Controls: voiding after a failed apply, short expiry, the admin's revocation list. |
| Edited history file | Entries are signed one by one; an edited entry fails verification. Deleted entries are not detectable from the file alone; the machine journal covers the same machine. |
| Forged evidence from a compromised org machine | Cannot create an approval. For autonomous changes the new machine replays for itself (9.4). |

### 9.7 F29: the five fork rules, reviewed

| Rule | Verdict | Correction |
|---|---|---|
| 1. A new fork inherits the parent's file | Correct, and unavoidable: a fork is a copy of the whole image | renet writes a **fork marker** on the fork's first start: "forked from <parent> at <time>". Everything before it is the parent's history, read-only. |
| 2. Throwaway rehearsal forks never write; renet records into the parent's file | Correct | Say "into the file of the repository being rehearsed". For a rehearsal of a staging fork, that is the staging fork, not the original production. |
| 3. Long-lived forks keep their own history from the fork moment | Correct | Their observations and results do not flow back to the parent. |
| 4. When a fork becomes production its file comes along | **Incomplete** | The swap exchanges whole images (packages/cli/src/commands/repo-promote.ts:17-22), so entries the old production wrote after the fork moment would stay behind in the backup image. At the swap, renet must copy those entries into the new production's file. Entries have ids and their own signatures, so this is a plain union. |
| 5. Restoring a safety copy brings back the older file; renet re-adds the failed attempt | **Too narrow** | A late rollback (F13) loses every entry since the safety copy, not just one. General rule: renet writes each entry to the file and to its machine journal. Whenever a repository is mounted, entries in the journal for that GUID that are missing from the file are added back. |

Two rules to add:

6. **Approvals are bound to the repository's GUID.** A fork has its own GUID, so an inherited approval never authorises anything on a fork. After a swap, the content runs under the production GUID again, and approvals for production apply subject to the before-hash check. No special case is needed.
7. **Safety copies must be protected from clean-up.** `repo gc` deletes commits that no branch name or HEAD in the CLI config reaches (docs repo-branching-merge.md, "Collect unreachable commits"). Commits made by a machine job have no such name. As documented, a clean-up would delete the safety copy. renet needs a "keep until" mark on the commit that gc honours. This belongs in the foundation wave.

#### 9.8 Edge cases

| Case | Behaviour under the corrected rules |
|---|---|
| Fork pushed to another server | Carries the inherited history and its marker. The other server sees entries signed elsewhere and treats them as history. No approval applies (rule 6). It exposes nothing the fork's own files do not already contain. |
| Fork of a fork | A second marker. Each marker names its direct parent, giving a chain. |
| Merging two forks | The per-file merge skips `.rediacc`, so the target keeps its own file (repodiff/filter.go:21-28). The whole-image merge replaces the target's image, file included; the journal rule (5) restores the target's entries, and renet adds a merge entry. |
| Backup restored under a new name | A new repository: inherited history plus a "restored from" marker. Approvals do not apply if the GUID is new. |
| Backup restored in place on a new machine | The file is as old as the backup. No journal exists there, so later entries are gone unless a client copied a summary to the config (the optional step in section 8). Pending approvals made after the backup are lost with them and must be given again. |
| Cluster repositories | Same file in the repository folder. Cluster fork already rewrites identity and scrubs secrets in one step (packages/cli/src/services/cluster/cluster-fork.ts:6-8); the marker is written there. Cluster rehearse is a throwaway, so rule 2 applies. |
| Repository deleted while forks live on | Forks hold a full copy of the history, so nothing breaks. The origin shows as deleted. Journal entries for the deleted GUID are purged after retention. |
| Clean-up of commits named in history | Harmless for base and result commits once recipes are self-contained (9.2). The safety copy is covered by rule 7. |
| File growth | Keep distinct observation rows and the last N results; older results are reduced to one summary line each. |

### 9.9 Questions for the operator (recommended first)

**Q-port-1. A change was approved for a repository. The repository now runs on another machine.**
1. A person's approval is signed under the org and belongs to the repository, so it is valid on any machine of the org. The recipe travels in the repository file. The pause is carried as an estimate, with the hard time limit as protection. Changes the AI applies alone are proven again by a quick replay on the new machine (recommended).
2. As 1, but AI-alone changes also travel without a replay, trusted through an org-signed list of machine keys.
3. Everything is tied to the machine; a new rehearsal and approval after every move.
4. Everything travels and may run without any new check.

**Q-port-2. May an upgrade run as part of a failover or emergency move?**
1. No. Restore the same version first; the approved upgrade stays valid and runs in the next window. A person may combine them only when the old version cannot run or the failure came from the flaw being fixed (recommended).
2. Yes, when a person approves it each time.
3. Yes, automatically, if an approval exists.

**Q-port-3. How long does an approval last?**
1. Until an admin-set expiry (for example 7 days), and it ends early if its apply fails, the files changed, or an admin revokes it (recommended).
2. Until used, with no expiry.
3. One calendar day.

**Q-fork-1. The fork rules.**
1. The five rules with the corrections: fork marker; results go to the repository being rehearsed; history is united at a swap; the machine journal restores missing entries on every mount; approvals bound to the repository's identity so forks can never use them; safety copies protected from clean-up (recommended).
2. The five rules as first proposed.
3. Forks start with an empty file.

### 9.10 Not settled by the code

1. Whether pull, migrate and restore keep the repository's GUID, and whether a restore under a new name creates a new one. Rule 6 and the replay table depend on it.
2. Whether the org holds a list of machine public keys that could be signed and distributed.
3. Whether approvals can be signed by team members or only by the org admin's key (F6 describes the admin's).
4. Whether `repo gc` as built would in fact remove a machine-made safety copy; the documentation says it would.
5. How well a few seconds of speed test predicts the pause on different hardware.
