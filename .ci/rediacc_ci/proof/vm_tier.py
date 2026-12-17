"""The `npm run vm:check` receipt (the VM tier): how it is written, archived, read and judged.

The latest receipt is `.ci/cache/vm-check/receipt.json`. Every write also archives it as `<tree>.json`, so a later run on another tree does not hide the receipt of an earlier push. `.ci/cache/` is gitignored.

Schema 3 is the shared envelope of `rediacc_ci.proof.receipt` (`tier` is `vm`, then `tree`, `head`, `dirty`, `inputs`, `surfaces`, `submodules` and `renet`) plus the VM body: `reason`, `trigger`, `phases`, `gateway`, `fleet`, `forks`, `steps`, `teardown`, `runId`, `startedAt`, `finishedAt` and `wallMs`. The schema is a clean break. `SCHEMA` is 3, `validate` rejects any other schema, `_load` returns None for such a file, and `admit` reports `no-receipt` when only older receipts exist, so a schema 2 receipt (VERIFIED or NOT_VERIFIED) neither admits a push nor backs an escape. Old files stay on disk, unread.

A run that lost the fleet lock (P0's `fleet-busy`) judged nothing, and a holder may still be running on the same tree, so its record never replaces `receipt.json` or a `<tree>.json` archive: `write_run_record` keeps it at `runs/<runId>/receipt.json` only, which no lookup here reads (VC7(a), 2026-10-20: a busy loser rewrote `receipt.json` while the holder ran, and had it finished last it would have replaced the holder's VERIFIED receipt).

The receipt folder also holds files that are not receipts (A0's `gateway.json` record and `gateway.log`, the per-run evidence under `runs/`); `receipt_files` names only `receipt.json` and the `<tree>.json` archives.

A step row may carry `log` (the path of the kept full output) and `failedAssertions` (a drill's failed assertions, `<number> <description>`); the receipt may carry `runDir`, the directory of that evidence. All three are optional, and checked for shape when present.

A receipt may carry `areas` (agent/plans/PLAN-renet-change-test-triggers.md V1): `{area: {"legs": [{id, kind, status, detail}]}}` for the renet areas the change touched, with `trigger.areas` naming them. A leg that is not `ok` already made the run NOT_VERIFIED (`area-not-verified`), so `admit` needs no rule of its own for them; `areas` is checked for shape only.

A receipt may carry `legs` (agent/plans/PLAN-proof-tree.md D1): `legs.A1` is `{source: ci-quick, receipt: {step: tree}}` when ci:quick receipts proved the A1 vitest suites (THE A1 LEG below, `a1_leg`) and `{source: ran, run: <runId>}` when the run ran them. `legs.renet` (D8, PER-LEG REUSE below) is `{source: ran, run, key}` when the run ran the renet phase and `{source: reused, receipt: {runId, tree}, key}` when it took that phase's rows from an earlier VERIFIED receipt at the same key. Both are checked for shape only: the rows themselves are what `phases.<side>.ran` reads.

A receipt records two phases (`phases.renet`, `phases.account`, each `{required, ran}`) and the sides the trigger found (`trigger.sides`). A VERIFIED receipt needs at least one phase that ran and every required phase ran.

`admit` is the rule the push guard applies. A receipt admits a push when its status is VERIFIED, its `tree` equals the pushed tree or its `inputs` digest equals the digest of the pushed tree, every side the push touches (`sides`) had its phase run, and `receipt.identity_refusal` keeps the identity rules for the surfaces of those sides: a clean console tree, each needed submodule checked out at its pointer and unmodified, and a renet build that is the renet pointer and unmodified when a surface needs one. A later commit outside the trigger paths keeps the `inputs` digest, so it costs no new VM run; any trigger blob or pointer move changes it.

THE `--only` MERGE (agent/plans/PLAN-vmcheck-incremental.md V1). A FAILED receipt can be repaired step by step: a `--only` run of steps that receipt FAILED or skipped merges its rows into the receipt of the same tree, and vm_check re-judges the merged ledger with the verdict a full run uses, so the receipt becomes VERIFIED only when no failed step remains AND every required phase and area leg is proven. `merge_refusal` is the admission rule of that merge, and every rule is a refusal:

  the base       is FAILED (`step-failed`), has no stop row (`--`), a clean teardown, and failed only phase steps: a failure in P0-P4 (`MANDATORY_STEPS`) or T is never merged, since those rows decide what every later step ran against
  the run        carries `only` (the steps it named, an external leg as its row id `X.<leg>`), each a step the base FAILED or SKIPPED (`repairable_step_ids`: a skip row is a step a failed prerequisite kept from running), at least one row per named step and every such row ok, no failed row anywhere, no stop row, a clean teardown, and a reason that only says it was narrowed (`phase-not-run`, `only-partial`)
  the identity   the run's `tree`, `inputs` and `submodules` equal the base's, its `dirty` is false, and its renet build (`built`, `modified`, `sha256`) equals the base's. The CLI runs from the console tree on every `rdc` call, so the tree is the CLI build identity.

A merged receipt records each merge in `merged` (`runId`, `tree`, `inputs`, `steps`, `renet`, `submodules`), and `validate` holds every entry to the receipt it sits in: the same tree, inputs, submodules and renet build, no mandatory step, and on a VERIFIED receipt an ok row for every merged step. A merge that would leave the receipt NOT_VERIFIED is not written: the FAILED receipt stays, and the run says why.

THE VERIFIED CHAIN (V2). `vm:check --changed` diffs against the newest commit on the branch whose own receipt the guard admits (`verified_base_admits`), and records it as `trigger.verifiedBase` (`head`, `tree`). Such a receipt ran only the sides changed since that base, so `admit` takes a `Chain` (the pushed commit, a `touched(old, new)` that names the sides changed between two commits, and the digest of a tree): a VERIFIED receipt for the pushed tree that did not run a side the push touches admits only when its `verifiedBase` names a commit since which that side is untouched up to the pushed commit, and `admit` itself admits that base tree for the missing sides, recursively up to `CHAIN_MAX` links. Nothing of the recorded base is believed but its commit: the guard recomputes what changed since it and judges the base receipt afresh.

A NARROWED RECEIPT (`vm:check --sides <side>[,<side>]`). A run may narrow its required phases to the named sides; it records `trigger.narrowed` (`sides` named, `dropped` the required sides it did not run, `areas` the touched areas it left unjudged, all of them when renet is not named), while `trigger.sides` keeps naming every side the change touched. Admission needs no trust in the narrowing: a dropped side did not run, so the receipt is `phase-missing` for it, and THE VERIFIED CHAIN refuses to leave a dropped side to the receipt's base (`chain-touched` when the side changed since that base, `chain-narrowed` otherwise), so `verified_base_admits` never takes such a commit as a diff base for that side either. A narrowed run never replaces a same-tree VERIFIED archive that ran a side it did not (`narrowed_replace_refusal`): vm_check keeps its record at `runs/<runId>/receipt.json` instead.

A NARROWED PAIR (operator ruling ASKED:2026-12-09T08:20Z, worklist #a618a72d). Two VERIFIED `--sides` runs of the SAME commit, one per side, are one full proof: the proof cycle runs the account side alone first, so its account-ladder boxes start early, then the renet side alone, instead of a full run that repeats the account legs. When the second run is VERIFIED and the archive its `narrowed_replace_refusal` keeps is the first, `pair_refusal` admits the pair only on the same `head` (the frozen snapshot's sha), the same tree, inputs, `inputsBy`, submodules and renet build, the same `trigger.sides` and `trigger.verifiedBase`, clean on both, neither an `--only`, merged or paired receipt, the ran sides disjoint and together covering every side the change touched. `pair` then builds one receipt (both runs' rows, the union of the phases, surfaces, areas and legs, no `trigger.narrowed`) that records both runs in `paired`, and vm_check writes it as the tree's archive and `receipt.json`, where every reader of a VERIFIED receipt (`admit`, the push guards, the stop hooks, the recorder) reads it as it reads a full run's. `validate` holds `paired` to the receipt it sits in (two runs, each with the receipt's head, tree and inputs, disjoint sides whose union is the phases that ran), so a pair of two commits reads as no receipt at all. Any other second run keeps its record under `runs/` as before, and the proof cycle then takes the full run.

THE `vm_legs` SETTING (agent/plans/PLAN-local-load-github-feed.md R3, box LG5). agent/plans/QUEUE.md `## Settings` holds `vm_legs: local|compare|github` (default `github`, `wl_planqueue.VM_LEGS`), and a receipt may record what the run did with its external legs as `vmLegs` (`VM_LEGS`): `{mode, deferred: [{area, leg, ciJobs, command}], compared: [{area, leg, ciJobs}]}`. Under `github` vm:check skips each external leg (`X.<leg>`, `EXTERNAL_ROW`) of a touched area and records it as deferred, with the GitHub e2e jobs its area maps to (`ci_jobs` in .ci/config/proof-tiers.json) and the local reproduction command `npm run vm:check -- --commit <sha> --only <leg>`; such a leg does not keep the run from VERIFIED. Under `compare` the legs run locally and are listed in `compared`; under `local` both lists are empty. `admit(..., stand_in=...)` is how the ready flip and the merge read a deferred leg: `stand_in(receipt)` names why the deferred legs are not stood in for ("" admits), and an otherwise admitting receipt then refuses `legs-deferred`. `stand_in_refusal` is that judgement over the head's GitHub job states (`job_states`): every mapped job green stands in; a red or unfinished job refuses; a mapped job that did not run on the head (change selection skipped it) refuses by naming the local leg and its command, so the flip falls back to the local run instead of waiting on a job that will never run. The push guard passes no `stand_in`: GitHub CI runs only after a push, so a deferred leg is judged at the ready flip and the merge, never at the push. A deferred leg is repaired by its own `--only` run: `merge_refusal` admits a run naming only deferred legs into the VERIFIED (or FAILED) receipt of its tree, and the merged receipt no longer defers them.

INSTRUMENT-STALE ADMISSION (operator ruling ASKED:2026-12-15T11:48Z). A receipt may also record `productBy` (`surfaces.product_by`: one digest per VM phase over that phase's surfaces alone, no `tiers.vm.instrument` file). `admit(..., product_only=True)` admits a VERIFIED receipt the inputs refuse (`other-inputs`) when its product digests equal the judged tree's on every charged side and the receipt is otherwise sound for those sides, with the code `instrument-stale`: only drill scripts moved since the run. A receipt without `productBy` takes no such admission. Only the live recorder (`live_proof.record`) and the proof cycle's ladder judge pass the flag, and the row's ladder records `instrument-stale`; the push, ready-flip and merge guards never pass it, so a full run is still owed before merge.

PER-PHASE ADMISSION (agent/plans/PLAN-proof-tree.md D2). A receipt may record `inputsBy` (`surfaces.inputs_by`: one digest per VM phase over that phase's surfaces and its own instrument) beside the whole-tier `inputs`. `admit(..., inputs_by=...)` takes the judged tree's per-phase digests, and a receipt then also matches when every CHARGED side (`sides`, at least one) has an equal `inputsBy` digest (`receipt.phase_inputs_match`), so an account-only commit no longer voids a receipt for a renet-only push, box or live row. A receipt without `inputsBy`, a judge that passes none, or an empty `sides` is judged on the tree and the whole-tier `inputs` alone, as before. A receipt that matches on its charged phases but did not run one of them reads as `phase-missing`, so THE VERIFIED CHAIN rescues it exactly as it rescues a same-tree receipt: a would-be `other-inputs` reaches the chain only when every charged phase matches. `Chain.digest_by` carries the per-phase digests of each base tree down the chain.
"""

from __future__ import annotations

import dataclasses
import importlib
import json
import re
import subprocess
from typing import TYPE_CHECKING, Any, overload

from rediacc_ci import paths
from rediacc_ci.proof import receipt as R
from rediacc_ci.proof import surfaces as S

if TYPE_CHECKING:
    import pathlib
    from collections.abc import Callable, Collection, Mapping, Sequence

SCHEMA = 3
TIER = "vm"
VERIFIED = R.VERIFIED
FAILED = R.FAILED
NOT_VERIFIED = R.NOT_VERIFIED
STATUSES = R.STATUSES
SIDES = S.SIDES
# The per-phase product digests (`surfaces.product_by`), recorded beside `inputsBy` (module docstring, INSTRUMENT-STALE ADMISSION).
PRODUCT_BY = "productBy"
# The code of an admission on the product digests alone: the receipt's drill scripts are older than the tree's.
INSTRUMENT_STALE = "instrument-stale"
Verdict = R.Verdict
CACHE_DIR = ".ci/cache/vm-check"
LATEST = "receipt.json"
RUNS_DIR = "runs"
EVIDENCE_MAX = 200
ARCHIVE_SCAN_MAX = 50
_TREE = re.compile(r"^[0-9a-f]{40}([0-9a-f]{24})?$")
# The steps every run takes before any phase step (vm_check.INFRA_STEPS, which a test holds equal to this): the lock, the build identity, the account token, the fleet and the keys. A `--only` run always re-runs them and never names one.
MANDATORY_STEPS = ("P0", "P1", "P2", "P3", "P4")
# Rows a merge never takes or repairs: the mandatory chain, the teardown and the stop row a run records when it could not go on.
UNMERGEABLE_ROWS = (*MANDATORY_STEPS, "T", "--")
# The reasons an `--only` run's own verdict may carry and still feed a merge: both say only that the run was narrowed, never that something could not be judged.
MERGEABLE_RUN_REASONS = ("phase-not-run", "only-partial")
# The renet build fields a merged step must share with the receipt it lands in.
BUILD_KEYS = ("built", "modified", "sha256")
# The longest VERIFIED chain `admit` follows: every link is one VERIFIED run, and a chain longer than this is a loop or a history nobody should lean on.
CHAIN_MAX = 8
# The trigger key a `vm:check --sides` run records its narrowing under (module docstring, A NARROWED RECEIPT).
NARROWED = "narrowed"
# The receipt key a narrowed pair records its two runs under (module docstring, A NARROWED PAIR).
PAIRED = "paired"
# An `external` leg's ledger row is `X.<leg id>` (vm_check.EXTERNAL_ROW reads this one).
EXTERNAL_ROW = "X."
# The receipt key of the `vm_legs` record (module docstring, THE `vm_legs` SETTING) and its modes, the values of `wl_planqueue.VM_LEGS`.
VM_LEGS = "vmLegs"
VM_LEGS_LOCAL = "local"
VM_LEGS_COMPARE = "compare"
VM_LEGS_GITHUB = "github"
VM_LEGS_MODES = (VM_LEGS_LOCAL, VM_LEGS_COMPARE, VM_LEGS_GITHUB)
_RUN_ID = re.compile(r"[A-Za-z0-9_-][A-Za-z0-9_.-]*")
_BODY = (
    "reason",
    "trigger",
    "fleet",
    "phases",
    "gateway",
    "forks",
    "steps",
    "teardown",
    "runId",
    "startedAt",
    "finishedAt",
    "wallMs",
)


def receipt_dir(root: pathlib.Path) -> pathlib.Path:
    return root / CACHE_DIR


def receipt_files(root: pathlib.Path) -> list[pathlib.Path]:
    """`receipt.json` and every `<tree>.json` archive in the receipt folder, nothing else (review 2fa7d53d.1: `gateway.json` was counted as a receipt of an earlier schema)."""
    folder = receipt_dir(root)
    if not folder.is_dir():
        return []
    return sorted(
        p for p in folder.glob("*.json") if p.name == LATEST or _TREE.match(p.name[: -len(".json")])
    )


def clip_evidence(text: str) -> str:
    """At most EVIDENCE_MAX bytes of UTF-8, cut on a character boundary."""
    raw = text.encode()
    if len(raw) <= EVIDENCE_MAX:
        return text
    return raw[:EVIDENCE_MAX].decode(errors="ignore")


def _phase_errors(receipt: dict[str, Any], status: object) -> list[str]:
    phases = receipt.get("phases")
    if not isinstance(phases, dict):
        return []
    errors: list[str] = []
    flags: dict[str, tuple[bool, bool]] = {}
    for side in SIDES:
        entry = phases.get(side)
        if not isinstance(entry, dict) or not all(
            isinstance(entry.get(k), bool) for k in ("required", "ran")
        ):
            errors.append(f"phases.{side} needs boolean required and ran")
        else:
            flags[side] = (entry["required"], entry["ran"])
    if status == VERIFIED and len(flags) == len(SIDES):
        if not any(ran for _, ran in flags.values()):
            errors.append("a VERIFIED receipt needs at least one phase that ran")
        errors.extend(
            f"a VERIFIED receipt needs the required phase {side} to have run"
            for side, (required, ran) in flags.items()
            if required and not ran
        )
    return errors


def _sides_errors(trigger: object) -> list[str]:
    if not isinstance(trigger, dict):
        return []
    sides = trigger.get("sides")
    if not isinstance(sides, list) or not all(s in SIDES for s in sides):
        return [f"trigger.sides is not a list of {', '.join(SIDES)}"]
    return []


def _product_by_errors(receipt: dict[str, Any]) -> list[str]:
    """Every way the optional `productBy` departs from `{phase: sha256}` over exactly the VM phases (the `inputsBy` shape)."""
    if receipt.get(PRODUCT_BY) is None:
        return []
    return [
        e.replace(R.INPUTS_BY, PRODUCT_BY)
        for e in R.inputs_by_errors({R.INPUTS_BY: receipt[PRODUCT_BY]})
    ]


def validate(receipt: object) -> list[str]:
    """Every way `receipt` departs from schema 3, empty when it is well formed."""
    errors = R.envelope_errors(receipt)
    if not isinstance(receipt, dict):
        return errors
    errors.extend(f"missing field {k}" for k in _BODY if k not in receipt)
    if receipt.get("tier") != TIER:
        errors.append(f"tier is {receipt.get('tier')!r}, not {TIER!r}")
    if receipt.get("schema") != SCHEMA:
        errors.append(f"schema is {receipt.get('schema')!r}, not {SCHEMA}")
    status = receipt.get("status")
    reason = receipt.get("reason")
    if status == VERIFIED and reason is not None:
        errors.append("a VERIFIED receipt carries no reason")
    if status in (FAILED, NOT_VERIFIED) and not (isinstance(reason, dict) and reason.get("class")):
        errors.append(f"a {status} receipt needs reason.class")
    # admit reads these with .get, so a truthy non-object would raise instead of refusing.
    errors.extend(
        f"{key} is not an object"
        for key in ("trigger", "fleet", "teardown", "phases", "gateway", "areas")
        if key in receipt and not isinstance(receipt[key], dict)
    )
    errors.extend(_phase_errors(receipt, status))
    errors.extend(_sides_errors(receipt.get("trigger")))
    if "forks" in receipt and not isinstance(receipt["forks"], list):
        errors.append("forks is not a list")
    if "runDir" in receipt and not (
        receipt["runDir"] is None or isinstance(receipt["runDir"], str)
    ):
        errors.append("runDir is not a string or null")
    steps = receipt.get("steps")
    if not isinstance(steps, list):
        errors.append("steps is not a list")
    else:
        for step in steps:
            errors.extend(_step_errors(step))
    if "only" in receipt and not (
        isinstance(receipt["only"], list)
        and receipt["only"]
        and all(isinstance(s, str) and s for s in receipt["only"])
    ):
        errors.append("only is not a non-empty list of step ids")
    errors.extend(_verified_base_errors(receipt.get("trigger")))
    errors.extend(_narrowed_errors(receipt.get("trigger")))
    errors.extend(_merged_errors(receipt))
    errors.extend(_paired_errors(receipt))
    errors.extend(R.inputs_by_errors(receipt))
    errors.extend(_product_by_errors(receipt))
    errors.extend(_legs_errors(receipt))
    errors.extend(_vm_legs_errors(receipt))
    return errors


def _vm_legs_errors(receipt: dict[str, Any]) -> list[str]:
    """`vmLegs`, when present, held to its shape (module docstring, THE `vm_legs` SETTING): a known mode, `deferred` only under `github`, each entry naming its area, leg and mapped jobs, and a deferred entry its local command."""
    if VM_LEGS not in receipt:
        return []
    rec = receipt[VM_LEGS]
    if not isinstance(rec, dict):
        return ["%s is not an object" % VM_LEGS]
    errors: list[str] = []
    mode = rec.get("mode")
    if mode not in VM_LEGS_MODES:
        errors.append("%s.mode is %r, not one of %s" % (VM_LEGS, mode, "|".join(VM_LEGS_MODES)))
    for key, needs in (("deferred", ("area", "leg", "command")), ("compared", ("area", "leg"))):
        entries = rec.get(key, [])
        if not isinstance(entries, list):
            errors.append("%s.%s is not a list" % (VM_LEGS, key))
            continue
        for n, entry in enumerate(entries):
            where = "%s.%s[%d]" % (VM_LEGS, key, n)
            if not isinstance(entry, dict):
                errors.append("%s is not an object" % where)
                continue
            errors.extend(
                "%s.%s is not a non-empty string" % (where, k)
                for k in needs
                if not (isinstance(entry.get(k), str) and entry[k])
            )
            jobs = entry.get("ciJobs")
            if not (
                isinstance(jobs, list) and jobs and all(isinstance(j, str) and j for j in jobs)
            ):
                errors.append("%s.ciJobs is not a non-empty list of job keys" % where)
    if rec.get("deferred") and mode != VM_LEGS_GITHUB:
        errors.append(
            "%s.deferred is not empty under mode %r; only github defers a leg" % (VM_LEGS, mode)
        )
    if rec.get("compared") and mode != VM_LEGS_COMPARE:
        errors.append(
            "%s.compared is not empty under mode %r; only compare lists one" % (VM_LEGS, mode)
        )
    return errors


def deferred_legs(receipt: dict[str, Any]) -> list[dict[str, Any]]:
    """The external legs `receipt` left to GitHub under `vm_legs=github`, as recorded; empty when it deferred none."""
    rec = receipt.get(VM_LEGS)
    if not isinstance(rec, dict):
        return []
    return [e for e in rec.get("deferred") or [] if isinstance(e, dict) and e.get("leg")]


def deferred_leg_ids(receipt: dict[str, Any]) -> frozenset[str]:
    return frozenset(str(e["leg"]) for e in deferred_legs(receipt))


def compared_legs(receipt: dict[str, Any]) -> list[dict[str, Any]]:
    """The external legs a `vm_legs=compare` run ran locally, each with the GitHub jobs its area maps to."""
    rec = receipt.get(VM_LEGS)
    if not isinstance(rec, dict):
        return []
    return [e for e in rec.get("compared") or [] if isinstance(e, dict) and e.get("leg")]


def only_command(sha: str, leg: str) -> str:
    """The local reproduction of one external leg at commit `sha`, the spelling ruling R3 names."""
    return "npm run vm:check -- --commit %s --only %s" % (sha, leg)


# The display names of each `ci_jobs` key in GitHub's check runs. A copy of the e2e rows of `EXPECTED_JOB_NAMES` in .ci/scripts/ci/skip-plan-reconcile.cjs, which test_proof_vm_tier.py holds equal to that table: a renamed job there must be renamed here, or its leg reads as not run.
CI_JOB_NAMES = {
    "e2e_workers": ("Tests + Infra / E2E Workers", "Tests + Infra / E2E Full Integration"),
    "e2e_ceph": ("Tests + Infra / E2E Ceph",),
    "e2e_ceph_workers": ("Tests + Infra / E2E Ceph Workers",),
    "e2e_k8s": ("Tests + Infra / E2E K8s",),
    "e2e_k8s_ceph": ("Tests + Infra / E2E K8s Ceph",),
    "e2e_k8s_multinode": ("Tests + Infra / E2E K8s Multinode",),
    "e2e_migrate": ("Tests + Infra / E2E Migrate",),
    "e2e_backup_browse_at": ("Tests + Infra / E2E Backup Browse-At",),
    "fork_isolation": ("Tests + Infra / Concurrent Fork Isolation",),
}
JOB_SUCCESS = "success"
JOB_RED = "red"
JOB_PENDING = "pending"
JOB_ABSENT = "absent"
# Check-run conclusions that say the job did not run (change selection skipped it), so it proves nothing either way.
_NOT_RUN_CONCLUSIONS = ("skipped", "neutral")


def _names_match(name: str, expected: str) -> bool:
    """The reconciler's own matching rule: equal, or the expected name followed by ` (` (a matrix leg)."""
    return name == expected or name.startswith(expected + " (")


def job_states(check_runs: Sequence[Mapping[str, Any]]) -> dict[str, str]:
    """`{ci_jobs key: state}` from the check runs of one commit (`name`, `status`, `conclusion`, `id`), the newest run of each name counted. A key is `red` when any of its runs failed, `pending` when any has not completed, `success` when at least one succeeded and the rest were skipped, and `absent` when none ran. PURE."""
    newest: dict[str, Mapping[str, Any]] = {}
    for run in check_runs:
        name = str(run.get("name") or "")
        held = newest.get(name)
        if held is None or int(run.get("id") or 0) > int(held.get("id") or 0):
            newest[name] = run
    out: dict[str, str] = {}
    for key, expected in CI_JOB_NAMES.items():
        mine = [r for n, r in newest.items() if any(_names_match(n, e) for e in expected)]
        states = set()
        for run in mine:
            if run.get("status") != "completed":
                states.add(JOB_PENDING)
            elif run.get("conclusion") == "success":
                states.add(JOB_SUCCESS)
            elif run.get("conclusion") in _NOT_RUN_CONCLUSIONS:
                states.add(JOB_ABSENT)
            else:
                states.add(JOB_RED)
        for state in (JOB_RED, JOB_PENDING, JOB_SUCCESS):
            if state in states:
                out[key] = state
                break
        else:
            out[key] = JOB_ABSENT
    return out


def stand_in_refusal(receipt: dict[str, Any], states: Mapping[str, str]) -> str:
    """Why the GitHub jobs in `states` do not stand in for every leg `receipt` deferred, "" when they do (module docstring, THE `vm_legs` SETTING). A leg is stood in only when every job its area maps to is green; a red or unfinished job refuses; a job that did not run on the head refuses by naming the local leg and its command, the fallback that never waits on a job change selection skipped. A key `states` does not know reads as not run. PURE."""
    reasons: list[str] = []
    for entry in deferred_legs(receipt):
        jobs = [str(j) for j in entry.get("ciJobs") or []]
        got = {j: states.get(j, JOB_ABSENT) for j in jobs}
        where = "%s/%s" % (entry.get("area"), entry["leg"])
        command = entry.get("command") or ""
        red = sorted(j for j, st in got.items() if st == JOB_RED)
        pending = sorted(j for j, st in got.items() if st == JOB_PENDING)
        absent = sorted(j for j, st in got.items() if st == JOB_ABSENT)
        if red:
            reasons.append(
                "leg %s: its GitHub job(s) %s ran red on this head; fix the red, or prove the leg locally: `%s`"
                % (where, ", ".join(red), command)
            )
        elif pending:
            reasons.append(
                "leg %s: its GitHub job(s) %s have not finished on this head; wait for them, or prove the leg locally: `%s`"
                % (where, ", ".join(pending), command)
            )
        elif absent or not jobs:
            reasons.append(
                "leg %s: its GitHub job(s) %s did not run on this head (change selection skipped them), so the local leg is its proof: run `%s`"
                % (where, ", ".join(absent) or "(none mapped)", command)
            )
    if not reasons:
        return ""
    return "vm_legs=github deferred %d external leg(s) to GitHub, and %d are not stood in: %s" % (
        len(deferred_legs(receipt)),
        len(reasons),
        "; ".join(reasons),
    )


def compare_disagreements(receipt: dict[str, Any], states: Mapping[str, str]) -> list[str]:
    """The legs a `vm_legs=compare` receipt ran locally where GitHub disagrees, one line each: a mapped job red on the head while the local leg passed. A job that did not run or has not finished is no disagreement. PURE."""
    out: list[str] = []
    for entry in compared_legs(receipt):
        red = sorted(str(j) for j in entry.get("ciJobs") or [] if states.get(str(j)) == JOB_RED)
        if red:
            out.append(
                "leg %s/%s passed on the local VMs, and its GitHub job(s) %s ran red on this head"
                % (entry.get("area"), entry["leg"], ", ".join(red))
            )
    return out


def _verified_base_errors(trigger: object) -> list[str]:
    if not isinstance(trigger, dict) or "verifiedBase" not in trigger:
        return []
    base = trigger["verifiedBase"]
    if not (
        isinstance(base, dict)
        and all(isinstance(base.get(k), str) and _TREE.match(base[k]) for k in ("head", "tree"))
    ):
        return ["trigger.verifiedBase needs a head and a tree, each a git object id"]
    return []


def _narrowed_errors(trigger: object) -> list[str]:
    """`trigger.narrowed` held to its shape (module docstring, A NARROWED RECEIPT)."""
    if not isinstance(trigger, dict) or NARROWED not in trigger:
        return []
    narrowed = trigger[NARROWED]
    if not isinstance(narrowed, dict):
        return ["trigger.narrowed is not an object"]
    named, dropped, areas = narrowed.get("sides"), narrowed.get("dropped"), narrowed.get("areas")
    errors: list[str] = []
    if not (isinstance(named, list) and named and all(s in SIDES for s in named)):
        errors.append("trigger.narrowed.sides is not a non-empty list of %s" % ", ".join(SIDES))
        named = []
    if not (
        isinstance(dropped, list)
        and all(s in SIDES for s in dropped)
        and not set(dropped) & set(named)
    ):
        errors.append("trigger.narrowed.dropped is not a list of sides the run did not name")
    if not (isinstance(areas, list) and all(isinstance(a, str) and a for a in areas)):
        errors.append("trigger.narrowed.areas is not a list of area names")
    return errors


def narrowed_dropped(receipt: dict[str, Any]) -> frozenset[str]:
    """The required sides a `--sides` run of `receipt` dropped (`trigger.narrowed.dropped`), empty for a run that was not narrowed."""
    narrowed = (receipt.get("trigger") or {}).get(NARROWED)
    if not isinstance(narrowed, dict):
        return frozenset()
    return frozenset(s for s in narrowed.get("dropped") or () if s in SIDES)


def narrowed_replace_refusal(existing: dict[str, Any] | None, new: dict[str, Any]) -> str | None:
    """Why the narrowed receipt `new` may not replace `existing`, the archive of its tree, or None. A `--sides` run never replaces a same-tree VERIFIED archive that ran a side it did not, whatever its own verdict: the fuller proof stays where the guard reads it. PURE."""
    if not isinstance((new.get("trigger") or {}).get(NARROWED), dict):
        return None
    if existing is None or existing.get("tree") != new.get("tree"):
        return None
    if existing.get("status") != VERIFIED:
        return None
    more = sorted(_ran_sides(existing) - _ran_sides(new))
    if not more:
        return None
    return (
        "the VERIFIED receipt %s of tree %s ran the %s phase this narrowed run did not, so it stays"
        % (
            existing.get("runId"),
            str(new.get("tree"))[:12],
            " and ".join(more),
        )
    )


# The fields both runs of a narrowed pair must share: the commit, its tree and every input the guard keys a receipt on.
PAIR_SAME = ("head", "tree", "inputs", R.INPUTS_BY, "submodules")


def pair_refusal(first: dict[str, Any], second: dict[str, Any]) -> str | None:
    """Why the VERIFIED narrowed runs `first` and `second` are not one full proof, or None when they are (module docstring, A NARROWED PAIR). PURE."""
    for name, run in (("the archived run", first), ("this run", second)):
        if run.get("status") != VERIFIED:
            return "%s %s is %s, not VERIFIED" % (name, run.get("runId"), run.get("status"))
        if not isinstance((run.get("trigger") or {}).get(NARROWED), dict):
            return "%s %s is not a --sides run" % (name, run.get("runId"))
        extra = [k for k in ("only", "merged", PAIRED) if k in run]
        if extra:
            return "%s %s carries %s" % (name, run.get("runId"), ", ".join(extra))
        if run.get("dirty") is not False:
            return "%s %s was not taken on a clean tree" % (name, run.get("runId"))
    if first.get("head") != second.get("head"):
        return (
            "the runs proved different commits (%s and %s); a pair counts only on one snapshot"
            % (
                str(first.get("head"))[:12],
                str(second.get("head"))[:12],
            )
        )
    for key in PAIR_SAME:
        if first.get(key) != second.get(key):
            return "the runs differ in %s" % key
    if build_of(first) != build_of(second):
        return "the runs differ in the renet build"
    one, two = first.get("trigger") or {}, second.get("trigger") or {}
    for key in ("sides", "verifiedBase"):
        if one.get(key) != two.get(key):
            return "the runs differ in trigger.%s" % key
    ran_one, ran_two = _ran_sides(first), _ran_sides(second)
    if ran_one & ran_two:
        return "both runs ran the %s phase" % " and ".join(sorted(ran_one & ran_two))
    short = sorted(frozenset(s for s in one.get("sides") or () if s in SIDES) - ran_one - ran_two)
    if short:
        return "neither run ran the %s phase the change touched" % " and ".join(short)
    legs_one, legs_two = first.get("legs") or {}, second.get("legs") or {}
    clash = sorted(k for k in set(legs_one) & set(legs_two) if legs_one[k] != legs_two[k])
    if clash:
        return "the runs record different %s legs" % ", ".join(clash)
    return None


def _pair_entry(run: dict[str, Any]) -> dict[str, Any]:
    return {
        "runId": run.get("runId"),
        "head": run.get("head"),
        "tree": run.get("tree"),
        "inputs": run.get("inputs"),
        "sides": sorted(_ran_sides(run)),
        "startedAt": run.get("startedAt"),
        "finishedAt": run.get("finishedAt"),
    }


def pair(first: dict[str, Any], second: dict[str, Any]) -> dict[str, Any]:
    """The one VERIFIED receipt the narrowed runs `first` (archived) and `second` (this run) make together, carrying both in `paired` (module docstring, A NARROWED PAIR). Raises ValueError when `pair_refusal` refuses them or the result fails `validate`. PURE."""
    refusal = pair_refusal(first, second)
    if refusal is not None:
        raise ValueError("not a narrowed pair: %s" % refusal)
    trigger = {k: v for k, v in (second.get("trigger") or {}).items() if k != NARROWED}
    trigger["areas"] = sorted(
        set((first.get("trigger") or {}).get("areas") or ())
        | set((second.get("trigger") or {}).get("areas") or ())
    )
    phases = {}
    for side in SIDES:
        a = (first.get("phases") or {}).get(side) or {}
        b = (second.get("phases") or {}).get(side) or {}
        phases[side] = {
            "required": bool(a.get("required") or b.get("required")),
            "ran": bool(a.get("ran") or b.get("ran")),
        }
    gateway_run = first if "account" in _ran_sides(first) else second
    teardowns = [r.get("teardown") or {} for r in (first, second)]
    merged = {
        **second,
        "status": VERIFIED,
        "reason": None,
        "surfaces": sorted(set(first.get("surfaces") or ()) | set(second.get("surfaces") or ())),
        "trigger": trigger,
        "phases": phases,
        "areas": {**(first.get("areas") or {}), **(second.get("areas") or {})},
        "gateway": gateway_run.get("gateway"),
        "forks": list(first.get("forks") or []) + list(second.get("forks") or []),
        "steps": list(first.get("steps") or []) + list(second.get("steps") or []),
        "teardown": {
            "ok": all(t.get("ok") for t in teardowns),
            "leftovers": [x for t in teardowns for x in t.get("leftovers") or []],
        },
        "startedAt": first.get("startedAt"),
        "wallMs": int(first.get("wallMs") or 0) + int(second.get("wallMs") or 0),
        PAIRED: [_pair_entry(first), _pair_entry(second)],
    }
    legs = {**(first.get("legs") or {}), **(second.get("legs") or {})}
    if legs:
        merged["legs"] = legs
    errors = validate(merged)
    if errors:
        raise ValueError("the narrowed pair is not a valid receipt: " + "; ".join(errors))
    return merged


def _paired_errors(receipt: dict[str, Any]) -> list[str]:
    """`paired` held to the receipt it sits in (module docstring, A NARROWED PAIR): exactly two runs, each of the receipt's head, tree and inputs, with disjoint sides whose union is the phases the receipt ran."""
    if PAIRED not in receipt:
        return []
    entries = receipt[PAIRED]
    if not (isinstance(entries, list) and len(entries) == 2):
        return ["paired is not a list of two runs"]
    errors: list[str] = []
    if receipt.get("status") not in (VERIFIED, NOT_VERIFIED):
        errors.append(f"a {receipt.get('status')} receipt carries no pair")
    if isinstance((receipt.get("trigger") or {}).get(NARROWED), dict):
        errors.append("a paired receipt carries no trigger.narrowed")
    errors.extend(f"a paired receipt carries no {k}" for k in ("only", "merged") if k in receipt)
    seen: set[str] = set()
    for n, entry in enumerate(entries):
        where = f"paired[{n}]"
        if not isinstance(entry, dict):
            errors.append(f"{where} is not an object")
            continue
        if not isinstance(entry.get("runId"), str) or not entry["runId"]:
            errors.append(f"{where} names no runId")
        errors.extend(
            f"{where}.{key} is not the receipt's {key}"
            for key in ("head", "tree", "inputs")
            if entry.get(key) != receipt.get(key)
        )
        sides = entry.get("sides")
        if not (isinstance(sides, list) and sides and all(s in SIDES for s in sides)):
            errors.append(f"{where}.sides is not a non-empty list of {', '.join(SIDES)}")
            continue
        if seen & set(sides):
            errors.append(f"{where}.sides repeats a side the other run ran")
        seen |= set(sides)
    if receipt.get("status") == VERIFIED and seen != set(_ran_sides(receipt)):
        errors.append("paired sides are not the phases the receipt ran")
    return errors


def build_of(receipt: dict[str, Any]) -> dict[str, Any] | None:
    """The renet build identity of `receipt` (`BUILD_KEYS`), or None when it records no renet object."""
    renet = receipt.get("renet")
    if not isinstance(renet, dict):
        return None
    return {k: renet.get(k) for k in BUILD_KEYS}


def _merged_errors(receipt: dict[str, Any]) -> list[str]:
    """Each `merged` entry held to the receipt it sits in (module docstring, THE `--only` MERGE)."""
    if "merged" not in receipt:
        return []
    merged = receipt["merged"]
    if not isinstance(merged, list) or not merged:
        return ["merged is not a non-empty list"]
    errors: list[str] = []
    status = receipt.get("status")
    if status not in (VERIFIED, FAILED):
        errors.append(f"a {status} receipt carries no merged steps")
    raw_steps = receipt.get("steps")
    rows = raw_steps if isinstance(raw_steps, list) else []
    for n, entry in enumerate(merged):
        where = f"merged[{n}]"
        if not isinstance(entry, dict):
            errors.append(f"{where} is not an object")
            continue
        if not isinstance(entry.get("runId"), str) or not entry["runId"]:
            errors.append(f"{where} names no runId")
        errors.extend(
            f"{where}.{key} is not the receipt's {key}"
            for key in ("tree", "inputs", "submodules")
            if entry.get(key) != receipt.get(key)
        )
        if entry.get("renet") != build_of(receipt):
            errors.append(f"{where}.renet is not the receipt's renet build")
        steps = entry.get("steps")
        if not (isinstance(steps, list) and steps and all(isinstance(s, str) for s in steps)):
            errors.append(f"{where}.steps is not a non-empty list of step ids")
            continue
        errors.extend(
            f"{where} merges {s}, which no merge may take" for s in steps if s in UNMERGEABLE_ROWS
        )
        if status == VERIFIED:
            for s in steps:
                mine = [r for r in rows if isinstance(r, dict) and r.get("id") == s]
                if not mine or any(r.get("verdict") != "ok" for r in mine):
                    errors.append(f"{where} merges {s}, which has no ok row in a VERIFIED receipt")
    return errors


def _step_errors(step: object) -> list[str]:
    if not isinstance(step, dict):
        return []
    errors: list[str] = []
    ev = step.get("evidence", "")
    if isinstance(ev, str) and len(ev.encode()) > EVIDENCE_MAX:
        errors.append(f"step {step.get('id')} evidence exceeds {EVIDENCE_MAX} bytes")
    if "log" in step and not isinstance(step["log"], str):
        errors.append(f"step {step.get('id')} log is not a string")
    failed = step.get("failedAssertions")
    if "failedAssertions" in step and not (
        isinstance(failed, list) and all(isinstance(f, str) for f in failed)
    ):
        errors.append(f"step {step.get('id')} failedAssertions is not a list of strings")
    return errors


def write(root: pathlib.Path, receipt: dict[str, Any]) -> pathlib.Path:
    """Write the latest receipt and its `<tree>.json` archive. Raises ValueError on a receipt that fails `validate`, so a run never records a shape the guard cannot read."""
    errors = validate(receipt)
    if errors:
        raise ValueError("invalid vm-check receipt: " + "; ".join(errors))
    data = json.dumps(receipt, indent=2, sort_keys=True) + "\n"
    out = receipt_dir(root)
    R.write_atomic(out / f"{receipt['tree']}.json", data)
    R.write_atomic(out / LATEST, data)
    return out / LATEST


def run_record_path(root: pathlib.Path, run_id: str) -> pathlib.Path:
    return receipt_dir(root) / RUNS_DIR / run_id / LATEST


def write_run_record(root: pathlib.Path, receipt: dict[str, Any]) -> pathlib.Path:
    """Keep the record of a run that never held the fleet lock at `runs/<runId>/receipt.json`, and nothing else: `receipt.json` and every `<tree>.json` archive stay byte-identical, so a busy loser finishing after the holder cannot replace the holder's receipt. Raises ValueError on a receipt that fails `validate` or a `runId` that is not a plain directory name."""
    errors = validate(receipt)
    run_id = receipt.get("runId")
    if not (isinstance(run_id, str) and _RUN_ID.fullmatch(run_id)):
        errors.append(f"runId {run_id!r} is not a plain directory name")
    if errors or not isinstance(run_id, str):
        raise ValueError("invalid vm-check run record: " + "; ".join(errors))
    path = run_record_path(root, run_id)
    R.write_atomic(path, json.dumps(receipt, indent=2, sort_keys=True) + "\n")
    return path


def _load(path: pathlib.Path) -> dict[str, Any] | None:
    try:
        parsed = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return parsed if not validate(parsed) else None


def read_archive(root: pathlib.Path, tree: str) -> dict[str, Any] | None:
    """The archived receipt of `tree`, or None when absent, unreadable or malformed."""
    if not _TREE.match(tree):
        return None
    return _load(receipt_dir(root) / f"{tree}.json")


def read_latest(root: pathlib.Path) -> dict[str, Any] | None:
    return _load(receipt_dir(root) / LATEST)


# --------------------------------------------------------------------------- the --only merge (V1)


def failed_step_ids(receipt: dict[str, Any]) -> list[str]:
    """The ids of the rows `receipt` FAILED, in ledger order, each once."""
    out: list[str] = []
    for row in receipt.get("steps") or []:
        if isinstance(row, dict) and str(row.get("verdict", "")).upper().startswith("FAIL"):
            sid = str(row.get("id"))
            if sid not in out:
                out.append(sid)
    return out


def _rows_of(receipt: dict[str, Any], step: str) -> list[dict[str, Any]]:
    return [r for r in receipt.get("steps") or [] if isinstance(r, dict) and r.get("id") == step]


def _base_refusal(base: dict[str, Any]) -> str | None:
    if base.get("status") != FAILED:
        return "the receipt of tree %s is %s, and only a FAILED receipt takes a --only merge" % (
            str(base.get("tree"))[:12],
            base.get("status"),
        )
    if (base.get("reason") or {}).get("class") != "step-failed":
        return "the FAILED receipt is not step-failed, so it names no failed step to repair"
    if _rows_of(base, "--"):
        return "the FAILED receipt stopped part-way (a `--` row), so later steps never ran; run the whole check"
    if (base.get("teardown") or {}).get("ok") is not True:
        return "the FAILED receipt's teardown left resources behind; run the whole check"
    failed = failed_step_ids(base)
    if not failed:
        return "the FAILED receipt records no failed row"
    mandatory = [s for s in failed if s in UNMERGEABLE_ROWS]
    if mandatory:
        return (
            "the FAILED receipt failed at %s, a step every run takes and every later step ran against; run the whole check"
            % ", ".join(mandatory)
        )
    return None


def base_refusal(base: dict[str, Any]) -> str | None:
    """Why the receipt `base` takes no `--only` merge at all, or None. PURE."""
    return _base_refusal(base)


def deferred_rows(receipt: dict[str, Any]) -> list[str]:
    """The `X.<leg>` row ids of the legs `receipt` deferred under `vm_legs=github`: rows an `--only` run of those legs may add."""
    return sorted(EXTERNAL_ROW + leg for leg in deferred_leg_ids(receipt))


def only_base_refusal(base: dict[str, Any], named: Collection[str]) -> str | None:
    """Why the receipt `base` takes no `--only` run naming the row ids `named`, or None: a VERIFIED receipt takes a run that names only legs it deferred under `vm_legs=github`, any other receipt follows `base_refusal`. PURE."""
    rows = set(deferred_rows(base))
    if base.get("status") == VERIFIED and named and set(named) <= rows:
        if (base.get("teardown") or {}).get("ok") is not True:
            return "the VERIFIED receipt's teardown left resources behind; run the whole check"
        return None
    refused = _base_refusal(base)
    if refused is not None and base.get("status") == VERIFIED and rows:
        return "%s, or a VERIFIED one for the legs it deferred under vm_legs (%s)" % (
            refused,
            ", ".join(sorted(rows)),
        )
    return refused


def repairable_step_ids(receipt: dict[str, Any]) -> list[str]:
    """The ids of the rows `receipt` FAILED or SKIPPED (a step a failed prerequisite kept from running), in ledger order, each once, then the `X.<leg>` rows of the legs it deferred under `vm_legs=github`: the steps a `--only` merge may replace or add. The mandatory chain, T and the stop row are never among them."""
    out = list(failed_step_ids(receipt))
    for row in receipt.get("steps") or []:
        if isinstance(row, dict) and row.get("verdict") == "skip":
            sid = str(row.get("id"))
            if sid not in out and sid not in UNMERGEABLE_ROWS:
                out.append(sid)
    out.extend(r for r in deferred_rows(receipt) if r not in out)
    return out


def _run_refusal(run: dict[str, Any], named: Sequence[str], failed: Sequence[str]) -> str | None:
    extra = [s for s in named if s not in failed]
    if extra:
        return (
            "the --only run names %s, which the FAILED receipt did not fail or skip (it failed or skipped %s)"
            % (", ".join(extra), ", ".join(failed))
        )
    if run.get("status") == FAILED or failed_step_ids(run):
        return "the --only run has a failed row (%s)" % ", ".join(failed_step_ids(run) or ["?"])
    if _rows_of(run, "--"):
        return "the --only run stopped part-way (a `--` row)"
    if (run.get("teardown") or {}).get("ok") is not True:
        return "the --only run's teardown left resources behind"
    cls = (run.get("reason") or {}).get("class")
    if run.get("status") != NOT_VERIFIED or cls not in MERGEABLE_RUN_REASONS:
        return "the --only run ended %s (%s), not as a narrowed pass" % (run.get("status"), cls)
    for step in named:
        rows = _rows_of(run, step)
        if not rows:
            return "the --only run recorded no %s row" % step
        if any(r.get("verdict") != "ok" for r in rows):
            return "the --only run's %s rows are not all ok" % step
    return None


def _identity_mismatch(base: dict[str, Any], run: dict[str, Any]) -> str | None:
    if run.get("tree") != base.get("tree"):
        return "the --only run judged tree %s, not the FAILED receipt's tree %s" % (
            str(run.get("tree"))[:12],
            str(base.get("tree"))[:12],
        )
    if run.get("inputs") != base.get("inputs"):
        return "the --only run's inputs digest is not the FAILED receipt's"
    if run.get("dirty") is not False:
        return "the --only run's console tree was not clean (dirty=%s)" % run.get("dirty")
    if run.get("submodules") != base.get("submodules"):
        return "the --only run's submodule pointers, checkouts or modified flags are not the FAILED receipt's"
    built = build_of(run)
    if built is None or built != build_of(base):
        return (
            "the --only run's renet build %s is not the one the FAILED receipt was judged with (%s)"
            % (
                json.dumps(built, sort_keys=True),
                json.dumps(build_of(base), sort_keys=True),
            )
        )
    return None


def merge_refusal(base: dict[str, Any], run: dict[str, Any]) -> str | None:
    """Why the `--only` run record `run` may not merge into the receipt `base`, or None when it may (module docstring, THE `--only` MERGE). PURE."""
    named = run.get("only")
    if not (isinstance(named, list) and named and all(isinstance(s, str) for s in named)):
        refused = _base_refusal(base)
        return refused or "the run record names no --only steps, so it is not a --only run"
    refused = only_base_refusal(base, named)
    if refused is not None:
        return refused
    if run.get("runId") == base.get("runId") or any(
        isinstance(e, dict) and e.get("runId") == run.get("runId") for e in base.get("merged") or []
    ):
        return "run %s is already part of this receipt" % run.get("runId")
    return _run_refusal(run, named, repairable_step_ids(base)) or _identity_mismatch(base, run)


def merge_steps(
    base_steps: Sequence[dict[str, Any]],
    run_steps: Sequence[dict[str, Any]],
    named: Collection[str],
) -> list[dict[str, Any]]:
    """`base_steps` with every row of a `named` step replaced by the run's rows of that step, in place of the first base row of it; a named step the base has no row of (a leg it deferred under `vm_legs`) is appended, in the run's order."""
    out: list[dict[str, Any]] = []
    placed: set[str] = set()
    for row in base_steps:
        sid = str(row.get("id"))
        if sid not in named:
            out.append(dict(row))
            continue
        if sid not in placed:
            placed.add(sid)
            out.extend(dict(r) for r in run_steps if r.get("id") == sid)
    out.extend(dict(r) for r in run_steps if r.get("id") in named and r.get("id") not in placed)
    return out


def merge_entry(run: dict[str, Any]) -> dict[str, Any]:
    """The `merged` record of the `--only` run `run`."""
    return {
        "runId": run["runId"],
        "tree": run["tree"],
        "inputs": run["inputs"],
        "steps": sorted(run["only"]),
        "renet": build_of(run),
        "submodules": run["submodules"],
        "finishedAt": run.get("finishedAt"),
    }


# --------------------------------------------------------------------------- the VERIFIED chain (V2)


@dataclasses.dataclass(frozen=True)
class Chain:
    """What `admit` needs to follow a receipt's `trigger.verifiedBase`: the commit being judged, the sides changed between two commits, and the inputs digest of a tree."""

    tip: str
    touched: Callable[[str, str], Collection[str]]
    digest: Callable[[str], str | None]
    # The tree a commit names, so a receipt's claimed `verifiedBase.tree` is checked against its `head` rather than believed (review 3dd946ff.1). `chain_for`, the one production constructor, always sets it; only hand-built test chains leave it None.
    tree_of: Callable[[str], str | None] | None = None
    # Every tree the chain has already followed, so a cycle of any length reads as `chain-loop` (review 3dd946ff.3).
    seen: frozenset[str] = frozenset()
    # The per-phase digests of a tree (`surfaces.inputs_by`), so a base tree is judged with PER-PHASE ADMISSION too. None judges every link whole-tier.
    digest_by: Callable[[str], Mapping[str, str] | None] | None = None


def chain_for(root: pathlib.Path, tip: str) -> Chain:
    """The `Chain` of commit `tip` in the checkout at `root`, from the one trigger definition (`surfaces.changed_paths`, push mode, which charges every side an unknown range or a failed diff could reach)."""
    return Chain(
        tip,
        lambda old, new: frozenset(S.changed_paths(root, old, "push", new).sides),
        lambda tree: S.inputs(root, tree),
        lambda head: _tree_of(root, head),
        digest_by=lambda tree: S.inputs_by(root, tree),
    )


def _tree_of(root: pathlib.Path, head: str) -> str | None:
    """`head^{tree}` in the checkout at `root`, or None when git cannot resolve it."""
    try:
        out = subprocess.run(
            ["git", "-C", str(root), "rev-parse", "--verify", "--quiet", head + "^{tree}"],
            capture_output=True,
            text=True,
            timeout=30,
            check=False,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    if out.returncode != 0:
        return None
    return out.stdout.strip() or None


def verified_base_admits(root: pathlib.Path, merge_base: str) -> Callable[[str, str], bool]:
    """The predicate `surfaces.newest_verified_base` asks of each commit on the branch: True when `commit` (tree `tree`) has its own VERIFIED archive and `admit` admits it for the sides changed since `merge_base`, which is the push guard's own judgment of that tree."""

    def admitted(commit: str, tree: str) -> bool:
        own = read_archive(root, tree)
        if own is None or own.get("status") != VERIFIED:
            return False
        sides = frozenset(S.changed_paths(root, merge_base, "push", commit).sides)
        return admit(
            root,
            tree,
            S.inputs(root, tree),
            sides,
            chain_for(root, commit),
            inputs_by=S.inputs_by(root, tree),
        ).ok

    return admitted


def _candidates(root: pathlib.Path, tree: str) -> list[dict[str, Any]]:
    """The pushed tree's archive, then the latest receipt, then the newest other archives."""
    found: list[dict[str, Any]] = []
    for receipt in (read_archive(root, tree), read_latest(root)):
        if receipt is not None and receipt not in found:
            found.append(receipt)
    folder = receipt_dir(root)
    if folder.is_dir():
        others = sorted(
            (p for p in folder.glob("*.json") if p.name not in (LATEST, f"{tree}.json")),
            key=lambda p: p.stat().st_mtime,
            reverse=True,
        )
        for path in others[:ARCHIVE_SCAN_MAX]:
            receipt = _load(path)
            if receipt is not None and receipt not in found:
                found.append(receipt)
    return found


def _failed_step(receipt: dict[str, Any]) -> str:
    for step in receipt.get("steps", []):
        if isinstance(step, dict) and str(step.get("verdict", "")).upper().startswith("FAIL"):
            return f"{step.get('id')}: {step.get('desc', '')} ({step.get('evidence', '')})"
    reason = receipt.get("reason") or {}
    return f"{reason.get('class')}: {reason.get('detail', '')}"


def _phase_missing(receipt: dict[str, Any], sides: Collection[str]) -> Verdict | None:
    phases = receipt.get("phases") or {}
    for side in SIDES:
        if side in sides and not (phases.get(side) or {}).get("ran"):
            return Verdict(
                False,
                "phase-missing",
                f"the VERIFIED receipt did not run the {side} phase this push touches; run `npm run vm:check -- --changed`",
                receipt,
            )
    return None


def sides_surfaces(sides: Collection[str]) -> frozenset[str]:
    """The surfaces the VM phases `sides` cover."""
    return frozenset().union(*(S.MAP.phases[side] for side in sides if side in S.MAP.phases))


def _judge(
    receipt: dict[str, Any],
    tree: str,
    inputs_digest: str | None,
    sides: Collection[str],
    inputs_by: Mapping[str, str | None] | None = None,
) -> Verdict:
    status = receipt["status"]
    reason = receipt.get("reason") or {}
    if status == NOT_VERIFIED:
        return Verdict(
            False,
            "not-verified",
            f"the last vm:check was NOT_VERIFIED ({reason.get('class')}): {reason.get('detail', '')}",
            receipt,
        )
    if status == FAILED:
        return Verdict(
            False, "failed", f"the last vm:check FAILED at {_failed_step(receipt)}", receipt
        )
    same_tree = receipt["tree"] == tree
    same_inputs = bool(inputs_digest) and receipt["inputs"] == inputs_digest
    same_phases = not (same_tree or same_inputs) and R.phase_inputs_match(receipt, inputs_by, sides)
    if not (same_tree or same_inputs or same_phases):
        recorded = receipt.get(R.INPUTS_BY)
        moved = (
            [s for s in SIDES if s in sides and recorded.get(s) != inputs_by.get(s)]
            if inputs_by and isinstance(recorded, dict)
            else []
        )
        per_phase = f"; its {' and '.join(moved)} phase inputs differ too" if moved else ""
        return Verdict(
            False,
            "other-inputs",
            f"the VERIFIED receipt (tree {receipt['tree'][:12]}) was taken with other trigger inputs than tree {tree[:12]}{per_phase}",
            receipt,
        )
    missing = _phase_missing(receipt, sides)
    if missing is not None:
        return missing
    refused = R.identity_refusal(receipt, sides_surfaces(sides))
    if refused is not None:
        return refused
    if same_phases:
        return Verdict(
            True,
            "ok",
            f"VERIFIED receipt {receipt['runId']} (tree {receipt['tree'][:12]}) covers the {' and '.join(s for s in SIDES if s in sides)} phase inputs of tree {tree[:12]}",
            receipt,
        )
    return Verdict(
        True, "ok", f"VERIFIED receipt {receipt['runId']} covers tree {tree[:12]}", receipt
    )


def full_proof(receipt: dict[str, Any] | None, head: str) -> tuple[bool, str]:
    """`(ok, why)`: whether `receipt` is one full VERIFIED proof of commit `head`: VERIFIED, of that head, and dropping no side the change touched (a full run, a narrowed pair, or a `--sides` run that named every touched side). The proof cycle asks it after the renet run that should have paired with the account run. PURE."""
    if receipt is None:
        return False, "no receipt is archived for the snapshot tree"
    run_id = receipt.get("runId")
    if receipt.get("status") != VERIFIED:
        return False, "receipt %s is %s" % (run_id, receipt.get("status"))
    if receipt.get("head") != head:
        return False, "receipt %s proved %s, not %s" % (
            run_id,
            str(receipt.get("head"))[:12],
            head[:12],
        )
    dropped = narrowed_dropped(receipt)
    if dropped:
        return False, "receipt %s dropped the %s phase with --sides" % (
            run_id,
            " and ".join(sorted(dropped)),
        )
    how = "a narrowed pair" if PAIRED in receipt else "one run"
    return True, "receipt %s proves %s whole (%s)" % (run_id, head[:12], how)


def _ran_sides(receipt: dict[str, Any]) -> frozenset[str]:
    phases = receipt.get("phases") or {}
    return frozenset(s for s in SIDES if (phases.get(s) or {}).get("ran"))


def ran_sides(receipt: dict[str, Any]) -> frozenset[str]:
    """The sides whose phase `receipt` ran."""
    return _ran_sides(receipt)


def _chained(
    root: pathlib.Path,
    receipt: dict[str, Any],
    tree: str,
    sides: Collection[str],
    chain: Chain,
    depth: int,
    stand_in: Callable[[dict[str, Any]], str] | None = None,
) -> Verdict | None:
    """The verdict of a VERIFIED `receipt` for `tree` that did not run every side in `sides`, read through its `trigger.verifiedBase`; None when it names no base, so its `phase-missing` stands. `stand_in` judges the base link too (`admit`)."""
    base = (receipt.get("trigger") or {}).get("verifiedBase")
    if not isinstance(base, dict):
        return None
    run_id = receipt.get("runId")
    missing = frozenset(s for s in sides if s not in _ran_sides(receipt))
    head, base_tree = str(base.get("head")), str(base.get("tree"))
    if depth >= CHAIN_MAX:
        return Verdict(
            False,
            "chain-too-long",
            "the VERIFIED chain from tree %s is longer than %d links; run `npm run vm:check -- --changed`"
            % (tree[:12], CHAIN_MAX),
            receipt,
        )
    if base_tree in (tree, receipt.get("tree")) or base_tree in chain.seen:
        return Verdict(
            False,
            "chain-loop",
            "receipt %s names a tree already in its VERIFIED chain as its base" % run_id,
            receipt,
        )
    if chain.tree_of is not None and chain.tree_of(head) != base_tree:
        return Verdict(
            False,
            "chain-broken",
            "receipt %s names VERIFIED base %s with tree %s, but that commit's tree is %s"
            % (run_id, head[:12], base_tree[:12], (chain.tree_of(head) or "unresolvable")[:12]),
            receipt,
        )
    moved = sorted(missing & frozenset(chain.touched(head, chain.tip)))
    if moved:
        return Verdict(
            False,
            "chain-touched",
            "the %s side changed since the VERIFIED base %s and receipt %s did not run its phase; run `npm run vm:check -- --changed`"
            % (" and ".join(moved), head[:12], run_id),
            receipt,
        )
    narrowed = sorted(missing & narrowed_dropped(receipt))
    if narrowed:
        return Verdict(
            False,
            "chain-narrowed",
            "receipt %s dropped the %s phase with --sides, so it leaves nothing to its VERIFIED base %s; run `npm run vm:check -- --changed`"
            % (run_id, " and ".join(narrowed), head[:12]),
            receipt,
        )
    refused = R.identity_refusal(receipt, sides_surfaces(frozenset(sides) - missing))
    if refused is not None:
        return refused
    under = admit(
        root,
        base_tree,
        chain.digest(base_tree),
        missing,
        Chain(
            head,
            chain.touched,
            chain.digest,
            chain.tree_of,
            chain.seen | {tree},
            chain.digest_by,
        ),
        depth + 1,
        inputs_by=chain.digest_by(base_tree) if chain.digest_by is not None else None,
        stand_in=stand_in,
    )
    if not under.ok:
        return Verdict(
            False,
            "chain-broken",
            "receipt %s leaves the %s phase to its VERIFIED base %s, which does not cover it: [%s] %s"
            % (run_id, " and ".join(sorted(missing)), base_tree[:12], under.code, under.message),
            receipt,
        )
    return Verdict(
        True,
        "ok",
        "VERIFIED receipt %s covers tree %s, and the %s phase rides its base: %s"
        % (run_id, tree[:12], " and ".join(sorted(missing)), under.message),
        receipt,
    )


def admit(
    root: pathlib.Path,
    tree: str,
    inputs_digest: str | None,
    sides: Collection[str],
    chain: Chain | None = None,
    _depth: int = 0,
    *,
    inputs_by: Mapping[str, str | None] | None = None,
    stand_in: Callable[[dict[str, Any]], str] | None = None,
    product_only: bool = False,
    product_by: Mapping[str, str | None] | None = None,
) -> Verdict:
    """The guard's verdict for pushing `tree` whose trigger digest is `inputs_digest` and whose trigger hits fall on `sides`.

    `inputs_by` is the tree's per-phase digests (`surfaces.inputs_by`); with it a receipt whose `inputsBy` equals them on every charged side matches as a tree match does (module docstring, PER-PHASE ADMISSION). Without it, every receipt is judged whole-tier.

    `stand_in`, given by the ready flip and the merge, judges the legs an admitting receipt deferred under `vm_legs=github` (module docstring, THE `vm_legs` SETTING): a non-empty answer turns that receipt's admission into `legs-deferred`, on every link of a VERIFIED chain. Without it a deferred leg is no refusal.

    `product_only`, given only by the live recorder and the proof cycle's ladder judge, then admits a VERIFIED candidate the inputs refuse when its product digests equal the tree's (`product_by`, default `surfaces.product_by` of `tree`) on every charged side, with the code `instrument-stale` (module docstring, INSTRUMENT-STALE ADMISSION).

    Any candidate that admits wins. With a `chain`, a VERIFIED candidate that is `phase-missing` is judged again through its `trigger.verifiedBase` (module docstring, THE VERIFIED CHAIN), and that verdict replaces its own. Otherwise the refusal comes from the first candidate: the tree's own archive, then the latest receipt, then the newest other archives.
    """
    candidates = _candidates(root, tree)
    if not candidates:
        return Verdict(False, "no-receipt", f"no vm:check receipt exists for tree {tree[:12]}")
    verdicts = [
        _stood_in(_judge(c, tree, inputs_digest, sides, inputs_by), stand_in) for c in candidates
    ]
    for verdict in verdicts:
        if verdict.ok:
            return verdict
    if product_only:
        stale = _instrument_stale(root, tree, candidates, verdicts, sides, product_by, stand_in)
        if stale is not None:
            return stale
    if chain is not None:
        for n, (receipt, verdict) in enumerate(zip(candidates, verdicts, strict=True)):
            if verdict.code != "phase-missing":
                continue
            chained = _stood_in(
                _chained(root, receipt, tree, sides, chain, _depth, stand_in), stand_in
            )
            if chained is None:
                continue
            if chained.ok:
                return chained
            verdicts[n] = chained
    return verdicts[0]


def _instrument_stale(
    root: pathlib.Path,
    tree: str,
    candidates: Sequence[dict[str, Any]],
    verdicts: Sequence[Verdict | None],
    sides: Collection[str],
    product_by: Mapping[str, str | None] | None,
    stand_in: Callable[[dict[str, Any]], str] | None,
) -> Verdict | None:
    """The first `other-inputs` candidate whose product digests equal the tree's on every charged side and that admits as a same-tree receipt for `sides` (phases run, identity sound), as an `instrument-stale` admission; None when none does."""
    charged = [s for s in SIDES if s in sides]
    if not charged:
        return None
    mine = product_by if product_by is not None else S.product_by(root, tree)
    if not mine or not all(mine.get(s) for s in charged):
        return None
    for receipt, verdict in zip(candidates, verdicts, strict=True):
        if verdict is None or verdict.code != "other-inputs":
            continue
        recorded = receipt.get(PRODUCT_BY)
        if not isinstance(recorded, dict) or _product_by_errors(receipt):
            continue
        if any(recorded.get(s) != mine.get(s) for s in charged):
            continue
        same = _stood_in(_judge(receipt, str(receipt["tree"]), None, sides), stand_in)
        if same is None or not same.ok:
            continue
        return Verdict(
            True,
            INSTRUMENT_STALE,
            "VERIFIED receipt %s (tree %s) covers the %s product inputs of tree %s; only drill scripts (tiers.vm.instrument) moved since, so a full run is still owed before merge"
            % (receipt["runId"], str(receipt["tree"])[:12], " and ".join(charged), tree[:12]),
            receipt,
        )
    return None


@overload
def _stood_in(verdict: Verdict, stand_in: Callable[[dict[str, Any]], str] | None) -> Verdict: ...


@overload
def _stood_in(
    verdict: Verdict | None, stand_in: Callable[[dict[str, Any]], str] | None
) -> Verdict | None: ...


def _stood_in(
    verdict: Verdict | None, stand_in: Callable[[dict[str, Any]], str] | None
) -> Verdict | None:
    """`verdict`, or `legs-deferred` when it admits a receipt whose deferred legs `stand_in` does not stand in for."""
    if verdict is None or not verdict.ok or stand_in is None or verdict.receipt is None:
        return verdict
    if not deferred_legs(verdict.receipt):
        return verdict
    why = stand_in(verdict.receipt)
    if not why:
        return verdict
    return Verdict(
        False,
        "legs-deferred",
        "receipt %s admits tree, but %s" % (verdict.receipt.get("runId"), why),
        verdict.receipt,
    )


# --------------------------------------------------------------------------- the A1 leg

# THE A1 LEG (agent/plans/PLAN-proof-tree.md D1). The account vitest suites A1.1 and A1.2 are ci:quick gates already (`tiers.vm.a1_gates` of proof-tiers.json names the gate of each step), so vm:check judges them as a receipt leg against the ci:quick receipts, the way the backup leg is judged against the backup-check receipt, and runs them only when no receipt covers them. A gate is COVERED by a ci:quick receipt (schema 2: `.ci/cache/receipts/<tree>.json` first, then `.ci/cache/prepush-receipt.json`, then the newest other archives) whose entry for it has verdict `ok` and either judged this very tree (`headTree`) or recorded inputs that are byte-equal at this tree: its `defHash` (the lock entry at this tree plus the npm script texts) and its `filesHash` (the recorded globs, leaf files and name-shaped inputs hashed over this tree), and the same for every producer it `needs`. Both are recomputed with the push guard's own helpers (`block_unverified_push.v2_*`, the rule that guard applies to a carried verdict), never a copy. The salt (node and python versions, platform) is not recomputed: `.devcontainer/toolchain.env`, which pins both, is a global input of every gate and so is inside each `filesHash`. A receipt at this very tree that judged the gate anything but ok ends the scan uncovered, so an older green at byte-equal inputs never outvotes it. Each step is judged on its own: vm:check carries every covered step and runs the rest.
CI_QUICK_LATEST = ".ci/cache/prepush-receipt.json"
CI_QUICK_ARCHIVE = ".ci/cache/receipts"
CI_QUICK_SCHEMA = 2
CI_QUICK_OK = "ok"
# How `legs.A1` says the suites were proven: `ci-quick` (every mapped gate covered, so no vitest suite ran) or `ran` (this run ran at least one of them); a `ran` leg names in `carried` (`{step: tree}`) each mapped step a ci:quick receipt still covered, whose suite did not run.
LEG_CI_QUICK = "ci-quick"
LEG_RAN = "ran"
# How `legs.renet` says the renet phase was proven from an earlier VERIFIED receipt (PER-LEG REUSE below).
LEG_REUSED = "reused"
LEG_SOURCES = (LEG_CI_QUICK, LEG_RAN, LEG_REUSED)
# The deepest `needs` chain followed when comparing a covered gate's producers.
NEEDS_DEPTH_MAX = 8


@dataclasses.dataclass(frozen=True)
class GateCover:
    """Whether one ci:quick gate is covered at a tree: `receipt` is the `headTree` of the covering receipt and `how` is `tree` or `inputs`; both are empty when `why` says why nothing covers it."""

    gate: str
    receipt: str = ""
    how: str = ""
    why: str = ""

    @property
    def ok(self) -> bool:
        return bool(self.receipt)


def a1_gates(raw: Mapping[str, Any] | None = None) -> dict[str, str]:
    """`tiers.vm.a1_gates`: A1 step id to the ci:quick gate that runs the same suite. Raises S.MapError on a missing or malformed table, so a map edit cannot quietly put the suites back to running unjudged."""
    if raw is None:
        raw = json.loads(S.MAP_PATH.read_text(encoding="utf-8"))
    table = ((raw.get("tiers") or {}).get("vm") or {}).get("a1_gates")
    if not isinstance(table, dict) or not table:
        raise S.MapError("tiers.vm.a1_gates is missing or empty")
    for step, gate in table.items():
        if not (isinstance(step, str) and step.startswith("A1.")):
            raise S.MapError(f"tiers.vm.a1_gates names {step!r}, which is not an A1 step")
        if not (isinstance(gate, str) and gate):
            raise S.MapError(f"tiers.vm.a1_gates.{step} names no gate")
    return dict(table)


def _push_guard() -> Any:
    """The push guard `block_unverified_push`, imported from this checkout's `.claude` (as `release.local_gates` does), for its input-hash twins."""
    paths.on_sys_path(paths.repo_root() / ".claude")
    return importlib.import_module("rediacc_hooks.guards.block_unverified_push")


def _read_doc(path: pathlib.Path) -> dict[str, Any] | None:
    try:
        doc = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return doc if isinstance(doc, dict) and doc.get("schema") == CI_QUICK_SCHEMA else None


def ci_quick_receipts(root: pathlib.Path, tree: str) -> list[dict[str, Any]]:
    """The ci:quick receipts under `root` that may speak for `tree`: its own archive, the latest receipt, then the newest other archives (at most ARCHIVE_SCAN_MAX). Unreadable and other-schema files are skipped."""
    archive = root / CI_QUICK_ARCHIVE
    found_paths = [archive / f"{tree}.json", root / CI_QUICK_LATEST]
    if archive.is_dir():
        found_paths.extend(
            sorted(
                (p for p in archive.glob("*.json") if p.name != f"{tree}.json"),
                key=lambda p: p.stat().st_mtime,
                reverse=True,
            )[:ARCHIVE_SCAN_MAX]
        )
    found: list[dict[str, Any]] = []
    for path in found_paths:
        doc = _read_doc(path) if path.is_file() else None
        if doc is not None and doc not in found:
            found.append(doc)
    return found


class _AtTree:
    """What `tree` holds for the input comparison, each read once: the lock by id, the package.json scripts, the `ls-tree` entries and every files hash computed."""

    def __init__(self, guard: Any, root: pathlib.Path, tree: str) -> None:
        self.guard = guard
        self.root = str(root)
        self.tree = tree
        self._lock: dict[str, dict[str, Any]] | None = None
        self._scripts: dict[str, str] | None = None
        self._entries: list[Any] | None = None
        self.files: dict[str, Any] = {}

    def lock(self) -> dict[str, dict[str, Any]]:
        if self._lock is None:
            text = self.guard._show_at(self.root, self.tree, self.guard.LOCK_REL)
            try:
                doc = json.loads(text) if text else []
            except ValueError:
                doc = []
            self._lock = {
                g["id"]: g
                for g in (doc if isinstance(doc, list) else [])
                if isinstance(g, dict) and isinstance(g.get("id"), str)
            }
        return self._lock

    def scripts(self) -> dict[str, str]:
        if self._scripts is None:
            text = self.guard._show_at(self.root, self.tree, "package.json")
            try:
                got = json.loads(text).get("scripts", {}) if text else {}
            except (ValueError, AttributeError):
                got = {}
            self._scripts = got if isinstance(got, dict) else {}
        return self._scripts

    def entries(self) -> list[Any]:
        if self._entries is None:
            self._entries = self.guard.v2_ls_tree(self.root, self.tree)
        return self._entries


def _inputs_differ(
    at: _AtTree,
    gates: Mapping[str, Any],
    gid: str,
    depth: int = 0,
    seen: frozenset[str] = frozenset(),
) -> str:
    """Why the inputs `gates[gid]` recorded are not the inputs of `gid` at `at.tree` (its own, then each `needs` producer's), or '' when they are byte-equal."""
    guard = at.guard
    entry = gates.get(gid)
    if not isinstance(entry, dict):
        return f"the receipt has no entry for {gid}"
    lock_entry = at.lock().get(gid)
    if lock_entry is None:
        return f"{gid} is not in {guard.LOCK_REL} at this tree"
    inputs = entry.get("inputs")
    if not isinstance(inputs, dict):
        return f"{gid} records no inputs"
    names = inputs.get("scripts") or []
    texts = at.scripts()
    if not isinstance(names, list) or any(n not in texts for n in names):
        return f"a script {gid} ran is absent from package.json at this tree"
    if guard.v2_def_hash(lock_entry, {n: texts[n] for n in names}) != entry.get("defHash"):
        return f"{gid}: defHash differs (the gate or its scripts changed)"
    globs = inputs.get("globs") or []
    files = inputs.get("files") or []
    named = {f: inputs.get(f) or [] for f in ("lists", "names", "refs")}
    key = json.dumps([globs, files, named], sort_keys=True)
    if key not in at.files:
        extras, unresolved = guard.v2_extra_lines(
            at.entries(), named["lists"], named["names"], named["refs"], root=at.root
        )
        at.files[key] = (
            ("unresolved", unresolved)
            if unresolved is not None
            else guard.v2_files_hash(guard.v2_input_lines(at.entries(), globs, files), extras)
        )
    if isinstance(at.files[key], tuple):
        return f"{gid}: inputs.refs names {at.files[key][1]}, which resolves to no commit"
    if at.files[key] != entry.get("filesHash"):
        return f"{gid}: filesHash differs (an input changed)"
    for need in lock_entry.get("needs") or ():
        if need in seen or depth >= NEEDS_DEPTH_MAX:
            return f"{gid}: the needs chain through {need} loops or is too deep"
        why = _inputs_differ(at, gates, need, depth + 1, seen | {gid})
        if why:
            return f"{gid} needs {need}: {why}"
    return ""


def ci_quick_cover(
    root: pathlib.Path,
    tree: str,
    gate: str,
    receipts: Sequence[dict[str, Any]] | None = None,
    at: _AtTree | None = None,
) -> GateCover:
    """Whether a ci:quick receipt under `root` covers `gate` at `tree` (THE A1 LEG above). The first receipt that covers it wins; otherwise `why` carries the first refusal."""
    if receipts is None:
        receipts = ci_quick_receipts(root, tree)
    if not receipts:
        return GateCover(
            gate, why=f"no ci:quick receipt in {CI_QUICK_ARCHIVE} or {CI_QUICK_LATEST}"
        )
    first = ""
    for doc in receipts:
        gates = doc.get("gates")
        entry = gates.get(gate) if isinstance(gates, dict) else None
        named = str(doc.get("headTree"))[:12]
        if not isinstance(entry, dict):
            first = first or f"receipt {named} has no verdict for {gate}"
            continue
        if entry.get("verdict") != CI_QUICK_OK:
            if doc.get("headTree") == tree:
                # On any doubt the suite runs: a red at this very tree is not outvoted by an older green at byte-equal inputs, since a flaky red is still a red.
                return GateCover(
                    gate,
                    why=f"receipt {named} judged {gate} {entry.get('verdict')} at this very tree",
                )
            first = first or f"receipt {named} judged {gate} {entry.get('verdict')}"
            continue
        head_tree = doc.get("headTree")
        if not (isinstance(head_tree, str) and _TREE.match(head_tree)):
            continue
        if head_tree == tree:
            return GateCover(gate, head_tree, "tree")
        if at is None:
            at = _AtTree(_push_guard(), root, tree)
        why = _inputs_differ(at, gates if isinstance(gates, dict) else {}, gate)
        if not why:
            return GateCover(gate, head_tree, "inputs")
        first = first or f"receipt {named}: {why}"
    return GateCover(gate, why=first or f"no ci:quick receipt judged {gate} ok")


def a1_leg(root: pathlib.Path, tree: str, gates: Mapping[str, str]) -> dict[str, GateCover]:
    """`{step: GateCover}` for each A1 step of `gates` (`a1_gates`), judged against the ci:quick receipts under `root`; one read of the receipts and of the tree serves every step."""
    receipts = ci_quick_receipts(root, tree)
    at = _AtTree(_push_guard(), root, tree) if receipts else None
    return {step: ci_quick_cover(root, tree, gate, receipts, at) for step, gate in gates.items()}


def _legs_errors(receipt: dict[str, Any]) -> list[str]:
    """`legs`, when present: per leg `{source: ci-quick, receipt: {step: tree}}` or `{source: ran, run: <runId>}` (optionally with `carried: {step: tree}`)."""
    if "legs" not in receipt:
        return []
    legs = receipt["legs"]
    if not isinstance(legs, dict):
        return ["legs is not an object"]
    errors: list[str] = []
    for name, leg in legs.items():
        where = f"legs.{name}"
        if not isinstance(leg, dict) or leg.get("source") not in LEG_SOURCES:
            errors.append(f"{where}.source is not one of {', '.join(LEG_SOURCES)}")
            continue
        if leg["source"] == LEG_CI_QUICK:
            covered = leg.get("receipt")
            if not (
                isinstance(covered, dict)
                and covered
                and all(isinstance(t, str) and _TREE.match(t) for t in covered.values())
            ):
                errors.append(f"{where}.receipt names no receipt tree per step")
            continue
        if leg["source"] == LEG_REUSED:
            if _source_ref(leg.get("receipt")) is None:
                errors.append(f"{where}.receipt names no source receipt (runId and tree)")
            if not _is_leg_key(leg.get("key")):
                errors.append(f"{where}.key is not {{{', '.join(RENET_KEY_FIELDS)}}} of sha256s")
            continue
        if not (isinstance(leg.get("run"), str) and leg["run"]):
            errors.append(f"{where}.run names no run")
        if "carried" in leg:
            carried = leg["carried"]
            if not (
                isinstance(carried, dict)
                and carried
                and all(isinstance(t, str) and _TREE.match(t) for t in carried.values())
            ):
                errors.append(f"{where}.carried names no receipt tree per step")
        if "key" in leg and not _is_leg_key(leg["key"]):
            errors.append(f"{where}.key is not {{{', '.join(RENET_KEY_FIELDS)}}} of sha256s")
    return errors


# --------------------------------------------------------------------------- per-leg reuse

# PER-LEG REUSE (agent/plans/PLAN-proof-tree.md D8). Every renet phase step (P5, V1.1-V1.7, U1 and the extra drills) drives the CLI's remote code against the renet binary on the worker, so the renet leg is keyed on exactly those two inputs: `renetSha256`, the sha256 of the `bin/renet` this run built (it stands for the whole renet surface, which lives in the submodule), and `cliRemote`, the inputs digest of the renet phase's other surfaces (cli-remote) plus the renet phase's own instrument (the drill files that run the legs). An account-only commit moves neither, so it leaves the key as it was while the whole-tier `inputs` moves. A run that runs the legs records `legs.renet = {source: ran, run, key}`; a later run whose key is equal to the key of a VERIFIED receipt that ran the renet phase records its renet rows from that receipt (`legs.renet = {source: reused, receipt: {runId, tree}, key}`) and runs none of them. A reused leg always names the receipt whose run ran the legs: reusing a receipt that itself reused names the original. No key (no binary, an unreadable digest) is no reuse, and a receipt without a key is never a source.
RENET_LEG = "renet"
RENET_KEY_FIELDS = ("renetSha256", "cliRemote")
_SHA256 = re.compile(r"^[0-9a-f]{64}$")
# The surface the binary's sha256 stands for: its globs are all inside the renet submodule.
_BINARY_SURFACE = S.SIDE_RENET_SURFACE


def _is_leg_key(value: object) -> bool:
    return (
        isinstance(value, dict)
        and set(value) == set(RENET_KEY_FIELDS)
        and all(isinstance(value[f], str) and _SHA256.match(value[f]) for f in RENET_KEY_FIELDS)
    )


def _source_ref(value: object) -> dict[str, str] | None:
    """`{runId, tree}` when `value` is a well-formed source receipt reference, else None."""
    if not isinstance(value, dict):
        return None
    run_id, tree = value.get("runId"), value.get("tree")
    if not (isinstance(run_id, str) and run_id and isinstance(tree, str) and _TREE.match(tree)):
        return None
    return {"runId": run_id, "tree": tree}


def renet_leg_surfaces() -> tuple[str, ...]:
    """The renet phase's surfaces the binary's sha256 does not stand for (cli-remote), sorted."""
    return tuple(sorted(set(S.MAP.phases[S.SIDE_RENET]) - {_BINARY_SURFACE}))


def renet_leg_key(
    root: pathlib.Path, renet_sha256: str, tree: str | None = None
) -> dict[str, str] | None:
    """The renet leg's reuse key at `root` (the worktree, or `tree`): `{renetSha256, cliRemote}`. None when `renet_sha256` is no sha256 (no binary) or the digest cannot be computed, so nothing is reused."""
    if not (isinstance(renet_sha256, str) and _SHA256.match(renet_sha256)):
        return None
    digest = S.inputs(root, tree, renet_leg_surfaces(), S.phase_instrument(S.SIDE_RENET))
    if not digest:
        return None
    return {"renetSha256": renet_sha256, "cliRemote": digest}


_KEY_WORDS = {"renetSha256": "renet sha256", "cliRemote": "cli-remote digest"}


def renet_leg_source(
    root: pathlib.Path, key: Mapping[str, str] | None
) -> tuple[dict[str, str] | None, str]:
    """(source, why): the `{runId, tree}` of the run whose renet legs a run keyed `key` may reuse, from the newest VERIFIED receipt under `root` that ran the renet phase with an equal `legs.renet.key`; None and the reason when there is none. The latest receipt is read first, then the newest archives (`_candidates`)."""
    if key is None or not _is_leg_key(key):
        return None, "no renet leg key"
    nearest: tuple[dict[str, Any], Any] | None = None
    for receipt in _candidates(root, ""):
        if receipt["status"] != VERIFIED or RENET_LEG not in _ran_sides(receipt):
            continue
        leg = (receipt.get("legs") or {}).get(RENET_LEG)
        if not isinstance(leg, dict):
            continue
        recorded = leg.get("key")
        if not _is_leg_key(recorded):
            continue
        if recorded != dict(key):
            nearest = nearest or (receipt, recorded)
            continue
        if leg.get("source") == LEG_REUSED:
            source = _source_ref(leg.get("receipt"))
            if source is None:
                continue
        else:
            source = {"runId": receipt["runId"], "tree": receipt["tree"]}
        return (
            source,
            "VERIFIED receipt %s (tree %s) ran the renet legs at renet sha256 %s and cli-remote digest %s"
            % (
                source["runId"],
                source["tree"][:12],
                key["renetSha256"][:12],
                key["cliRemote"][:12],
            ),
        )
    if nearest is None:
        return None, "no VERIFIED receipt ran the renet phase with a renet leg key"
    receipt, recorded = nearest
    moved = [f for f in RENET_KEY_FIELDS if recorded[f] != key[f]]
    return None, "the newest VERIFIED renet run %s (tree %s) has another %s (%s)" % (
        receipt["runId"],
        receipt["tree"][:12],
        " and ".join(_KEY_WORDS[f] for f in moved),
        "; ".join("%s then, %s now" % (recorded[f][:12], key[f][:12]) for f in moved),
    )
