"""`./run.sh worktree land --queue <lease id>... --me <session> [--then proof-cycle[:<targets>]]`: one landing queue in place of session-local chain scripts.

A chain script waited on the previous script's log, ran `land --batch <ids> --all --me <session>`, and then perhaps a proof cycle. Each session wrote its own, so two of them raced for the land lock and neither could be asked what it was waiting on. The queue is the one general form:

  * An entry (lease ids, session, then-step, enqueue time) is appended to `<git-common-dir>/rediacc-land-queue.jsonl` under `rediacc-land-queue.lock`. The file is an event log (enqueue, start, done) and the queue is its fold.
  * A drainer is started detached when none runs, always in the main checkout that owns the git common dir (`queue_root`), and each entry records that checkout as its root, so a `land --queue` typed in a lease only enqueues (item #4f12b868). It takes the entries in order, runs the existing `land --batch` under the land lock (REDIACC_LAND_LOCK_WAIT, 7200 s here unless set), writes `<git-common-dir>/rediacc-land-queue/<n>.log` ending in a `batch rc=<n>` line, runs the optional then-step into `<n>.then.log`, and exits when the queue is empty.
  * The drainer holds `rediacc-land-queue.drainer` (an flock) for its life. It lets go only while holding the queue lock with nothing pending, and an enqueue starts a drainer only when it can take that lock itself, so an entry added at the moment a drainer ends is never stranded.
  * `--status` prints the pending and running entries with their log paths.

A lease id whose batch is queued or running is refused by name, except a lease the running batch has already set aside (its floor red, or a `deferred: lease` line in the batch log; `set_aside_ids`), which is released from its entry at once and can be queued again while the batch runs on; once its batch has finished (landed, deferred or red) the id can be queued again while the entry's then-step still runs, because the duplicate check reads the entry's `batch` event and not its state. A drainer that died mid-batch leaves a `start` with no `done`; the next drainer closes it as "drainer died" instead of showing it running forever. PENDING ENTRIES MERGE INTO ONE BATCH (item #801a0628). Each `land --batch` run pays a full base and gate run, so thirteen single-entry batches took hours. When the drainer starts a batch it takes every pending entry of the same session (`--me`), checkout and forwarded env names with it, in enqueue order, and runs ONE `land --batch` over all their lease ids (each entry's order kept). Every merged entry is closed with the batch's rc; the first entry's log holds the batch, and each other entry's log names it and ends in the same `batch rc=<n>` line. A lease the batch defers or turns red keeps today's rule (the batch exits 1 and names it). A merged entry's then-step runs once: the last merged entry that asked for one runs it, and the earlier ones are closed as "then merged into entry <n>". An entry of another session stays pending for the next batch.

A BATCH CARRIES AT MOST `BATCH_LEASE_CAP` (12) LEASES (operator ruling ASKED:2026-12-09T13:53Z, item #98a26e6f). A batch of ten leases or more took about 25 minutes and about 30 gate runs per landed lease, and a 69-lease batch 50 to 106 minutes. A pending entry that would carry the batch past the cap is passed over and waits for the next batch, and a later entry that still fits joins, repairs still first (2026-12-21: the merge used to stop at the first entry that did not fit, so one two-lease entry kept a batch at one lease). An entry that alone holds more than the cap is split as it starts (`_split_head`): it keeps its first 12 ids and a new pending entry, `split_from` the source, carries the rest in the source's place in the order, with its then-step and task, so the then-step runs after the last part.

THE THEN-STEP RUNS BESIDE THE DRAIN, NOT IN IT (item #98622ce1). A proof cycle takes hours, and it used to run before the next entry's batch started, so later landings waited behind a live proof run. The drainer now hands the then-step to a worker thread (the proof cycle itself is started in its own process group) and goes on draining; at most one then-step of a kind runs at a time (a flock per kind, held across drainers), and a then-step that arrives while another of its kind runs is written to the kind's pending slot, replacing a pending one, whose entry is closed as "superseded by entry <n>" without ever running. The entry stays `running` until its then-step ends (or is superseded); the next drainer does not close it as "drainer died" while its then-step is live. The drainer joins its workers before it exits.

The then-step runs after a red batch too (a batch that defers a lease exits 1 and the proof cycle still has the landed leases to prove), the then log's first line names the batch rc, and the then-step's rc is recorded in the entry's done event. An enqueue whose drainer cannot be started marks its own entry done ("drainer could not start") and is refused, so its ids are not left queued behind nothing.

A DEFERRED LEASE STAYS LISTED (item #ae2c208c). A batch that defers a lease (a pick conflict, an open area, a held dependency, uncommitted work) or stops before picking it used to close the entry and drop the lease from the queue in silence: at 18:50Z on 2026-12-05 25 leases with unlanded commits were in no queue although each had been queued. After each batch the drainer reads the batch log: every `deferred: lease <id>` line records a `deferred` event with its reason, a `step picks <id> rc=0` line records a `landed` event, and, when the batch exits non-zero, a lease of the batch named by neither is recorded deferred with the batch's first `refused:` or `stop:` line. `--status` lists each deferred lease as `<id> deferred <reason>` until a later batch lands it, it is queued again, or its record under `<git-common-dir>/rediacc-worktrees/` is gone (landed and collected). The Stop hook's `wl_landqueue` names every unlanded lease that is neither queued, deferred-listed nor held.

REPAIRS GO FIRST (item #f8fda186). A red landing opens an area in the green marker (`<git-common-dir>/rediacc-land-green.json`, its `open_delta`), and every later lease touching that area is deferred until a lease carrying `Land-Repair: <area>` (or `all`) lands. Queued in plain FIFO order, the repair waited behind every entry queued before it, and each of those deferred: on 2026-12-05 lease 628 opened pkg:packages/cli at entry 74, its repair 638 was queued at entry 116, and seven leases between deferred and were queued again by hand. So:

  * An entry is a repair when a commit of one of its leases carries `Land-Repair: <area>` (read from the lease's record and tree at enqueue) or the enqueue gave `--repair <area>`. A pending repair entry whose area the marker holds open (or `all` while any area is open) is started ahead of every other pending entry, repairs in the order they were queued; any other entry keeps FIFO order. A repair whose area is no longer open is an ordinary entry.
  * `--repair <area>|all` marks the entry's leases as the repair of that area without a commit (a repair that has nothing honest to commit, such as locale pages whose hashes already match). It is refused, naming the open areas, unless the marker holds the area open (`all`: unless any area is open), so a typo never queues a lease that would only defer again. On a lease already in a PENDING entry (all of its ids), `--repair` marks that entry as the repair with a `promote` event instead of refusing it as already queued, so it moves ahead (worklist #4dc574cf); a started entry is left alone and refused, and a plain re-queue is refused as before. The batch receives `{lease id: area}` in `REDIACC_LAND_REPAIR` (`worktree_land_run.LAND_REPAIR_ENV`) and reads it exactly like the trailer.
  * After every batch, a deferred-listed lease held by the red limit ("touches the open area <area>") whose area the marker no longer holds open is queued again by the drainer itself, as a new entry of the session, checkout and env names of the entry it was deferred from, so the repair landing releases the leases that waited on it without a hand requeue.
  * A lease an earlier batch left unpicked only because the whole batch was refused before any pick (`refused: staged changes in <checkout>`, a pick or rebase in progress there; item #28de83df, entries 325 and 360 on 2026-12-06 sat two hours) is queued again, once, by the first later batch that gets past that stage while the entry's checkout holds no staged change, with a drainer log line naming the leases. A refusal naming the lease (`refused: lease ...`) or the batch's own input, and any `deferred: lease` reason (conflict, Plan-Box, hold), stays deferred.
  * On the same terms a lease the batch left unpicked with no cause of its own is queued again, once: its log named no `refused:` or `stop:` line, or the batch stopped batch-wide after the picks (`stop: after-picks failed`, `stop: the batch's generate failed`; item #5fdb441a, 26 of 70 deferred leases sat a median 10.4 hours on "the batch exited 1 before picking it"). The first later batch that reaches its picks queues it while the checkout holds no staged change; a lease requeued once for either batch-level cause stays listed after the next one, until a hand enqueue.
  * A lease refused for STAGED CHANGES (`STAGED_RE`, worklist a43284ad: on 2026-12-07 28 leases sat deferred for hours on plan records a tick verb had staged) waits for no later batch: after any batch, and whenever the queue is empty, it is queued again as soon as every index the refusal named reads clean (`stage_state`), up to `STAGE_REQUEUE_CAP` times in a row. While one still waits on a stage git reads as present, the drainer stays up and polls every `STAGE_POLL_S` seconds for at most `REDIACC_LAND_STAGE_LINGER` seconds (default six hours), so committing the stage is all it takes; an entry enqueued meanwhile is started at the next poll. When every staged path is a record of .ci/policy/record-paths.json the batch's refusal names the paths and the commit that clears them (`worktree_land_run.staged_refusal`), and the Stop hook blocks on the deferral (`wl_landqueue.staged_report`).

A PICK CONFLICT IS REFRESHED AND RETRIED ONCE (operator ruling #8c525042 item 1). After each batch, every lease it deferred on a pick conflict (the `deferred:` reason `worktree_land_run._deferred_line` writes, with its paths) is refreshed onto the live tip with `./run.sh worktree refresh <id>`, the plain form, which puts every tree back on a conflict. A rebase that finishes is queued again as a new entry of the batch's session, checkout and env names, marked `retry`, and starts after the live repairs and ahead of every other pending entry. A rebase that conflicts is recorded deferred as `needs-hand-resolution: <paths>`, naming `./run.sh worktree refresh <id> --resolve` for a writer; the drainer never resolves code itself. A refresh refused for another reason keeps the conflict deferral and says why. A lease whose last enqueue was such a retry is not refreshed again when it conflicts again: it stays listed with its reason. The hand-off writes `<n>.retry.log` and each line goes to the drainer log too.

A HELD LEASE THAT NAMES THE AREA'S FILE IS TRIED AS ITS REPAIR (worklist #3908f2ee). On 2026-12-08 batch 778 deferred lease d778be9d-1016 behind family:ci-swallowed though its commit fixed the one swallowed handler that kept `check:ci-swallowed-failures` red, and lease d778be9d-997 behind plan:PLAN-run-animations.md, whose reds it fixed; each needed a hand `land --queue <id> --repair <area>`. After each batch, among the leases it held on the red limit, at most one per open area whose changed paths name a file the area's brief names (its `files:` line, or a path a finding key names), or else an input of one of the area's open gates (a glob of the gate's lock row `paths` or `leaves`, its own script among them; worklist #db435d69: lease d778be9d-1202 fixed `check:ci-enumeration-vacuity` through files the brief did not list and 54 of 68 leases waited behind that area), is refreshed onto the live tip and the area's open gates run in its tree (`_try_repair_candidates`). All green queues it as a new entry carrying `repair` of the area, which starts first and lands as the area's repair; anything else keeps it deferred with the gates still red named in its reason. No candidate is tried for an area a repair entry is queued or running for, and a lease whose try failed, or read green and was deferred again on that area, is not tried for that area again until it is queued again. Every try is a `candidate` event and a line of `<n>.candidate.log` and the drainer log.

AN OPEN AREA THAT HOLDS LEASES IS READ AGAIN ON THE TIP (worklist #dbdd4bb). A batch whose every lease the red limit holds lands nothing and runs no gate, so an area whose gate turned green on the tip without a repair lease held its leases forever; and a lease requeued once when one area closed, then deferred on a second area, stayed listed after the second closed too, because the requeue guard skipped any lease whose last enqueue was a requeue (on 2026-12-08 leases 808, 951, 968 and agent-a4e219b0318b659a1 sat behind family:ci-swallowed with that gate green on the tip and the area gone from the marker). After each batch, every open area holding a deferred-listed lease with no repair entry queued or running has its open gates run in the entry's checkout, at most once per area per HEAD (`_recheck_held_areas`, a `recheck` event each); a gate that reads `ok` leaves the marker under the land lock, and the leases it released are queued again. The requeue guard now skips a lease only when the hold it is deferred on is one its last requeue released it from (`requeue_labels`), and for an area hold only once `MAX_AREA_RELEASES` requeues since its last hand enqueue released it from that area (worklist #e56c7d4e, `area_releases`). `--status` prints a hold on an area the marker no longer holds open as such, never as an open area.

AN ENQUEUE WARNS ON SHARED PATHS AND REFUSES AN UNREVIEWED HAND RESOLUTION (operator ruling #8c525042 items 3 and 4). For each lease with a record, `land --queue` prints `warn: lease <id> shares <n> path(s) with commits landed since its base: ...`, the paths its own commits change that a commit landed on the development branch since its base also changed; it never refuses. A lease `refresh <id> --resolve` settled by hand carries `<git-common-dir>/rediacc-land-resolved/<id>.json`, the lease commits whose patch changed; the enqueue refuses it, naming each sha and its `worklist.py --review-run` command, until every changed commit holds a review record of the development branch (`wl_review.review_index`). The ruling's second condition, a green narrow record for the lease's head tree, has no record to read: a `--narrow` run in a lease writes no receipt.

A GREEN MARKER STARTS THE FULL CHECK RUN AND THE PUSH (operator ruling #9f7d2560). When a batch leaves the green marker with a `sha` and nothing open, and that sha was not run before (`ci-quick-push.last.json`), the drainer writes it to the `ci-quick-push` pending slot (a pending run of an older marker is superseded, and the drainer log says so) and a worker runs `npm run ci:quick` in the entry's checkout, one at a time under its kind's flock, as a proof cycle runs. On exit 0 with a receipt the push guard admits for HEAD^{tree} (`block_unverified_push.read_receipt` and `receipt_refusal`), it runs `git push origin <sha>:refs/heads/<branch>` for the HEAD commit whose tree the receipt covers when exactly one open pull request heads that branch and it is a draft (`gh pr list`, retried on a transient fault); never `main`, never forced. Every outcome, a red receipt above all, is a line of `ci-quick-push.<n>.log` and of the drainer log, and nothing else is pushed. After every batch one drainer log line, `push step after batch <n>: ...`, says whether the run started and, when not, why: no marker, a marker with no `sha`, the open areas it holds, or a marker already run (item #5fdb441a).

`--task <id>` (only with `--then`) is stored in the entry and handed to the proof cycle as `--task <id>`.

FORWARDED ENV, NAMES ONLY. An enqueue records the names of the break-glass style variables it carries (`FORWARDED_ENV_NAMES` and `FORWARDED_ENV_PREFIXES`: `CF_BREAK_GLASS`, `COMMIT_POLICY_OK`, `REDIACC_ALLOW_*`) in the entry's `env`; their values are never written to the queue file. The drainer inherits the environment of the enqueue that started it, so a batch or then-step gets one of those names only when its own entry recorded it: the rest are removed from its environment, and a recorded name the drainer does not hold is written to the entry's log as not forwarded.

A DRAINER RESTARTS ON NEW CODE (item #7a2126f6). A drainer imports this module once and drains as long as entries keep arriving: the one started at 07:44 CET on 2026-12-05 was still draining the next morning, so the deferred listing (item #ae2c208c) and the repair requeue (item #f8fda186), both landed meanwhile, never ran in its loop, and `--status` printed "0 deferred" while nine leases had deferred on pkg:packages/cli. Each batch is a fresh subprocess and already runs current code; only the loop went stale. So between entries, never mid-batch, the drainer hashes its own code (`code_files`: this module and the `rediacc_ci` modules it imports) and compares it with the hash taken at import. When it changed and no then-step or full-check worker of this drainer is alive (an exec ends every thread, and a worker holds its kind's lock and owes its entry a `done` or its push), the drainer writes "drainer: code changed since start, restarting" to `<git-common-dir>/rediacc-land-queue/drainer.log` and re-executes itself with the same argv (`drainer_argv`), carrying nothing over: the entries, the deferred list and the locks are on disk. The drainer lock's descriptor is close-on-exec, so the exec lets the lock go and the new image takes it again as the one drainer; an enqueue that slips into that instant starts a drainer of the same new code, and whichever takes the lock drains while the other leaves. An exec that raises is written to the same log and the old drainer keeps draining, retrying only when the code changes again; a code file it cannot read is written there too and the check waits for the next entry. While a then-step runs, the restart waits, and the log says so once.

A DRAINER THAT DIED IS STARTED AGAIN (2026-12-21). Only an enqueue started a drainer, so one that died with entries pending (an uncaught error, a kill) left them waiting until somebody queued something. The enqueue now starts the drainer under a watchdog (`watch`, `--watch <git-common-dir>`): it runs the drainer as its child and, when the child exits non-zero while no drainer holds the drainer lock and the queue still owes work (`drainer_owed`: a pending entry, or a started one whose batch has no result), starts it again after a pause, at most `WATCH_RESTARTS` deaths in a row; each restart and the last line the dead drainer wrote to `drainer.stderr.log` go to the drainer log. The drainer lock stays the one arbiter: a restarted drainer that finds the lock taken leaves, as any second drainer does. A drainer that returns 0 left by itself (an empty queue, the seed canary's stop) and is not restarted. `land --queue --status` is the second net, for a watchdog killed with its drainer: it starts one when work is owed, nothing holds the lock and the last stop was not the canary's (`revive_drainer`).
"""

from __future__ import annotations

import concurrent.futures
import contextlib
import datetime
import fcntl
import hashlib
import importlib
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from typing import Any

from rediacc_ci import core_lease, log, paths, proc
from rediacc_ci.ci import gate_model
from rediacc_ci.core import gh_retry
from rediacc_ci.dev import (
    git_bounded,
    land_delta,
    land_groups,
    land_preflight,
    land_resolvers,
    land_wait,
    worktree_land_run,
)
from rediacc_ci.policy_paths import policy_rel

QUEUE = "rediacc-land-queue.jsonl"
QUEUE_LOCK = "rediacc-land-queue.lock"
DRAINER_LOCK = "rediacc-land-queue.drainer"
# How long a starting drainer retries a taken drainer lock before it leaves the queue to the holder. `_drainer_alive` reads the lock by taking it for an instant (the Stop hook, `--status`, an enqueue and `--batch-all`'s refusal all probe it), and a drainer that met such a probe left as if another drainer ran, so its entry sat until the next enqueue. A real drainer holds the lock for its life, so a second one still leaves, one second later.
DRAINER_LOCK_PATIENCE = 1.0
THEN_LOCK = "rediacc-land-queue.then-%s.lock"
LOG_DIR = "rediacc-land-queue"
DRAINER_LOG = "drainer.log"
RECORD_DIR = "rediacc-worktrees"
# The ledger gc appends one row to per lease it removes (`worktree_lease.COLLECTED_LEDGER`, held equal by test_dev_land_queue_collected.py; not imported, since `worktree_lease` reaches this module's import chain).
COLLECTED_LEDGER = "rediacc-lease-collected.jsonl"
RESOLVED_DIR = "rediacc-land-resolved"
# The reason stays on its own line: `[ \t]` never crosses a newline, so a line with no reason never takes the next line as one.
DEFERRED_LINE_RE = re.compile(
    r"^deferred: lease ([A-Za-z0-9._-]+?):?(?:[ \t]+(.*))?$", re.MULTILINE
)
PICKED_LINE_RE = re.compile(r"^step picks ([A-Za-z0-9._-]+) rc=0\b", re.MULTILINE)
# A lease the drainer dropped before the batch because gc already recorded it landed and collected (`default_batch`); it counts as landed.
DROPPED_LINE_RE = re.compile(
    r"^dropped: lease ([A-Za-z0-9._-]+): landed and collected\b", re.MULTILINE
)
# A batch's `refused:` or `stop:` line; group `line` is the line less the `✗ ` mark (and its colour) that `log.error` puts before a refusal of `worktree land` itself (batch 2900: `✗ refused: no lease record <id>` read as no stop line at all).
STOP_LINE_RE = re.compile(
    r"^(?:\x1b\[[0-9;]*m)?(?:✗ )?(?P<line>(?:refused|stop): .*?)(?:\x1b\[[0-9;]*m)?$", re.MULTILINE
)
# One lease's own refresh transcript in a batch log (`default_refresh`): its `refused:` line speaks for that lease only (entry 2986 on 2026-12-22: five leases were deferred with lease d778be9d-1713's rebase conflict while the batch itself had refused on a staged index).
REFRESH_BLOCK_RE = re.compile(
    r"^\$ \./run\.sh worktree refresh [^\n]*\n.*?^exit -?\d+$\n?", re.MULTILINE | re.DOTALL
)
# The reason `land_delta.blocked` gives a lease the red limit holds, as `batch_outcome` records it.
AREA_HOLD_RE = re.compile(r"^touches the open area (\S+) ")
# The further areas `land_delta.blocked` names after the first, and each area name in that list (worklist #a43284ad).
AREA_ALSO_RE = re.compile(r"; it also touches the open area\(s\) (.*?); the trailer `Land-Repair: ")
AREA_ALSO_NAME_RE = re.compile(r"(?:^|\), )([^\s,()]+) \(")
DIRT_CLEAN = "-dirt-"
PREPICK_CLEAN = "-prepick-"
# How many drainer requeues may release one lease from the same area since its last hand or candidate enqueue (worklist #e56c7d4e): a batch holds a lease only on an area its marker holds open, so a second hold on an area a requeue released is a real reopening, yet a flapping gate must not loop for ever.
MAX_AREA_RELEASES = 3
# The most leases one drainer batch carries (operator ruling ASKED:2026-12-09T13:53Z, item #98a26e6f). Over 101 timed landings a batch of ten leases or more took about 25 minutes and cost about 30 gate runs per landed lease, and a 69-lease batch selected 364 of about 430 gates and took 50 to 106 minutes: a big batch touches nearly every gate, so it reruns the whole estate while one red in it holds every other lease. Twelve keeps the merge's saving (one base and one gate run for many leases) and bounds the run; the leases past it wait, in their place, for the next batch.
BATCH_LEASE_CAP = 12
STAGE_CLEAN = "-stage-"
# The batch-level reason `batch_outcome` gives a lease the batch left unpicked, minus the refusals that name a cause of the lease itself or of the batch's own input: those stay deferred, since another batch would refuse them again.
PREPICK_RE = re.compile(
    r"^the batch exited \d+ before picking it: refused: (?!lease |the lease |the batch names |the leases land )"
)
# The tail `batch_outcome` gives a lease the batch left unpicked when its log holds no `refused:` or `stop:` line.
NO_STOP_LINE = " (no refused: or stop: line in its log)"
# The batch-level reason `batch_outcome` gives a lease the batch left unpicked when nothing names its cause, or when a batch-wide stop after the picks names it (`worktree_land_run`: after-picks failed, the batch's generate failed): no cause of the lease itself, so a later batch that reaches its picks may try it again (item #5fdb441a: 26 of 70 deferred leases read "the batch exited 1 before picking it", median 10.4 hours listed).
BATCH_STOP_RE = re.compile(
    r"^the batch exited \d+ before picking it(?:%s$|: stop: after-picks failed|: stop: the batch's generate failed)"
    % re.escape(NO_STOP_LINE)
)
BATCH_STOP_CLEAN = "-batch-stop-"
# LB6 of PLAN-lease-backlog.md: a floor that ran out of time judged nothing (`FLOOR_UNJUDGED`); on 2026-12-20 floors hit their bound at load 100+ and set leases aside with nothing wrong in them. The drainer queues such a lease once more, under this label, and a second time-out leaves it set aside.
UNJUDGED_CLEAN = "-unjudged-"
# A pre-pick deferral for staged changes, as `batch_outcome` records the batch's `worktree_land_run.staged_refusal` line: group 1 the checkouts the batch read as staged (comma-separated), group 2 the staged record paths when every staged path was a record.
STAGED_RE = re.compile(
    r"^the batch exited \d+ before picking it: refused: staged changes in (.+?)(?:%s([^)]*)\).*)?$"
    % re.escape(worktree_land_run.RECORD_STAGE_TAIL)
)
# A lease deferred for staged changes is queued again each time the stage clears, at most this many times in a row: a batch that keeps refusing while every index named reads clean is a defect, never a loop.
STAGE_REQUEUE_CAP = 3
# The drainer stays up while a lease waits on a staged index it can read, polling every STAGE_POLL_S seconds, for at most REDIACC_LAND_STAGE_LINGER seconds (default STAGE_LINGER_DEFAULT) since the wait began.
STAGE_LINGER_ENV = "REDIACC_LAND_STAGE_LINGER"
STAGE_LINGER_DEFAULT = 21600
STAGE_POLL_S = 30
# Stage requeues count toward STAGE_REQUEUE_CAP only when each follows the last within this many seconds: a batch refusing in a loop spins in minutes, a stage someone re-creates hours later is a new episode.
STAGE_LOOP_WINDOW_S = 1800
STAGE_REQUEUED = "the staged changes that refused a batch before any pick are gone"
# The other pre-pick refusals that are a passing state of the main checkout and of no lease: a pick, merge or rebase in progress there (group 1 the checkouts), and a land lock another land held past the wait. The lease is queued again as soon as that state is gone, on the staged-changes terms (`STAGE_REQUEUE_CAP`), and waits for no later batch.
BUSY_RE = re.compile(
    r"^the batch exited \d+ before picking it: refused: (?:a pick, merge or rebase is in progress in (.+)|another land (?:holds|is queued ahead for) .*)$"
)
BUSY_CLEAN = "-busy-"
BUSY_REQUEUED = "the pick or land lock that refused a batch before any pick is gone"
# `_next_entry`'s answer while the drainer lingers on a staged index: nothing to start yet, and the drainer keeps its lock.
WAIT = object()
# The reason `worktree_land_run._dirt_line` writes for a lease the checkout's uncommitted work blocked; the group is the dirty paths.
DIRT_RE = re.compile(r"^%s \(([^)]*)\)" % re.escape(land_preflight.DIRT_REASON))


def dirt_paths(why):
    """The dirty paths of a `DIRT_RE` reason (`land_preflight.path_tokens` of its group), or [] when the reason is no such deferral. Rows written before the reason named only paths carried prose words in the group, which are dropped."""
    hit = DIRT_RE.match(why or "")
    return land_preflight.path_tokens(hit.group(1)) if hit else []


# The reason `worktree_land_run._deferred_line` gives a lease whose pick conflicted, as `batch_outcome` records it: its conflicted paths, space-separated, before this tail.
PICK_CONFLICT_RE = re.compile(
    r"^(?!no conflicted path)(\S.*?); its picks are taken back and the next lease goes on"
)
# The refusal `worktree_refresh.refresh` gives a plain refresh whose rebase conflicts: every tree is put back and the paths are named, comma-separated.
REFRESH_CONFLICT_RE = re.compile(r"conflicts in: (.+?); every tree is as it was")
CI_PUSH = "ci-quick-push"
# The branch the full check run never pushes.
MAIN_BRANCH = "main"
LOCK_WAIT_DEFAULT = "7200"
# The deadline of one automatic conflict-retry refresh (`default_refresh`): a plain refresh is a rebase of each tree, minutes at the most.
REFRESH_TIMEOUT = 1800
FORWARDED_ENV_NAMES = ("CF_BREAK_GLASS", "COMMIT_POLICY_OK")
FORWARDED_ENV_PREFIXES = ("REDIACC_ALLOW_",)
THEN_TARGETS = ("vm", "bench", "hostinger")
# QS2 of PLAN-land-queue-speed-2.md: the floor's deadline is 1200 s, down from 3540 s. On 2026-12-19 two floors ran to the old deadline and held the drainer 120 minutes; a floor past this deadline is deferred UNJUDGED (`FLOOR_UNJUDGED`) and the drainer moves on.
FLOOR_DEADLINE = 1200
# The subprocess bound, a minute over the deadline handed to verify-changed itself, so its own NOT FINISHED report (naming the step that ran out) arrives before the kill.
FLOOR_TIMEOUT = FLOOR_DEADLINE + 60
# The estimated pytest time (seconds, measured per-file durations of `.ci/config/lane-durations.json` over the floor's xdist workers) the queue floor may spend, passed as `--queue-budget`: half the deadline, so the floor's other steps and an estimate that runs low still finish inside it. Five floors ran to the deadline on 2026-12-21 (2814.log, 2842.log); the pytest files past the budget go to the batch gate in DEFERRAL_FILE.
FLOOR_PYTEST_BUDGET = FLOOR_DEADLINE // 2
# The rc verify-changed gives a run past its deadline (NOT FINISHED), and the reason prefix of a lease deferred on it.
FLOOR_NOT_FINISHED_RC = 124
FLOOR_UNJUDGED = "floor unjudged"


def floor_signal(rc):
    """The signal that ended a floor, or None: rc -N (how `subprocess` reads a death by signal N) or 128+N (how a shell reports it), N from 1 to 64. Batch 2875 (2026-12-21) read two floors ended by SIGTERM (rc -15) as floor red, though such a floor judged nothing; it goes down the unjudged path, as a floor past its deadline does."""
    if rc < 0 and -rc <= 64:
        return -rc
    if 128 < rc <= 128 + 64:
        return rc - 128
    return None


# How many leases' floors of one batch run at the same time (`floor_reds`). Each floor is its own `lease_weight --heavy` scope (MemoryMax 40% of RAM, no queueing lock) and, with its pytest on FLOOR_PYTEST_WORKERS xdist workers (at least four, the grant's share); the grant divided by four floors at once fill the heavy core pool without leaving the pane's own work starved, where one at a time made a batch of seven leases wait over an hour on floors alone (batch 1407, 17:03-17:45Z on 2026-12-11).
FLOOR_WORKERS = max(1, core_lease.granted_cores() // 4)
# The xdist workers of one queued floor: the grant shared by the floors that run at once, never under the four a writer's own run gets (operator ruling 2026-12-17, "Uncap in queue, defer huge ones").
FLOOR_PYTEST_WORKERS = max(4, core_lease.granted_cores() // max(1, FLOOR_WORKERS))
# The record `verify-changed.ts --queue-floor` writes in the lease's git dir (its `DEFERRAL_FILE`): the test files the floor left to the batch gate, past its 200-file threshold, past its estimated-time budget (`FLOOR_PYTEST_BUDGET`) or under a FULL verdict of the CI selector.
DEFERRAL_FILE = "floor-deferred.json"
# The deferrals of queued leases that no green batch gate (`npm run ci:quick`, which runs FULL) has covered yet, one row per lease, in the queue's log dir.
DEFERRALS_PENDING = "floor-deferred.pending.json"
CANARY_TIMEOUT = 1800
FLOOR_TAIL = 600
USAGE = "land --queue <lease id>... --me <prefix> [--keep] [--repair <area>|all] [--then proof-cycle[:vm,bench,hostinger] [--task <id>]] | land --queue --recheck <area>|all | land --queue --status"


class QueueRefusedError(Exception):
    """An enqueue the queue will not take; the text names the failure."""


def _now():
    return datetime.datetime.now(datetime.UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def _log_dir(common):
    return pathlib.Path(common) / LOG_DIR


def log_path(common, n):
    return _log_dir(common) / ("%d.log" % n)


@contextlib.contextmanager
def _flock(path, blocking=True, patience=0.0):
    """The lock at `path`, or None when `blocking` is False and another holder still has it after `patience` seconds of retries."""
    deadline = time.monotonic() + patience
    with open(path, "a+") as handle:
        while True:
            try:
                fcntl.flock(handle, fcntl.LOCK_EX | (0 if blocking else fcntl.LOCK_NB))
                break
            except BlockingIOError:
                if time.monotonic() >= deadline:
                    yield None
                    return
                time.sleep(0.05)
        yield handle


def _events(common):
    path = pathlib.Path(common) / QUEUE
    if not path.exists():
        return []
    out = []
    for number, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
        if not line.strip():
            continue
        try:
            out.append(json.loads(line))
        except ValueError as exc:
            raise RuntimeError(
                "%s line %d is not JSON (%s): the queue refuses to guess" % (path, number, exc)
            ) from None
    return out


def _append(common, event):
    with open(pathlib.Path(common) / QUEUE, "a", encoding="utf-8") as out:
        out.write(json.dumps(event, sort_keys=True) + "\n")


def record_batch_deferrals(common, text):
    """One `deferred` event (no entry number) per `deferred: lease <id>` line of `text`, the output of a batch started by hand (`land --batch-all`), so the reader of the queue sees what the newest batch deferred and why (an open area reads as `AREA_HOLD_RE`); the last line of an id wins. A queue entry's own batch records the same lease again, with its entry number, after it ends, and that later event stands. Returns the ids recorded."""
    reasons = {}
    for lease_id, why in DEFERRED_LINE_RE.findall(text):
        reasons[lease_id] = why.strip()
    for lease_id, why in reasons.items():
        _append(
            common,
            {
                "event": "deferred",
                "n": None,
                "id": lease_id,
                "why": why,
                "prepick": False,
                "at": _now(),
            },
        )
    return sorted(reasons)


def hold_areas(why):
    """Every open area a red-limit deferral reason names (`land_delta.blocked`: the first one, then each of `; it also touches the open area(s) ...`), or None for a reason that is no red-limit hold."""
    hold = AREA_HOLD_RE.match(why or "")
    if hold is None:
        return None
    areas = [hold.group(1)]
    also = AREA_ALSO_RE.search(why)
    if also is not None:
        areas.extend(AREA_ALSO_NAME_RE.findall(also.group(1)))
    return areas


def open_areas(common):
    """The areas the green marker of this checkout holds open (the values of its `open_delta`), read through `land_delta.parse_marker` as the batch reads it."""
    path = pathlib.Path(common) / worktree_land_run.GREEN_MARKER
    try:
        text = path.read_text(encoding="utf-8")
    except FileNotFoundError:
        return set()
    return set(land_delta.parse_marker(text).open_delta.values())


def lease_tree_bases(common, lease_id):
    """`(tree, {repo: base})` of the lease's record under `rediacc-worktrees/`, or None when there is no record or it names no tree or base (the batch refuses such a lease by name). A record that cannot be read, or whose path or base has the wrong shape, raises RuntimeError."""
    path = pathlib.Path(common) / RECORD_DIR / ("%s.json" % lease_id)
    if not path.is_file():
        return None
    try:
        record = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise RuntimeError("lease record %s cannot be read: %s" % (path, exc)) from None
    if not isinstance(record, dict) or not record.get("path") or not record.get("base"):
        return None
    try:
        tree = pathlib.Path(record["path"])
    except (TypeError, ValueError) as exc:
        raise RuntimeError("lease record %s has no readable path: %s" % (path, exc)) from None
    try:
        bases = dict(record["base"])
    except (TypeError, ValueError) as exc:
        raise RuntimeError("lease record %s has no readable base: %s" % (path, exc)) from None
    return tree, bases


def _still_unlanded(common, lease_id):
    """`worktree_land_run.lease_unlanded` for the main checkout `common` belongs to, or None when `common` is no checkout's `.git` or the reader cannot say."""
    common = pathlib.Path(common)
    if common.name != ".git":
        return None
    return worktree_land_run.lease_unlanded(common.parent, lease_id)


def lease_repair_trailers(common, ids):
    """The `Land-Repair:` areas the unlanded commits of the leases `ids` carry, read from each lease's record (its tree and per-repo base) with `git log <base>..HEAD`. A lease with no record, or a record naming no tree or base, carries none here (its batch refuses it by name); a record or log that cannot be read raises RuntimeError, so an enqueue never guesses an entry is no repair."""
    areas = set()
    for lease_id in ids:
        found = lease_tree_bases(common, lease_id)
        if found is None:
            continue  # no tree to read; the batch refuses the lease by name
        tree, bases = found
        named = _still_unlanded(common, lease_id)
        if named is not None:
            # Only a commit the lease still has to land can repair an area: the trailers of picks that already landed (a lease that carried repairs for other areas on its way) are no reason to start this entry first (worklist a43284ad: entry 1326 of landed lease 808 claimed family:ci-gate and family:ci-gen).
            for repo_tree, sha in named:
                out = git_bounded.run(
                    ["git", "-C", str(repo_tree), "log", "-1", "--format=%B", sha],
                    capture_output=True,
                    text=True,
                    errors="replace",
                )
                if out.returncode != 0:
                    raise RuntimeError(
                        "git log %s in %s failed: %s"
                        % (sha[:12], repo_tree, git_bounded.stderr_text(out))
                    )
                areas.update(worktree_land_run.LAND_REPAIR_RE.findall(out.stdout))
            continue
        for repo, base in sorted(bases.items()):
            out = git_bounded.run(
                ["git", "-C", str(tree / repo), "log", "--format=%B", "%s..HEAD" % base],
                capture_output=True,
                text=True,
                errors="replace",
            )
            if out.returncode != 0:
                raise RuntimeError(
                    "git log %s..HEAD in %s failed: %s"
                    % (base[:12], tree / repo, git_bounded.stderr_text(out))
                )
            areas.update(worktree_land_run.LAND_REPAIR_RE.findall(out.stdout))
    return areas


def empty_leases(common, ids):
    """The ids among `ids` whose lease record (tree and per-repo base, as `lease_repair_trailers` reads it) shows no commit beyond its base in the console tree or in any submodule. A lease with no record or no tree is not named here (its batch refuses it by name), and a log git cannot read leaves the lease unnamed, since `lease_repair_trailers` already refuses that enqueue by name."""
    empty = []
    for lease_id in ids:
        found = lease_tree_bases(common, lease_id)
        if found is None or not found[0].is_dir():
            continue
        tree, bases = found
        counts = []
        for repo, base in sorted(bases.items()):
            out = git_bounded.run(
                ["git", "-C", str(tree / repo), "rev-list", "--count", "%s..HEAD" % base],
                capture_output=True,
                text=True,
                errors="replace",
            )
            counts.append(int(out.stdout.strip() or 1) if out.returncode == 0 else 1)
        if counts and not any(counts):
            empty.append(lease_id)
    return empty


def rebasing_leases(common, ids):
    """`{lease id: repo}` of the leases among `ids` whose tree, in the console or a submodule of its record, has a rebase in progress (`rebase-merge` or `rebase-apply` under the git dir): its HEAD is mid-rebase, so what the batch would pick is not the lease's work. A lease with no record or tree, or a directory git cannot read, is not named here (the batch refuses a missing lease by name)."""
    found_in: dict[str, str] = {}
    for lease_id in ids:
        found = lease_tree_bases(common, lease_id)
        if found is None or not found[0].is_dir():
            continue
        tree, bases = found
        for repo in sorted(bases):
            for marker in ("rebase-merge", "rebase-apply"):
                out = git_bounded.run(
                    ["git", "-C", str(tree / repo), "rev-parse", "--git-path", marker],
                    capture_output=True,
                    text=True,
                    errors="replace",
                )
                if out.returncode != 0 or not out.stdout.strip():
                    continue
                where = pathlib.Path(out.stdout.strip())
                if not where.is_absolute():
                    where = tree / repo / where
                if where.is_dir():
                    found_in.setdefault(lease_id, repo)
    return found_in


def _git_names(cwd, *args):
    """The path lines `git -C <cwd> <args>` prints, as a set; RuntimeError names a failed git."""
    out = git_bounded.run(["git", "-C", str(cwd), *args], capture_output=True, text=True)
    if out.returncode != 0:
        raise RuntimeError(
            "git %s in %s failed: %s" % (" ".join(args), cwd, git_bounded.stderr_text(out))
        )
    return {line for line in out.stdout.splitlines() if line.strip()}


def shared_path_warnings(common, ids, root):
    """One `warn:` line per lease of `ids` whose changed paths (`git diff --name-only <base> HEAD` in its tree, per repo of its record) meet the paths of the commits landed on the development branch since that base (`git log --name-only <base>..HEAD` in the same repo of the main checkout `root`).
    Both reads pass `--no-renames`, so a rename names its old path as well as its new one (review 191ae50d.1), and the log passes `--diff-merges=first-parent`, so a landed merge also names the paths it changed itself against its first parent, which no side commit carries (review 191ae50d.2). A submodule's paths carry its directory. A lease with no record says nothing; a record or git that cannot be read is a `warn:` line of its own, since the warning never refuses an enqueue."""
    lines = []
    for lease_id in ids:
        try:
            found = lease_tree_bases(common, lease_id)
            if found is None:
                continue
            tree, bases = found
            shared = []
            for repo, base in sorted(bases.items()):
                mine = _git_names(tree / repo, "diff", "--name-only", "--no-renames", base, "HEAD")
                landed = _git_names(
                    pathlib.Path(root) / repo,
                    "log",
                    "--format=",
                    "--name-only",
                    "--no-renames",
                    "--diff-merges=first-parent",
                    "%s..HEAD" % base,
                )
                prefix = "" if repo == "." else "%s/" % repo
                shared += ["%s%s" % (prefix, p) for p in sorted(mine & landed)]
        except RuntimeError as exc:
            lines.append(
                "warn: lease %s: the paths it shares with commits landed since its base cannot be read: %s"
                % (lease_id, exc)
            )
            continue
        if shared:
            lines.append(
                "warn: lease %s shares %d path(s) with commits landed since its base: %s"
                % (lease_id, len(shared), ", ".join(shared))
            )
    return lines


def resolved_path(common, lease_id):
    """Where `refresh <id> --resolve` records the lease commits a hand resolution changed: `<git-common-dir>/rediacc-land-resolved/<id>.json`."""
    return pathlib.Path(common) / RESOLVED_DIR / ("%s.json" % lease_id)


def resolved_shas(common, lease_id):
    """The `new` shas of the lease's hand-resolution record (`{"lease", "at", "changed": [{"old", "new"}]}`), or None when it has none. A row whose `new` is null names a commit the refresh dropped as empty: it left no commit to review, so it adds no sha. A record that cannot be read or is mis-shaped (no list, a row with no `old` sha, a `new` neither a sha nor null) raises RuntimeError, so an enqueue never reads it as absent."""
    path = resolved_path(common, lease_id)
    if not path.is_file():
        return None
    try:
        doc = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise RuntimeError("%s cannot be read: %s" % (path, exc)) from None
    changed = doc.get("changed") if isinstance(doc, dict) else None
    if not isinstance(changed, list) or not all(_resolved_row(c) for c in changed):
        raise RuntimeError(
            "%s has no `changed` list of {old, new} shas (`new` null for a dropped commit)" % path
        )
    return [c["new"] for c in changed if c["new"] is not None]


def _resolved_row(row):
    """True for one well-formed `changed` row: an `old` sha, and a `new` sha or null (the refresh dropped the commit as empty)."""
    if not isinstance(row, dict) or not isinstance(row.get("old"), str) or not row["old"]:
        return False
    if "new" not in row:
        return False
    return row["new"] is None or (isinstance(row["new"], str) and bool(row["new"]))


def reviewed_shas(root, shas):
    """The shas of `shas` that hold a per-commit review record of the development branch in the main checkout `root`: a `<sha>.md` or a `clean.jsonl` line under `agent/reviews/<branch>/`, read through `wl_review.review_index`, the index the review verbs read. RuntimeError when `root` is on no branch."""
    paths.on_sys_path(paths.hooks_stop_dir(paths.CI_DIR.parent))
    wl_review = importlib.import_module("wl_review")
    branch = wl_review.current_branch(str(root))
    if not branch:
        raise RuntimeError("%s is on no branch, so its review records cannot be found" % root)
    by_sha, by_patch = wl_review.review_index(str(root), branch)
    held = {sha for sha in shas if sha in by_sha}
    # A rebased copy of a reviewed commit has the reviewed patch-id, and `wl_review.run_review` writes nothing for it, so the review the refusal asks for could never be recorded: the twin counts as reviewed.
    repos = [root, *sorted(p for p in (root / "private").glob("*") if (p / ".git").exists())]
    for sha in shas:
        if sha in held:
            continue
        for repo in repos:
            if _holds_commit(repo, sha):
                pid = wl_review.patch_id(str(repo), sha)
                # `git patch-id` ignores whitespace, so a matching id only nominates the reviewed commit; the twin counts only when its diff is byte-identical to that commit's (review 9b23024f.1: an indentation-only change is a real change in Python).
                if pid and pid in by_patch and _same_diff(repo, sha, by_patch[pid]):
                    held.add(sha)
                break
    return held


def _diff_body(repo, sha):
    """The commit's patch with its `index` lines and hunk offsets dropped (they name blob ids, which a rebase onto other parents keeps but a twin in another repo copy may print abbreviated), or None when git cannot show it."""
    done = git_bounded.run(
        ["git", "-C", str(repo), "show", "--format=", "--no-color", "--no-ext-diff", sha],
        capture_output=True,
        text=True,
        errors="replace",
    )
    if done.returncode != 0:
        return None
    # A rebase onto a grown tip moves the hunk offsets but not the change, so the `@@ -a,b +c,d @@` numbers and the section text git prints after them (the nearest preceding function line, which a tip that renamed it changes) are dropped too; the hunk body stays.
    return "\n".join(
        re.sub(r"^@@ -\d+(?:,\d+)? \+\d+(?:,\d+)? @@.*$", "@@", line)
        for line in done.stdout.splitlines()
        if not line.startswith("index ")
    )


def _same_diff(repo, sha, reviewed):
    """True when `sha` and the reviewed commit `reviewed`, both readable in `repo`, carry byte-identical patches apart from their `index` lines."""
    mine = _diff_body(repo, sha)
    return mine is not None and mine == _diff_body(repo, reviewed)


def _holds_commit(repo, sha):
    """True when the git repo at `repo` holds the commit `sha`."""
    done = git_bounded.run(
        ["git", "-C", str(repo), "cat-file", "-e", "%s^{commit}" % sha],
        capture_output=True,
    )
    return done.returncode == 0


def review_command(common, lease_id, me, root, sha):
    """The command that reviews the lease commit `sha`. A commit the lease's console tree holds (or one no lease tree can be found for) gets the worklist form `worklist.py --review-run <me> <sha>`; a commit only a submodule under `private/` of the lease tree holds (`worklist.py --review-run` looks in the main checkout, where it is unknown) gets `wl_review.py --run <sha> --branch <branch> --repo <lease tree>/private/<name>`. The review record lands under `agent/reviews/<branch>/` either way."""
    found = lease_tree_bases(common, lease_id)
    tree = found[0] if found else None
    if tree is not None and tree.is_dir() and not _holds_commit(tree, sha):
        for sub in sorted((tree / "private").glob("*")):
            if (sub / ".git").exists() and _holds_commit(sub, sha):
                paths.on_sys_path(paths.hooks_stop_dir(paths.CI_DIR.parent))
                branch = importlib.import_module("wl_review").current_branch(str(root))
                return (
                    "`python3 .claude/hooks/stop/wl_review.py --run %s --branch %s --repo %s`"
                    % (
                        sha,
                        branch or "<branch>",
                        sub,
                    )
                )
    return "`python3 .claude/hooks/stop/worklist.py --review-run %s %s`" % (me, sha)


def resolved_review_refusal(common, ids, me, root, reviewed=None):
    """Why the hand-resolved leases of `ids` cannot be queued, or "" when they can. A lease with a hand-resolution record (`resolved_shas`) is admitted only when every commit the resolution changed holds a review record (`reviewed(root, shas)`, default `reviewed_shas`); the refusal names each missing sha with the command that reviews it (`review_command`: the worklist `--review-run` form for a console commit, the `wl_review.py --run ... --repo <lease tree>/private/<name>` form for a commit only a submodule of the lease holds). The record is the fresh-review half of operator ruling #8c525042 item 3; its narrow-record half has no record to read yet (a `--narrow` run in a lease writes no receipt)."""
    reviewed = reviewed_shas if reviewed is None else reviewed
    missing = []
    for lease_id in ids:
        try:
            shas = resolved_shas(common, lease_id)
            if not shas:
                continue
            have = set(reviewed(root, shas))
        except (RuntimeError, OSError, ImportError) as exc:
            return "lease %s was resolved by hand and its reviews cannot be read: %s" % (
                lease_id,
                exc,
            )
        missing += [(lease_id, sha) for sha in shas if sha not in have]
    if not missing:
        return ""
    return (
        "a hand resolution changed these lease commits, and each needs a fresh review before it lands: %s; run %s, then queue it again"
        % (
            ", ".join("%s %s" % (lease_id, sha[:12]) for lease_id, sha in missing),
            "; ".join(review_command(common, lease_id, me, root, sha) for lease_id, sha in missing),
        )
    )


def _live_repair(entry, opened):
    """True when `entry` repairs an area `opened` holds (`all` repairs any)."""
    areas = set(entry.get("repairs") or ())
    return bool(opened) and bool(areas & (opened | {worktree_land_run.REPAIR_ALL}))


def _start_order(entries, opened):
    """The pending entries of `entries` in the order the drainer starts them: live repairs first, then the lead's priority landings (`priority`, PLAN-land-queue-speed-2.md QS3), then the conflict retries (`retry`), then the rest, each group in enqueue order. The remainder of a split entry (`_split_head`) keeps the place of the entry it came from (`order`), ahead of entries queued after that one."""
    pending = sorted(
        (e for e in entries if e["state"] == "pending"), key=lambda e: e.get("order", e["n"])
    )
    repairs = [e for e in pending if _live_repair(e, opened)]
    firsts = [e for e in pending if e not in repairs and e.get("priority")]
    retries = [e for e in pending if e not in repairs and e not in firsts and e.get("retry")]
    early = repairs + firsts + retries
    return early + [e for e in pending if e not in early]


def _is_forwarded_name(name):
    return name in FORWARDED_ENV_NAMES or name.startswith(FORWARDED_ENV_PREFIXES)


def forwarded_env_names(environ=None):
    """The break-glass style names `environ` (default: this process's) carries, sorted; values are never read out."""
    return sorted(n for n in (os.environ if environ is None else environ) if _is_forwarded_name(n))


def entry_env(entry, base=None):
    """`(env, missing)` for one entry's subprocesses: `base` (default: this process's environment) with every forwarded name removed except the ones the entry recorded, and the recorded names `base` does not hold."""
    env = dict(os.environ if base is None else base)
    recorded = set(entry.get("env") or [])
    for name in [n for n in env if _is_forwarded_name(n) and n not in recorded]:
        del env[name]
    return env, sorted(n for n in recorded if n not in env)


def fold(common):
    """`{n: entry}` in enqueue order, each with `state` pending, running or done."""
    entries = {}
    for ev in _events(common):
        kind, n = ev.get("event"), ev.get("n")
        if kind == "enqueue":
            entries[n] = dict(ev, state="pending")
        elif kind == "split" and n in entries:
            # `_split_head`: the entry keeps its first `BATCH_LEASE_CAP` ids, and its then-step and task move to the remainder entry.
            entries[n].update(ids=list(ev.get("ids") or ()), then=ev.get("then"))
            entries[n].pop("task", None)
        elif kind == "promote" and n in entries:
            # `enqueue` of a pending lease with `--repair`: the entry becomes that area's repair, as if it had been queued so.
            entries[n]["repair"] = ev.get("repair")
            entries[n]["repairs"] = sorted(
                set(entries[n].get("repairs") or ()) | set(ev.get("repairs") or ())
            )
        elif kind == "start" and n in entries:
            entries[n]["state"] = "running"
        elif kind == "batch" and n in entries:
            entries[n]["batch_rc"] = ev.get("rc")
        elif kind == "done" and n in entries:
            entries[n].update(state="done", rc=ev.get("rc"), why=ev.get("why", ""))
    return entries


def queued_flagged_repairs(common, ids):
    """`{lease id: area}` for the leases `ids` that a live queue entry (pending or running, its batch not over) carries `--repair <area>` for. A batch started by hand (`land --batch-all`) reads it like the `REDIACC_LAND_REPAIR` mark the drainer hands its own batches, so a repair queued with `--repair` never waits on the area it repairs (worklist #91b1213e: entry 1042 repair family:ci-account, deferred by batch-all 7)."""
    wanted = set(ids)
    found = {}
    for entry in fold(common).values():
        if entry["state"] == "done" or "batch_rc" in entry or not entry.get("repair"):
            continue
        for lease_id in entry["ids"]:
            if lease_id in wanted:
                found[lease_id] = entry["repair"]
    return found


def batch_stop(text):
    """The match of the batch's own first `refused:` or `stop:` line, the refresh transcripts of single leases (`REFRESH_BLOCK_RE`) left out, or None."""
    return STOP_LINE_RE.search(REFRESH_BLOCK_RE.sub("", text))


def batch_outcome(text, ids, rc):
    """`(landed ids, {id: reason})` of one batch over `ids` from its log `text` and exit code `rc`.

    A `deferred: lease <id>` line defers that lease with the line's reason (the last line of an id wins); a `step picks <id> rc=0` line lands it, and so does a `dropped: lease <id>: landed and collected` line (`default_batch`). A batch that exits 0 lands every lease it did not defer. A batch that exits non-zero leaves a lease it neither picked nor deferred unlanded, and that lease is deferred with the batch's own first `refused:` or `stop:` line (`batch_stop`), so it is never dropped in silence."""
    wanted = set(ids)
    deferred = {}
    for lease_id, why in DEFERRED_LINE_RE.findall(text):
        if lease_id in wanted:
            deferred[lease_id] = why.strip()
    picked = {i for i in PICKED_LINE_RE.findall(text) if i in wanted}
    picked |= {i for i in DROPPED_LINE_RE.findall(text) if i in wanted}
    landed = [i for i in ids if i in picked and i not in deferred]
    if rc == 0:
        landed = [i for i in ids if i not in deferred]
        return landed, deferred
    stop = batch_stop(text)
    why = "the batch exited %d before picking it%s" % (
        rc,
        ": %s" % stop.group("line") if stop else NO_STOP_LINE,
    )
    for lease_id in ids:
        if lease_id not in picked and lease_id not in deferred:
            deferred[lease_id] = why
    return landed, deferred


def _record_exists(common, lease_id):
    return (pathlib.Path(common) / RECORD_DIR / ("%s.json" % lease_id)).is_file()


def deferred_leases(common):
    """`{lease id: {"n", "why", "at", "log"}}` of the leases a batch deferred that are still out: not landed by a later batch, not queued again, and with a lease record under `rediacc-worktrees/` (a landed and collected lease has none)."""
    out: dict[str, Any] = {}
    for ev in _events(common):
        kind = ev.get("event")
        if kind == "enqueue":
            for lease_id in ev.get("ids") or ():
                out.pop(lease_id, None)
        elif kind == "landed":
            out.pop(ev.get("id"), None)
        elif kind == "deferred" and ev.get("id"):
            out[ev["id"]] = {
                "n": ev.get("n"),
                "why": ev.get("why", ""),
                "at": ev.get("at", ""),
                "prepick": bool(ev.get("prepick")),
                "log": str(log_path(common, ev["n"])) if isinstance(ev.get("n"), int) else "",
            }
    return {k: v for k, v in out.items() if _record_exists(common, k)}


def set_aside_ids(common, entries=None):
    """The lease ids the running batch has already set aside (worklist a43284ad, entry 1459: batch 1457 set lease d778be9d-1423 aside at 10:27Z and the lease stayed "running" until 10:42Z, so `land --queue` refused it): a `deferred` event under any entry that names a lease a running entry holds (the floor's, `floor_reds`, written before the batch starts, or a later batch's that merged the entry; a later `enqueue` of the id forgets it) or a `deferred: lease <id>` line in a running entry's log (`worktree_land_run._deferred_line`, final for that batch: `batch_outcome` lets the deferral win over any pick). Such a lease no longer belongs to its entry and can be queued again at once; the batch's other leases stay held."""
    entries = fold(common) if entries is None else entries
    running = {n: e for n, e in entries.items() if e["state"] == "running" and "batch_rc" not in e}
    held = {lease_id for e in running.values() for lease_id in e.get("ids") or ()}
    if not held:
        return set()
    found: set[str] = set()
    for ev in _events(common):
        if ev.get("event") == "enqueue":
            found.difference_update(ev.get("ids") or ())  # queued again after an older deferral
        elif ev.get("event") == "deferred" and ev.get("id") in held:
            found.add(ev["id"])  # under any entry (lease 1494)
    for n in running:
        try:
            text = log_path(common, n).read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        found.update(
            lease_id for lease_id, _why in DEFERRED_LINE_RE.findall(text) if lease_id in held
        )
    return found


def queued_ids(common):
    """The lease ids of every entry whose batch has not run yet or still runs (pending, or running with no `batch` event), less the leases the running batch has already set aside (`set_aside_ids`) unless a pending entry holds them again."""
    entries = fold(common)
    aside = set_aside_ids(common, entries)
    return {
        lease_id
        for entry in entries.values()
        if entry["state"] != "done" and "batch_rc" not in entry
        for lease_id in entry.get("ids") or ()
        if entry["state"] == "pending" or lease_id not in aside
    }


# `worktree_land_run` names a lease whose gate turned red after its picks with this line; a deferral, an UNJUDGED lease and a `stop:` have their own.
POST_PICK_RED_RE = re.compile(r"^red: lease \S+: ", re.MULTILINE)


# A gc row that keeps a lease because it holds unlanded commits (`worktree gc` rule 4), and the summary's list of the leases that failed after the check.
GC_UNLANDED_KEEP_RE = re.compile(r"^\s+KEEP\s+(\S+)\s+rule 4: .*unlanded commit", re.MULTILINE)
GC_FAILED_RE = re.compile(r"^step gc (\S+) rc=[1-9]", re.MULTILINE)
FAILED_AFTER_CHECK_RE = re.compile(r"\d+ failed after the check(?: \(([^)]*)\))?")
UNJUDGED_LINE_RE = re.compile(r"^unjudged: lease ", re.MULTILINE)


def late_commit_keeps(text):
    """The lease ids whose only failure after the check was `worktree gc` keeping the lease for unlanded commits (rule 4), sorted; empty when the batch failed anything else. The picks took the commits of the lease's snapshot, so commits gc still finds arrived after it (2026-12-21, batch 2856: lease d778be9d-1451 gained two commits while it landed). The batch's own summary names the leases that failed after the check; each must have a `step gc <id> rc=` failure and a rule 4 KEEP row, a `stop:` or `refused:` line or an unjudged lease voids the reading, and so does any other id in the summary."""
    hit = FAILED_AFTER_CHECK_RE.search(text)
    if not hit or not hit.group(1):
        return []
    failed = set(hit.group(1).split())
    kept = set(GC_UNLANDED_KEEP_RE.findall(text)) & set(GC_FAILED_RE.findall(text))
    if failed != kept or batch_stop(text) or UNJUDGED_LINE_RE.search(text):
        return []
    return sorted(failed)


def size_outcome(rc, path):
    """What one batch says about the mixed-batch size (PLAN-land-queue-speed-2.md QS5): False when the post-pick red stayed with the batch, that is two or more `red: lease` lines (the blame could not single out one lease), the one outcome that halves the limit; True when it picked and exited 0, or exited non-zero only because `worktree gc` kept leases that gained commits after the pick snapshot (`late_commit_keeps`, worklist #407efcec: that batch's size did not cause it, and it pinned the limit at 2); None otherwise, which leaves the limit alone: a log with no pick (a batch held or refused before picking), a batch whose red was pinned on exactly one lease (one `red: lease` line: that lease stays deferred, the rest landed, and the batch's size did not cause it), or a batch that picked and exited non-zero with no post-pick red (a deferral, an UNJUDGED lease, a `stop:`, any other failure after the check). An unreadable log is None."""
    try:
        text = pathlib.Path(path).read_text(encoding="utf-8", errors="replace")
    except OSError:
        return None
    if not re.search(r"^step pick ", text, re.MULTILINE):
        return None
    reds = len(POST_PICK_RED_RE.findall(text))
    if reds >= 2:
        return False
    if reds == 1:
        return None
    if rc == 0 or (rc != 0 and late_commit_keeps(text)):
        return True
    return None


def requeue_late_commit_leases(common, n, entry, path):
    """After batch `n`: each lease `late_commit_keeps` reads from its log is queued again as a new entry of the batch's session, checkout and env names, unless an entry already holds it, and the reason goes to the batch log and the drainer log. Returns the new entry number or None."""
    try:
        text = pathlib.Path(path).read_text(encoding="utf-8", errors="replace")
    except OSError as exc:
        _drainer_log(
            common, "late-commits: the batch log of entry %d cannot be read: %s" % (n, exc)
        )
        return None
    late = late_commit_keeps(text)
    if not late:
        return None
    made = None
    with _flock(pathlib.Path(common) / QUEUE_LOCK):
        held = queued_ids(common)
        ids = [i for i in late if i not in held]
        if ids:
            made = max(fold(common), default=0) + 1
            _append(
                common,
                {
                    "event": "enqueue",
                    "n": made,
                    "ids": ids,
                    "me": entry["me"],
                    "then": None,
                    "env": list(entry.get("env") or ()),
                    "root": entry["root"],
                    "enqueued_at": _now(),
                    "retry": "late commits: gc kept the lease after entry %d, which landed its pick snapshot"
                    % n,
                },
            )
    line = (
        "late-commits: lease(s) %s gained commits after the pick snapshot of entry %d, so gc kept them; %s"
        % (
            " ".join(late),
            n,
            "queued again as entry %d" % made if made else "an entry already holds them",
        )
    )
    with open(path, "a", encoding="utf-8") as out:
        out.write(line + "\n")
    _drainer_log(common, line)
    return made


def _record_outcome(common, n, ids, rc, path):
    """Append a `landed` or `deferred` event per lease of the batch, read from its log; called holding the queue lock. Returns the batch's `{id: reason}` deferrals."""
    try:
        text = pathlib.Path(path).read_text(encoding="utf-8", errors="replace")
    except OSError as exc:
        text = ""  # the rc stays the batch's own: a green batch landed every lease, a red one defers the unpicked
        with open(path, "a", encoding="utf-8") as out:
            out.write("land queue: the batch log could not be read (%s)\n" % exc)
    landed, deferred = batch_outcome(text, ids, rc)
    # A lease the batch set aside and that was queued again while the batch still ran (`set_aside_ids`) is in a pending entry now: listing it deferred too would show it both queued and deferred and let the drainer's own requeues and retries queue it a second time.
    pending = {
        lease_id
        for entry in fold(common).values()
        if entry["state"] == "pending"
        for lease_id in entry.get("ids") or ()
    }
    deferred = {k: v for k, v in deferred.items() if k not in pending}
    # A refusal before any pick: no `step picks` line in the whole batch log.
    prepick = PICKED_LINE_RE.search(text) is None
    for lease_id in landed:
        _append(common, {"event": "landed", "n": n, "id": lease_id, "at": _now()})
    for lease_id in ids:
        if lease_id in deferred:
            _append(
                common,
                {
                    "event": "deferred",
                    "n": n,
                    "id": lease_id,
                    "why": deferred[lease_id],
                    "prepick": prepick and PREPICK_RE.match(deferred[lease_id]) is not None,
                    "at": _now(),
                },
            )
    return deferred


def parse_then(text):
    """`(step, targets or None)` for a `--then` value, or QueueRefusedError naming what is wrong."""
    step, _, targets = text.partition(":")
    if step != "proof-cycle" or (":" in text and not targets):
        raise QueueRefusedError("--then takes proof-cycle or proof-cycle:<targets>, not %r" % text)
    if targets:
        bad = [t for t in targets.split(",") if t not in THEN_TARGETS]
        if bad:
            raise QueueRefusedError(
                "--then proof-cycle names %s, and the targets are %s"
                % (", ".join(bad), ", ".join(THEN_TARGETS))
            )
    return step, targets or None


def entry_phase(common, entry):
    """What an open entry is doing right now, read from the events, the drainer lock and the entry's log: `queued` (no start event), `running` (started, log written, drainer alive), `starting` (started, drainer alive, no log yet) or `orphaned` (marked running while no drainer holds the lock, so the next drainer closes it)."""
    if entry["state"] == "pending":
        return "queued"
    if not _drainer_alive(common):
        return "orphaned"
    return "running" if log_path(common, entry["n"]).exists() else "starting"


def drainer_note(common):
    """A plain line on a drainer that is not holding the lock: restarting for new code, or stopped. Empty while it runs."""
    if _drainer_alive(common):
        return ""
    last = ""
    try:
        lines = (_log_dir(common) / DRAINER_LOG).read_text(encoding="utf-8").splitlines()
        last = lines[-1] if lines else ""
    except OSError:
        pass
    if "restarting" in last and "restart failed" not in last:
        return "restarting (last drainer log line: %s)" % last
    return "stopped%s" % (" (last drainer log line: %s)" % last if last else "")


def _drainer_alive(common):
    with _flock(pathlib.Path(common) / DRAINER_LOCK, blocking=False) as held:
        return held is None


def batch_all_refusal(root, ids, me):
    """The refusal text for a hand `land --batch-all` while the drainer of `root`'s git common dir runs, else "" (operator ruling ASKED:2026-12-09T13:53Z, item #98a26e6f). Two landers in one checkout void each other's readings: a hand batch moved the checkout under a drainer batch and 141 of its gates lost their base reading (queue log 995). The text names the drainer's lock and log and the ready `--queue` line for `ids`. With no drainer running `--batch-all` stays the way to clear a backlog. The drainer's own batches are `land --batch <ids>` (`default_batch`) and never come here. Raises RuntimeError when the common dir cannot be read, so a blind reading never lands."""
    try:
        common = common_dir(root)
    except RuntimeError as exc:
        raise RuntimeError(
            "--batch-all cannot tell whether the land-queue drainer runs, so nothing landed: %s"
            % exc
        ) from None
    if not _drainer_alive(common):
        return ""
    return (
        "--batch-all lands nothing while the land-queue drainer runs (lock %s, log %s): two landers "
        "in one checkout void each other's gate readings (land-queue log 995: a hand batch moved the "
        "checkout under a drainer batch and 141 gates lost their base reading). Queue the leases "
        "instead, and the drainer lands them in batches of at most %d:\n"
        "  ./run.sh worktree land --queue %s --me %s\n"
        "  ./run.sh worktree land --queue --status   shows what the drainer runs\n"
        "--batch-all runs again once no drainer runs."
        % (
            common / DRAINER_LOCK,
            common / LOG_DIR / DRAINER_LOG,
            BATCH_LEASE_CAP,
            " ".join(ids),
            me,
        )
    )


def queue_root(common):
    """The checkout every batch of the queue runs in: the caller's tree when it is a main checkout, else the main checkout that owns `common`, its parent. A `land --queue` typed in a lease tree (whose `.git` is a file) used to record the lease as the entry's root, so the drainer ran `land --batch` there and the batch refused it as a lease tree (item #4f12b868, entries 383 and 385). Raises QueueRefusedError when `common` is no checkout's `.git` directory."""
    root = pathlib.Path(paths.repo_root())
    if (root / ".git").is_dir():
        return root
    common = pathlib.Path(common).resolve()
    main = common.parent
    if common.name != ".git" or (main / ".git").resolve() != common or not common.is_dir():
        raise QueueRefusedError(
            "%s sits in no main checkout: its git common dir %s is not the .git directory of a checkout, so nothing was queued"
            % (root, common)
        )
    return main


def _spawn_drainer(common):
    """Start the detached drainer, under its watchdog (`watch`), in the main checkout of `common` (`queue_root`): the module of that checkout, with its `.ci` on the path, so a lease that enqueues never starts a drainer running its own tree's code."""
    root = queue_root(common)
    ci_dir = str(root / ".ci")
    env = dict(os.environ, PYTHONPATH=ci_dir + os.pathsep + os.environ.get("PYTHONPATH", ""))
    subprocess.Popen(
        watch_argv(common),
        cwd=str(root),
        env=env,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        start_new_session=True,
    )


def _promote_pending(common, entries, ids, repair, repairs):
    """The number of the one pending entry that holds every id of `ids`, after a `promote` event marks it the repair of `repair` (called holding the queue lock; `repairs` adds the trailer areas read at enqueue), so `--repair` on a lease that is already queued moves its entry ahead (worklist #4dc574cf: 80 pending entries, the fixes among them queued without `--repair` and refused as "already queued"). None when the ids sit in no open entry, or in a running one or several, or only part of them in one: the duplicate check then refuses as it does without `--repair`, a running entry untouched."""
    holders = {
        n
        for n, entry in entries.items()
        if entry["state"] != "done" and "batch_rc" not in entry
        for lease_id in ids
        if lease_id in entry["ids"]
    }
    if len(holders) != 1:
        return None
    (n,) = holders
    entry = entries[n]
    if entry["state"] != "pending" or not set(ids) <= set(entry["ids"]):
        return None
    _append(
        common,
        {
            "event": "promote",
            "n": n,
            "repair": repair,
            "repairs": sorted(set(repairs) | {repair}),
            "at": _now(),
        },
    )
    return n


def lease_id_of(raw):
    """A queue id as its lease id: an id typed as the lease's tree path (relative or absolute, with or without a trailing slash, `.claude/worktrees/<id>`) names the lease by the path's last part (entry 1687 stored `.claude/worktrees/d778be9d-1560` and its batch refused `no lease record`; entry 1634 did the same with an absolute path). The same rule as `wl_landqueue._lease_id`."""
    text = str(raw).rstrip("/")
    return text.rsplit("/", 1)[-1] if "/" in text else text


def unrecorded_leases(common, ids):
    """The ids among `ids` with no lease record under `rediacc-worktrees/`: the batch would refuse each by name, so `--queue` refuses it before queueing."""
    return [i for i in ids if not (pathlib.Path(common) / RECORD_DIR / ("%s.json" % i)).is_file()]


def enqueue(
    common,
    ids,
    me,
    then,
    spawn=_spawn_drainer,
    task=None,
    repair=None,
    trailers=None,
    shared=None,
    resolved=None,
    empty=None,
    keep=False,
    rebasing=None,
    remarked=None,
    priority=False,
):
    """Append one entry and start a drainer when none runs; `priority` (QS3) starts it right after the live repairs; returns its number.
    `repair` is the `--repair` area; `trailers(common, ids)` reads the leases' `Land-Repair:` areas (default `lease_repair_trailers`); `resolved(common, ids, me, root)` is the hand-resolution refusal (default `resolved_review_refusal`), and `shared(common, ids, root)` the shared-path warning lines (default `shared_path_warnings`), printed once the entry is queued.
    `empty(common, ids)` names the leases holding no unlanded commit (default `empty_leases`); one refuses the enqueue.
    `rebasing(common, ids)` names the leases with a rebase in progress (default `rebasing_leases`); one refuses the enqueue too.
    A `remarked` list receives the entry number when `--repair` re-marked a pending entry instead of queueing a new one."""
    common = pathlib.Path(common)
    root = queue_root(common)
    ids = [lease_id_of(i) for i in ids]
    if then:
        parse_then(then)
    if task and not then:
        raise QueueRefusedError("--task needs --then: only the then-step carries it")
    repeated = sorted({i for i in ids if ids.count(i) > 1})
    if repeated:
        raise QueueRefusedError("a lease id is named more than once: %s" % ", ".join(repeated))
    if repair is not None:
        if "," in repair:
            raise QueueRefusedError(
                "--repair %s: --repair takes one area; queue the lease with its main area and let the other areas ride its `Land-Repair:` trailers, one line per area"
                % repair
            )
        opened = open_areas(common)
        if not opened or (repair != worktree_land_run.REPAIR_ALL and repair not in opened):
            raise QueueRefusedError(
                "--repair %s: the green marker holds %s, so there is nothing for it to repair"
                % (
                    repair,
                    "these areas open: %s" % ", ".join(sorted(opened))
                    if opened
                    else "no area open",
                )
            )
    nothing = (empty_leases if empty is None else empty)(common, ids)
    if nothing:
        raise QueueRefusedError(
            "lease %s holds no commit beyond the live branch, so nothing was queued: commit in the lease first"
            % ", ".join(nothing)
        )
    stopped = (rebasing_leases if rebasing is None else rebasing)(common, ids)
    if stopped:
        raise QueueRefusedError(
            "lease %s has a rebase in progress (%s), so nothing was queued: finish it with `worktree refresh <id> --resolve`, or drop it with `--abort`"
            % (
                ", ".join(sorted(stopped)),
                ", ".join(
                    "%s in %s" % (i, "the console" if r == "." else r)
                    for i, r in sorted(stopped.items())
                ),
            )
        )
    try:
        repairs = set((trailers or lease_repair_trailers)(common, ids))
    except RuntimeError as exc:
        raise QueueRefusedError(
            "the Land-Repair: trailers of %s cannot be read, so nothing was queued: %s"
            % (" ".join(ids), exc)
        ) from None
    if repair is not None:
        repairs.add(repair)
    refusal = (resolved_review_refusal if resolved is None else resolved)(common, ids, me, root)
    if refusal:
        raise QueueRefusedError(refusal)
    warnings = (shared_path_warnings if shared is None else shared)(common, ids, root)
    with _flock(common / QUEUE_LOCK):
        entries = fold(common)
        if repair is not None:
            promoted = _promote_pending(common, entries, ids, repair, repairs)
            if promoted is not None:
                if remarked is not None:
                    remarked.append(promoted)
                return promoted
        aside = set_aside_ids(common, entries)
        for n, entry in entries.items():
            if entry["state"] == "done" or "batch_rc" in entry:
                continue  # the batch is over, so its ids hold nothing even while the then-step runs
            for lease_id in ids:
                if entry["state"] == "running" and lease_id in aside:
                    continue  # the running batch set it aside, so its entry holds it no longer
                if lease_id in entry["ids"]:
                    phase = entry_phase(common, entry)
                    raise QueueRefusedError(
                        "%s is already %s in entry %d (%s)%s"
                        % (
                            lease_id,
                            {
                                "queued": "queued",
                                "running": "running",
                                "starting": "running",
                                "orphaned": "started",
                            }[phase],
                            n,
                            log_path(common, n),
                            {
                                "queued": "",
                                "running": "",
                                "starting": "; started, its log is not written yet",
                                "orphaned": "; the drainer that started it is not running, so the entry is stale: the next drainer closes it and the lease can then be queued again",
                            }[phase]
                            + (
                                "; --repair cannot be promoted onto an entry already started, it is left alone"
                                if repair is not None and phase != "queued"
                                else ""
                            ),
                        )
                    )
        n = max(entries, default=0) + 1
        event = {"event": "enqueue", "n": n, "ids": list(ids), "me": me, "then": then}
        if task:
            event["task"] = task
        if repair is not None:
            event["repair"] = repair
        if keep:
            event["keep"] = list(ids)
        if priority:
            event["priority"] = True
        if repairs:
            event["repairs"] = sorted(repairs)
        event["env"] = forwarded_env_names()
        _append(common, dict(event, root=str(root), enqueued_at=_now()))
        starts = not _drainer_alive(common)
    for line in warnings:
        log.warn(line)
    if starts:
        try:
            spawn(common)
        except (OSError, subprocess.SubprocessError) as exc:
            why = "drainer could not start: %s" % exc
            with _flock(common / QUEUE_LOCK):
                _append(common, {"event": "done", "n": n, "rc": None, "why": why, "at": _now()})
            raise QueueRefusedError(
                "%s (entry %d is closed, nothing was queued)" % (why, n)
            ) from None
    return n


def _tail(text, limit=FLOOR_TAIL):
    """The last `limit` characters of `text` on one line."""
    return " ".join((text or "").split())[-limit:]


def lease_author(common, lease_id):
    """The writer agent id of the lease's record (`agent`, the id its spawn-track item names), or ""."""
    try:
        record = json.loads(
            (pathlib.Path(common) / RECORD_DIR / ("%s.json" % lease_id)).read_text(encoding="utf-8")
        )
    except (OSError, ValueError):
        return ""
    return str(record.get("agent") or "") if isinstance(record, dict) else ""


def default_floor(tree, base=None):
    """`(rc, output)` of `verify-changed.ts --changed` in the lease's own tree, whose change set it reads from the lease record (WC4), under the one-heavy-run wrapper. A dependency group's combined tree has no record, so its change set is read against `base` (`CombinedFloorTree`)."""
    proc_ = subprocess.run(
        [
            sys.executable,
            ".ci/rediacc_ci/dev/lease_weight.py",
            "--heavy",
            ".",
            "npx",
            "tsx",
            "scripts/ci-runner/verify-changed.ts",
            "--changed",
            # The floor's own deadline, inside the subprocess bound: without it verify-changed applies its 600 s default and a 7 to 12 minute floor ends rc=124 (2026-12-15: leases 1536, 1702 and 1713 deferred on that alone).
            "--timeout",
            str(FLOOR_DEADLINE),
            # The queue's floor lifts the writer's 60-file pytest cap: past 200 files, past the time budget (or under a FULL verdict) it runs the nearest tiers that fit and defers the rest to the batch gate in DEFERRAL_FILE, with the grant's share of xdist workers.
            "--queue-floor",
            "--pytest-workers",
            str(FLOOR_PYTEST_WORKERS),
            "--queue-budget",
            str(FLOOR_PYTEST_BUDGET),
            *(["--base", base] if base else []),
        ],
        cwd=str(tree),
        capture_output=True,
        text=True,
        errors="replace",
        timeout=FLOOR_TIMEOUT,
        check=False,
    )
    return proc_.returncode, proc_.stdout + proc_.stderr


def lease_deferral(tree):
    """The deferral record `verify-changed.ts --queue-floor` wrote in the git dir of the lease tree `tree` (DEFERRAL_FILE), when it names the tree's HEAD; None when none is written, it cannot be read, or it names another commit (a stale run's)."""
    out = git_bounded.run(
        ["git", "-C", str(tree), "rev-parse", "--absolute-git-dir", "HEAD"],
        capture_output=True,
        text=True,
        errors="replace",
    )
    # One path per line, split on "\n" alone: a git dir whose path holds a space, form feed, U+0085 or U+2028 stays whole (`splitlines` cuts at those).
    parts = out.stdout.rstrip("\n").split("\n") if out.returncode == 0 else []
    if len(parts) != 2:
        return None
    try:
        doc = json.loads((pathlib.Path(parts[0]) / DEFERRAL_FILE).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    if not isinstance(doc, dict) or not isinstance(doc.get("files"), list):
        return None
    return doc if doc.get("sha") == parts[1] else None


def _deferrals_path(common):
    return _log_dir(common) / DEFERRALS_PENDING


def pending_deferrals(common):
    """`{lease id: row}` of the deferrals no green batch gate has covered (DEFERRALS_PENDING); each row carries `n`, `sha`, `count`, `ci_full` and `landed`. Empty when none is written or it cannot be read."""
    try:
        doc = json.loads(_deferrals_path(common).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return {}
    rows = doc.get("leases") if isinstance(doc, dict) else None
    return {k: v for k, v in rows.items() if isinstance(v, dict)} if isinstance(rows, dict) else {}


def _write_deferrals(common, rows):
    path = _deferrals_path(common)
    if not rows:
        path.unlink(missing_ok=True)
        return
    path.parent.mkdir(parents=True, exist_ok=True)
    scratch = path.with_name("%s.%d.tmp" % (path.name, os.getpid()))
    scratch.write_text(json.dumps({"leases": rows}, indent=2, sort_keys=True), encoding="utf-8")
    os.replace(scratch, path)


def deferral_summary(rows):
    """One phrase naming the deferred test files of `rows` and their leases, or "" for none."""
    if not rows:
        return ""
    total = sum(int(r.get("count") or 0) for r in rows.values())
    return "%d deferred test file(s) of lease(s) %s" % (total, " ".join(sorted(rows)))


def settle_deferrals(common, landed, dropped):
    """After a batch: the rows of `landed` leases are marked landed (the batch gate now owes them), the rows of `dropped` leases (deferred by the batch, their floor runs again when queued) are removed. Called holding the queue lock; returns the landed rows still uncovered."""
    rows = pending_deferrals(common)
    for lease_id in dropped:
        rows.pop(lease_id, None)
    for lease_id in landed:
        if lease_id in rows:
            rows[lease_id]["landed"] = True
    _write_deferrals(common, rows)
    return {k: v for k, v in rows.items() if v.get("landed")}


def close_deferrals(common, leases, gate_rc, refused=None):
    """Close the deferrals of `leases` once the batch gate ran green over them: `gate_rc` is the exit code of the `npm run ci:quick` run with a receipt the push guard admits, or None when no gate ran, and `refused` the push guard's reason when that run's receipt was not admitted (a green exit then covers nothing). Returns `(closed rows, "")`, or `({}, why)` with every row kept when the gate did not run or was red: a deferral is green only through the gate that covers it."""
    with _flock(pathlib.Path(common) / QUEUE_LOCK):
        rows = pending_deferrals(common)
        mine = {k: rows[k] for k in leases if k in rows}
        if not mine:
            return {}, ""
        if gate_rc is None:
            return {}, "the batch gate did not run, so %s stay uncovered" % deferral_summary(mine)
        if refused:
            return {}, "the batch gate's receipt was refused (%s), so %s stay uncovered" % (
                refused,
                deferral_summary(mine),
            )
        if gate_rc != 0:
            return {}, "the batch gate exited %d, so %s stay uncovered" % (
                gate_rc,
                deferral_summary(mine),
            )
        for k in mine:
            rows.pop(k, None)
        _write_deferrals(common, rows)
        return mine, ""


def default_canary(entry):
    """`(rc, output)` of one `packages/shared` build in the queue's checkout; (0, "") where the checkout has no such package."""
    shared = pathlib.Path(entry["root"]) / "packages" / "shared"
    if not (shared / "package.json").is_file():
        return 0, ""
    proc_ = subprocess.run(
        ["npm", "run", "build"],
        cwd=str(shared),
        capture_output=True,
        text=True,
        errors="replace",
        timeout=CANARY_TIMEOUT,
        check=False,
    )
    return proc_.returncode, proc_.stdout + proc_.stderr


# One failing pytest id in the short summary verify-changed prints (`-ra`): `FAILED <id>` or `ERROR <id>`, then ` - <message>` or the end of the line. A parameter may hold spaces, so the id runs to the first `]` that a ` - ` or the end follows.
FLOOR_ID_RE = re.compile(r"^(?:FAILED|ERROR) (\S+?::[^\[\s]+(?:\[.*?\])?)(?= - |\s*$)")
# One step's result line of verify-changed: `verify: rc=<n> <seconds>s <label>`.
FLOOR_VACUOUS_RE = re.compile(
    r"^verify: VACUOUS: (.+?)(?:, so nothing would be verified.*)?$", re.MULTILINE
)
# A lease cut before 8ac97162c2 prints its start offset `(+<seconds>s) ` before the label; it is skipped, never read as part of the label (lease d778be9d-1705 deferred twice on "a non-pytest step is red ((+0.0s) pytest ...)").
FLOOR_STEP_RE = re.compile(
    r"^verify: rc=(-?\d+) [\d.]+s (?:\(\+[\d.]+s\) )?(.+?)( NOT-FINISHED)?(?: \[.*\])?\s*$"
)
FLOOR_NOTHING_RAN_RE = re.compile(r"^verify: NOTHING RAN ", re.MULTILINE)
TIP_ID_RE = re.compile(r"^(PASSED|FAILED|ERROR) (\S+?::[^\[\s]+(?:\[.*?\])?)(?= - |\s*$)")
TIP_ABSENT_RE = re.compile(r"^ERROR: (?:file or directory )?not found: (\S.*?)\s*$")
TIP_PYTEST = ".ci/cache/toolchain/uv-tools/bin/pytest"


def floor_failing_ids(output):
    """The sorted pytest ids the floor's output names as FAILED or ERROR."""
    return sorted(
        {m.group(1) for line in (output or "").splitlines() if (m := FLOOR_ID_RE.match(line))}
    )


def default_tip_floor(root, ids):
    """`(rc, output)` of only `ids` run on the landing tip (the queue's checkout `root`), through the one-heavy-run wrapper, with `-rA` so every id prints its verdict."""
    proc_ = subprocess.run(
        [
            sys.executable,
            ".ci/rediacc_ci/dev/lease_weight.py",
            "--heavy",
            ".",
            TIP_PYTEST,
            "-q",
            "-p",
            "no:cacheprovider",
            "-o",
            "addopts=",
            "-rA",
            *ids,
        ],
        cwd=str(root),
        capture_output=True,
        text=True,
        errors="replace",
        timeout=FLOOR_TIMEOUT,
        check=False,
    )
    return proc_.returncode, proc_.stdout + proc_.stderr


def _tip_absent(root, output):
    """The ids pytest reported `not found` in `output`, relative to `root` as the floor names them."""
    found = set()
    for line in (output or "").splitlines():
        m = TIP_ABSENT_RE.match(line)
        if m:
            name = m.group(1)
            prefix = str(root).rstrip("/") + "/"
            found.add(name.removeprefix(prefix))
    return found


def tip_verdicts(root, ids, run_tip):
    """`(verdicts, why)`: each of `ids` mapped to `land_delta`'s "ok" or "fail" on the tip, an id the tip does not have left out (it is new), or `(None, why)` when the tip run cannot be read. One rerun drops the ids pytest reported absent."""
    ids = list(ids)
    absent = set()
    for _ in range(2):
        rc, out = run_tip(root, ids)
        if rc == 4:
            gone = _tip_absent(root, out) & set(ids)
            if gone:
                absent |= gone
                ids = [i for i in ids if i not in gone]
                if not ids:
                    return {}, ""
                continue
        if rc not in (0, 1):
            return None, "the tip run gave rc=%d: %s" % (rc, _tail(out, 200))
        verdicts: dict[Any, Any] = {}
        for line in (out or "").splitlines():
            m = TIP_ID_RE.match(line)
            if m and m.group(2) in ids:
                state = land_delta.GREEN_STATUS if m.group(1) == "PASSED" else "fail"
                if verdicts.get(m.group(2)) != "fail":
                    verdicts[m.group(2)] = state
        unread = [i for i in ids if i not in verdicts]
        if unread:
            return None, "the tip run gave no verdict for %d id(s), first %s" % (
                len(unread),
                unread[0],
            )
        return verdicts, ""
    return None, "the tip run still reported absent ids after one rerun"


def floor_vacuous(rc, out):
    """The reason verify-changed gave when its floor ran zero steps, else None. A vacuous floor (rc=1, the `verify: VACUOUS:` line, no step line) checked nothing, so it cannot pass a lease: `floor_reds` defers it with a reason naming the lease's own acceptance check; nothing here runs that check, the lease stays deferred until it is queued again."""
    if rc != 1:
        return None
    found = FLOOR_VACUOUS_RE.search(out or "")
    if found is None or any(FLOOR_STEP_RE.match(line) for line in (out or "").splitlines()):
        return None
    return found.group(1)


# The `--- <label> (+<s>s..+<s>s rc=<n>)` header verify-changed prints above each step's output (the label cut at 160 characters).
FLOOR_SECTION_RE = re.compile(r"^--- (.*) \(\+[\d.]+s\.\.\+[\d.]+s rc=(-?\d+)\)$")
ANSI_RE = re.compile(r"\x1b\[[0-9;]*[A-Za-z]")
# A lease or checkout root inside a finding line: the lease's tree and the tip's checkout name different roots for the same finding.
WORKTREE_PREFIX_RE = re.compile(r"/\S*?/\.claude/worktrees/[^/\s]+/")


def registered_gate_runs(root):
    """The `run` commands of the gates the landing tip registers (`scripts/ci-runner/gates.lock.json`); OSError names a registry that is missing, unreadable or not a JSON list, so no gate is rerun on a guess."""
    path = pathlib.Path(root) / "scripts" / "ci-runner" / "gates.lock.json"
    try:
        gates = json.loads(path.read_text())
    except (OSError, ValueError) as exc:
        raise OSError("the gate registry %s cannot be read: %s" % (path, exc)) from exc
    if not isinstance(gates, list):
        raise OSError("the gate registry %s is not a JSON list" % path)
    return frozenset(
        g["run"] for g in gates if isinstance(g, dict) and isinstance(g.get("run"), str)
    )


def tip_step_argv(root, label):
    """The argv that reruns the red step `label` on the tip, or None. The label is text a lease's own floor printed, so it is never shell: a `gate` label runs only when its command is one the TIP's registry lists, and a `typecheck` label only when it names a tsconfig file tracked by the repository that owns it, the console or a nested checkout under the root, reached through no symlink (reviews 0578a574.1, 3b239460.1)."""
    if label.startswith("gate "):
        command = label[len("gate ") :]
        return ["bash", "-c", command] if command in registered_gate_runs(root) else None
    if label.startswith("typecheck "):
        config = label[len("typecheck ") :]
        if (
            not re.fullmatch(r"[A-Za-z0-9_./-]*tsconfig[A-Za-z0-9_.-]*\.json", config)
            or config.startswith(("-", "/"))
            or ".." in config
        ):
            return None
        # Asked in the config's own directory with its basename, so git resolves the repository that owns the file: a submodule's tsconfig is tracked by the submodule, not by the console.
        folder = (pathlib.Path(root) / config).parent
        # A symlinked component could lead out to an external checkout, so every component below the root must be a real directory.
        walked = pathlib.Path(root)
        for part in pathlib.PurePath(config).parent.parts:
            walked = walked / part
            if walked.is_symlink():
                return None
        if not folder.is_dir():
            return None
        tracked = git_bounded.run(
            ["git", "ls-files", "--error-unmatch", "--", pathlib.PurePath(config).name],
            cwd=str(folder),
            capture_output=True,
            text=True,
            errors="replace",
        )
        return ["npx", "tsc", "--noEmit", "--project", config] if tracked.returncode == 0 else None
    return None


def default_tip_step(root, label):
    """`(rc, output)` of the red step `label` (`gate <command>` or `typecheck <tsconfig>`) run on the landing tip (the queue's checkout `root`) through the one-heavy-run wrapper, or None for a step with no admitted rerun (`tip_step_argv`)."""
    argv = tip_step_argv(root, label)
    if argv is None:
        return None
    proc_ = subprocess.run(
        [sys.executable, ".ci/rediacc_ci/dev/lease_weight.py", "--heavy", ".", *argv],
        cwd=str(root),
        capture_output=True,
        text=True,
        errors="replace",
        timeout=FLOOR_TIMEOUT,
        check=False,
    )
    return proc_.returncode, proc_.stdout + proc_.stderr


def step_findings(root, body):
    """The set of finding lines of one step's output: ANSI codes, trailing blanks, the checkout root and any lease tree root dropped, empty lines left out."""
    prefix = str(root).rstrip("/") + "/"
    found = set()
    for line in (body or "").splitlines():
        text = WORKTREE_PREFIX_RE.sub("", ANSI_RE.sub("", line)).replace(prefix, "").rstrip()
        if text.strip() and not text.startswith("verify:"):
            found.add(text)
    return found


def floor_step_bodies(out):
    """`{label cut at 160: (rc, output text)}` of the step sections of a floor's output."""
    sections: dict[str, tuple[int, list[str]]] = {}
    current = None
    for line in (out or "").splitlines():
        m = FLOOR_SECTION_RE.match(line)
        if m:
            current = m.group(1)
            sections[current] = (int(m.group(2)), [])
        elif line.startswith("verify:"):
            current = None
        elif current is not None:
            sections[current][1].append(line)
    return {label: (rc, "\n".join(lines)) for label, (rc, lines) in sections.items()}


# A finding line LOCATED in a file: its first token, after a leading mark (`✗`, `×`, `-`, `*`, `•`, `!`) and blanks, is a repo path holding a `/` and an extension, optionally followed by `:<line>[:<col>]`, `(<line>,<col>)` or a blank. A root file such as `package.json` carries no `/` and is read as pathless, which keeps its finding judged as before.
FINDING_PATH_RE = re.compile(
    r"^[\s✗×•*!-]*(?P<path>[A-Za-z0-9_.@+\-\[\]]+(?:/[A-Za-z0-9_.@+\-\[\]]+)+\.[A-Za-z0-9]+)(?=$|[\s:(])"
)


def finding_path(line):
    """The repo path a finding line is located in (`FINDING_PATH_RE`), or None for a pathless line (a count, a summary, a budget row)."""
    m = FINDING_PATH_RE.match(line)
    return m.group("path") if m else None


def lease_owned_findings(new, is_foreign):
    """`(kept, foreign)` of one step's new finding lines, `is_foreign(path)` (`floor_foreign`; None when unread, which keeps every line as before) telling a located line that is not the lease's.
    A finding located in a file the lease's diff does not touch, whose content in the lease's tree differs from the tip's, is stale-base noise, never the lease's (a submodule checkout the live tip has since fixed, 2026-12-20: lease a853d130 set aside twice for import-order findings in two account files it never changed). Such lines are `foreign`. When every located line of the step is foreign, the step's pathless lines (its count and repair hint) summarize those findings and are foreign too; when one located line is the lease's, the pathless lines stay with it. A step with no located line at all is judged as before."""
    if is_foreign is None:
        return sorted(new), []
    located = {f: finding_path(f) for f in new}
    foreign = sorted(f for f, path in located.items() if path is not None and is_foreign(path))
    if not foreign:
        return sorted(new), []
    if all(f in foreign for f, path in located.items() if path is not None):
        return [], sorted(new)
    return sorted(f for f in new if f not in foreign), foreign


def step_compare(root, out, labels, run_step, is_foreign=None):
    """`(new findings, why)` of the red non-pytest steps `labels` against the landing tip: each step is rerun there (`run_step`, default `default_tip_step`) and the finding lines the lease's run has and the tip's lacks are new, the unit being the line as pytest's is the test id. A new line located in a stale-base file the lease does not change (`is_foreign`, None when unread) is not the lease's (`lease_owned_findings`) and is left out. `(None, why)` when a step has no rerun or no output to compare, or the tip run cannot start."""
    bodies = floor_step_bodies(out)
    new: list[str] = []
    for label in labels:
        section = bodies.get(label[:160])
        findings = step_findings(root, section[1]) if section else set()
        if not findings:
            return None, "a non-pytest step is red (%s)" % ", ".join(labels)
        try:
            tip = run_step(root, label)
        except (OSError, subprocess.SubprocessError) as exc:
            return None, "a non-pytest step is red (%s); the tip run could not start: %s" % (
                ", ".join(labels),
                exc,
            )
        if tip is None:
            return None, "a non-pytest step is red (%s)" % ", ".join(labels)
        tip_rc, tip_out = tip
        if tip_rc != 0 and not step_findings(root, tip_out):
            return None, "a non-pytest step is red (%s); the tip run gave no findings" % label
        kept, _foreign = lease_owned_findings(findings - step_findings(root, tip_out), is_foreign)
        new.extend("%s: %s" % (label, f) for f in kept)
    return new, ""


GATE_LABEL_PREFIX = "gate npm run "
# A gate that needs the heavy lock runs as `core_lease.py heavy-lock -- npm run <id>` (check:deps); only that wrapper is read through, and nothing may follow the id.
HEAVY_GATE_LABEL_PREFIX = "gate python3 .ci/rediacc_ci/core_lease.py heavy-lock -- npm run "


def landing_skipped_gates(root):
    """`(gate ids, problem)`: the gates a landing never runs under the carry rules of `root` (`land_delta.landing_gates`, the filter `Gates.landing` applies: carry-exempt.json kinds network and clock, less a row with `"landing": "keep"`). The floor judges with the same filter, so a gate the landing drops is never a lease's red. Carry rules that cannot be read give an empty set and a `problem` naming why, so nothing is skipped on a guess, as `Gates.landing` drops nothing then."""
    exempt = pathlib.Path(root) / policy_rel("carry-exempt.json")
    try:
        doc = json.loads(exempt.read_text("utf-8"))
        kinds = {row["id"]: row.get("kind") for row in doc["exempt"]}
        keep = land_delta.landing_kept(doc["exempt"])
    except (OSError, ValueError, KeyError, TypeError, AttributeError) as exc:
        return frozenset(), "the carry rules (%s) could not be read: %s" % (exempt, exc)
    ids = tuple(kinds)
    kept = frozenset(land_delta.landing_gates(ids, kinds, keep))
    return frozenset(ids) - kept, ""


def skipped_labels(labels, skips):
    """The step labels of `labels` that run one gate of `skips` (`gate npm run <id>`, or the same through the heavy lock)."""
    return [
        label
        for label in labels
        for prefix in (GATE_LABEL_PREFIX, HEAVY_GATE_LABEL_PREFIX)
        if label.startswith(prefix) and label[len(prefix) :].strip() in skips
    ]


def floor_compare(root, rc, out, run_tip, run_step=None, is_foreign=None, skip=()):
    """`(new, line)` of a red floor read against the landing tip, reusing `land_delta.judge`'s red delta: `new` the failing ids that pass on the tip or that it does not have, `line` the counts and the new ids by name.

    `new` is None (defer as before) when the floor is not a finished red, a red non-pytest step (gate, typecheck) has no output or no admitted rerun on the tip, or the tip run cannot be read; `line` then says why. A red non-pytest step compares its finding lines against the tip's and `new` is the list of the new ones (`step_compare`).

    The unit is the test id, as `land_delta.judge` judges a gate: a test already red on the tip is the tip's red, whatever its message (review ea9351e2.2). `is_foreign` (`floor_foreign`, None when unread) leaves a non-pytest finding located in a stale-base file the lease does not change out of `new` (`lease_owned_findings`). The steps labelled in `skip` (a landing never runs their gate, `skipped_labels`) are not read."""
    matches = [
        m
        for line in (out or "").splitlines()
        if (m := FLOOR_STEP_RE.match(line)) and m.group(2) not in skip
    ]
    steps = [(int(m.group(1)), m.group(2)) for m in matches]
    cut = [m.group(2) for m in matches if m.group(3)]
    other = [label for code, label in steps if code != 0 and not label.startswith("pytest")]
    if rc != 1:
        return None, "no tip compare: the floor gave rc=%d" % rc
    if cut:
        return None, "no tip compare: a step did not finish (%s)" % ", ".join(cut)
    step_new: list[str] = []
    if other:
        step_new, why = step_compare(
            root, out, other, default_tip_step if run_step is None else run_step, is_foreign
        )
        if step_new is None:
            return None, "no tip compare: %s" % why
    failing = floor_failing_ids(out)
    # NOTHING RAN: every step skipped, so no test failed; the reason says so, since its tail is the `changed <path>` listing, which read as files the floor rewrote (lease d778be9d-1717).
    if FLOOR_NOTHING_RAN_RE.search(out or ""):
        return (
            None,
            "no tip compare: the floor ran nothing (every step skipped; the `changed` lines are the change set, not rewrites)",
        )
    if other and not failing:
        count = len(step_new)
        return step_new, "%d new finding(s) in %s" % (count, ", ".join(other)) + (
            ": %s" % "; ".join(step_new[:5]) if step_new else ""
        )
    if not failing or not any(code != 0 for code, _ in steps):
        return None, "no tip compare: the floor named no failing test id"
    try:
        known, why = tip_verdicts(root, failing, run_tip)
    except (OSError, subprocess.SubprocessError) as exc:
        known, why = None, "the tip run could not start: %s" % exc
    if known is None:
        return None, "no tip compare: %s" % why
    cycle = land_delta.judge(failing, known, {}, dict.fromkeys(failing, "fail"))
    new = [*cycle.new_red, *step_new]
    line = "%d failing, %d also fail on the tip, %d new" % (
        len(failing),
        len(cycle.known_red),
        len(new),
    )
    return new, line + (": %s" % ", ".join(new) if new else "")


def default_reseed(root, lease_id):
    """The lines `lease_slim.ensure_seeded` printed for the lease, `[]` when it needs no dependency seed or is no lease of the main checkout `root` (no record there or no tree, so there is no floor to seed for): the one function `worktree refresh` and `lease --reseed` use, read at call time because `lease_slim` reaches this module's import chain through `worktree_lease`. Raises what `ensure_seeded` raises (LeaseRefusedError, OSError, RuntimeError, ValueError or SubprocessError) when the seed fails."""
    lease_slim = importlib.import_module("rediacc_ci.dev.lease_slim")
    lease = importlib.import_module("rediacc_ci.dev.worktree_lease")
    main = lease._main_checkout(root)
    spike = importlib.import_module("rediacc_ci.dev.worktree_spike")
    if lease_id not in lease._read_records(main) or not (main / spike.HOLDER / lease_id).is_dir():
        return []
    return lease_slim.ensure_seeded(main, lease_id)


def dependency_holds(common, entry):
    """`{lease id: deferred line}` of the leases of `entry` that carry `Depends-On-Lease` on a lease outside the entry that still holds an unlanded commit: the line the picks would write (`land_delta.dependency_line`). A lease whose trailers cannot be read has none here, as in `lease_group_inputs`."""
    _paths, links = lease_group_inputs(common, entry["ids"])
    pending, _absent = worktree_land_run._outside_links(entry.get("root") or ".", links)
    return {
        lease_id: land_delta.dependency_line(lease_id, dep, pending[dep])
        for lease_id, link in links.items()
        for dep in link.depends
        if dep in pending
    }


def _plans_of(messages):
    return tuple(dict.fromkeys(plan for plan, _sig in worktree_land_run._boxes_of(messages)))


def _lease_messages(tree, bases):
    """The commit messages of the lease since its base, per repo; RuntimeError names a log git cannot read."""
    out = []
    for repo, base in sorted(bases.items()):
        run = git_bounded.run(
            ["git", "-C", str(tree / repo), "log", "--format=%B", "%s..HEAD" % base],
            capture_output=True,
            text=True,
            errors="replace",
        )
        if run.returncode != 0:
            raise RuntimeError(
                "git log in %s failed: %s" % (tree / repo, git_bounded.stderr_text(run))
            )
        out.append(run.stdout)
    return out


def _declared_selects(root, gates):
    """A `selects` for `land_delta.blocked`: the gates of `gates` whose lock row (`paths` or `leaves` of `scripts/ci-runner/gates.lock.json` in `root`) declares one of the paths.
    It never names more than the batch's own selection would for these gates, so a hold read through it is one the batch would also make; a lock that cannot be read selects nothing."""
    by_area = _gate_input_predicates(root, {gate: [gate] for gate in gates})

    def selects(paths):
        return [gate for gate, matches in by_area.items() if any(matches(p) for p in paths)]

    return selects


def area_holds(common, entry):
    """QS4 of PLAN-land-queue-speed-2.md: `{lease id: why}` of the leases of `entry` the batch would defer on the red limit, read before any floor runs.
    The reason is the one the batch writes (`land_delta.blocked`, the line after `deferred: lease <id> `), so `_requeue_released` releases the lease when the area closes.
    Only an area the batch would NOT read again holds here: an open gate the marker's base pair already reads red at the checkout's HEAD (`base_sha`, `base_known`), the case `_recheck_open_areas` skips.
    An open area not read at this HEAD goes to the batch as before, where the recheck may close it; holding it here would leave no batch to read it again while every lease touching it waited, the starvation the recheck exists for (worklist #e56c7d4e).
    A repair entry, a lease the batch flags as a repair, and a lease carrying `Land-Repair:` hold nothing. A lease whose record or log cannot be read holds nothing here, so its floor and batch judge it."""
    if entry.get("repairs") or entry.get("flagged_repairs"):
        return {}
    path = pathlib.Path(common) / worktree_land_run.GREEN_MARKER
    try:
        marker = land_delta.parse_marker(path.read_text(encoding="utf-8"))
    except FileNotFoundError:
        return {}
    root = entry.get("root") or "."
    head = git_bounded.run(
        ["git", "-C", str(root), "rev-parse", "HEAD"], capture_output=True, text=True
    )
    if head.returncode != 0 or not marker.base_sha or marker.base_sha != head.stdout.strip():
        return {}
    confirmed = {
        gate: area
        for gate, area in marker.open_delta.items()
        if gate not in land_delta.RECORD_STATE_GATES
        and marker.base_known.get(gate) in land_delta.RED_STATUSES
    }
    if not confirmed:
        return {}
    leases = []
    for lease_id in entry["ids"]:
        try:
            found = lease_tree_bases(common, lease_id)
            if found is None or not found[0].is_dir():
                continue
            messages = _lease_messages(found[0], found[1] or {})
            paths_ = lease_paths(common, lease_id) or []
        except (RuntimeError, OSError, subprocess.SubprocessError):
            continue
        if any(worktree_land_run.LAND_REPAIR_RE.findall(m) for m in messages):
            continue
        leases.append(land_delta.Lease(lease_id, tuple(paths_), (), _plans_of(messages)))
    held = land_delta.blocked(leases, confirmed, _declared_selects(root, confirmed))
    out = {}
    for lease_id, line in held.items():
        m = DEFERRED_LINE_RE.match(line)
        out[lease_id] = m.group(2) if m and m.group(2) else line
    return out


def _conflicted(cwd, base, tip, head):
    """The paths a three-way merge of `base..head` onto `tip` leaves conflicted (`git merge-tree --write-tree --name-only`), or None when the trial cannot run (an object missing in `cwd`, a git error)."""
    run = git_bounded.run(
        [
            "git",
            "-C",
            str(cwd),
            "merge-tree",
            "--write-tree",
            "--name-only",
            "--no-messages",
            "--merge-base=%s" % base,
            tip,
            head,
        ],
        capture_output=True,
        text=True,
        errors="replace",
    )
    if run.returncode not in (0, 1):
        return None
    if run.returncode == 0:
        return []
    return [line for line in run.stdout.splitlines()[1:] if line.strip()]


def trial_pick_holds(common, entry, table=None):
    """QS4 of PLAN-land-queue-speed-2.md: `{lease id: why}` of the leases of `entry` whose net change cannot apply on the live tip, read before any floor or base is spent.
    Per repo of the lease's record, `git merge-tree` merges `base..HEAD` of the lease onto the live checkout's HEAD of that repo.
    A conflicted path the land's resolver table covers (`land_resolvers.Table.match`), or a submodule directory (the gitlink the land commits itself), lets the lease through, since the picks resolve it; any other conflicted path is one the picks would stop on, and the lease is deferred naming it.
    A repo whose objects the lease tree cannot see, a record or table that cannot be read, or a trial git cannot run holds nothing, so the floor and the batch judge the lease as before."""
    root = pathlib.Path(entry.get("root") or ".")
    if table is None:
        try:
            table = land_resolvers.load_table(root)
        except (OSError, ValueError):
            return {}
    out = {}
    for lease_id in entry["ids"]:
        try:
            found = lease_tree_bases(common, lease_id)
        except RuntimeError:
            continue
        if found is None or not found[0].is_dir():
            continue
        tree, bases = found[0], found[1] or {}
        submodules = {repo for repo in bases if repo != "."}
        stuck = []
        for repo, base in sorted(bases.items()):
            tip = git_bounded.run(
                ["git", "-C", str(root / repo), "rev-parse", "HEAD"], capture_output=True, text=True
            )
            if tip.returncode != 0:
                continue
            paths_ = _conflicted(tree / repo, base, tip.stdout.strip(), "HEAD")
            for path in paths_ or ():
                if repo == "." and any(
                    path == sm or path.startswith(sm + "/") for sm in submodules
                ):
                    continue
                if table.match(repo, path) is None:
                    stuck.append(path if repo == "." else "%s/%s" % (repo, path))
        if stuck:
            out[lease_id] = (
                "trial pick: its change conflicts on the live tip in %s, which no land resolver rule covers, so its picks would stop there; no floor or base was spent. Move it onto the tip with `./run.sh worktree refresh %s --resolve`, then queue it again"
                % (", ".join(sorted(stuck)), lease_id)
            )
    return out


def pre_floor_holds(common, entry):
    """Every hold read before the floor (`floor_reds`' default `read_holds`): a dependency outside the entry (`dependency_holds`), then a confirmed open area (`area_holds`), then a trial pick that cannot apply (`trial_pick_holds`), the first reason found per lease kept.
    Each lease held here spends no floor, no base and no batch slot. An area or trial reader that raises (a marker that cannot be read or parsed, a git run that fails to start) holds nothing and is named on the drainer log, so the floor and the batch judge the lease as before (reviews df535486.1 and df535486.2); the batch still applies its own red limit and its picks still stop on a conflict, so failing open here only spends a floor. `dependency_holds` keeps its own reading, as before QS4."""
    held = dict(dependency_holds(common, entry))
    for read in (area_holds, trial_pick_holds):
        rest = dict(entry, ids=[i for i in entry["ids"] if i not in held])
        if not rest["ids"]:
            break
        try:
            found = read(common, rest)
        except (OSError, ValueError, RuntimeError, subprocess.SubprocessError) as exc:
            _drainer_log(
                common,
                "pre-floor %s held nothing: %s: %s" % (read.__name__, type(exc).__name__, exc),
            )
            continue
        for lease_id, why in found.items():
            held.setdefault(lease_id, why)
    return held


class GroupFloorRefusedError(RuntimeError):
    """A dependency group whose floor cannot be judged on one combined tree (a member changes a submodule, or the members' bases do not lie on one line); its members' floors then run alone, each in its own tree."""


def floor_groups(ids, links):
    """The dependency groups of more than one lease among `ids`, each in pick order: leases tied by a `Depends-On-Lease` trailer naming another lease of `ids`, or sharing a `Land-Group` name (`links`: `{id: land_delta.Link}`), joined by union-find, so a cycle is one group and nothing recurses. In a group a lease comes after the leases it depends on; a cycle is broken at its first lease in `ids` order."""
    parent = {i: i for i in ids}

    def find(i):
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    def union(a, b):
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[max(ra, rb, key=ids.index)] = min(ra, rb, key=ids.index)

    named: dict[str, str] = {}
    for lease_id in ids:
        link = links.get(lease_id)
        if link is None:
            continue
        for dep in link.depends:
            if dep in parent:
                union(lease_id, dep)
        if link.group:
            union(named.setdefault(link.group, lease_id), lease_id)
    members: dict[str, list[str]] = {}
    for lease_id in ids:
        members.setdefault(find(lease_id), []).append(lease_id)
    groups = []
    for found in (m for m in members.values() if len(m) > 1):
        left, order = found, []
        while left:
            ready = [i for i in left if not set(links[i].depends if i in links else ()) & set(left)]
            nxt = ready[0] if ready else left[0]
            order.append(nxt)
            left = [i for i in left if i != nxt]
        groups.append(order)
    return groups


def _seed_combined(common, tree):
    """Seed a combined tree's dependencies from the main checkout of `common`, as a slimmed lease is re-seeded (`lease-seed.ts --deps`)."""
    lease = importlib.import_module("rediacc_ci.dev.worktree_lease")
    main = pathlib.Path(common).parent
    head = git_bounded.run(
        ["git", "-C", str(tree), "rev-parse", "HEAD"], capture_output=True, text=True
    )
    if head.returncode != 0:
        raise RuntimeError("the HEAD of the combined tree %s cannot be read" % tree)
    lease._run_seed(tree, main, head.stdout.strip(), deps_only=True)


class CombinedFloorTree:
    """The tree a dependency group's floor runs in: a scratch detached worktree at the newest of the members' bases, with every member's commits since its base applied in pick order (`git cherry-pick --no-commit`, so no commit hook runs and the change set is the working tree against that base), seeded, and removed on exit. Entering yields `(tree, base)`.
    Built before the batch, it is what the batch will land for the group. Constructing it reads the members' records: a member that changes a submodule, or bases with no member base that every other base is an ancestor of, raise GroupFloorRefusedError, since the scratch tree carries the console repository only. A record that cannot be read raises RuntimeError, as `lease_tree_bases` does."""

    def __init__(self, common, members):
        self.common = pathlib.Path(common)
        self.members = list(members)
        self.picks = []
        bases = []
        for lease_id in self.members:
            found = lease_tree_bases(self.common, lease_id)
            if found is None or "." not in found[1]:
                raise GroupFloorRefusedError("lease %s has no tree or base to pick from" % lease_id)
            tree, repo_bases = found
            for repo, base in sorted(repo_bases.items()):
                if repo == ".":
                    continue
                out = git_bounded.run(
                    ["git", "-C", str(tree / repo), "rev-list", "--count", "%s..HEAD" % base],
                    capture_output=True,
                    text=True,
                    errors="replace",
                )
                if out.returncode != 0 or out.stdout.strip() != "0":
                    raise GroupFloorRefusedError(
                        "lease %s changes submodule %s (or its log cannot be read), and the combined tree holds the console repository only"
                        % (lease_id, repo)
                    )
            head = git_bounded.run(
                ["git", "-C", str(tree), "rev-parse", "HEAD"], capture_output=True, text=True
            )
            if head.returncode != 0:
                raise RuntimeError(
                    "the HEAD of lease %s cannot be read: %s"
                    % (lease_id, git_bounded.stderr_text(head))
                )
            self.picks.append((lease_id, repo_bases["."], head.stdout.strip()))
            bases.append(repo_bases["."])
        self.base = next(
            (
                b
                for b in bases
                if all(
                    git_bounded.run(
                        ["git", "-C", str(self.common), "merge-base", "--is-ancestor", other, b],
                        capture_output=True,
                        text=True,
                        errors="replace",
                    ).returncode
                    == 0
                    for other in bases
                )
            ),
            None,
        )
        if self.base is None:
            raise GroupFloorRefusedError(
                "the bases of leases %s do not lie on one line; refresh them onto one tip"
                % " ".join(self.members)
            )
        self.scratch = None
        self.tree = None

    def _git(self, *args, cwd=None):
        out = git_bounded.run(
            ["git", "-C", str(cwd or self.tree), *args], capture_output=True, text=True
        )
        if out.returncode != 0:
            raise RuntimeError("git %s failed: %s" % (" ".join(args), git_bounded.stderr_text(out)))
        return out.stdout

    def __enter__(self):
        self.scratch = pathlib.Path(tempfile.mkdtemp(prefix="land-floor-group-"))
        self.tree = self.scratch / "tree"
        try:
            self._git("worktree", "add", "--detach", str(self.tree), self.base, cwd=self.common)
            for lease_id, base, head in self.picks:
                if base == head:
                    continue
                try:
                    self._git("cherry-pick", "--no-commit", "%s..%s" % (base, head))
                except RuntimeError as exc:
                    raise RuntimeError(
                        "the picks of lease %s do not apply on the combined tree of leases %s: %s"
                        % (lease_id, " ".join(self.members), exc)
                    ) from None
            _seed_combined(self.common, self.tree)
        except BaseException:
            self.__exit__(None, None, None)
            raise
        return self.tree, self.base

    def __exit__(self, *_exc):
        if self.scratch is not None:
            git_bounded.run(
                ["git", "-C", str(self.common), "worktree", "remove", "--force", str(self.tree)],
                capture_output=True,
                text=True,
            )
            shutil.rmtree(self.scratch, ignore_errors=True)
            git_bounded.run(
                ["git", "-C", str(self.common), "worktree", "prune"],
                capture_output=True,
                text=True,
            )
            self.scratch = None
        return False


# THE FLOOR RECEIPT (PLAN-land-queue-speed.md LS2, operator ruling ASKED:2026-12-19T06:07Z). A passing `verify-changed --queue-floor` writes FLOOR_RECEIPT_FILE in the lease's git dir (scripts/ci-runner/verify-changed.ts `floorReceipt`): the HEAD tree it judged, the base commit its change set was read from, its form and rc 0. The same code over the same change set gives the same verdict, so a lease set aside for something else (an open area, a dependency, a pick taken back) and queued again does not run its floor again: from 2026-12-18 to 2026-12-19, 45 leases were set aside three or more times and ran their floor each time. The batch gate after the picks still runs over every lease.
FLOOR_RECEIPT_FILE = "floor-receipt.json"
FLOOR_RECEIPT_FORM = "queue-floor"
FLOOR_REUSED_EVENT = "floor-reused"


def floor_receipt(tree, base):
    """The floor receipt of the lease tree `tree` when it still holds: form FLOOR_RECEIPT_FORM, rc 0, its `tree` the tree's HEAD tree, its `base` the commit `base` names, and no uncommitted or untracked change in the tree; None otherwise, and None whenever anything cannot be read (the floor then runs, as before)."""
    if not base:
        return None
    try:
        return _floor_receipt(tree, base)
    except (OSError, subprocess.SubprocessError):
        return None


def _floor_receipt(tree, base):
    out = git_bounded.run(
        [
            "git",
            "-C",
            str(tree),
            "rev-parse",
            "--absolute-git-dir",
            "HEAD^{tree}",
            "%s^{commit}" % base,
        ],
        capture_output=True,
        text=True,
        errors="replace",
    )
    if out.returncode != 0:
        return None
    try:
        git_dir, head_tree, base_commit = out.stdout.split()
        receipt = json.loads(
            (pathlib.Path(git_dir) / FLOOR_RECEIPT_FILE).read_text(encoding="utf-8")
        )
    except (OSError, ValueError):
        return None
    if (
        not isinstance(receipt, dict)
        or receipt.get("form") != FLOOR_RECEIPT_FORM
        or receipt.get("rc") != 0
    ):
        return None
    if receipt.get("tree") != head_tree or receipt.get("base") != base_commit:
        return None
    status = git_bounded.run(
        [
            "git",
            "-C",
            str(tree),
            "--no-optional-locks",
            "status",
            "--porcelain",
            "--untracked-files=normal",
        ],
        capture_output=True,
        text=True,
        errors="replace",
    )
    if status.returncode != 0 or status.stdout.strip():
        return None
    return receipt


def floor_key(tree, base):
    """What a floor result in the lease tree `tree` stays valid for: its HEAD tree, the base its change set is read from, and a tree with no uncommitted or untracked change; None when the tree is dirty or git cannot read it, so no result is kept or reused."""
    head = git_bounded.run(
        ["git", "-C", str(tree), "rev-parse", "HEAD^{tree}"], capture_output=True, text=True
    )
    status = git_bounded.run(
        [
            "git",
            "-C",
            str(tree),
            "--no-optional-locks",
            "status",
            "--porcelain",
            "--untracked-files=normal",
        ],
        capture_output=True,
        text=True,
        errors="replace",
    )
    if head.returncode != 0 or status.returncode != 0 or status.stdout.strip():
        return None
    return (head.stdout.strip(), base or "")


class EarlyFloors:
    """QS2 of PLAN-land-queue-speed-2.md: the floors of the next pending entries, run while a batch runs its gates, so their turn finds the result ready.
    `start(leases, root)` floors each `(lease_id, tree, base)` of `leases` in its own tree after the dependency re-seed `root` reads, at most FLOOR_WORKERS at once (the floor weight; each floor is its own `lease_weight --heavy` scope); `stop()` starts no further floor and leaves the running ones to finish.
    `take(lease_id, tree, base)` waits for that lease's floor when one runs, and returns its `(rc, out, deferral, seconds)` only while `floor_key` still reads the key it was run at: a new commit, a refresh (a new base) or a dirty tree voids it, and the floor then runs again as before. A floor that raised keeps no result."""

    def __init__(self, run_floor, read_deferral=None, workers=None, run_reseed=None):
        self.run_floor = run_floor
        self.read_deferral = lease_deferral if read_deferral is None else read_deferral
        # The dependency re-seed `floor_reds` runs before a floor: without it a slimmed lease's early floor fails on missing modules alone, and that red would be reused in its turn (review 6aea86b5.1).
        self.run_reseed = default_reseed if run_reseed is None else run_reseed
        self.pool = concurrent.futures.ThreadPoolExecutor(
            max_workers=max(1, FLOOR_WORKERS if workers is None else workers)
        )
        self.futures: dict[str, concurrent.futures.Future] = {}
        self.stopped = threading.Event()
        # How `_RestartCheck` names this worker while a floor runs.
        self.step = "the early floors"

    def start(self, leases, root="."):
        """Floor each `(lease_id, tree, base)` not already floored or running; `root` is the main checkout the re-seed reads."""
        self.stopped.clear()
        for lease_id, tree, base in leases:
            if lease_id not in self.futures:
                self.futures[lease_id] = self.pool.submit(self._one, root, lease_id, tree, base)

    def _one(self, root, lease_id, tree, base):
        if self.stopped.is_set():
            return None
        try:
            self.run_reseed(root, lease_id)
        except (OSError, RuntimeError, ValueError, subprocess.SubprocessError):
            # A seed that fails keeps no result: the lease's turn re-seeds and defers on the seed's own error, as before.
            return None
        key = floor_key(tree, base)
        if key is None:
            return None
        started = time.monotonic()
        try:
            rc, out = self.run_floor(tree)
        except subprocess.TimeoutExpired as exc:
            rc, out = FLOOR_NOT_FINISHED_RC, "the floor was killed at its %s s bound" % exc.timeout
        except (OSError, RuntimeError, ValueError, subprocess.SubprocessError):
            return None
        deferral = self.read_deferral(tree) if rc == 0 else None
        if floor_key(tree, base) != key:
            return None
        return key, (rc, out, deferral), time.monotonic() - started

    def stop(self):
        self.stopped.set()

    def is_alive(self):
        """True while an early floor runs, so the drainer's restart check (`_RestartCheck`) waits for it rather than leaving it orphaned in its lease tree."""
        return any(not f.done() for f in self.futures.values())

    def join(self):
        self.pool.shutdown(wait=True)

    def known_green(self, lease_id, tree, base):
        """True when this lease's early floor has finished green and its key still holds for `tree` and `base`; the result stays for `take`. A floor still running, one that raised or kept no result, a red one and a voided key are all False."""
        future = self.futures.get(lease_id)
        if future is None or not future.done() or future.exception() is not None:
            return False
        found = future.result()
        if found is None:
            return False
        key, result, _seconds = found
        return result[0] == 0 and floor_key(tree, base) == key

    def take(self, lease_id, tree, base):
        future = self.futures.pop(lease_id, None)
        if future is None or future.exception() is not None:
            return None
        found = future.result()
        if found is None:
            return None
        key, result, seconds = found
        if floor_key(tree, base) != key:
            return None
        return (*result, seconds)


def early_floor_leases(common, entries, skip, limit, root):
    """`[(lease_id, tree, base)]` of the leases the next pending entries of `entries` hold, in start order, at most `limit`.
    Left out: a lease of `skip` (the running batch), one tied to another by `Depends-On-Lease` or `Land-Group` (its floor runs on a combined tree in its batch), one a pre-floor hold stops (`pre_floor_holds`), and one with no readable record or tree."""
    ids: list[str] = []
    for e in _start_order(entries, open_areas(common)):
        ids.extend(i for i in e["ids"] if i not in skip and i not in ids)
        if len(ids) >= limit:
            break
    ids = ids[:limit]
    if not ids:
        return []
    _paths, links = lease_group_inputs(common, ids)
    ids = [i for i in ids if not (links.get(i) and (links[i].depends or links[i].group))]
    held = pre_floor_holds(common, {"ids": ids, "root": root}) if ids else {}
    out = []
    for lease_id in ids:
        if lease_id in held:
            continue
        try:
            found = lease_tree_bases(common, lease_id)
        except RuntimeError:
            continue
        if found is None or not found[0].is_dir():
            continue
        out.append((lease_id, found[0], (found[1] or {}).get(".")))
    return out


def _start_early_floors(common, early, batch_entry, reds):
    """Start the early floors of the next pending entries while `batch_entry` runs (QS2), at most a full batch (`land_groups.MIXED_CAP`, whatever the limit stands at now, so a refill after a floor red and a limit that is back at the cap both find their floors ready); a reading that fails starts none and is named on the drainer log, since the floors then run in their own turn as before."""
    if early is None:
        return
    try:
        leases = early_floor_leases(
            common,
            fold(common).values(),
            set(batch_entry["ids"]) | set(reds),
            land_groups.MIXED_CAP,
            batch_entry.get("root") or ".",
        )
    except (OSError, ValueError, RuntimeError, subprocess.SubprocessError) as exc:
        _drainer_log(common, "early floors: none started: %s: %s" % (type(exc).__name__, exc))
        return
    if leases:
        _drainer_log(
            common,
            "early floors: started for lease(s) %s while entry %s runs"
            % (" ".join(i for i, _t, _b in leases), batch_entry.get("n")),
        )
        early.start(leases, batch_entry.get("root") or ".")


def _file_bytes(path):
    """The bytes of `path`, or None when it is no readable file."""
    try:
        return path.read_bytes()
    except OSError:
        return None


def floor_foreign(common, ids, root, read_paths):
    """`is_foreign(path)` for the floor findings of the leases `ids`: True when no lease of them changes `path` (`read_paths`, default `lease_paths`) and the file differs in every lease tree from the tip checkout `root`, so the lease's tree only carries an older base of it (a stale submodule checkout above all). A file the leases do not change but that matches the tip stays theirs, since its new finding can only come from what they did change (a caller of a changed signature). None when any lease's paths or tree cannot be read, which keeps every finding judged as before."""
    changed: set[str] = set()
    trees = []
    for lease_id in ids:
        try:
            paths_ = read_paths(common, lease_id)
            found = lease_tree_bases(common, lease_id)
        except (OSError, RuntimeError, subprocess.SubprocessError):
            return None
        if paths_ is None or found is None:
            return None
        changed.update(paths_)
        trees.append(found[0])
    tip = pathlib.Path(root)

    def is_foreign(path):
        if path in changed:
            return False
        at_tip = _file_bytes(tip / path)
        return all(_file_bytes(tree / path) != at_tip for tree in trees)

    return is_foreign


def live_tip(root):
    """The development tip a lease is refreshed onto: `HEAD` of the checkout `root`; RuntimeError names a failed read."""
    return _rev_parse(root, "HEAD")


def _refresh_if_behind(common, entry, lease_id, found, path, run_refresh, read_tip):
    """`(found, note, red)` for one lease before its floor: `found` is `lease_tree_bases` read again after a refresh that finished, `note` the log line (empty when the lease is on the tip), `red` the hand-resolution deferral reason of a refresh that conflicted, else None. A lease whose base of `.` is the tip is not refreshed. A refresh refused for any other reason, one that could not run, or a tip that cannot be read leaves the lease as cut, and the note names why. RuntimeError from the second record read is the caller's."""
    root = entry.get("root") or "."
    try:
        tip = (live_tip if read_tip is None else read_tip)(root)
    except RuntimeError as exc:
        return (
            found,
            "stale-floor: lease %s floors as cut: the live tip cannot be read: %s"
            % (lease_id, exc),
            None,
        )
    if (found[1] or {}).get(".") == tip:
        return found, "", None
    try:
        rc, output = run_refresh(entry, lease_id, path)
    except (OSError, subprocess.SubprocessError) as exc:
        rc, output = 255, "the refresh could not run: %s" % exc
    if rc == 0:
        again = lease_tree_bases(common, lease_id)
        if again is None:
            return (
                found,
                "stale-floor: lease %s was refreshed but its record names no tree now; it floors as cut"
                % lease_id,
                None,
            )
        return (
            again,
            "stale-floor: lease %s refreshed onto the live tip %s before its floor"
            % (lease_id, tip[:12]),
            None,
        )
    hit = REFRESH_CONFLICT_RE.search(output)
    if hit:
        paths_in_conflict = [p.strip() for p in hit.group(1).split(",") if p.strip()]
        return (
            found,
            _hand_line(lease_id, paths_in_conflict),
            "needs-hand-resolution: %s; %s" % (" ".join(paths_in_conflict), _hand_tail(lease_id)),
        )
    first = STOP_LINE_RE.search(output)
    return (
        found,
        "stale-floor: the refresh of lease %s exited %d (%s); it floors as cut"
        % (
            lease_id,
            rc,
            first.group("line") if first else (output.strip().splitlines() or ["no output"])[-1],
        ),
        None,
    )


def floor_reds(
    common,
    n,
    entry,
    run_floor,
    path,
    run_tip=None,
    run_reseed=None,
    read_deferral=None,
    read_holds=None,
    run_step=None,
    make_combined=None,
    read_receipt=None,
    early=None,
    read_paths=None,
    read_skips=None,
    run_refresh=None,
    read_tip=None,
):
    """`{lease id: reason}` of the leases of `entry` whose changed paths fail the floor (WC4), each recorded as a `deferred` event of entry `n` and written to its log. The floor runs in the lease's tree before the batch, so only that lease is deferred; its reason carries the floor output and names the author agent to resume. A pytest red is read against the landing tip first (`floor_compare`, finding #22a751f9): only the failing ids run there (`run_tip`, default `default_tip_floor`), and a lease whose every failure also fails on the tip is not deferred, its counts logged as `floor-known`; a tip run that cannot be read defers as before and says why.
    The floors run at the same time, at most `FLOOR_WORKERS` at once; the tip compares then run one after another in lease order, since they share the queue's checkout, and the verdicts and log lines keep lease order. Before its floor, each lease's dependencies are re-seeded when they need it (`run_reseed`, default `default_reseed`, which returns `[]` for a lease that needs nothing): a slimmed lease, or one without its root `node_modules`, would otherwise fail the floor on missing modules alone (2026-12-15, after `gc --slim`). A re-seed that raises defers the lease with the seed's own error, not as a floor red, and its floor does not run; a re-seed that ran is named in the entry's log and on the drainer's log. A lease with no record or no tree has no floor here (the batch refuses it by name); a record that cannot be read (`lease_tree_bases` raises) is a floor red naming that error, and a red of that kind names no test id, so it defers without a tip compare.
    A DEPENDENCY GROUP IS JUDGED WHOLE. Leases of the batch tied by `Depends-On-Lease` or one `Land-Group` name (`floor_groups`, a cycle being one group) land together, and each may need another's change, so their own trees can never pass alone (2026-12-19: leases a316cc27 and a96ce9a0, each failing the secret-set check without the other).
    Their floor runs once on the combined tree (`make_combined`, default `CombinedFloorTree`), its red is recorded against every member as the group's, and a green passes them all; a group the combined tree refuses (`GroupFloorRefusedError`) runs each member's floor alone, as before, and the log says why.
    A lone lease runs its floor in its own tree unless its floor receipt still holds (`read_receipt`, default `floor_receipt`): then the floor is skipped and the batch log and a `floor-reused` event say so; a combined group tree has no receipt and always runs its floor.
    A non-pytest finding located in a file no lease of the group changes (`read_paths`, default `lease_paths`) and whose lease-tree content differs from the tip's is stale-base noise and never defers it (`floor_foreign`); a finding in a file the lease changes, or in an untouched file that matches the tip, is judged as before.
    A red gate step a landing never runs (`landing_skipped_gates` of the entry's checkout, read by `read_skips`) is never a lease's red: the landing drops it (`Gates.landing`), and a lease's new tests land on shards the landing rebalances after the picks. It is named as `floor-skipped` in the log; a floor whose every red step is such a gate passes, and one with other reds is judged on those. Carry rules that cannot be read skip nothing and the log names why.
    THE FLOOR JUDGES A LEASE ON THE LIVE TIP (worklist #1e7a1381).

    With `run_refresh` (the drainer passes its own, default `default_refresh`; a caller passing none judges every lease as cut), a lease whose base differs from the live tip (`read_tip`, default `live_tip`) is refreshed onto it by `worktree refresh` before its floor, so a red the tip already fixed is not held against it (2026-12-21: entries 2884 and 2886 failed `test_wl_kept_ticks.py`, fixed by tip commit 68b714588b).

    A refresh that conflicts leaves the lease as it is and defers it with the hand-resolution reason; a refresh refused for another reason (a dirty lease, the land lock) or a tip that cannot be read runs the floor on the lease as cut, and the log says why. A lease already on the tip is not refreshed."""
    read_skips = landing_skipped_gates if read_skips is None else read_skips
    make_combined = CombinedFloorTree if make_combined is None else make_combined
    read_receipt = floor_receipt if read_receipt is None else read_receipt
    read_paths = lease_paths if read_paths is None else read_paths
    bases, reused, early_used = {}, {}, {}
    run_tip = default_tip_floor if run_tip is None else run_tip
    run_reseed = default_reseed if run_reseed is None else run_reseed
    read_deferral = lease_deferral if read_deferral is None else read_deferral
    read_holds = pre_floor_holds if read_holds is None else read_holds
    reds, known_lines, trees, unread = {}, [], [], {}
    notes: list[str] = []
    deferrals = {}
    skips, skips_problem = read_skips(entry.get("root") or ".")
    if skips_problem:
        notes.append("floor-skipped: nothing is skipped: %s\n" % skips_problem)
    # A lease that depends on an unlanded lease outside the batch is deferred as dependent before its floor, as the picks would: its floor would run against a tree missing that lease's work, and the red would be recorded against its author.
    held = read_holds(common, entry)
    reds.update(held)
    for lease_id in entry["ids"]:
        if lease_id in held:
            continue
        try:
            found = lease_tree_bases(common, lease_id)
        except RuntimeError as exc:
            # A record that cannot be read gives the floor no tree to run in; the lease is deferred on it rather than sent to the batch unchecked (review b342819e.1).
            unread[lease_id] = (1, "the floor could not run: %s" % exc)
            continue
        if found is None or not found[0].is_dir():
            continue
        if run_refresh is not None:
            try:
                found, note, red = _refresh_if_behind(
                    common, entry, lease_id, found, path, run_refresh, read_tip
                )
            except RuntimeError as exc:
                unread[lease_id] = (1, "the floor could not run: %s" % exc)
                continue
            if note:
                notes.append(note + "\n")
                _drainer_log(common, note)
            if red:
                reds[lease_id] = red
                continue
        try:
            lines = run_reseed(entry.get("root") or common, lease_id)
        except (OSError, RuntimeError, ValueError, subprocess.SubprocessError) as exc:
            # A slimmed lease (or one missing its node_modules) whose seed fails would only show TS2307 or a missing tsx as a floor red, so it is deferred on the seed's own error.
            reds[lease_id] = (
                "dependency re-seed failed before the floor (%s: %s); fix the seed, then queue the lease again"
                % (
                    type(exc).__name__,
                    exc,
                )
            )
            continue
        notes.extend("floor-reseed: lease %s: %s\n" % (lease_id, line) for line in lines)
        bases[lease_id] = (found[1] or {}).get(".")
        trees.append((lease_id, found[0]))

    # Each job is `(members, tree, combined)`: a lone lease's own tree, or a dependency group's combined tree built in the worker.
    jobs, grouped = [], {}
    if len(trees) > 1:
        try:
            _paths, links = lease_group_inputs(common, [i for i, _ in trees])
        except (RuntimeError, OSError, subprocess.SubprocessError) as exc:
            links = {}
            notes.append(
                "floor-group: the Depends-On-Lease and Land-Group links could not be read, so no dependency group is formed and each lease's floor runs alone: %s\n"
                % exc
            )
        for members in floor_groups([i for i, _ in trees], links):
            try:
                combined = make_combined(common, members)
            except GroupFloorRefusedError as exc:
                notes.append(
                    "floor-group: leases %s run their floors alone: %s\n" % (" ".join(members), exc)
                )
                continue
            except (RuntimeError, OSError, subprocess.SubprocessError) as exc:
                combined = exc
            if isinstance(combined, Exception):
                notes.append(
                    "floor-group: leases %s could not get a combined tree, so the group is a red: %s\n"
                    % (" ".join(members), combined)
                )
            else:
                notes.append(
                    "floor-group: leases %s are judged on one combined tree\n" % " ".join(members)
                )
            jobs.append((tuple(members), combined, True))
            grouped.update(dict.fromkeys(members, tuple(members)))
    jobs.extend(((lease_id,), tree, False) for lease_id, tree in trees if lease_id not in grouped)

    stop = threading.Event()

    def one_floor(job):
        """`(rc, out, deferral, seconds)` of one job's floor; the deferral record is read before a combined tree is removed."""
        started = time.monotonic()
        found = timed_floor(job)
        if found is None:
            return None
        return (*found, time.monotonic() - started)

    def timed_floor(job):
        _members, tree, combined = job
        if stop.is_set():
            return None
        try:
            if not combined and early is not None:
                # QS2: a floor run during the previous batch, still valid for this tree, is used as is.
                hit = early.take(_members[0], tree, bases.get(_members[0]))
                if hit is not None:
                    early_used[_members[0]] = hit[3]
                    return hit[:3]
            if not combined:
                receipt = read_receipt(tree, bases.get(_members[0]))
                if receipt is not None:
                    reused[_members[0]] = str(receipt.get("tree") or "")
                    return (
                        0,
                        "floor: reused receipt for tree %s\n" % reused[_members[0]][:12],
                        read_deferral(tree),
                    )
                rc, out = run_floor(tree)
                return rc, out, (read_deferral(tree) if rc == 0 else None)
            if isinstance(tree, Exception):
                return 1, "the floor could not run: %s" % tree, None
            with contextlib.ExitStack() as stack:
                try:
                    built, base = stack.enter_context(tree)
                except (OSError, RuntimeError, subprocess.SubprocessError) as exc:
                    # A combined tree that cannot be built (the picks do not apply together) is a red of that group.
                    return 1, "the floor could not run: %s" % exc, None
                rc, out = run_floor(built, base=base)
                return rc, out, (read_deferral(built) if rc == 0 else None)
        except subprocess.TimeoutExpired as exc:
            return (
                FLOOR_NOT_FINISHED_RC,
                "the floor was killed at its %s s bound" % exc.timeout,
                None,
            )
        except (OSError, RuntimeError, ValueError, subprocess.SubprocessError) as exc:
            # An error the floor itself raises is the same for a lone lease and a group: an unexpected RuntimeError or ValueError aborts the batch naming its job; an OS or subprocess error is a red (review 505d3b79.3).
            if isinstance(exc, (RuntimeError, ValueError)):
                stop.set()
                raise
            return 1, "the floor could not run: %s" % exc, None
        except BaseException:
            stop.set()  # set in the worker itself, so the worker freed by this error starts no further floor
            raise

    pool = concurrent.futures.ThreadPoolExecutor(max_workers=max(1, FLOOR_WORKERS))
    futures = {pool.submit(one_floor, job): job[0] for job in jobs}
    for done in concurrent.futures.as_completed(futures):
        failure = done.exception()
        if failure is not None:
            # An error no floor expects: the queued floors are cancelled (or skip themselves on `stop`) and the error surfaces now, naming its lease, rather than after every running floor's FLOOR_TIMEOUT (review acced645.1).
            pool.shutdown(wait=False, cancel_futures=True)
            raise RuntimeError(
                "the floor of lease %s raised %s: %s"
                % (" ".join(futures[done]), type(failure).__name__, failure)
            ) from failure
    pool.shutdown(wait=True)
    ran, docs, compares = {}, {}, {}
    for members, result in ((m, f.result()) for f, m in futures.items()):
        if result is None:
            continue
        for lease_id in members:
            ran[lease_id] = result[:2]
            docs[lease_id] = result[2]
        # QS2: every floor's duration goes to the entry log, so the floor minutes per batch are read from the logs rather than estimated.
        notes.append(
            "floor-time: lease(s) %s rc=%d %.0fs\n" % (" ".join(members), result[0], result[3])
        )
    for lease_id, (rc, out) in (
        (i, unread.get(i) or ran[i]) for i in entry["ids"] if i in unread or i in ran
    ):
        group_of = grouped.get(lease_id)
        whose = "group floor red over leases %s" % " ".join(group_of) if group_of else "floor red"
        if rc == 0:
            # A green queue floor may have left test files to the batch gate (`--queue-floor`, past 200 files or under a FULL verdict); the batch log names them and the pending ledger holds them until a green `npm run ci:quick` covers them.
            doc = docs.get(lease_id)
            if doc:
                deferrals[lease_id] = {
                    "n": n,
                    "sha": str(doc.get("sha") or ""),
                    "count": len(doc.get("files") or ()),
                    "ci_full": bool(doc.get("ciFull")),
                    "landed": False,
                }
            continue
        signalled = floor_signal(rc)
        if rc == FLOOR_NOT_FINISHED_RC or signalled is not None:
            # QS2: a floor past its deadline judged nothing, so no tip compare is spent on it; the lease is deferred UNJUDGED with the step that ran out, and its author runs the floor in the lease tree before queueing it again. A floor a signal ended (rc -15, 143) judged nothing either, and takes the same path and its one retry.
            author = lease_author(common, lease_id)
            reds[lease_id] = (
                "%s: %s, so nothing was judged; %s; run `npx tsx scripts/ci-runner/verify-changed.ts --changed` in the lease tree, then queue it again%s"
                % (
                    FLOOR_UNJUDGED,
                    "the floor did not finish within %d s" % FLOOR_DEADLINE
                    if signalled is None
                    else "the floor was ended by signal %d (rc %d)" % (signalled, rc),
                    _tail(out),
                    "; resume author agent %s" % author if author else "",
                )
            )
            continue
        vacuous = floor_vacuous(rc, out)
        if vacuous is not None:
            # A floor that ran no step verified nothing, so it cannot vouch for the lease: the lease waits for its own acceptance check instead of landing unverified (review 8ad4bc29.1).
            author = lease_author(common, lease_id)
            reds[lease_id] = (
                "floor vacuous: %s; nothing was verified, so run the lease's own acceptance check (the plan box's accept command) in its tree, then queue it again%s"
                % (vacuous, "; resume author agent %s" % author if author else "")
            )
            continue
        steps_red = [
            m.group(2)
            for line in out.splitlines()
            if (m := FLOOR_STEP_RE.match(line)) and m.group(1) != "0"
        ]
        skip = skipped_labels(steps_red, skips)
        if skip:
            known_lines.append(
                "floor-skipped: lease %s: %s; a landing never runs %s (network or clock gate), so it is not the lease's red\n"
                % (lease_id, ", ".join(skip), "it" if len(skip) == 1 else "them")
            )
            if len(skip) == len(steps_red):
                continue
        # A group's one floor output is compared with the tip once, not once per member.
        key = group_of or (lease_id,)
        if key not in compares:
            compares[key] = floor_compare(
                entry.get("root") or ".",
                rc,
                out,
                run_tip,
                run_step,
                floor_foreign(common, key, entry.get("root") or ".", read_paths),
                **({"skip": tuple(skip)} if skip else {}),
            )
        new, compared = compares[key]
        if new == []:
            known_lines.append("floor-known: lease %s %s; not deferred\n" % (lease_id, compared))
            continue
        author = lease_author(common, lease_id)
        reds[lease_id] = "%s (verify-changed rc=%d): %s; %s; %s" % (
            whose,
            rc,
            compared,
            _tail(out),
            "resume author agent %s with this output" % author
            if author
            else "no author agent is recorded",
        )
    for lease_id, tree_sha in sorted(reused.items()):
        notes.append(
            "floor: lease %s reused its floor receipt for tree %s\n" % (lease_id, tree_sha[:12])
        )
    for lease_id, seconds in sorted(early_used.items()):
        notes.append(
            "floor: lease %s used its early floor run during the previous batch (%.0fs)\n"
            % (lease_id, seconds)
        )
    with _flock(pathlib.Path(common) / QUEUE_LOCK):
        for lease_id, tree_sha in sorted(reused.items()):
            _append(
                common,
                {
                    "event": FLOOR_REUSED_EVENT,
                    "n": n,
                    "id": lease_id,
                    "tree": tree_sha,
                    "at": _now(),
                },
            )
        if deferrals:
            _write_deferrals(common, {**pending_deferrals(common), **deferrals})
        for lease_id, why in reds.items():
            _append(
                common,
                {
                    "event": "deferred",
                    "n": n,
                    "id": lease_id,
                    "why": why,
                    "prepick": False,
                    "at": _now(),
                },
            )
    for note in notes:
        log.info(note.rstrip("\n"))
    with open(path, "a", encoding="utf-8") as out:
        out.writelines(notes)
        out.writelines(known_lines)
        for lease_id, row in deferrals.items():
            line = (
                "floor-deferred: lease %s: %d test file(s) deferred to the batch gate (npm run ci:quick runs FULL)%s at %s"
                % (
                    lease_id,
                    row["count"],
                    ", the CI selector called the change FULL" if row["ci_full"] else "",
                    row["sha"][:12],
                )
            )
            out.write(line + "\n")
            _drainer_log(common, "entry %d %s" % (n, line))
        for lease_id, why in reds.items():
            if lease_id in held:
                out.write("floor-held: %s\n" % why)
            else:
                out.write("floor-red: lease %s %s\n" % (lease_id, why))
    return reds


def shared_touchers(common, ids):
    """The leases among `ids` whose commits change a path under `packages/shared/`, read before the batch while their trees exist."""
    found = []
    for lease_id in ids:
        try:
            paths_ = lease_paths(common, lease_id)
        except RuntimeError:
            continue
        if paths_ and any(p.startswith("packages/shared/") for p in paths_):
            found.append(lease_id)
    return found


def _run_land(args, entry, env, out):
    """One `./run.sh worktree land <args> --all --me <session>`, output to the entry's log; its rc."""
    return subprocess.run(
        ["./run.sh", "worktree", "land", *args, "--all", "--me", entry["me"]],
        cwd=entry["root"],
        env=env,
        stdout=out,
        stderr=subprocess.STDOUT,
        stdin=subprocess.DEVNULL,
        check=False,
    ).returncode


def _unrecorded_in_log_dir(path, ids):
    """`{lease id: its missing record path}` of the leases among `ids` with no record under `rediacc-worktrees/`, read from the git common dir that holds the batch log `path` (`<common>/rediacc-land-queue/<n>.log`). One missing record refused a whole batch (`land --batch` reads every lease's plan first; batch 2900 lost 8 leases to `no lease record agent-aedec30c08b300216`), so such a lease is set aside before the batch starts. A log outside that layout, or a common dir with no record directory, sets nothing aside: the batch judges."""
    log_dir = pathlib.Path(path).parent
    if log_dir.name != LOG_DIR:
        return {}
    records = log_dir.parent / RECORD_DIR
    if not records.is_dir():
        return {}
    found = {}
    for lease_id in ids:
        record = records / ("%s.json" % lease_id)
        if not record.is_file():
            found[lease_id] = str(record)
    return found


def _collected_landed_in_log_dir(path, ids):
    """`{lease id: its collection time}` of the leases among `ids` that `COLLECTED_LEDGER` records as landed (`why: landed`), read from the git common dir that holds the batch log `path`; the last row of an id wins. Batch 2916 (2026-12-21) set aside many leases as `no lease record` that had landed and been collected, so each read as deferred although its work was in. A log outside the queue's layout or a ledger that cannot be read gives nothing."""
    log_dir = pathlib.Path(path).parent
    if log_dir.name != LOG_DIR:
        return {}
    try:
        text = (log_dir.parent / COLLECTED_LEDGER).read_text(encoding="utf-8")
    except OSError:
        return {}
    wanted = set(ids)
    found: dict = {}
    for line in text.splitlines():
        try:
            row = json.loads(line)
        except ValueError:
            continue
        if not isinstance(row, dict) or row.get("id") not in wanted:
            continue
        if row.get("why") == "landed":
            found[row["id"]] = str(row.get("time") or "an unrecorded time")
        else:
            found.pop(row["id"], None)
    return found


def default_batch(entry, path):
    """The existing `land --batch <ids> --all --me <session>`, output to the entry's log."""
    env, missing = entry_env(entry)
    env.setdefault("REDIACC_LAND_LOCK_WAIT", LOCK_WAIT_DEFAULT)
    # Only the entry's own `--repair` marks reach the batch; one the drainer inherited from its enqueue's shell does not.
    env.pop(worktree_land_run.LAND_REPAIR_ENV, None)
    if entry.get("flagged_repairs"):
        env[worktree_land_run.LAND_REPAIR_ENV] = json.dumps(
            entry["flagged_repairs"], sort_keys=True
        )
    with open(path, "a", encoding="utf-8") as out:
        if missing:
            out.write(
                "land queue: not forwarded (the drainer does not hold them): %s\n"
                % ", ".join(missing)
            )
            out.flush()
        keep = [i for i in entry["ids"] if i in set(entry.get("keep") or ())]
        batch = [i for i in entry["ids"] if i not in keep]
        gone = _unrecorded_in_log_dir(path, batch)
        landed = _collected_landed_in_log_dir(path, gone)
        out.writelines(
            "dropped: lease %s: landed and collected at %s, so it is left out of the batch\n"
            % (lease_id, when)
            for lease_id, when in landed.items()
        )
        gone = {i: r for i, r in gone.items() if i not in landed}
        out.writelines(
            "deferred: lease %s: no lease record %s (landed and collected, or removed since it was queued), so it is left out and the rest of the batch lands\n"
            % (lease_id, record)
            for lease_id, record in gone.items()
        )
        out.flush()
        batch = [i for i in batch if i not in gone and i not in landed]
        rc = 1 if gone and not (batch or keep) else 0
        if batch:
            rc = _run_land(["--batch", *batch], entry, env, out)
        # A kept lease lands alone (`land <id> --all --me <me> --keep`: no gc, then a refresh), after the batch.
        for lease_id in keep:
            one = _run_land([lease_id, "--keep"], entry, env, out)
            rc = rc or one
    return rc


def default_then(entry, path):
    step, targets = parse_then(entry["then"])
    cmd = ["./run.sh", "worktree", "proof", "cycle", "--me", entry["me"]]
    if targets:
        cmd += ["--targets", targets]
    if entry.get("task"):
        cmd += ["--task", entry["task"]]
    env, missing = entry_env(entry)
    with open(path, "a", encoding="utf-8") as out:
        out.write("then %s: %s\n" % (step, " ".join(cmd)))
        if missing:
            out.write(
                "land queue: not forwarded (the drainer does not hold them): %s\n"
                % ", ".join(missing)
            )
        out.flush()
        proc = subprocess.Popen(
            cmd,
            cwd=entry["root"],
            env=env,
            stdout=out,
            stderr=subprocess.STDOUT,
            stdin=subprocess.DEVNULL,
            start_new_session=True,
        )
        code = proc.wait()
        out.write("then rc=%d\n" % code)
    return code


def _then_kind(entry):
    return parse_then(entry["then"])[0]


def _pending_path(common, kind):
    return _log_dir(common) / ("%s.then-pending.json" % kind)


def _read_pending(common, kind):
    try:
        return json.loads(_pending_path(common, kind).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def _then_alive(common, entry):
    """True when the entry's then-step runs (its kind's lock is held) or waits in its kind's pending slot."""
    try:
        kind = _then_kind(entry)
    except QueueRefusedError:
        return False
    pending = _read_pending(common, kind)
    if pending and pending.get("n") == entry["n"]:
        return True
    with _flock(pathlib.Path(common) / (THEN_LOCK % kind), blocking=False) as held:
        return held is None


def _run_then_entry(common, entry, batch_rc, run_then):
    """Run one entry's then-step and close the entry; the then log opens with the batch rc."""
    n = entry["n"]
    # `_RestartCheck` names the step this thread runs and how long it has run.
    current: Any = threading.current_thread()
    current.then_step = "then %s of entry %d" % (entry.get("then"), n)
    current.then_began = time.monotonic()
    then_path = _log_dir(common) / ("%d.then.log" % n)
    with open(then_path, "a", encoding="utf-8") as out:
        out.write(
            "batch rc=%d%s\n"
            % (
                batch_rc,
                ""
                if batch_rc == 0
                else " (red or deferred: the then-step still runs, the landed leases keep their proof)",
            )
        )
    try:
        then_rc = run_then(entry, then_path)
    except (OSError, subprocess.SubprocessError, QueueRefusedError) as exc:
        then_rc = 255
        with open(then_path, "a", encoding="utf-8") as out:
            out.write("land queue: the then-step could not run: %s\n" % exc)
    why = "then %s rc=%d (log %s)" % (entry["then"], then_rc, then_path)
    with _flock(pathlib.Path(common) / QUEUE_LOCK):
        _append(common, {"event": "done", "n": n, "rc": batch_rc, "why": why, "at": _now()})


def _then_worker(common, kind, run_then):
    """Run the kind's pending then-steps one at a time. Another worker holding the kind's lock takes the pending slot itself, so this one leaves."""
    with _flock(pathlib.Path(common) / (THEN_LOCK % kind), blocking=False) as held:
        if held is None:
            return
        while True:
            with _flock(pathlib.Path(common) / QUEUE_LOCK):
                pending = _read_pending(common, kind)
                if pending is None:
                    # Let go of the kind's lock while still holding the queue lock, so a then-step queued next sees no worker and starts one.
                    fcntl.flock(held, fcntl.LOCK_UN)
                    return
                _pending_path(common, kind).unlink()
                entry = fold(common).get(pending["n"])
            if entry is not None:
                _run_then_entry(common, entry, pending["batch_rc"], run_then)


def _dispatch_then(common, entry, batch_rc, run_then):
    """Queue the entry's then-step in its kind's slot (replacing a pending one) and start a worker; returns the thread."""
    kind = _then_kind(entry)
    with _flock(pathlib.Path(common) / QUEUE_LOCK):
        old = _read_pending(common, kind)
        if old is not None and old.get("n") != entry["n"]:
            _append(
                common,
                {
                    "event": "done",
                    "n": old["n"],
                    "rc": old.get("batch_rc"),
                    "why": "then %s superseded by entry %d before it started" % (kind, entry["n"]),
                    "at": _now(),
                },
            )
        _pending_path(common, kind).write_text(
            json.dumps({"n": entry["n"], "batch_rc": batch_rc}), encoding="utf-8"
        )
    thread = threading.Thread(
        target=_then_worker,
        args=(common, kind, run_then),
        name="then %s worker of entry %d" % (kind, entry["n"]),
    )
    thread.start()
    return thread


def _next_entry(common, on_empty=None, idle=None, linger=None):
    """The first pending entry in start order (a live repair ahead of the rest, `_start_order`), marked running, or None. Called holding the drainer lock, so a `running` entry is a dead drainer's.

    `on_empty` runs while the queue lock is still held and nothing is pending: the drainer lets go of its own lock there, so an enqueue that takes the queue lock next sees no drainer and starts one (review 6efeeb9a.1).

    With nothing pending, `idle()` runs first under the queue lock (the drainer's release requeue, so a lease deferred for staged changes is queued again once the stage clears, with no later batch needed) and an entry it queued is started; then, when `linger()` is true (a lease still waits on a stage git reads as present), the answer is `WAIT` and `on_empty` does not run, so the drainer keeps its lock and polls again.
    """
    with _flock(pathlib.Path(common) / QUEUE_LOCK):
        for n, entry in fold(common).items():
            if entry["state"] == "running" and not (
                "batch_rc" in entry and entry.get("then") and _then_alive(common, entry)
            ):
                _append(
                    common,
                    {
                        "event": "done",
                        "n": n,
                        "rc": None,
                        "why": "drainer died before the %s finished"
                        % ("then-step" if "batch_rc" in entry else "batch"),
                    },
                )
        for first in _start_order(fold(common).values(), open_areas(common))[:1]:
            entry = _split_head(common, first)
            _append(common, {"event": "start", "n": entry["n"], "at": _now()})
            return entry
        if idle is not None and idle():
            for first in _start_order(fold(common).values(), open_areas(common))[:1]:
                entry = _split_head(common, first)
                _append(common, {"event": "start", "n": entry["n"], "at": _now()})
                return entry
        if linger is not None and linger():
            return WAIT
        if on_empty is not None:
            on_empty()
        return None


# The fields of a fold entry that are not its enqueue event's (`fold`), dropped when a split copies the event.
_FOLD_ONLY = ("state", "batch_rc", "rc", "why")


def lease_group_inputs(common, ids):
    """`(paths_of, links)` for `land_groups.groups`: each lease's changed paths (`lease_paths`) and its `Depends-On-Lease` and `Land-Group` trailers (`land_delta.link_of` over the messages of its commits since its base). A lease with no record, or whose record or git cannot be read, has no entry in `paths_of` and counts as area-less."""
    paths_of, links = {}, {}
    for lease_id in ids:
        try:
            found = lease_paths(common, lease_id)
            if not found:
                continue
            tree, bases = lease_tree_bases(common, lease_id)
            messages = []
            for repo, base in sorted(bases.items()):
                out = git_bounded.run(
                    ["git", "-C", str(tree / repo), "log", "--format=%B", "%s..HEAD" % base],
                    capture_output=True,
                    text=True,
                    errors="replace",
                )
                if out.returncode != 0:
                    # A repo whose log git cannot read would drop its `Depends-On-Lease` and `Land-Group` trailers while the paths still place the lease in an area, so the pair could be split: the whole lease counts as unreadable (review 750ae527.1).
                    raise RuntimeError(
                        "git log in %s failed: %s" % (tree / repo, git_bounded.stderr_text(out))
                    )
                messages.append(out.stdout)
        except (RuntimeError, OSError, subprocess.SubprocessError):
            continue
        paths_of[lease_id] = found
        links[lease_id] = land_delta.link_of(lease_id, messages)
    return paths_of, links


def _area_split(common, ids, cap=None):
    """`ids` packed into batches of at most `cap` leases (default the adaptive `land_groups.batch_limit`), areas mixed and linked leases kept together (`land_groups.groups(by_area=False)`, PLAN-land-queue-speed-2.md QS5), or None when no lease of `ids` has readable paths: the queue then batches by the plain cap."""
    paths_of, links = lease_group_inputs(common, ids)
    if not paths_of:
        return None
    limit = land_groups.batch_limit(common) if cap is None else cap
    return land_groups.groups(ids, paths_of, links, cap=limit, by_area=False)


def _split_head(common, entry, cap=None):
    """`entry` itself when it holds at most `cap` (default `BATCH_LEASE_CAP`) lease ids and they sit in one area group; else, called holding the queue lock, a `split` event keeps the area group of the first lease (`land_groups.groups`: the leases of one package, submodule or top-level directory, at most `GROUP_CAP`; the plain first `cap` ids when no lease has readable paths) and a new pending entry carries the rest, with the session, checkout, env names, repair marks and requeue labels of its source, its then-step and task (they belong after the last part), `split_from` naming the source and `order` its place (`_start_order`). Returns the trimmed entry."""
    cap = BATCH_LEASE_CAP if cap is None else cap
    ids = list(entry["ids"])
    split = _area_split(common, ids) if len(ids) > 1 else None
    if split is not None and len(split) > 1:
        head = split[0]
        rest = [i for i in ids if i not in head]
    elif len(ids) <= cap:
        return entry
    else:
        head, rest = ids[:cap], ids[cap:]
    n_new = max(fold(common), default=0) + 1
    event = {k: v for k, v in entry.items() if k not in _FOLD_ONLY}
    if isinstance(event.get("released"), dict):
        event["released"] = {i: a for i, a in event["released"].items() if i in rest}
    event.update(
        event="enqueue",
        n=n_new,
        ids=rest,
        split_from=entry["n"],
        order=entry.get("order", entry["n"]),
        enqueued_at=_now(),
    )
    _append(common, {"event": "split", "n": entry["n"], "ids": head, "then": None, "at": _now()})
    _append(common, event)
    _drainer_log(
        common,
        "entry %d holds %d leases in more than one area or over the batch cap of %d: its batch takes %s, entry %d queues %s"
        % (entry["n"], len(ids), cap, " ".join(head), n_new, " ".join(rest)),
    )
    trimmed = dict(entry, ids=head, then=None)
    trimmed.pop("task", None)
    return trimmed


def stage_linger_s(environ=None):
    """The longest the drainer stays up waiting on a staged index (`STAGE_LINGER_ENV`, seconds; a value that is not a non-negative integer reads as the default)."""
    raw = (os.environ if environ is None else environ).get(STAGE_LINGER_ENV, "")
    try:
        value = int(raw)
    except ValueError:
        return STAGE_LINGER_DEFAULT
    return value if value >= 0 else STAGE_LINGER_DEFAULT


def _linked(batch_ids, ids, links):
    """True when a `Depends-On-Lease` trailer, or one `Land-Group` name, ties a lease of `ids` to a lease of `batch_ids` (`links`: `{id: land_delta.Link}`)."""
    batch_ids, ids = set(batch_ids), set(ids)

    def groups_of(side):
        return {links[i].group for i in side if i in links and links[i].group}

    if groups_of(batch_ids) & groups_of(ids):
        return True
    return any(
        (i in ids and set(links[i].depends) & batch_ids)
        or (i in batch_ids and set(links[i].depends) & ids)
        for i in links
    )


def floor_known_green_ids(common, ids, early, read_receipt=None):
    """The leases of `ids` whose floor result is already known green: an early floor that finished green and still holds (`EarlyFloors.known_green`), or a floor receipt that still holds (`floor_receipt`, `read_receipt`). A lease whose record cannot be read is not known green; the reading's error is named on the drainer log."""
    read_receipt = floor_receipt if read_receipt is None else read_receipt
    known = set()
    for lease_id in ids:
        try:
            found = lease_tree_bases(common, lease_id)
        except RuntimeError as exc:
            _drainer_log(common, "refill: lease %s is not known green: %s" % (lease_id, exc))
            continue
        if found is None or not found[0].is_dir():
            continue
        tree, base = found[0], (found[1] or {}).get(".")
        if (early is not None and early.known_green(lease_id, tree, base)) or (
            read_receipt(tree, base) is not None
        ):
            known.add(lease_id)
    return known


def _merge_pending(common, entry, cap=None, have=None, refill=False, ready=None):
    """The other pending entries that join `entry`'s batch (same session, checkout and forwarded env names, whatever their area: mixed batches, PLAN-land-queue-speed-2.md QS5), marked running, in start order (`_start_order`), while the batch stays within the mixed limit (`land_groups.batch_limit`; an entry tied to the batch by `Depends-On-Lease` or `Land-Group`, and a batch with no readable paths, within `cap`, default `BATCH_LEASE_CAP`). An entry that would carry the batch past its limit is passed over and waits for the next batch, and a later entry that still fits joins; the walk ends once the batch holds `cap` leases.
    `have` (default `entry`'s ids) are the leases the batch holds now. With `refill` (the drainer's refill after floor reds, `have` being the leases that passed) a tied entry is left for the next batch: its floor is judged on one combined tree with its mates, which have already been floored. With `refill` and `ready` (a set of lease ids whose floor is known green) an entry holding any other lease is left pending, never dropped: a refill never waits on a floor that has not run."""
    cap = BATCH_LEASE_CAP if cap is None else cap
    mixed_limit = land_groups.batch_limit(common)
    key = (entry["me"], entry["root"], tuple(entry.get("env") or ()))
    # The `git log` of every same-key pending entry runs here, before the lock, so the queue is not held for it (review 06eb8ba0.2); an entry that enqueues meanwhile is read under the lock.
    inputs = {
        e["n"]: lease_group_inputs(common, e["ids"])
        for e in fold(common).values()
        if (e["me"], e["root"], tuple(e.get("env") or ())) == key
    }
    head_inputs = (
        lease_group_inputs(common, sorted(have)) if have is not None else inputs.get(entry["n"])
    )
    with _flock(pathlib.Path(common) / QUEUE_LOCK):
        batch_ids = set(entry["ids"] if have is None else have)
        paths_of, links = (
            (dict(head_inputs[0]), dict(head_inputs[1]))
            if head_inputs is not None
            else lease_group_inputs(common, sorted(batch_ids))
        )
        joined = []
        for e in _start_order(fold(common).values(), open_areas(common)):
            if len(batch_ids) >= cap:
                break
            if (e["me"], e["root"], tuple(e.get("env") or ())) != key:
                continue
            e_paths, e_links = inputs.get(e["n"]) or lease_group_inputs(common, e["ids"])
            tied = _linked(batch_ids, e["ids"], {**links, **e_links})
            if tied and refill:
                continue
            if refill and ready is not None and not set(e["ids"]) <= ready:
                continue
            # Mixed batches (PLAN-land-queue-speed-2.md QS5): any pending entry of the same key joins, whatever its area, up to the mixed limit; a linked entry may take the batch to the full cap.
            # Leases git cannot read carry no paths to judge a mix by; they keep the plain cap, as `_split_head` does for them.
            limit = cap if tied or not (paths_of or e_paths) else min(cap, mixed_limit)
            grown = batch_ids | set(e["ids"])
            if len(grown) > limit:
                # Passed over, not the end of the merge: a smaller entry behind it may still fit.
                continue
            paths_of.update(e_paths)
            links.update(e_links)
            batch_ids = grown
            joined.append(e)
        for e in joined:
            _append(common, {"event": "start", "n": e["n"], "at": _now()})
    return joined


# How many times one batch is refilled after floor reds (`drain`). A refill takes only leases whose floor is already known green (`floor_known_green_ids`), so no round starts a floor and the rounds only bound how often the queue is read.
REFILL_ROUNDS = 2


def _paths_clean(root, paths):
    """True when `git status` of the checkout `root` reports none of `paths` dirty. A git failure reads as not clean, so the lease stays listed."""
    if not paths:
        return False
    try:
        done = git_bounded.run(
            ["git", "-C", str(root), "--no-optional-locks", "status", "--porcelain", "--", *paths],
            capture_output=True,
            text=True,
            errors="replace",
            timeout=60,
        )
    except (OSError, subprocess.SubprocessError):
        return False
    return done.returncode == 0 and not done.stdout.strip()


def _index_clean(root):
    """`(True, "")` when the checkout `root` holds no staged change; `(False, why)` otherwise, where `why` names the staged change or the git failure that kept it unread (so a failed read never queues a lease and never passes in silence)."""
    try:
        done = git_bounded.run(
            ["git", "-C", str(root), "diff", "--cached", "--quiet"],
            capture_output=True,
            text=True,
            errors="replace",
            timeout=60,
        )
    except (OSError, subprocess.SubprocessError) as exc:
        return False, "git diff --cached in %s failed: %s" % (root, exc)
    if done.returncode == 0:
        return True, ""
    if done.returncode == 1:
        return False, "staged changes in %s" % root
    return False, "git diff --cached in %s exited %d: %s" % (
        root,
        done.returncode,
        done.stderr.strip(),
    )


REQUEUED_AREAS_RE = re.compile(r"the open area\(s\) (.+?) closed")


def requeue_labels(event, lease_id):
    """The holds an `enqueue` event released `lease_id` from, as `_requeue_released` labels them (an area name, `DIRT_CLEAN`, `PREPICK_CLEAN`, `BATCH_STOP_CLEAN`, `STAGE_CLEAN`, `BUSY_CLEAN`); empty for an enqueue that is no requeue (a hand or candidate enqueue earns the lease every retry again). An event written before the per-lease `released` map is read from its `requeued` text, every label of it applying to each of its leases."""
    if not event.get("requeued"):
        return frozenset()
    released = event.get("released")
    if isinstance(released, dict):
        label = released.get(lease_id)
        return frozenset([label]) if isinstance(label, str) else frozenset()
    text = event["requeued"]
    out: set[str] = set()
    hit = REQUEUED_AREAS_RE.search(text)
    if hit:
        out.update(a.strip() for a in hit.group(1).split(",") if a.strip())
    if "uncommitted paths are clean" in text:
        out.add(DIRT_CLEAN)
    if "refusal before any pick" in text:
        out.add(PREPICK_CLEAN)
    if "judged nothing, so it is tried once more" in text:
        out.add(UNJUDGED_CLEAN)
    return frozenset(out)


def area_releases(events):
    """`{lease id: {area: count}}` of the drainer requeues that released each lease from each area since its last enqueue that is no requeue (a hand or candidate enqueue resets the count), read from the `enqueue` events in order through `requeue_labels`; `DIRT_CLEAN`, `PREPICK_CLEAN`, `BATCH_STOP_CLEAN`, `STAGE_CLEAN`, `BUSY_CLEAN` and `UNJUDGED_CLEAN` are not counted."""
    out: dict[str, Any] = {}
    for ev in events:
        if ev.get("event") != "enqueue":
            continue
        for lease_id in ev.get("ids") or ():
            labels = requeue_labels(ev, lease_id)
            if not labels:
                out[lease_id] = {}
                continue
            counts = out.setdefault(lease_id, {})
            for label in labels - {
                DIRT_CLEAN,
                PREPICK_CLEAN,
                BATCH_STOP_CLEAN,
                STAGE_CLEAN,
                BUSY_CLEAN,
                UNJUDGED_CLEAN,
            }:
                counts[label] = counts.get(label, 0) + 1
    return out


def _reached_picks(deferred):
    """True when a batch whose `{id: reason}` deferrals are `deferred` got past the stage before its picks: none of them is a refusal before any pick (`PREPICK_RE`) or a stop its log names no line for, which may have come before the picks as well."""
    return not any(PREPICK_RE.match(w) or w.endswith(NO_STOP_LINE) for w in deferred.values())


def staged_dirs(why):
    """The checkouts a pre-pick staged-changes deferral reason names (`STAGED_RE`), or None for any other reason."""
    hit = STAGED_RE.match(why or "")
    if hit is None:
        return None
    return [d.strip() for d in hit.group(1).split(", ") if d.strip()]


def busy_dirs(why):
    """The checkouts a pre-pick refusal for work in progress names (`BUSY_RE`), [] for a land lock held past the wait, None for any other reason."""
    hit = BUSY_RE.match(why or "")
    if hit is None:
        return None
    return [d.strip() for d in (hit.group(1) or "").split(", ") if d.strip()]


def busy_state(root, dirs):
    """`stage_state`, with a pick, merge or rebase still in progress in `root` or one of `dirs`, or a land lock a live land holds, read as "busy"."""
    seen = [d for d in dict.fromkeys([str(root), *dirs]) if pathlib.Path(d).is_dir()]
    try:
        busy = worktree_land_run._in_progress(seen)
        lock = worktree_land_run.land_lock_path(root)
        holder = lock.read_text(encoding="utf-8").split()[:1] if lock.is_file() else []
    except (OSError, RuntimeError, subprocess.SubprocessError) as exc:
        return "unreadable", "the work in progress in %s cannot be read: %s" % (root, exc)
    if busy:
        return "busy", "a pick, merge or rebase is in progress in %s" % ", ".join(busy)
    if holder and holder[0].isdigit() and worktree_land_run._pid_alive(int(holder[0])):
        return "busy", "another land holds %s (pid %s)" % (lock, holder[0])
    return stage_state(root, dirs)


def stage_state(root, dirs):
    """`("clean"|"staged"|"unreadable", why)` of the staged index of the entry's checkout `root` and of every checkout in `dirs` that exists (the ones a staged-changes refusal named: the live checkout and any submodule). A git that cannot answer is "unreadable", so a failed read neither queues a lease nor keeps a drainer waiting."""
    seen = []
    for d in [str(root), *dirs]:
        if d not in seen and (d == str(root) or pathlib.Path(d).is_dir()):
            seen.append(d)
    for d in seen:
        try:
            done = git_bounded.run(
                ["git", "-C", d, "diff", "--cached", "--quiet"],
                capture_output=True,
                text=True,
                errors="replace",
                timeout=60,
            )
        except (OSError, subprocess.SubprocessError) as exc:
            return "unreadable", "git diff --cached in %s failed: %s" % (d, exc)
        if done.returncode == 1:
            return "staged", "staged changes in %s" % d
        if done.returncode != 0:
            return "unreadable", "git diff --cached in %s exited %d: %s" % (
                d,
                done.returncode,
                done.stderr.strip(),
            )
    return "clean", ""


def _stage_streaks(common):
    """`{lease id: n}`: how many of the lease's most recent enqueues in a row were requeues for a checkout state that cleared (`STAGE_REQUEUED`, `BUSY_REQUEUED`)."""
    streak: dict[str, int] = {}
    last: dict[str, float] = {}
    for ev in _events(common):
        if ev.get("event") == "enqueue":
            requeued = str(ev.get("requeued") or "")
            staged = STAGE_REQUEUED in requeued or BUSY_REQUEUED in requeued
            at = _epoch(ev.get("enqueued_at"))
            for lease_id in ev.get("ids") or ():
                # A stage that came back after STAGE_LOOP_WINDOW_S is a new episode of someone else's staging, not the same batch refusing in a loop: the lease earns its retries again (worklist a43284ad, 2026-12-12).
                if at is not None and at - last.get(lease_id, at) > STAGE_LOOP_WINDOW_S:
                    streak[lease_id] = 0
                if at is not None:
                    last[lease_id] = at
                streak[lease_id] = streak.get(lease_id, 0) + 1 if staged else 0
    return streak


def _epoch(stamp):
    """Seconds since the epoch of a `_now()` stamp, None for anything else."""
    try:
        return (
            datetime.datetime.strptime(str(stamp), "%Y-%m-%dT%H:%M:%SZ")
            .replace(tzinfo=datetime.UTC)
            .timestamp()
        )
    except ValueError:
        return None


def staged_deferred(common):
    """`{lease id: deferral}` of the deferred-listed leases a batch refused before any pick for staged changes (`STAGED_RE`), each with its `dirs`, the checkouts the refusal named."""
    out = {}
    for lease_id, d in deferred_leases(common).items():
        dirs = staged_dirs(d["why"]) if d.get("prepick") else None
        if dirs is not None:
            out[lease_id] = dict(d, dirs=dirs)
    return out


def _stage_waiting(common):
    """True when a lease deferred for staged changes, still under `STAGE_REQUEUE_CAP`, waits on a stage git reads as present: the drainer stays up for it (`drain`). Called holding the queue lock."""
    entries = fold(common)
    streak = _stage_streaks(common)
    for lease_id, d in staged_deferred(common).items():
        source = entries.get(d["n"])
        if source is None or streak.get(lease_id, 0) >= STAGE_REQUEUE_CAP:
            continue
        if stage_state(source["root"], d["dirs"])[0] == "staged":
            return True
    return False


# THE DEPENDENCY REQUEUE (PLAN-land-queue-speed.md LS5, operator ruling ASKED:2026-12-19T06:07Z). A lease deferred because a lease it names in `Depends-On-Lease` had not landed stayed deferred after that lease landed: nothing queued it again, and only a hand `land --queue` moved it. `_requeue_released` now queues it once every lease it depends on has landed (a `landed` event, or a lease record gc removed), once per such release.
DEPENDS_ON_RE = re.compile(r"it depends on lease (\S+) \(`Depends-On-Lease`\)")
DEP_LANDED_PREFIX = "dep-landed:"


def _lease_dependencies(common, lease_id):
    """The leases `lease_id`'s commits name in `Depends-On-Lease`, read as the batch reads them (`lease_group_inputs`); an empty set when they cannot be read, which the drainer log names (the caller then falls back to the deferral text)."""
    try:
        _paths, links = lease_group_inputs(common, [lease_id])
    except (RuntimeError, OSError, subprocess.SubprocessError) as exc:
        _drainer_log(
            common,
            "dependency requeue of %s reads its trailers from the deferral text: %s: %s"
            % (lease_id, type(exc).__name__, str(exc)[:160]),
        )
        return set()
    link = links.get(lease_id)
    return set(getattr(link, "depends", ()) or ())


def _dependency_landed(common, lease_id, landed, seen=()):
    """True when `lease_id` landed: a `landed` event names it, or the queue has seen it (`seen`: the ids its events name) and its lease record is gone, since gc collects a lease only once nothing of it is unlanded. An id the queue never saw (a mistyped trailer) releases nothing."""
    if lease_id in landed:
        return True
    return (
        lease_id in seen
        and not (pathlib.Path(common) / RECORD_DIR / ("%s.json" % lease_id)).exists()
    )


def _requeue_released(common, n=None, batch_started_clean=False):
    """Queue again every deferred-listed lease the red limit held once the marker holds none of the areas it names open, and every lease the checkout's uncommitted work deferred (`DIRT_RE`, a generator input another session was editing) once `git status` of the entry's checkout names none of its paths, and every lease an earlier batch (not batch `n`) deferred only for a refusal before any pick that names no cause of the lease (`PREPICK_RE`) once batch `n` got past that stage (`batch_started_clean`: none of its own deferrals is such a refusal) and the entry's checkout holds no staged change now (`_index_clean`; a failed read is written to the drainer log and queues nothing), and on the same terms every lease an earlier batch left unpicked with no cause of its own (`BATCH_STOP_RE`: the batch exited with no `refused:` or `stop:` line, or stopped batch-wide on after-picks or its generate; item #5fdb441a), one new entry per session, checkout and env names of the entry it was deferred from; called holding the queue lock. Returns the new entry numbers. A red-limit hold is released only when no area its reason names (`hold_areas`: the first and every `it also touches` one) is open (worklist #a43284ad: the line named only the first area, so a lease was queued again while its second area still held it). A lease whose last enqueue was itself such a requeue is left listed when the hold it is deferred on now is one that requeue already released it from (`requeue_labels`: the same area, uncommitted work again, a pre-pick refusal or a batch-wide stop again after a requeue for either, so each lease earns one such retry until a hand enqueue), so a batch that holds it again on an area the marker does not hold open (the marker moved by hand, a stale log line) costs one retry, never an endless loop; a hold on an area releases it again until `MAX_AREA_RELEASES` requeues since its last hand or candidate enqueue released it from that area (`area_releases`; worklist #e56c7d4e: entry 990 released six leases from family:ci-fixture, batch 987 read a marker that held the area open again and deferred them on it, the area then closed for good, and a one-retry guard left them listed for good); a hold on a different area that has closed since releases it again (worklist #dbdd4bb: leases 808, 951, 968 and agent-a4e219b0318b659a1 were requeued when family:ci-guard closed, deferred on family:ci-swallowed, and stayed listed after that area closed too, because any requeued last enqueue used to block every later release). A lease deferred for STAGED CHANGES (`STAGED_RE`, worklist a43284ad) waits for no later batch and is not held by that one-retry rule: it is queued again (`STAGE_CLEAN`) as soon as `stage_state` reads every index its refusal named, and the entry's own, as clean, after a batch or with the queue idle, up to `STAGE_REQUEUE_CAP` times in a row, and so is one refused for a pick in progress or a held land lock (`BUSY_RE`, `busy_state`, `BUSY_CLEAN`); an index git cannot read is written to the drainer log and queues nothing. The new entry reads no `Land-Repair:` trailer (a git failure here would stop the drainer mid-queue), so a released lease that also repairs another area keeps FIFO order; its batch still reads the trailer. A lease deferred because a lease its `Depends-On-Lease` names had not landed is queued again once every such lease has landed (`_dependency_landed`), labelled `dep-landed:<ids>` so each release queues it once (PLAN-land-queue-speed.md LS5)."""
    opened = open_areas(common)
    entries = fold(common)
    released_last = {}
    events = _events(common)
    for ev in events:
        if ev.get("event") == "enqueue":
            for lease_id in ev.get("ids") or ():
                released_last[lease_id] = requeue_labels(ev, lease_id)
    released_count = area_releases(events)
    landed = {str(ev.get("id")) for ev in events if ev.get("event") == "landed"}
    seen = {str(ev.get("id")) for ev in events if ev.get("id")} | {
        str(i) for ev in events for i in (ev.get("ids") or ())
    }
    groups: dict[Any, Any] = {}
    clean_roots: dict[Any, Any] = {}
    stages: dict[Any, Any] = {}
    streak = _stage_streaks(common)
    for lease_id, d in deferred_leases(common).items():
        hold = AREA_HOLD_RE.match(d["why"])
        dirt = DIRT_RE.match(d["why"])
        source = entries.get(d["n"])
        if source is None:
            continue
        spent = released_last.get(lease_id, frozenset())
        dirs = staged_dirs(d["why"]) if d.get("prepick") else None
        read_state, clean_label = stage_state, STAGE_CLEAN
        if dirs is None and d.get("prepick"):
            dirs = busy_dirs(d["why"])
            read_state, clean_label = busy_state, BUSY_CLEAN
        batch_level = None
        if dirs is None and d.get("prepick"):
            batch_level = PREPICK_CLEAN
        elif dirs is None and BATCH_STOP_RE.match(d["why"]):
            batch_level = BATCH_STOP_CLEAN
        if dirs is not None:
            if streak.get(lease_id, 0) >= STAGE_REQUEUE_CAP:
                continue
            stage_key = (clean_label, source["root"], tuple(dirs))
            if stage_key not in stages:
                stages[stage_key] = read_state(source["root"], dirs)
            state, why = stages[stage_key]
            if state != "clean":
                if n is not None:  # after a batch; the idle polls of a lingering drainer stay quiet
                    _drainer_log(common, "pre-pick requeue of %s waits: %s" % (lease_id, why))
                continue
            label = clean_label
        elif batch_level is not None:
            if not batch_started_clean or d["n"] == n or spent & {PREPICK_CLEAN, BATCH_STOP_CLEAN}:
                continue
            ok, why = clean_roots.setdefault(source["root"], _index_clean(source["root"]))
            if not ok:
                _drainer_log(
                    common,
                    "%s requeue of %s waits: %s"
                    % ("pre-pick" if batch_level == PREPICK_CLEAN else "batch-stop", lease_id, why),
                )
                continue
            label = batch_level
        elif (
            hold is not None
            and not set(hold_areas(d["why"])) & opened
            and released_count.get(lease_id, {}).get(hold.group(1), 0) < MAX_AREA_RELEASES
        ):
            label = hold.group(1)
        elif (
            dirt is not None
            and DIRT_CLEAN not in spent
            and _paths_clean(source["root"], dirt_paths(d["why"]))
        ):
            label = DIRT_CLEAN
        elif str(d["why"]).startswith(FLOOR_UNJUDGED):
            if UNJUDGED_CLEAN in spent:
                continue
            label = UNJUDGED_CLEAN
        elif DEPENDS_ON_RE.search(d["why"]):
            deps = _lease_dependencies(common, lease_id) or set(DEPENDS_ON_RE.findall(d["why"]))
            if not deps or not all(_dependency_landed(common, dep, landed, seen) for dep in deps):
                continue
            label = DEP_LANDED_PREFIX + ",".join(sorted(deps))
            if label in spent:
                continue
        else:
            continue
        key = (source["me"], source["root"], tuple(source.get("env") or ()))
        groups.setdefault(key, []).append((lease_id, label))
    made = []
    for (me, root, env), released in groups.items():
        ids = [lease_id for lease_id, _area in released]
        areas = sorted(
            {
                a
                for _i, a in released
                if a
                not in (
                    DIRT_CLEAN,
                    PREPICK_CLEAN,
                    BATCH_STOP_CLEAN,
                    STAGE_CLEAN,
                    BUSY_CLEAN,
                    UNJUDGED_CLEAN,
                )
                and not a.startswith(DEP_LANDED_PREFIX)
            }
        )
        deps_landed = sorted(
            a[len(DEP_LANDED_PREFIX) :] for _i, a in released if a.startswith(DEP_LANDED_PREFIX)
        )
        clean = any(a == DIRT_CLEAN for _i, a in released)
        prepick = [i for i, a in released if a in (PREPICK_CLEAN, STAGE_CLEAN, BUSY_CLEAN)]
        cleared = [
            said
            for kind, said in ((STAGE_CLEAN, STAGE_REQUEUED), (BUSY_CLEAN, BUSY_REQUEUED))
            if any(a == kind for _i, a in released)
        ]
        stopped = [i for i, a in released if a == BATCH_STOP_CLEAN]
        unjudged = [i for i, a in released if a == UNJUDGED_CLEAN]
        n_new = max(fold(common), default=0) + 1
        event = {
            "event": "enqueue",
            "n": n_new,
            "ids": ids,
            "me": me,
            "then": None,
            "env": list(env),
            "root": root,
            "enqueued_at": _now(),
            "released": dict(released),
            "requeued": "; ".join(
                ([("the open area(s) %s closed" % ", ".join(areas))] if areas else [])
                + (["the checkout's uncommitted paths are clean"] if clean else [])
                + (
                    ["the lease(s) it depends on landed (%s)" % "; ".join(deps_landed)]
                    if deps_landed
                    else []
                )
                + (
                    [
                        "the main checkout is clean again after a refusal before any pick%s"
                        % (" (%s)" % ", ".join(cleared) if cleared else "")
                    ]
                    if prepick
                    else []
                )
                + (
                    ["a later batch reached its picks after a batch-wide stop left them unpicked"]
                    if stopped
                    else []
                )
                + (
                    ["its floor ran out of time and judged nothing, so it is tried once more"]
                    if unjudged
                    else []
                )
            ),
        }
        if prepick:
            _drainer_log(
                common,
                "pre-pick requeue: entry %d queues %s again (deferred only for a refusal before any pick; the checkout holds no staged change)"
                % (n_new, " ".join(prepick)),
            )
        if unjudged:
            _drainer_log(
                common,
                "unjudged requeue: entry %d queues %s again (the floor ran out of time and judged nothing; one retry each)"
                % (n_new, " ".join(unjudged)),
            )
        if stopped:
            _drainer_log(
                common,
                "batch-stop requeue: entry %d queues %s again (an earlier batch exited before picking them with no cause of their own; batch %s reached its picks and the checkout holds no staged change)"
                % (n_new, " ".join(stopped), n),
            )
        _append(common, event)
        made.append(n_new)
    return made


def conflict_paths(why):
    """The conflicted paths of a `deferred:` reason a pick conflict wrote (`worktree_land_run._deferred_line`: `<paths>; its picks are taken back and the next lease goes on...`), or None for any other deferral (an open area, a held dependency, uncommitted work, a rollback with no conflicted path)."""
    hit = PICK_CONFLICT_RE.match(why or "")
    return hit.group(1).split() if hit else None


def default_refresh(entry, lease_id, path):
    """`./run.sh worktree refresh <id>` in the entry's checkout, output appended to `path`; returns `(rc, output)`. The plain form: a conflict puts every tree back and names the paths, and nothing is resolved here. The run is bounded by `REFRESH_TIMEOUT` seconds (`proc.run`, which kills the refresh's whole session), since the drainer holds its lock meanwhile and a hung refresh would hold every later entry (review ad120b49.2); a refresh that times out ends with the `proc` line naming the deadline, and its lease stays deferred."""
    env, _missing = entry_env(entry)
    done = proc.run(
        ["./run.sh", "worktree", "refresh", lease_id],
        cwd=entry["root"],
        env=env,
        timeout=REFRESH_TIMEOUT,
    )
    output = (done.stdout or "") + (done.stderr or "")
    if done.timed_out:
        output += "%s\n" % done.describe()
    with open(path, "a", encoding="utf-8") as out:
        out.write(
            "$ ./run.sh worktree refresh %s\n%sexit %d\n" % (lease_id, output, done.returncode)
        )
    return done.returncode, output


def _hand_tail(lease_id):
    return (
        "a writer runs `./run.sh worktree refresh %s --resolve`, settles the paths in the lease tree, runs it again, and queues the lease"
        % lease_id
    )


def _hand_line(lease_id, paths_in_conflict):
    """The `needs-hand-resolution: <id> <paths>` line the retry log and the drainer log carry."""
    return "needs-hand-resolution: %s %s; %s" % (
        lease_id,
        " ".join(paths_in_conflict),
        _hand_tail(lease_id),
    )


def _retry_conflicts(common, n, entry, deferred, run_refresh):
    """THE AUTOMATIC RESOLVE-AND-RETRY (operator ruling #8c525042 item 1). Each lease of the batch `n` deferred on a pick conflict (`conflict_paths`) is refreshed onto the live tip with `run_refresh(entry, id, log)` (`default_refresh`), outside the queue lock.
    A rebase that finishes is queued again as one new entry of the batch's session, checkout and env names, marked `retry`, which `_start_order` starts after the live repairs and ahead of every other pending entry.
    A rebase that conflicts is recorded deferred with a `needs-hand-resolution:` reason naming its paths and the `refresh <id> --resolve` command, and the drainer never resolves it itself. A refresh refused for another reason (a dirty lease, the land lock) leaves the deferral as it was and its line says why.
    A lease whose last enqueue was itself such a retry is not refreshed again: it stays listed with the reason of its second conflict. Returns the new entry number or None; the hand-off writes `<n>.retry.log`."""
    conflicts = {i: p for i, p in ((i, conflict_paths(w)) for i, w in deferred.items()) if p}
    if not conflicts:
        return None
    retried = {}
    for ev in _events(common):
        if ev.get("event") == "enqueue":
            for lease_id in ev.get("ids") or ():
                retried[lease_id] = str(ev.get("retry") or "").startswith("conflict:")
    path = _log_dir(common) / ("%d.retry.log" % n)
    clean, hand = [], {}
    for lease_id, paths_in_conflict in conflicts.items():
        if retried.get(lease_id):
            line = (
                "conflict-retry: lease %s conflicted again after its automatic retry, so it is not retried again; %s"
                % (lease_id, _hand_line(lease_id, paths_in_conflict))
            )
            with open(path, "a", encoding="utf-8") as out:
                out.write(line + "\n")
            _drainer_log(common, line)
            continue
        try:
            rc, output = run_refresh(entry, lease_id, path)
        except (OSError, subprocess.SubprocessError) as exc:
            rc, output = 255, "the refresh could not run: %s" % exc
        if rc == 0:
            clean.append(lease_id)
            line = "conflict-retry: lease %s rebased onto the live tip; queued again" % lease_id
        else:
            hit = REFRESH_CONFLICT_RE.search(output)
            if hit:
                hand[lease_id] = [p.strip() for p in hit.group(1).split(",") if p.strip()]
                line = _hand_line(lease_id, hand[lease_id])
            else:
                first = STOP_LINE_RE.search(output)
                line = (
                    "conflict-retry: the refresh of lease %s exited %d (%s); it stays deferred with its pick conflict"
                    % (
                        lease_id,
                        rc,
                        first.group("line")
                        if first
                        else (output.strip().splitlines() or ["no output"])[-1],
                    )
                )
        with open(path, "a", encoding="utf-8") as out:
            out.write(line + "\n")
        _drainer_log(common, line)
    made = None
    with _flock(pathlib.Path(common) / QUEUE_LOCK):
        for lease_id, paths_in_conflict in hand.items():
            _append(
                common,
                {
                    "event": "deferred",
                    "n": n,
                    "id": lease_id,
                    "why": "needs-hand-resolution: %s; %s"
                    % (" ".join(paths_in_conflict), _hand_tail(lease_id)),
                    "at": _now(),
                },
            )
        held = queued_ids(common)
        ids = [i for i in clean if i not in held]
        if ids:
            made = max(fold(common), default=0) + 1
            _append(
                common,
                {
                    "event": "enqueue",
                    "n": made,
                    "ids": ids,
                    "me": entry["me"],
                    "then": None,
                    "env": list(entry.get("env") or ()),
                    "root": entry["root"],
                    "enqueued_at": _now(),
                    "retry": "conflict: rebased onto the live tip after entry %d deferred it" % n,
                },
            )
    return made


# ---------------------------------------------------------------- a held lease tried as the repair of its area (worklist #3908f2ee)


def lease_paths(common, lease_id):
    """The paths the lease's commits change (`git diff --name-only --no-renames <base> HEAD` in its tree, per repo of its record), a submodule's carrying its directory; None when the lease has no record or the record names no tree or base. A record or git that cannot be read raises RuntimeError."""
    found = lease_tree_bases(common, lease_id)
    if found is None:
        return None
    tree, bases = found
    out = []
    for repo, base in sorted(bases.items()):
        prefix = "" if repo == "." else "%s/" % repo
        names = _git_names(tree / repo, "diff", "--name-only", "--no-renames", base, "HEAD")
        out += ["%s%s" % (prefix, p) for p in sorted(names)]
    return out


def queued_repairs(common):
    """The areas (and `all`) a repair entry (its `repairs`: a `Land-Repair:` trailer or `--repair`) is queued or running for: an entry whose batch has not run or still runs."""
    return {
        area
        for entry in fold(common).values()
        if entry["state"] != "done" and "batch_rc" not in entry
        for area in entry.get("repairs") or ()
    }


def failed_candidates(common):
    """`{(lease id, area)}` of the candidate tries that are spent since that lease was last queued by any enqueue other than a candidate one, so a lease is not tried for that area again until it is queued again. A try is spent when it failed (`candidate` event with `ok` false), or when it read green and a later batch deferred the lease again on the red limit of the same area (a `deferred` event whose reason `AREA_HOLD_RE` reads as that area)."""
    tried: set[Any] = set()
    green: set[Any] = set()
    for ev in _events(common):
        kind = ev.get("event")
        if kind == "enqueue" and not ev.get("candidate"):
            ids = set(ev.get("ids") or ())
            tried = {pair for pair in tried if pair[0] not in ids}
            green = {pair for pair in green if pair[0] not in ids}
        elif kind == "candidate":
            pair = (ev.get("id"), ev.get("area"))
            if ev.get("ok"):
                green.add(pair)
            else:
                tried.add(pair)
        elif kind == "deferred":
            hit = AREA_HOLD_RE.match(ev.get("why") or "")
            pair = (ev.get("id"), hit.group(1) if hit else None)
            if pair in green:
                green.discard(pair)
                tried.add(pair)
    return tried


def default_candidate_gates(tree, gates):
    """One `--only <gates> --json --report-file` run in the lease tree `tree`, read as a batch reads its own (`worktree_land_run.Gates.run_only`); returns its `GateRun`."""
    return worktree_land_run.Gates(tree, worktree_land_run.GATES, lambda _line: None).run_only(
        list(gates)
    )


def _marker_open_delta(common):
    path = pathlib.Path(common) / worktree_land_run.GREEN_MARKER
    try:
        text = path.read_text(encoding="utf-8")
    except FileNotFoundError:
        text = ""
    return land_delta.parse_marker(text).open_delta


def _last_line(output):
    return (output or "").strip().splitlines()[-1:] or ["no output"]


def _try_candidate(common, entry, lease_id, gates, path, run_refresh, run_gates):
    """`(green, detail)` of one candidate try: the lease is refreshed onto the live tip (`run_refresh`), then `run_gates(tree, gates)` runs the area's gates in its tree; green only when the run finished and every gate reads ok (`land_delta.candidate_verdict`). `detail` names what kept it red."""
    try:
        rc, output = run_refresh(entry, lease_id, path)
    except (OSError, subprocess.SubprocessError) as exc:
        rc, output = 255, "the refresh could not run: %s" % exc
    if rc != 0:
        return False, "its refresh onto the live tip exited %d (%s)" % (rc, _last_line(output)[0])
    try:
        found = lease_tree_bases(common, lease_id)
    except RuntimeError as exc:
        return False, str(exc)
    if found is None or not found[0].is_dir():
        return False, "its lease record names no tree to run the gates in"
    try:
        run = run_gates(found[0], gates)
    except (OSError, subprocess.SubprocessError) as exc:
        return False, "the run of %s could not start: %s" % (", ".join(gates), exc)
    if not run.finished:
        return False, "the run of %s %s" % (", ".join(gates), run.why or "did not finish")
    green, left = land_delta.candidate_verdict(gates, run.verdicts)
    if green:
        return True, "gate(s) %s read ok over its pick on the tip" % ", ".join(gates)
    keys = [k for g in gates for k in (run.findings or {}).get(g, ())]
    return False, "still red over its pick on the tip: %s%s" % (
        ", ".join(left),
        " (findings: %s)" % ", ".join(keys) if keys else "",
    )


def _gate_input_predicates(root, gates_of):
    """`{area: predicate}`: the predicate is true for a path that one of the area's open gates declares as an input, a glob of its lock row's `paths` or `leaves` (the gate's own script is a leaf), read from the checkout's `scripts/ci-runner/gates.lock.json`. A lock that cannot be read, or a gate without a row, gives no predicate, so the area is tried by its brief alone."""
    try:
        rows = json.loads(
            (pathlib.Path(root) / "scripts/ci-runner/gates.lock.json").read_text(encoding="utf-8")
        )
    except (OSError, ValueError):
        return {}
    if not isinstance(rows, list):
        return {}
    declared = {
        row["id"]: tuple(row.get("paths") or ()) + tuple(row.get("leaves") or ())
        for row in rows
        if isinstance(row, dict) and isinstance(row.get("id"), str)
    }
    out = {}
    for area, gates in gates_of.items():
        globs = tuple(g for gate in gates for g in declared.get(gate, ()))
        if globs:
            out[area] = lambda path, globs=globs: any(gate_model.match_glob(g, path) for g in globs)
    return out


def _try_repair_candidates(common, n, entry, deferred, run_refresh, run_gates):
    """TRY THE HELD LEASE THAT NAMES THE AREA'S FILE AS ITS REPAIR (worklist #3908f2ee). Among the leases batch `n` deferred on the red limit (`AREA_HOLD_RE`, the first area of the line), `land_delta.repair_candidates` picks at most one per area still open whose brief (`<git-common-dir>/rediacc-land-briefs/<area>.md`) names a path the lease changes (`files:` or a finding key), else one that changes an input of the area's open gates (`_gate_input_predicates`); none for an area a repair entry is queued or running for (`queued_repairs`, `all` included), nor for a lease whose earlier try for that area failed or read green and was deferred again on that area (`failed_candidates`).
    Each candidate is refreshed onto the live tip and the area's open gates run in its tree (`_try_candidate`), outside the queue lock. Green: the lease is queued as one new entry carrying `repair` and `repairs` of the area, so `_start_order` starts it first and its batch reads it like a `Land-Repair:` trailer, re-reads the open gates and closes the area.
    Red: a `deferred` event keeps it listed with its hold reason and the gates still red. Every try writes a `candidate` event and a line of `<n>.candidate.log` and the drainer log. Returns the new entry numbers."""
    holds = {}
    for lease_id, why in deferred.items():
        hit = AREA_HOLD_RE.match(why or "")
        if hit:
            holds[lease_id] = hit.group(1)
    if not holds:
        return []
    gates_of: dict[Any, list[Any]] = {}
    for gate, area in _marker_open_delta(common).items():
        if gate not in land_delta.RECORD_STATE_GATES:
            gates_of.setdefault(area, []).append(gate)
    with _flock(pathlib.Path(common) / QUEUE_LOCK):
        in_flight = queued_repairs(common)
        tried = failed_candidates(common)
        queued = queued_ids(common)
    holds = {i: a for i, a in holds.items() if a in gates_of and i not in queued}
    folder = pathlib.Path(common) / worktree_land_run.BRIEFS_DIR
    targets_of, paths_of = {}, {}
    for area in sorted(set(holds.values()) - set(in_flight)):
        brief = folder / ("%s.md" % worktree_land_run._slug(area))
        try:
            targets_of[area] = land_delta.brief_targets(brief.read_text(encoding="utf-8"))
        except FileNotFoundError:
            continue
        except OSError as exc:
            _drainer_log(common, "repair-candidate: the brief %s cannot be read: %s" % (brief, exc))
    for lease_id, area in holds.items():
        if area not in targets_of:
            continue
        try:
            found = lease_paths(common, lease_id)
        except RuntimeError as exc:
            _drainer_log(
                common,
                "repair-candidate: the paths of lease %s cannot be read: %s" % (lease_id, exc),
            )
            continue
        if found:
            paths_of[lease_id] = found
    chosen = land_delta.repair_candidates(
        holds,
        paths_of,
        targets_of,
        in_flight,
        tried,
        worktree_land_run.key_names_path,
        _gate_input_predicates(entry["root"], gates_of),
    )
    path = _log_dir(common) / ("%d.candidate.log" % n)
    made = []
    for area, (lease_id, hit) in sorted(chosen.items()):
        gates = sorted(gates_of[area])
        green, detail = _try_candidate(common, entry, lease_id, gates, path, run_refresh, run_gates)
        line = (
            "repair-candidate: lease %s changes %s, which the brief or the gates of the open area %s name; %s; %s"
            % (
                lease_id,
                ", ".join(hit),
                area,
                detail,
                "queued as that area's repair" if green else "it stays deferred",
            )
        )
        with open(path, "a", encoding="utf-8") as out:
            out.write(line + "\n")
        _drainer_log(common, line)
        with _flock(pathlib.Path(common) / QUEUE_LOCK):
            _append(
                common,
                {
                    "event": "candidate",
                    "n": n,
                    "id": lease_id,
                    "area": area,
                    "ok": green,
                    "why": detail,
                    "at": _now(),
                },
            )
            if not green:
                _append(
                    common,
                    {
                        "event": "deferred",
                        "n": n,
                        "id": lease_id,
                        "why": "%s; tried as the repair of %s: %s"
                        % (deferred[lease_id], area, detail),
                        "at": _now(),
                    },
                )
                continue
            if lease_id in queued_ids(common) or area not in open_areas(common):
                continue
            n_new = max(fold(common), default=0) + 1
            _append(
                common,
                {
                    "event": "enqueue",
                    "n": n_new,
                    "ids": [lease_id],
                    "me": entry["me"],
                    "then": None,
                    "env": list(entry.get("env") or ()),
                    "root": entry["root"],
                    "enqueued_at": _now(),
                    "repair": area,
                    "repairs": [area],
                    "candidate": "entry %d held it on %s; %s" % (n, area, detail),
                },
            )
            made.append(n_new)
    return made


# ---------------------------------------------------------------- an open area that holds leases is read again on the tip (worklist #dbdd4bb)


def _head(root):
    """The commit HEAD names in the checkout `root`, or "" when git cannot read it."""
    try:
        done = git_bounded.run(
            ["git", "-C", str(root), "rev-parse", "--verify", "-q", "HEAD"],
            capture_output=True,
            text=True,
            errors="replace",
            timeout=60,
        )
    except (OSError, subprocess.SubprocessError):
        return ""
    return done.stdout.strip() if done.returncode == 0 else ""


def last_rechecks(common):
    """`{area: head}` of the newest `recheck` event per area: the tip its open gates were last read at."""
    out = {}
    for ev in _events(common):
        if ev.get("event") == "recheck" and isinstance(ev.get("area"), str):
            out[ev["area"]] = ev.get("head") or ""
    return out


# How long a re-check's close queues for the land lock before it is refused (worklist #a3e47bf8): refused at once, a close read while another land held the lock was dropped and its area held the next batch's leases. A land's own queue time.
CLOSE_WAIT = land_wait.LAND_WAIT


def _close_rows(common, root, head, closing):
    """Drop the `{gate: area}` rows of `closing` from the green marker under the land lock, while HEAD of `root` is still `head` and the marker still maps each gate to its area; returns `(closed rows, "")` or `({}, why)`. A lock another land holds is queued for up to `CLOSE_WAIT` seconds, as a land queues, rather than refused at once."""
    path, why = worktree_land_run.take_land_lock(
        root, "land-queue-recheck", CLOSE_WAIT, lambda line: _drainer_log(common, line)
    )
    if path is None:
        return {}, why
    try:
        if _head(root) != head:
            return {}, "HEAD of %s moved off %s while the gates ran" % (root, head[:12])
        marker_file = pathlib.Path(common) / worktree_land_run.GREEN_MARKER
        try:
            text = marker_file.read_text(encoding="utf-8")
        except FileNotFoundError:
            text = ""
        marker = land_delta.parse_marker(text)
        gone = {g: a for g, a in closing.items() if marker.open_delta.get(g) == a}
        if not gone:
            return {}, ""
        after = marker._replace(
            open_delta={g: a for g, a in marker.open_delta.items() if g not in gone}
        )
        scratch = marker_file.with_name("%s.%d.tmp" % (marker_file.name, os.getpid()))
        try:
            scratch.write_text(land_delta.render_marker(after), encoding="utf-8")
            os.replace(scratch, marker_file)
        except OSError as exc:
            scratch.unlink(missing_ok=True)
            return {}, "the green marker %s could not be written (%s)" % (marker_file, exc)
        return gone, ""
    finally:
        path.unlink(missing_ok=True)


def _recheck_held_areas(common, entry, run_gates, areas=None):
    """READ AN OPEN AREA AGAIN ON THE TIP (worklist #dbdd4bb). A batch closes an area only when it reaches its gate run, and a batch whose every lease the red limit holds lands nothing and checks nothing, so an area whose gate turned green on the tip without a repair lease (a hand commit, a lease that landed without the trailer) held its leases until someone queued a repair by hand.
    After each batch, every open area that holds a deferred-listed lease (`AREA_HOLD_RE`) and has no repair entry queued or running (`queued_repairs`, `all` included) has its open gates (no `RECORD_STATE_GATES` gate) run in the entry's checkout at its HEAD, in one run, and not at all while the checkout holds a staged change (`_index_clean`, the land run's own refusal; an unstaged edit is tolerated as it is there).
    An area is read again at the same HEAD until a read judged it: a read is one `recheck` event (`last_rechecks`), and a run that did not finish, a gate that errored or a refused marker write writes none. A gate that reads `ok` leaves the marker (`_close_rows`, under the land lock, only while HEAD has not moved); a gate that reads anything else keeps its area open and its leases deferred.
    `areas` (the `land --queue --recheck <area>|all` verb, worklist a43284ad: an area whose gates are green at the tip and that holds no lease, with no commit to carry `Land-Repair:`, stayed open for good) names the areas to read whatever holds them (`all`: every open one) and reads them again even at a HEAD already read.
    Every read is a `recheck` event and a drainer log line naming each gate's verdict and the tip. Returns the areas whose every open gate closed."""
    root = entry["root"]
    open_delta = _marker_open_delta(common)
    if not open_delta:
        return []
    with _flock(pathlib.Path(common) / QUEUE_LOCK):
        in_flight = queued_repairs(common)
        held = {
            hit.group(1)
            for d in deferred_leases(common).values()
            for hit in [AREA_HOLD_RE.match(d["why"] or "")]
            if hit
        }
        seen = last_rechecks(common)
    if worktree_land_run.REPAIR_ALL in in_flight:
        return []
    gates_of: dict[Any, Any] = {}
    for gate, area in open_delta.items():
        wanted = (
            area in held
            if areas is None
            else (worktree_land_run.REPAIR_ALL in areas or area in areas)
        )
        if wanted and area not in in_flight and gate not in land_delta.RECORD_STATE_GATES:
            gates_of.setdefault(area, []).append(gate)
    if not gates_of:
        return []
    head = _head(root)
    if not head:
        _drainer_log(
            common, "recheck: HEAD of %s cannot be read; no open area is read again" % root
        )
        return []
    clean, unclean = _index_clean(root)
    if not clean:
        _drainer_log(common, "recheck: no open area is read again (%s)" % unclean)
        return []
    if areas is None:
        gates_of = {a: gs for a, gs in gates_of.items() if seen.get(a) != head}
    if not gates_of:
        return []
    gates = sorted(g for gs in gates_of.values() for g in gs)
    try:
        run = run_gates(pathlib.Path(root), gates)
        verdicts = (run.verdicts or {}) if run.finished else {}
        why = "" if run.finished else (run.why or "did not finish")
    except (OSError, subprocess.SubprocessError) as exc:
        verdicts, why = {}, "could not start: %s" % exc
    closing = {
        g: area
        for area, gs in gates_of.items()
        for g in gs
        if verdicts.get(g) == land_delta.GREEN_STATUS
    }
    gone, refused = _close_rows(common, root, head, closing) if closing else ({}, "")
    closed = []
    for area, gs in sorted(gates_of.items()):
        ok = sorted(g for g in gs if g in gone)
        red = sorted("%s %s" % (g, verdicts.get(g) or "no verdict") for g in gs if g not in gone)
        if not red:
            closed.append(area)
        line = "recheck: the open area %s read again at %s: %s%s" % (
            area,
            head[:12],
            "closed, its leases are released" if not red else "still open (%s)" % ", ".join(red),
            "; the run %s" % why if why else "; %s" % refused if refused else "",
        )
        line += " [tip %s; %s]" % (
            head,
            ", ".join("%s=%s" % (g, verdicts.get(g) or "no verdict") for g in sorted(gs)),
        )
        _drainer_log(common, line)
        if refused or why:
            continue  # nothing was judged at this HEAD, so the next round reads it again
        with _flock(pathlib.Path(common) / QUEUE_LOCK):
            _append(
                common,
                {
                    "event": "recheck",
                    "area": area,
                    "head": head,
                    "ok": ok,
                    "red": red,
                    "closed": not red,
                    "at": _now(),
                },
            )
    return closed


# ---------------------------------------------------------------- the automatic full check run and push (operator ruling #9f7d2560)


def green_marker_state(common):
    """`(sha, why)`: the `sha` of the green marker and "" when it holds no open area, else "" and why it is no state for the full check run (no marker written, one with no `sha`, the open areas it holds)."""
    path = pathlib.Path(common) / worktree_land_run.GREEN_MARKER
    try:
        text = path.read_text(encoding="utf-8")
    except FileNotFoundError:
        return "", "no green marker is written"
    marker = land_delta.parse_marker(text)
    if not marker.sha:
        return "", "the green marker names no sha"
    if marker.open_delta:
        return "", "the green marker holds open area(s) %s" % ", ".join(
            sorted(set(marker.open_delta.values()))
        )
    return marker.sha, ""


def green_marker_sha(common):
    """The `sha` of the green marker when it holds no open area, else "": the state a batch leaves for the full check run. A marker with no `sha` (none written, unreadable, mis-shaped) is no green state."""
    return green_marker_state(common)[0]


def _rev_parse(root, spec):
    """The object `git rev-parse --verify -q <spec>` names in `root`; RuntimeError names a failed or empty read."""
    out = git_bounded.run(
        ["git", "-C", str(root), "rev-parse", "--verify", "-q", spec],
        capture_output=True,
        text=True,
        errors="replace",
    )
    if out.returncode != 0 or not out.stdout.strip():
        raise RuntimeError(
            "git rev-parse %s failed in %s: %s"
            % (spec, root, git_bounded.stderr_text(out) or "no such object")
        )
    return out.stdout.strip()


def origin_repo(root):
    """`owner/repo` of the `origin` remote of the checkout `root`; RuntimeError names a missing remote or one that is no GitHub URL."""
    out = git_bounded.run(
        ["git", "-C", str(root), "remote", "get-url", "origin"], capture_output=True, text=True
    )
    url = out.stdout.strip() if out.returncode == 0 else ""
    # The host is anchored: a scheme (with optional user info) or `user@` opens the URL, so a path that merely contains `github.com/` is no GitHub origin (review 40b3839c.2).
    found = re.search(
        r"^(?:(?:https?|ssh|git)://(?:[^/@\s]+@)?|[^/@:\s]+@)github\.com[/:]([^/\s]+)/([^/\s]+?)(?:\.git)?/?$",
        url,
    )
    if not found:
        raise RuntimeError(
            "cannot name the GitHub repository of origin in %s (%s)"
            % (root, "remote URL %r" % url if url else git_bounded.stderr_text(out) or "no origin")
        )
    return "%s/%s" % found.groups()


class CiQuickPush:
    """The external steps of the `ci-quick-push` then-step, one method each, so a test stubs them all: `run_ci` (`npm run ci:quick` in the entry's checkout, `job["root"]`), `head_commit`, `receipt_refusal` (the push guard's `read_receipt` and `receipt_refusal`, as `release.local_gates` reads them), `branch`, `draft_pr` (gh) and `push`."""

    def run_ci(self, job, path):
        env, _missing = entry_env(job)
        with open(path, "a", encoding="utf-8") as out:
            out.write("$ npm run ci:quick\n")
            out.flush()
            done = subprocess.Popen(
                ["npm", "run", "ci:quick"],
                cwd=job["root"],
                env=env,
                stdout=out,
                stderr=subprocess.STDOUT,
                stdin=subprocess.DEVNULL,
                start_new_session=True,
            )
            return done.wait()

    def wait_idle(self, common):
        """Block until no queue entry is pending or running (QS6), polling every PUSH_IDLE_POLL_S seconds."""
        while queue_busy(common):
            time.sleep(PUSH_IDLE_POLL_S)

    def head_commit(self, root):
        """`(sha, tree)` of the checkout's HEAD, the tree read from that sha, so a commit landing after this read changes neither."""
        sha = _rev_parse(root, "HEAD")
        return sha, _rev_parse(root, "%s^{tree}" % sha)

    def receipt_refusal(self, root, tree):
        paths.on_sys_path(paths.CI_DIR.parent / ".claude")
        guard = importlib.import_module("rediacc_hooks.guards.block_unverified_push")
        return guard.receipt_refusal(str(root), tree, guard.read_receipt(str(root), tree))

    def branch(self, root):
        out = git_bounded.run(
            ["git", "-C", str(root), "symbolic-ref", "-q", "--short", "HEAD"],
            capture_output=True,
            text=True,
            errors="replace",
        )
        return out.stdout.strip() if out.returncode == 0 else ""

    def draft_pr(self, root, branch):
        """`(True, "")` when exactly one open pull request heads `branch` and it is a draft, else `(False, why)`. The list is read with `gh_retry.gh` (a transient GitHub fault is retried) for the repository `origin` names in `root` (`origin_repo`), so the drainer's own directory does not matter."""
        try:
            repo = origin_repo(root)
        except RuntimeError as exc:
            return False, str(exc)
        done = gh_retry.gh(
            ["pr", "list", "--head", branch, "--state", "open", "--json", "number,isDraft"],
            repo=repo,
        )
        if done.returncode != 0:
            return False, "gh pr list exited %d: %s" % (done.returncode, done.stderr.strip())
        try:
            prs = json.loads(done.stdout_raw or "[]")
        except ValueError as exc:
            return False, "gh pr list printed no JSON (%s)" % exc
        return draft_verdict(prs, branch)

    def push(self, root, branch, sha, path):
        """`git push origin <sha>:refs/heads/<branch>`: the commit whose tree the receipt covers, never the branch's tip at push time (review c335c90b.3)."""
        spec = "%s:refs/heads/%s" % (sha, branch)
        with open(path, "a", encoding="utf-8") as out:
            out.write("$ git push origin %s\n" % spec)
            out.flush()
            done = git_bounded.run(
                ["git", "-C", str(root), "push", "origin", spec],
                timeout=git_bounded.GIT_HOOKED_TIMEOUT_S,
                stdout=out,
                stderr=subprocess.STDOUT,
                stdin=subprocess.DEVNULL,
            )
            if done.timed_out:
                out.write("%s\n" % git_bounded.stderr_text(done))
        return done.returncode


def draft_verdict(prs, branch):
    """`(True, "")` when `prs` (gh's `number,isDraft` list) is exactly one draft pull request, else `(False, why)`."""
    if not isinstance(prs, list) or not prs:
        return False, "no open pull request heads %s" % branch
    if len(prs) > 1:
        return False, "%d open pull requests head %s" % (len(prs), branch)
    pr = prs[0]
    if not isinstance(pr, dict) or pr.get("isDraft") is not True:
        return False, "the open pull request #%s heading %s is not a draft" % (
            pr.get("number") if isinstance(pr, dict) else "?",
            branch,
        )
    return True, ""


def _ci_push_job(common, job, steps):
    """One full check run and push for the green marker `job["marker"]`; every outcome is a line of `ci-quick-push.<n>.log` and of the drainer log, and only a whole green receipt for HEAD^{tree} on a branch an open draft PR heads is pushed. HEAD is read once, after the run: the receipt is checked for that commit's tree and that commit is what is pushed, so a commit landing on the branch meanwhile is never pushed unverified (review c335c90b.3)."""
    path = _log_dir(common) / ("%s.%d.log" % (CI_PUSH, job["n"]))
    root = job["root"]

    def say(text):
        with open(path, "a", encoding="utf-8") as out:
            out.write(text + "\n")
        _drainer_log(common, "%s (entry %d): %s" % (CI_PUSH, job["n"], text))

    say("green marker %s with nothing open: npm run ci:quick in %s" % (job["marker"][:12], root))
    owed = list(job.get("deferrals") or ())
    if owed:
        say("this run is the batch gate for %s" % deferral_summary(pending_deferrals(common)))

    def settle(gate_rc, refused=None):
        if not owed:
            return
        closed, why = close_deferrals(common, owed, gate_rc, refused)
        say(why or "the batch gate covered %s" % deferral_summary(closed))

    gate_rc = None
    try:
        rc = steps.run_ci(job, path)
        gate_rc = rc
        if rc != 0:
            settle(rc)
            say("ci:quick exited %d, so nothing is pushed" % rc)
            return
        sha, tree = steps.head_commit(root)
        refusal = steps.receipt_refusal(root, tree)
        if refusal:
            # An exit 0 without a receipt the push guard admits is no green gate either.
            settle(0, refusal)
            say(
                "no whole green receipt for HEAD^{tree} %s (%s), so nothing is pushed"
                % (tree[:12], refusal)
            )
            return
        settle(0)
        branch = steps.branch(root)
        if not branch or branch == MAIN_BRANCH:
            say("the checkout is on %s, so nothing is pushed" % (branch or "no branch"))
            return
        ok, why = steps.draft_pr(root, branch)
        if not ok:
            say("%s, so nothing is pushed" % why)
            return
        rc = steps.push(root, branch, sha, path)
        say("git push origin %s:refs/heads/%s rc=%d" % (sha[:12], branch, rc))
    except (OSError, subprocess.SubprocessError, RuntimeError, ImportError) as exc:
        if gate_rc is None:
            settle(None)
        say("the step could not run (%s: %s), so nothing is pushed" % (type(exc).__name__, exc))


def _ci_push_worker(common, steps):
    """Run the pending full check runs one at a time under the kind's lock; another worker holding it takes the pending slot itself, so this one leaves."""
    with _flock(pathlib.Path(common) / (THEN_LOCK % CI_PUSH), blocking=False) as held:
        if held is None:
            return
        while True:
            # QS6: a full check run waits for the queue to be idle; a fake `steps` without the method does not wait.
            wait_idle = getattr(steps, "wait_idle", None)
            if wait_idle is not None:
                wait_idle(common)
            with _flock(pathlib.Path(common) / QUEUE_LOCK):
                job = _read_pending(common, CI_PUSH)
                if job is None:
                    fcntl.flock(held, fcntl.LOCK_UN)
                    return
                _pending_path(common, CI_PUSH).unlink()
            # QS6: the hold is read again when the job is taken, since the run before it may have failed after this job was queued.
            hold = push_hold(common, _marker_known(common), time.time())
            if hold:
                _drainer_log(
                    common,
                    "%s (entry %s): not started: %s" % (CI_PUSH, job.get("n"), hold),
                )
                continue
            _ci_push_job(common, job, steps)


# The quiet push run (agent/plans/PLAN-land-queue-speed-2.md QS6, operator ruling ASKED:2026-12-19T17:56Z "Skip while known failures remain"): no full check run starts while a gate its previous run failed is still red in the green marker's `known` map, nor sooner than PUSH_RETRY_S after a failed run (a failure the batches never read, such as `check:ci-pytest`, is not in that map), and a started run waits for the queue to be idle (`CiQuickPush.wait_idle`). On 2026-12-19 runs 2543 and 2566 each ran 418 gates for about two hours at the batch gates' CPU weight, beside a batch every time, and failed the same 64 gates.
PUSH_RETRY_S = 6 * 3600
PUSH_IDLE_POLL_S = 60
_FAILED_SECTION_RE = re.compile(r"^FAILED:\n((?:  \S.*\n?)+)", re.MULTILINE)
# The exit line of a full check run; a run stopped by a signal exits negative (`ci:quick exited -15`), and reads as failed like any other non-zero exit.
_PUSH_EXIT_RE = re.compile(r"ci:quick exited (-?\d+)")


def previous_push(common):
    """`(entry n, failed gate ids, finished at epoch, rc)` of the last full check run, read from its log (`<CI_PUSH>.<n>.log`); None when no run is recorded, its log cannot be read, or it has not exited yet (rc None)."""
    try:
        doc = json.loads(
            (_log_dir(common) / ("%s.last.json" % CI_PUSH)).read_text(encoding="utf-8")
        )
        n = doc["n"]
        log_path = _log_dir(common) / ("%s.%s.log" % (CI_PUSH, n))
        text = log_path.read_text(encoding="utf-8", errors="replace")
        finished = log_path.stat().st_mtime
    except (OSError, ValueError, KeyError, TypeError):
        return None
    exits = _PUSH_EXIT_RE.findall(text)
    if not exits:
        return None
    sections = _FAILED_SECTION_RE.findall(text)
    failed = set()
    if sections:
        failed = {line.split()[0] for line in sections[-1].splitlines() if line.strip()}
    return n, failed, finished, int(exits[-1])


def push_hold(common, known, now):
    """Why no full check run starts now (QS6), or "": a gate the previous run failed is still red in `known` (the green marker's map), or that run failed less than PUSH_RETRY_S ago."""
    prev = previous_push(common)
    if prev is None:
        return ""
    n, failed, finished, rc = prev
    if rc == 0:
        return ""
    still = sorted(g for g in failed if known.get(g, "ok") != "ok")
    if still:
        return "%d gate(s) the last run (entry %s) failed still fail on the tip: %s" % (
            len(still),
            n,
            ", ".join(still[:8]) + (" and %d more" % (len(still) - 8) if len(still) > 8 else ""),
        )
    if now - finished < PUSH_RETRY_S:
        return (
            "the last run (entry %s) failed %d gate(s) %d min ago; the next starts %d h after it"
            % (
                n,
                len(failed),
                int((now - finished) // 60),
                PUSH_RETRY_S // 3600,
            )
        )
    return ""


def queue_busy(common):
    """True while an entry of the queue is pending or running, so a full check run would compete with a batch for the heavy cores."""
    return any(e.get("state") in ("pending", "running") for e in fold(common).values())


def _marker_known(common):
    """The green marker's `known` map (gate id to "ok" or a red word); empty when the marker cannot be read."""
    try:
        text = (pathlib.Path(common) / worktree_land_run.GREEN_MARKER).read_text(encoding="utf-8")
    except OSError:
        return {}
    return dict(land_delta.parse_marker(text).known or {})


def _dispatch_ci_push(common, n, entry, steps):
    """After batch `n`: when the green marker holds nothing open and its sha was not run before, write it to the `ci-quick-push` pending slot (a pending run of an older marker is superseded) and start a worker; returns the thread or None. Either way one drainer log line says whether the push step started and, when not, why (item #5fdb441a: 3,951 commits sat unpushed with no line naming what held the run); the line observes and the rule is unchanged."""
    marker, why = green_marker_state(common)
    if not marker:
        owed = {k: v for k, v in pending_deferrals(common).items() if v.get("landed")}
        _drainer_log(
            common,
            "push step after batch %d: not started: %s%s"
            % (n, why, "; %s stay uncovered" % deferral_summary(owed) if owed else ""),
        )
        return None
    hold = push_hold(common, _marker_known(common), time.time())
    if hold:
        _drainer_log(common, "push step after batch %d: not started: %s" % (n, hold))
        return None
    last_path = _log_dir(common) / ("%s.last.json" % CI_PUSH)
    with _flock(pathlib.Path(common) / QUEUE_LOCK):
        try:
            last_doc = json.loads(last_path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            last_doc = None
        last = last_doc.get("marker") if isinstance(last_doc, dict) else None
        if last == marker:
            _drainer_log(
                common,
                "push step after batch %d: not started: green marker %s was already run (entry %s)"
                % (n, marker[:12], last_doc.get("n")),
            )
            return None
        old = _read_pending(common, CI_PUSH)
        if old is not None:
            _drainer_log(
                common,
                "%s: the pending run for marker %s (entry %s) is superseded by marker %s (entry %d) before it started"
                % (CI_PUSH, str(old.get("marker"))[:12], old.get("n"), marker[:12], n),
            )
        job = {
            "n": n,
            "marker": marker,
            "root": entry["root"],
            "me": entry["me"],
            "env": list(entry.get("env") or ()),
            # The landed leases whose floors deferred test files: this run is the batch gate that covers them.
            "deferrals": sorted(k for k, v in pending_deferrals(common).items() if v.get("landed")),
        }
        _pending_path(common, CI_PUSH).write_text(json.dumps(job), encoding="utf-8")
        last_path.write_text(json.dumps({"marker": marker, "n": n}), encoding="utf-8")
    _drainer_log(common, "push step after batch %d: started for green marker %s" % (n, marker[:12]))
    thread = threading.Thread(target=_ci_push_worker, args=(common, steps))
    thread.start()
    return thread


def code_files():
    """The files of the code the drainer loop runs: this module and the `rediacc_ci` modules it imports."""
    modules = (sys.modules[__name__], log, paths, proc, git_bounded, land_delta, worktree_land_run)
    return [pathlib.Path(str(m.__file__)).resolve() for m in modules]


def code_identity():
    """A sha256 over `code_files` (path and content of each); raises OSError when one cannot be read."""
    digest = hashlib.sha256()
    for path in code_files():
        digest.update(str(path).encode("utf-8") + b"\0")
        digest.update(path.read_bytes() + b"\0")
    return digest.hexdigest()


def drainer_argv(common):
    """The drainer's command line, the one `_spawn_drainer` starts and a restart executes again."""
    return [sys.executable, "-m", "rediacc_ci.dev.land_queue", "--drain", str(common)]


def watch_argv(common):
    """The watchdog's command line, the one `_spawn_drainer` starts; its child is `drainer_argv`."""
    return [sys.executable, "-m", "rediacc_ci.dev.land_queue", "--watch", str(common)]


# The drainer's watchdog (`watch`): how many deaths in a row it restarts, the pause before restart k (k times this), and how long a drainer must have run for its death to count as the first again.
WATCH_RESTARTS = 5
WATCH_BACKOFF_S = 30
WATCH_RESET_S = 600
DRAINER_STDERR = "drainer.stderr.log"
# The seed canary's stop (`_seed_canary`) is deliberate: no watchdog starts a drainer over it.
CANARY_STOP = "the drainer stops"


def drainer_owed(common):
    """The numbers of the entries a drainer still owes work: pending, or started with no batch result (a dead drainer's, which the next one closes). An entry whose batch is over and whose then-step runs owes nothing."""
    with _flock(pathlib.Path(common) / QUEUE_LOCK):
        entries = fold(common)
    return sorted(n for n, e in entries.items() if e["state"] != "done" and "batch_rc" not in e)


def _last_drainer_stderr(common):
    """The last line the drainer wrote to its stderr file, cut to FLOOR_TAIL characters, or ""."""
    try:
        text = (_log_dir(common) / DRAINER_STDERR).read_text(encoding="utf-8", errors="replace")
    except OSError:
        return ""
    lines = [line for line in text.splitlines() if line.strip()]
    return lines[-1][-FLOOR_TAIL:] if lines else ""


def _run_drainer(common):
    """One drainer as a child of the watchdog, its stderr in `drainer.stderr.log` (written anew each start, so the watchdog can name what a dead one said last); returns its exit code."""
    _log_dir(common).mkdir(parents=True, exist_ok=True)
    with open(_log_dir(common) / DRAINER_STDERR, "w", encoding="utf-8") as err:
        return subprocess.call(
            drainer_argv(common), stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=err
        )


def watch(common, run=None, sleep=time.sleep, clock=time.monotonic):
    """The drainer's watchdog: run the drainer (`run(common)` -> rc, default `_run_drainer`) and start it again when it died with work owed, so pending entries do not wait for the next enqueue. Returns the last drainer's rc.
    A drainer that returns 0 left by itself and ends the watch. After a non-zero exit the watch ends when another drainer holds the drainer lock (this one left the queue to it) or nothing is owed (`drainer_owed`); otherwise the drainer is started again after `WATCH_BACKOFF_S` times the count of deaths in a row, which a run of `WATCH_RESET_S` resets, and after `WATCH_RESTARTS` deaths in a row the watch gives up and says what starts a drainer next. A queue that cannot be read ends the watch with that error on the drainer log."""
    common = pathlib.Path(common)
    run = _run_drainer if run is None else run
    deaths = 0
    while True:
        started = clock()
        rc = run(common)
        if rc == 0:
            return 0
        try:
            if _drainer_alive(common):
                return rc
            owed = drainer_owed(common)
        except (OSError, RuntimeError) as exc:
            _drainer_log(
                common,
                "watchdog: the drainer exited rc=%s and the queue cannot be read (%s); the watch ends"
                % (rc, exc),
            )
            return rc
        if not owed:
            return rc
        deaths = 1 if clock() - started >= WATCH_RESET_S else deaths + 1
        said = _last_drainer_stderr(common)
        what = "the drainer exited rc=%s with %d entr%s owed (%s)%s" % (
            rc,
            len(owed),
            "y" if len(owed) == 1 else "ies",
            " ".join(str(n) for n in owed[:8]),
            "; it said last: %s" % said if said else "",
        )
        if deaths > WATCH_RESTARTS:
            _drainer_log(
                common,
                "watchdog: %s; %d deaths in a row, so the watch gives up: the next `land --queue` or `land --queue --status` starts a drainer"
                % (what, deaths),
            )
            return rc
        _drainer_log(
            common,
            "watchdog: %s; restarting it in %ds (death %d of %d in a row)"
            % (what, WATCH_BACKOFF_S * deaths, deaths, WATCH_RESTARTS),
        )
        sleep(WATCH_BACKOFF_S * deaths)


def revive_drainer(common, spawn=None):
    """Start a drainer (`spawn`, default `_spawn_drainer`) when work is owed (`drainer_owed`), no drainer holds the drainer lock and the drainer log's last line is not the seed canary's stop; returns the line that says so, or "" when nothing was started. A start that fails is named in the line and raises nothing. Two callers at once start two drainers, and the drainer lock leaves one."""
    common = pathlib.Path(common)
    spawn = _spawn_drainer if spawn is None else spawn
    owed = drainer_owed(common)
    if not owed or _drainer_alive(common):
        return ""
    try:
        lines = (_log_dir(common) / DRAINER_LOG).read_text(encoding="utf-8").splitlines()
    except OSError:
        lines = []
    if lines and CANARY_STOP in lines[-1]:
        return ""
    try:
        spawn(common)
    except (OSError, subprocess.SubprocessError, QueueRefusedError) as exc:
        return "drainer: not running with %d entr%s owed, and it could not be started: %s" % (
            len(owed),
            "y" if len(owed) == 1 else "ies",
            exc,
        )
    text = "drainer: was not running with %d entr%s owed (%s); started again" % (
        len(owed),
        "y" if len(owed) == 1 else "ies",
        " ".join(str(n) for n in owed[:8]),
    )
    _drainer_log(common, "watchdog: " + text)
    return text


def _exec(argv):
    sys.stdout.flush()
    sys.stderr.flush()
    proc.exec_replace(argv)


def _drainer_log(common, text):
    """One line in the drainer's own log, `<git-common-dir>/rediacc-land-queue/drainer.log`, and on stderr. A log file that cannot be written is said on stderr and never raises, so a failed log line never stops a drain (review c8fd0aa7.2)."""
    line = "%s pid %d %s" % (_now(), os.getpid(), text)
    try:
        _log_dir(common).mkdir(parents=True, exist_ok=True)
        with open(_log_dir(common) / DRAINER_LOG, "a", encoding="utf-8") as out:
            out.write(line + "\n")
    except OSError as exc:
        log.warn("land queue: the drainer log cannot be written (%s)" % exc)
    log.info("land queue: " + text)


try:
    LOADED_IDENTITY = code_identity()
except OSError:
    # The drain takes its own reading at start instead (`_RestartCheck`).
    LOADED_IDENTITY = None


def _restart_wait_s():
    """`REDIACC_LAND_RESTART_WAIT` in seconds when it is a positive number, else `RESTART_WAIT_S`."""
    raw = os.environ.get("REDIACC_LAND_RESTART_WAIT", "")
    try:
        value = float(raw)
    except ValueError:
        return RESTART_WAIT_S
    return value if value > 0 else RESTART_WAIT_S


# A drainer whose code changed waits for its running then-steps before it re-executes, but no longer than this per then-step: from 15:59Z on 2026-12-21 one drainer waited on "1 running then-step(s)" for 8 hours and never loaded the new code. A then-step past the bound is named and left to run on as an orphan of the new image (its child runs in its own session), and the restart goes ahead (`REDIACC_LAND_RESTART_WAIT` sets it in seconds).
RESTART_WAIT_S = 1800.0


def _worker_step(worker):
    """`(what it runs, monotonic start or None)` of one drainer worker: a then-step thread names the step it runs (`_run_then_entry` marks the thread), any other worker its `step` attribute or its thread name."""
    step = getattr(worker, "then_step", None) or getattr(worker, "step", None)
    began = getattr(worker, "then_began", None)
    if not step:
        step = getattr(worker, "name", None) or type(worker).__name__
    return str(step), began


class _RestartCheck:
    """Between entries: re-execute the drainer when its code changed since it loaded. While then-steps run it waits, names each one with its running time on every check (each batch), and restarts anyway once every one still running has run past the restart bound (`_restart_wait_s`)."""

    def __init__(self, common, identity, reexec, clock=None):
        self.common = common
        self.identity = identity
        self.reexec = reexec
        self.clock = time.monotonic if clock is None else clock
        self.first_seen: dict = {}
        self.loaded = LOADED_IDENTITY
        self.waiting_named = False
        if self.loaded is None:
            try:
                self.loaded = identity()
            except OSError as exc:
                _drainer_log(
                    common,
                    "drainer: cannot read its own code at start (%s); the first reading between entries becomes the baseline"
                    % exc,
                )

    def __call__(self, workers):
        try:
            current = self.identity()
        except OSError as exc:
            _drainer_log(
                self.common,
                "drainer: cannot read its own code (%s); the check waits for the next entry" % exc,
            )
            return
        if self.loaded is None:
            self.loaded = current
            return
        if current == self.loaded:
            return
        live = [w for w in workers if w.is_alive()]
        bound = _restart_wait_s()
        now = self.clock()
        ages = []
        seen_now = {}
        for worker in live:
            step, began = _worker_step(worker)
            key = (id(worker), step)
            seen_now[key] = self.first_seen.get(key, now if began is None else began)
            ages.append((step, now - seen_now[key]))
        # A worker idle at this check starts its clock again when it next runs.
        self.first_seen = seen_now
        young = [(step, age) for step, age in ages if age < bound]
        if young:
            _drainer_log(
                self.common,
                "drainer: code changed since start; the restart waits for %d running then-step(s): %s; it restarts anyway once each has run past %d s (REDIACC_LAND_RESTART_WAIT)"
                % (len(live), _named_ages(ages), bound),
            )
            self.waiting_named = True
            return
        argv = drainer_argv(self.common)
        if ages:
            _drainer_log(
                self.common,
                "drainer: code changed since start, restarting past %d running then-step(s) over the %d s bound (REDIACC_LAND_RESTART_WAIT), left to run on: %s"
                % (len(ages), bound, _named_ages(ages)),
            )
        _drainer_log(
            self.common, "drainer: code changed since start, restarting: %s" % " ".join(argv)
        )
        try:
            self.reexec(argv)
        except (OSError, ValueError) as exc:
            _drainer_log(
                self.common,
                "drainer: the restart failed (%s: %s); this drainer keeps draining on the code it loaded and retries when the code changes again"
                % (type(exc).__name__, exc),
            )
            self.loaded = current
            self.waiting_named = False


def _named_ages(ages):
    return ", ".join("%s (running %d s)" % (step, age) for step, age in ages)


def _seed_canary(n, entry, rc, path, touching, run_canary):
    """After a batch landed something, one `packages/shared` build in the queue's checkout (WC4). A red returns the drainer-log line that stops the drainer, naming the breaking pick: the landed leases that changed `packages/shared`; when none did, it names no pick and says the red may predate the batch, listing the landed leases. "" when nothing landed or the build is green."""
    try:
        text = pathlib.Path(path).read_text(encoding="utf-8", errors="replace")
    except OSError:
        text = ""
    landed, _deferred = batch_outcome(text, entry["ids"], rc)
    if not landed:
        return ""
    try:
        crc, out = run_canary(entry)
    except (OSError, subprocess.SubprocessError) as exc:
        crc, out = 1, "the canary could not run: %s" % exc
    if crc == 0:
        return ""
    with open(path, "a", encoding="utf-8") as log_out:
        log_out.write("seed canary rc=%d\n" % crc)
    named = [i for i in landed if i in touching]
    if named:
        blame = "breaking pick %s of %s" % (", ".join(named), ", ".join(landed))
    else:
        # No landed lease changed packages/shared, so no pick is named as the break: the build may have been red before the batch, or broken by an input outside packages/shared (review b342819e.2).
        blame = (
            "no landed pick changed packages/shared (landed %s), so the red may predate this batch or come from an input outside it"
            % ", ".join(landed)
        )
    return (
        "seed canary red after entry %d (packages/shared build rc=%d): %s; the drainer stops: %s"
        % (
            n,
            crc,
            blame,
            _tail(out),
        )
    )


def drain(
    common,
    run_batch=default_batch,
    run_then=default_then,
    identity=code_identity,
    reexec=_exec,
    run_refresh=None,
    ci_push=None,
    run_gates=None,
    sleep=time.sleep,
    clock=time.monotonic,
    stage_linger=None,
    run_floor=None,
    run_canary=None,
    run_tip=None,
    run_reseed=None,
    early=None,
    run_slim=None,
):
    """Take the entries in order until the queue is empty; with the queue empty, a lease deferred for staged changes is queued again once every index its refusal named reads clean, and while one still waits on a stage git reads as present the drainer stays up, polling every `STAGE_POLL_S` seconds (`sleep`, `clock`) for at most `stage_linger` seconds (default `stage_linger_s()`) since the wait began, so the lease lands without a hand requeue once the stage is committed (worklist a43284ad); returns 0, or 1 when another drainer holds the lock.
    Between entries it re-executes itself when its code changed (`_RestartCheck`); `run_reseed` is the seam for the dependency re-seed before each floor (`floor_reds`); `identity` and `reexec` are the seams for that.
    After each batch the pick conflicts are refreshed (`_retry_conflicts`, `run_refresh` default `default_refresh`), an open area holding a deferred lease with no repair in flight is read again on the tip and its green gates close (`_recheck_held_areas`, whose closure requeues the leases it released), a lease held on an open area whose brief names a file it changes is tried as that area's repair (`_try_repair_candidates`, `run_gates` default `default_candidate_gates`), and a green marker with nothing open starts the full check run and push (`_dispatch_ci_push`, `ci_push` default a `CiQuickPush`).
    `early` (default an `EarlyFloors` over the default floor, none when a test passes its own `run_floor`) floors the next entries' leases while a batch runs (QS2 of PLAN-land-queue-speed-2.md).
    After the repair candidates, `run_slim` (default `spawn_slim` for the real drainer only) starts the `gc --slim` pass of idle and set-aside leases, at most once per SLIM_INTERVAL_S (`maybe_slim`, LB4 of PLAN-lease-backlog.md)."""
    common = pathlib.Path(common)
    run_refresh = default_refresh if run_refresh is None else run_refresh
    run_gates = default_candidate_gates if run_gates is None else run_gates
    ci_push = CiQuickPush() if ci_push is None else ci_push
    # QS2: the early floors run while a batch runs (`EarlyFloors`); a test that passes its own `run_floor` gets none unless it passes `early`.
    if early is None and run_floor is None:
        early = EarlyFloors(default_floor)
    # LB4 of PLAN-lease-backlog.md: the slim pass runs for the real drainer only; a caller that passes its own `run_floor` or `run_batch` gets none unless it passes `run_slim` (review aa2f745b.1).
    if run_slim is None and run_floor is None and run_batch is default_batch:
        run_slim = spawn_slim
    run_floor = default_floor if run_floor is None else run_floor
    run_canary = default_canary if run_canary is None else run_canary
    _log_dir(common).mkdir(parents=True, exist_ok=True)
    workers: list[Any] = [early] if early is not None else []
    with _flock(common / DRAINER_LOCK, blocking=False, patience=DRAINER_LOCK_PATIENCE) as held:
        if held is None:
            log.info("land queue: another drainer is running; this one leaves the queue to it")
            return 1
        restart_check = _RestartCheck(common, identity, reexec)
        linger_s = stage_linger_s() if stage_linger is None else stage_linger
        waiting_since = None

        def linger():
            nonlocal waiting_since
            if not _stage_waiting(common):
                return False
            now = clock()
            if waiting_since is None:
                waiting_since = now
                _drainer_log(
                    common,
                    "staged index: a lease waits on staged changes; the drainer polls every %ds for up to %ds"
                    % (STAGE_POLL_S, linger_s),
                )
            if now - waiting_since >= linger_s:
                _drainer_log(
                    common,
                    "staged index: still staged after %ds; the drainer leaves and the lease stays deferred"
                    % linger_s,
                )
                return False
            return True

        first = True
        while True:
            if not first:
                restart_check(workers)
            first = False
            entry = _next_entry(
                common,
                on_empty=lambda: fcntl.flock(held, fcntl.LOCK_UN),
                idle=lambda: _requeue_released(common),
                linger=linger,
            )
            if entry is WAIT:
                sleep(STAGE_POLL_S)
                continue
            if entry is None:
                break
            waiting_since = None
            group = [entry, *_merge_pending(common, entry)]
            n = entry["n"]
            path = log_path(common, n)
            batch_entry: dict[str, Any] = dict(
                entry,
                ids=list(dict.fromkeys(i for e in group for i in e["ids"])),
                flagged_repairs={
                    i: e["repair"] for e in group if e.get("repair") for i in e["ids"]
                },
                keep=sorted({i for e in group for i in e.get("keep") or ()}),
            )
            reds = floor_reds(
                common,
                n,
                batch_entry,
                run_floor,
                path,
                run_tip,
                run_reseed,
                early=early,
                run_refresh=run_refresh,
            )
            batch_entry["ids"] = [i for i in batch_entry["ids"] if i not in reds]
            # A floor red leaves its slot empty, and a batch pays its base and gate run whatever its size, so the slot is refilled from the pending entries whose floor is already known green (an early floor that finished, or a reused receipt) rather than left for a batch of its own; a pending lease with no floor result stays pending, and no refill round starts a floor.
            for _round in range(REFILL_ROUNDS if reds else 0):
                pending_ids = [
                    i
                    for e in fold(common).values()
                    if e["state"] == "pending"
                    for i in e["ids"]
                    if i not in batch_entry["ids"]
                ]
                more = _merge_pending(
                    common,
                    entry,
                    have=batch_entry["ids"],
                    refill=True,
                    ready=floor_known_green_ids(common, pending_ids, early),
                )
                if not more:
                    break
                group.extend(more)
                extra = dict(
                    entry,
                    ids=list(dict.fromkeys(i for e in more for i in e["ids"])),
                )
                _drainer_log(
                    common,
                    "refill: entry %d lost %d lease(s) to the floor and takes %s from entr%s %s"
                    % (
                        n,
                        len(reds),
                        " ".join(extra["ids"]),
                        "y" if len(more) == 1 else "ies",
                        " ".join(str(e["n"]) for e in more),
                    ),
                )
                more_reds = floor_reds(
                    common,
                    n,
                    extra,
                    run_floor,
                    path,
                    run_tip,
                    run_reseed,
                    early=early,
                    run_refresh=run_refresh,
                )
                reds.update(more_reds)
                batch_entry["ids"] = [
                    *batch_entry["ids"],
                    *(i for i in extra["ids"] if i not in reds and i not in batch_entry["ids"]),
                ]
                batch_entry["flagged_repairs"].update(
                    {i: e["repair"] for e in more if e.get("repair") for i in e["ids"]}
                )
                batch_entry["keep"] = sorted(
                    {*batch_entry["keep"], *(i for e in more for i in e.get("keep") or ())}
                )
                if not more_reds:
                    break
            touching = shared_touchers(common, batch_entry["ids"])
            try:
                if batch_entry["ids"]:
                    _start_early_floors(common, early, batch_entry, reds)
                rc = run_batch(batch_entry, path) if batch_entry["ids"] else 1
            except (OSError, subprocess.SubprocessError) as exc:
                rc = 255
                with open(path, "a", encoding="utf-8") as out:
                    out.write("land queue: the batch could not run: %s\n" % exc)
            finally:
                if early is not None:
                    early.stop()
            with open(path, "a", encoding="utf-8") as out:
                out.write("batch rc=%d\n" % rc)
            for other in group[1:]:
                with open(log_path(common, other["n"]), "a", encoding="utf-8") as out:
                    out.write(
                        "merged into entry %d: the batch log is %s\nbatch rc=%d\n" % (n, path, rc)
                    )
            thens = [e for e in group if e.get("then")]
            last = thens[-1] if thens else None
            with _flock(common / QUEUE_LOCK):
                deferred = _record_outcome(common, n, batch_entry["ids"], rc, path)
                outcome = size_outcome(rc, path)
                if outcome is not None:
                    land_groups.record_batch(common, outcome)
                owed = settle_deferrals(
                    common,
                    [i for i in batch_entry["ids"] if i not in deferred],
                    [*deferred, *reds],
                )
                for e in group:
                    _append(common, {"event": "batch", "n": e["n"], "rc": rc, "at": _now()})
                for e in group:
                    if e is last:
                        continue
                    if e in thens and last is not None:
                        why = "then %s merged into entry %d" % (e["then"], last["n"])
                    elif e is entry:
                        why = ""
                    else:
                        why = "merged into entry %d (log %s)" % (n, path)
                    _append(
                        common, {"event": "done", "n": e["n"], "rc": rc, "why": why, "at": _now()}
                    )
                _requeue_released(
                    common,
                    n,
                    batch_started_clean=_reached_picks(deferred),
                )
            canary = _seed_canary(n, batch_entry, rc, path, touching, run_canary)
            if canary:
                _drainer_log(common, canary)
                break
            requeue_late_commit_leases(common, n, batch_entry, path)
            _retry_conflicts(common, n, batch_entry, deferred, run_refresh)
            if _recheck_held_areas(common, batch_entry, run_gates):
                with _flock(common / QUEUE_LOCK):
                    _requeue_released(common, n)
            _try_repair_candidates(common, n, batch_entry, deferred, run_refresh, run_gates)
            if run_slim is not None:
                note = maybe_slim(common, run_slim)
                if note:
                    _drainer_log(common, note)
            if last is not None:
                workers.append(_dispatch_then(common, last, rc, run_then))
            pushed = _dispatch_ci_push(common, n, batch_entry, ci_push)
            if pushed is not None:
                workers.append(pushed)
            if owed:
                with open(path, "a", encoding="utf-8") as out:
                    out.write(
                        "floor-deferred: %s wait on the batch gate (npm run ci:quick); %s\n"
                        % (
                            deferral_summary(owed),
                            "it started for this batch's green marker"
                            if pushed is not None
                            else "it did not start for this batch (the drainer log's push step line says why), so they stay uncovered",
                        )
                    )
    for worker in workers:
        worker.join()
    return 0


# LB4 of PLAN-lease-backlog.md: a set-aside lease keeps its seeded dependencies (about 4 GB) until someone runs `worktree gc --slim`; on 2026-12-20 163 trees filled the disk to 0 MB. After a batch the drainer starts that sanctioned slim pass in the background, at most once per SLIM_INTERVAL_S. The pass itself keeps every lease a queue entry or a live writer holds, and the floor re-seeds a slimmed lease before its next run (`run_reseed`).
SLIM_INTERVAL_S = 1800
SLIM_STAMP = "rediacc-land-slim-stamp"


def spawn_slim(common):
    """Start `./run.sh worktree gc --slim --write` of the main checkout beside `common` in the background, its output in the queue's log directory; returns the log path."""
    root = pathlib.Path(common).resolve().parent
    out = _log_dir(common) / "slim.log"
    with open(out, "a", encoding="utf-8") as log_file:
        subprocess.Popen(
            [str(root / "run.sh"), "worktree", "gc", "--slim", "--write"],
            cwd=str(root),
            stdout=log_file,
            stderr=subprocess.STDOUT,
            stdin=subprocess.DEVNULL,
            start_new_session=True,
        )
    return str(out)


def maybe_slim(common, run_slim, now=None):
    """Start the slim pass through `run_slim(common)` when SLIM_INTERVAL_S have passed since the last one (the stamp file under `common`); returns the drainer log line, or "" when it is not due. A start that fails is named, and the stamp still moves so a broken slim does not retry every batch."""
    stamp = pathlib.Path(common) / SLIM_STAMP
    now = time.time() if now is None else now
    try:
        last = stamp.stat().st_mtime
    except FileNotFoundError:
        last = None
    if last is not None and now - last < SLIM_INTERVAL_S:
        return ""
    stamp.write_text("%d\n" % int(now), encoding="utf-8")
    os.utime(stamp, (now, now))
    try:
        where = run_slim(common)
    except (OSError, subprocess.SubprocessError) as exc:
        return "slim: the set-aside slim pass could not start: %s" % exc
    return "slim: started the slim pass of idle and set-aside leases (log %s)" % where


def status_lines(common):
    common = pathlib.Path(common)
    live = [e for e in fold(common).values() if e["state"] != "done"]
    deferred = deferred_leases(common)
    owed = pending_deferrals(common)
    owed_line = (
        ["  floor-deferred: %s wait on the batch gate (npm run ci:quick)" % deferral_summary(owed)]
        if owed
        else []
    )
    if not live and not deferred:
        return ["land queue: empty", *owed_line]
    lines = [
        "land queue: %d open, %d deferred, drainer: %s"
        % (len(live), len(deferred), "running" if _drainer_alive(common) else "not running")
    ]
    note = drainer_note(common)
    if note:
        lines.append("  drainer %s" % note)
    lines.extend(owed_line)
    for e in live:
        then = " then %s" % e["then"] if e.get("then") else ""
        repairs = " repairs %s" % ",".join(e["repairs"]) if e.get("repairs") else ""
        lines.append(
            "  %d %s %s (%s)%s%s  log %s"
            % (
                e["n"],
                {"starting": "running", "orphaned": "orphaned"}.get(
                    entry_phase(common, e), e["state"]
                ),
                " ".join(e["ids"]),
                e["me"],
                repairs,
                then,
                log_path(common, e["n"]),
            )
        )
    opened = open_areas(common) if deferred else set()
    released = area_releases(_events(common)) if deferred else {}
    for lease_id, d in sorted(deferred.items()):
        lines.append(
            "  %s deferred %s  (entry %s, log %s; `land --queue %s --me <me>` queues it again)"
            % (
                lease_id,
                _status_why(d["why"], lease_id, opened, released),
                d["n"],
                d["log"],
                lease_id,
            )
        )
    return lines


def _status_why(why, lease_id, opened, released):
    """The reason `status_lines` prints for one deferral: the recorded one, except that a hold on an area the green marker no longer holds open says so instead of calling the area open (worklist #e56c7d4e), and whether the drainer queues the lease again after its next batch (`_requeue_released`) or its retries on that area are spent."""
    hold = AREA_HOLD_RE.match(why)
    if hold is None or hold.group(1) in opened:
        return why
    area = hold.group(1)
    if released.get(lease_id, {}).get(area, 0) < MAX_AREA_RELEASES:
        then = "the drainer queues it again after its next batch"
    else:
        then = "its %d retries on that area are spent, so only a hand enqueue queues it again" % (
            MAX_AREA_RELEASES
        )
    return "behind %s, which the green marker no longer holds open; %s (held as: %s)" % (
        area,
        then,
        why[hold.end() :],
    )


def common_dir(root):
    out = git_bounded.run(
        ["git", "-C", str(root), "rev-parse", "--path-format=absolute", "--git-common-dir"],
        capture_output=True,
        text=True,
        errors="replace",
    )
    if out.returncode != 0 or not out.stdout.strip():
        raise RuntimeError(
            "git rev-parse --git-common-dir failed in %s: %s" % (root, git_bounded.stderr_text(out))
        )
    return pathlib.Path(out.stdout.strip())


def cmd_recheck(common, area, run_gates=None, root=None):
    """`land --queue --recheck <area>|all`: run the open gates of an open area (`all`: every one) at the live tip of the queue's checkout and, when each reads ok, close the area in the green marker, so an area whose gates are green but that no lease repairs closes without a commit carrying `Land-Repair:` (worklist a43284ad). The verdict line, each gate and the tip, goes to stdout and the drainer log; leases the area held are queued again. Exit 0 when the area is closed or was not open, 1 when a gate stays red or the run did not judge."""
    run_gates = default_candidate_gates if run_gates is None else run_gates
    try:
        root = queue_root(common) if root is None else root
    except QueueRefusedError as exc:
        log.refused(str(exc))
        return 1
    opened = _marker_open_delta(common)
    if area != worktree_land_run.REPAIR_ALL and area not in set(opened.values()):
        sys.stdout.write("recheck: the green marker does not hold %s open\n" % area)
        return 0
    log_file = _log_dir(common) / DRAINER_LOG
    try:
        before = log_file.stat().st_size
    except OSError:
        before = 0
    closed = _recheck_held_areas(common, {"root": str(root)}, run_gates, areas={area})
    try:
        with open(log_file, "rb") as fh:
            fh.seek(before)
            wrote = fh.read().decode("utf-8", "replace").splitlines()
    except OSError as exc:
        log.warn(
            "recheck: the drainer log cannot be read back (%s); its verdict lines are not printed"
            % exc
        )
        wrote = []
    mine = " pid %d recheck: " % os.getpid()
    tail = [x for x in wrote if mine in x]
    sys.stdout.write("".join(x + "\n" for x in tail))
    if closed:
        with _flock(pathlib.Path(common) / QUEUE_LOCK):
            _requeue_released(common)
    still = set(_marker_open_delta(common).values())
    return 0 if area not in still and (area != worktree_land_run.REPAIR_ALL or not still) else 1


def cmd_queue(args, me, common, spawn=_spawn_drainer):
    """The `--queue` arm of `land`: `args` still holds `--queue` and the rest, `me` was taken out by the caller."""
    rest = [a for a in args if a != "--queue"]
    then, task, repair, tail, keep, recheck = None, None, None, [], False, None
    it = iter(rest)
    for arg in it:
        if arg == "--recheck":
            recheck = next(it, "")
            if not recheck or recheck.startswith("-"):
                log.error("--recheck takes an open area or all: %s" % USAGE)
                return 1
        elif arg == "--repair":
            repair = next(it, "")
            if not repair or repair.startswith("-"):
                log.error("--repair takes an open area or all: %s" % USAGE)
                return 1
        elif arg == "--then":
            then = next(it, "")
            if not then or then.startswith("-"):
                log.error("--then takes proof-cycle or proof-cycle:<targets>")
                return 1
        elif arg == "--keep":
            keep = True
        elif arg == "--task":
            task = next(it, "")
            if not task or task.startswith("-"):
                log.error("--task takes a PR-TASK id: %s" % USAGE)
                return 1
        else:
            tail.append(arg)
    flags = [a for a in tail if a.startswith("-")]
    ids = [a for a in tail if not a.startswith("-")]
    if recheck is not None:
        if tail or then or task or repair or keep or me:
            log.error("--recheck stands alone: %s" % USAGE)
            return 1
        return cmd_recheck(common, recheck)
    if "--status" in flags:
        if len(tail) != 1 or then or task or repair or keep or me:
            log.error("--status stands alone: %s" % USAGE)
            return 1
        # The second net of the drainer's watchdog: a drainer (and its watchdog) killed with work owed is started again by the next status read.
        revived = revive_drainer(common, spawn)
        sys.stdout.write("".join(line + "\n" for line in status_lines(common)))
        if revived:
            sys.stdout.write("  %s\n" % revived)
        return 0
    if flags:
        log.error(
            "--queue takes lease ids, --me, --keep, --repair, --then, --task and nothing else; got %s"
            % " ".join(flags)
        )
        return 1
    if not me:
        log.error("--queue takes --me <prefix>: %s" % USAGE)
        return 1
    if not ids:
        log.error("--queue takes one or more lease ids: %s" % USAGE)
        return 1
    ids = [lease_id_of(i) for i in ids]
    missing = unrecorded_leases(common, ids)
    if missing:
        log.error(
            "refused: no lease record %s, so nothing was queued (a lease id or its tree path names one under rediacc-worktrees/)"
            % ", ".join(missing)
        )
        return 1
    remarked: list[int] = []
    try:
        n = enqueue(
            common,
            ids,
            me,
            then,
            spawn=spawn,
            task=task,
            repair=repair,
            keep=keep,
            remarked=remarked,
        )
    except QueueRefusedError as exc:
        log.refused(str(exc))
        return 1
    if remarked:
        log.info(
            "re-marked entry %d as repair %s (%s); `land --queue --status` lists the queue"
            % (n, repair, " ".join(ids))
        )
        return 0
    log.info(
        "queued entry %d: %s (log %s); `land --queue --status` lists the queue"
        % (n, " ".join(ids), log_path(common, n))
    )
    return 0


def main(argv):
    if len(argv) == 3 and argv[1] == "--drain":
        return drain(argv[2])
    if len(argv) == 3 and argv[1] == "--watch":
        return watch(argv[2])
    sys.stderr.write(
        "usage: PYTHONPATH=.ci python3 -m rediacc_ci.dev.land_queue --drain|--watch <git-common-dir>\n"
    )
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv))
