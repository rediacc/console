"""`./run.sh enterprise proof <verb>`: the claims each live box of agent/plans/PLAN-enterprise-isolation.md must see hold (box P1).

ONE VERB PER LIVE BOX. `signer` (V1), `region-loss` (V2), `add` (V3), `routing` (V4), `release` (V5), `replay` (V6), `proxy` (V7), `cost` (V8), `renet` (V9), `github` (V10), `remove` (V11) and `keys` (X1). Each verb is a fixed list of claims over a `Lab`, the live world the proof drives. A claim that does not hold is printed `BROKEN` with what was seen, and the verb exits 1. A verb that records no claim at all also exits 1, because a proof that checked nothing is not a pass.

EVERY REFUSAL HAS A CONTROL. A claim that something is refused is paired with the same request admitted where it should be: a token refused by the other company's Worker is first accepted by its own, a scope case refused by a signer sits beside a legitimate licence that signer issues. Without the control, a dead signer or a wrong host would pass every refusal claim.

WHAT IS BROKEN IS PUT BACK. `signer` stops a signer, `region-loss` cuts a region (on bench, us and then eu) and `proxy` sets an allowlist; each restores in a `finally`, and a restore that fails is itself a broken claim, so a run never leaves bench quietly degraded. `signer` and `region-loss` restore through `_restore`: start the signer (or restore the region), settle until the caller is signed for again, start once more if it is not, and claim `<caller>: bench signing is restored`; a broken one names the `deploy_signer --target` run that puts bench back.

A STATE CHANGE IS SETTLED, NOT SAMPLED. Cloudflare propagates a signer's stop and start over seconds: on 2026-11-12 one issue call right after the stop was still admitted. A claim whose answer a stop, a cut or a restart changes therefore goes through `settle`, which asks again every `SETTLE_INTERVAL_S` until the answer is the one claimed or `SETTLE_S` pass, and judges the last answer; a broken one names the wait. A claim the change must not move (the us company issuing and renewing with eu cut) is sampled once, so a refusal there is judged as it comes.

A LAB ERROR IS A BROKEN CLAIM, NOT A TRACEBACK. A lab raises `LabError` (or an OS, value, lookup or timeout error) when a live step fails; the verb records it as broken under the claim it was serving and still restores. Any other exception is a defect in the proof or the lab and propagates.

NAMES STAY OUT OF THE OUTPUT. Companies are printed by their opaque `c<hex>` id, and every claim and detail passes `Proof.hide`, which masks the labels, owner domains and hosts a verb registered; a record whose company is not an opaque id is printed by its position, never its value. `github` compares the run's logs and API answers against the fake company's name and hosts and, on a hit, prints the surface and the word's position in the list, never the word.

THE LAB. `Lab` is the protocol the verbs need. The live binding is `rediacc_ci.enterprise.lab.build(bench=...)`, built over the add, lifecycle, deploy and ring modules (boxes C1, C2, D1, K2, S2); until that module exists, `main` exits 2 and names it rather than claiming anything. The tests drive every verb through a recording fake.

EXIT CODES. 0 at least one claim held and none is broken (a skipped claim is reported and counted, and is neither held nor broken); 1 a claim is broken, or none held (none recorded, or every one skipped); 2 the proof could not start (usage, a verb run off bench, no live lab).
"""

from __future__ import annotations

import argparse
import contextlib
import dataclasses
import datetime
import functools
import importlib
import os
import pathlib
import re
import sys
import time
from typing import TYPE_CHECKING, Protocol

from rediacc_ci import paths
from rediacc_ci.core import resource_lock, toolchain
from rediacc_ci.ops import bench_production
from rediacc_ci.well_known import INFRA_DOMAIN

if TYPE_CHECKING:
    from collections.abc import Callable, Iterable, Sequence

SELF = "rediacc_ci.enterprise.proof"
LAB_MODULE = "rediacc_ci.enterprise.lab"
PRIVATE_KEY = "ACCOUNT_ED25519_PRIVATE_KEY"
# packages/shared/src/subscription/constants.ts LICENSE_RENEW_PATH; the one path the allowlist exempts.
LICENSE_RENEW_PATH = "/account/api/v1/licenses/renew"
OPAQUE_ID = re.compile(r"^c[0-9a-f]{6,}$")
HTTP_FORBIDDEN = 403
# TEST-NET-1 (RFC 5737): no request comes from it, so an allowlist naming only it puts this machine off the list.
FOREIGN_IP = "192.0.2.10"

# The signer scope matrix of box S1: each is refused with its code, beside a legitimate licence and certificate that are issued.
# The codes are private/account/src/services/license-signer.service.ts SignerRefusal, mirrored by signer-probe.service.ts.
SCOPE_CODES: dict[str, str] = {
    "foreign-subscription": "SIGNER_FOREIGN_SUBSCRIPTION",
    "wrong-host": "SIGNER_WRONG_HOST",
    "over-limit": "SIGNER_OVER_LIMIT",
    "suspended": "SIGNER_SUSPENDED",
    "raw-bytes": "SIGNER_REQUEST_MALFORMED",
    "shared-enterprise": "SIGNER_PLAN_FORBIDDEN",
    "certificate-over-ceiling": "SIGNER_CERT_OVER_CEILING",
}
SCOPE_CASES: tuple[str, ...] = tuple(SCOPE_CODES)
# The cases a company caller (binding props `tier: enterprise`) is asked, mirroring signer-probe.service.ts SIGNER_PROBE_COMPANY_SCOPE_CASES. Its probe builds every request on the company's one subscription, so `suspended` (only the company's control row suspends it) and `shared-enterprise` (a company may sign ENTERPRISE) have no request.
COMPANY_SCOPE_CODES: dict[str, str] = {
    case: SCOPE_CODES[case]
    for case in (
        "foreign-subscription",
        "wrong-host",
        "over-limit",
        "raw-bytes",
        "certificate-over-ceiling",
    )
}
# The named error an account server answers when its signer is out of reach (private/account/src/services/signer-client.ts).
SIGNER_UNAVAILABLE = "SIGNER_UNAVAILABLE"
REPLAY_KINDS: tuple[str, ...] = ("session", "api-token", "config-token", "e2e-envelope")
GITHUB_SURFACES: tuple[str, ...] = ("logs", "jobs-api", "run-api", "step-summary")
RELEASE_RINGS: tuple[str, ...] = ("canary", "small", "medium", "large")
# The figures in the plan's *Limits*, which came through a summarizing tool; `cost` re-reads them.
PLAN_LIMITS: dict[str, int] = {"workers_scripts": 500, "routes_per_zone": 1000}
NOT_PROVEN_ON_BENCH: tuple[str, ...] = (
    "a real network partition between Cloudflare regions",
    "a D1 primary outage",
    "a failure of Cloudflare's control plane",
)
# What the one-region bench form of `region-loss` cannot prove beyond NOT_PROVEN_ON_BENCH. While only one bench region is deployable (regions.json `bench.deployable`; `lab.bench_company_regions()` names one), no company can sit in a second region beside the eu one, and signer-bench-us has no caller. Once two bench regions are deployable the two-region form (`_region_loss_bench_placed`) places a company in each and these gaps do not apply.
BENCH_REGION_LOSS_GAPS: tuple[str, ...] = (
    (
        "cross-region placement: a company placed in a second region (its Workers, D1 and buckets "
        "there, bound to that region's signer) keeps issuing and renewing while eu is lost; bench "
        "places companies in eu only, so the survivor is the eu company with the us signer cut"
    ),
    (
        "signer-bench-us signing after its restore: no bench caller binds it, so the restore is "
        "read from its secret list holding the private key again, not from a renewal"
    ),
)
# Why `signer` asks a company Worker nothing when its company has no control scope row (the lab's `unscoped_callers`).
UNSCOPED_SKIP = (
    "its company has no scope row in its control database (onboarded before onboarding wrote it), so its "
    "signer answers SIGNER_UNKNOWN_COMPANY to every request; export it and remove it with --delete-data, "
    "then add it again"
)
# Why `signer` asks a company Worker nothing when its company row outlives its account Worker (the lab's `gone_callers`).
GONE_SKIP = (
    "its account Worker no longer exists (an interrupted `enterprise remove` deleted it before the "
    "company row turned removed); rerun `enterprise remove` for it"
)
# Why `signer` asks a company Worker nothing when it does not run the version edge runs: a company Worker keeps the code it was first deployed with until `enterprise release` redeploys it (`deploy_bench` redeploys account-bench only), so an older one answers for an older signer contract.
STALE_SKIP = (
    "its Worker runs %s, not the %s edge runs, so its answers describe older code; redeploy it with "
    "`./run.sh enterprise release --version %s --bench --company <id>` and run the proof again; when the answer is "
    "still SIGNER_FOREIGN_SUBSCRIPTION, its subscription id differs from the one onboarding now binds, "
    "so remove it with --delete-data and add it again"
)
# Why a company Worker is stale by build: the release label can be current while the deployed code was built from a commit that lacks a fix that is not released yet (bench company acme, release 4.0.1, uploaded after the signer fix commit but from an edge build without it), so neither a label nor an upload time proves the code. The proof reads the commit the Worker was built from and asks whether the fix commit is an ancestor of it; a build commit it cannot read is refused, never passed on upload time.
# The signer fix is a commit of the private/account submodule, so ancestry is asked in that repository.
SIGNER_FIX_REPO = "private/account"
SIGNER_FIX_COMMIT = "1a83aded"
REAPPLY_LINE = "`./run.sh enterprise reapply <id> --deploy --bao-path enterprise/<company> --bench` (the company already runs the edge version, so `enterprise release` has nothing to roll)"
STALE_BY_UPLOAD_SKIP = (
    "its Worker was built from %s, which lacks signer fix %s, so its answers describe "
    "older code even though it reports %s; redeploy it with "
    + REAPPLY_LINE
    + " and run the proof again"
)
BUILD_UNREADABLE_SKIP = (
    "the commit its Worker was built from cannot be read, so the proof cannot tell whether it holds signer fix %s "
    "(it reports %s, and an upload time proves nothing about the build); redeploy it with "
    + REAPPLY_LINE
    + " and run the proof again"
)
# Why a company Worker is stale by its binding: the props the signer's whoami sees lack a key its template requires (`hosts`, added after some Workers were deployed), so the upload time cannot clear it. The props decide before the upload time.
STALE_BY_PROPS_SKIP = (
    "its LICENSE_SIGNER binding lacks the prop(s) %s that the signer sees for a current company Worker, so "
    "it was deployed before they were required, whatever its upload time (basis: binding props); "
    "redeploy it with `./run.sh enterprise release --version %s --bench --company <id>` and run the proof again"
)
# The bench region every bench company sits in, and the other bench signer region the bench form cuts first.
BENCH_COMPANY_REGION = "eu"
BENCH_OTHER_REGION = "us"
BENCH_REGIONS = (BENCH_COMPANY_REGION, BENCH_OTHER_REGION)
WORKFLOW_REMOVE = re.compile(r"enterprise\s+remove\b|enterprise\.lifecycle\b[^\n]*\bremove\b")
MASK = "***"
FREE_MAIL_DOMAIN = "gmail.com"
# The local part of every proof company owner's address, plus-tagged with the company label (the `ftr+` and `ntc+` drills' form).
PROOF_OWNER_LOCAL = "ent"
# The step the `add` proof's killed run stops after; the claim holds only when it was the last step that run ran.
KILL_AFTER = "d1"


def proof_owner(label: str) -> str:
    """The owner address of proof company `label`. It sits on the infra domain the bench drills mail: an account Worker drops mail to a reserved test domain (`.example`, RFC 2606) before it takes the bench capture copy (private/account email.service.ts `isReservedTestAddress`), so an owner there never has a captured mail."""
    return "%s+%s@%s" % (PROOF_OWNER_LOCAL, label, INFRA_DOMAIN)


def is_proof_owner(address: str) -> bool:
    """Whether `address` is an owner `proof_owner` makes, that is, nobody's own: only for such a one may a script accept a legal text (operator, 2026-12-25)."""
    shape = r"%s\+[a-z0-9][a-z0-9-]*@%s" % (re.escape(PROOF_OWNER_LOCAL), re.escape(INFRA_DOMAIN))
    return re.fullmatch(shape, address) is not None


def proof_lookup_domain(label: str) -> str:
    """The lookup domain of proof company `label`, on the reserved `.example` domain (RFC 2606): the add writes its www lookup entry under it, and the lab's remove names it again so the entry is deleted, since the control row does not hold it."""
    return "%s.example" % label


# How long a judged state change may take to propagate, and how often `settle` asks again.
SETTLE_S = 90
SETTLE_INTERVAL_S = 5
# The seams `settle` waits and reads time through; the tests swap both for a fake clock.
sleep = time.sleep
clock = time.monotonic


class LabError(RuntimeError):
    """A live step the lab could not complete."""


LAB_ERRORS: tuple[type[Exception], ...] = (LabError, OSError, ValueError, LookupError, TimeoutError)
# What building the live lab may raise, including an ImportError from inside the lab module.
START_ERRORS: tuple[type[Exception], ...] = (*LAB_ERRORS, ImportError, AttributeError, TypeError)


@dataclasses.dataclass(frozen=True)
class Answer:
    """One request's outcome: `ok`, or refused with `error`."""

    ok: bool
    error: str = ""
    body: dict[str, str] = dataclasses.field(default_factory=dict)


@dataclasses.dataclass(frozen=True)
class Reply:
    """An HTTPS fetch of a host: status, the Worker that answered, and the names on the certificate served."""

    status: int
    worker: str
    cert_names: tuple[str, ...]


@dataclasses.dataclass(frozen=True)
class AddResult:
    rc: int
    company: str = ""
    changed: tuple[str, ...] = ()
    error: str = ""


@dataclasses.dataclass(frozen=True)
class ReleaseResult:
    rc: int
    stopped: str = ""
    error: str = ""


class Lab(Protocol):
    """The live world a proof drives. Company arguments are opaque ids; callers are Worker names."""

    # Workers, secrets and signers.
    def account_workers(self, *, bench: bool) -> list[str]: ...
    def signers(self, *, bench: bool) -> list[str]: ...
    def bench_company_regions(self) -> list[str]: ...
    def secret_names(self, worker: str) -> list[str]: ...
    def callers(self, *, bench: bool) -> list[str]: ...
    def unscoped_callers(self, *, bench: bool) -> list[str]: ...
    def gone_callers(self, *, bench: bool) -> list[str]: ...
    def signer_of(self, caller: str) -> str: ...
    def expected_props(self, caller: str) -> dict[str, str]: ...
    def certificate_audited(self, signer: str, certificate_id: str) -> bool: ...
    def stop_refusal(self, signer: str, *, asked: str = "") -> str: ...
    def stop_signer(self, signer: str, *, asked: str = "") -> None: ...
    def start_signer(self, signer: str) -> None: ...
    def cut_region(self, region: str, *, asked: str = "") -> None: ...
    def restore_region(self, region: str) -> None: ...

    # Companies.
    def ensure_company(self, label: str, region: str, *, ring: str | None = None) -> str: ...
    def caller_of(self, company: str) -> str: ...
    def company_hosts(self, company: str) -> tuple[str, str]: ...
    def company_words(self, company: str) -> list[str]: ...
    def add(
        self, label: str, *, owner: str, unlisted: bool, lookup_domain: str, kill_after: str = ""
    ) -> AddResult: ...
    def captured_mail(self, owner: str) -> list[str]: ...
    def lookup(self, domain: str) -> str | None: ...
    def export(self, company: str) -> int: ...
    def remove(self, company: str, *, delete_data: bool, github_actions: bool) -> int: ...
    def discard_company(self, label: str) -> None: ...
    def leftovers(self, company: str) -> list[str]: ...

    # The caller-side signer probe (box V1): what a caller's signer sees and signs, asked through the caller.
    def signer_props(self, caller: str) -> dict[str, str]: ...
    def issue(self, caller: str, kind: str) -> Answer: ...
    def renew(self, caller: str) -> Answer: ...
    def current_licence_works(self, caller: str) -> bool: ...

    # Routing.
    def fetch(self, host: str) -> Reply: ...
    def expected_worker(self, host: str) -> str: ...
    def region_hosts(self, *, bench: bool) -> list[str]: ...
    def specific_hosts(self) -> list[str]: ...
    def cert_log_names(self) -> list[str]: ...
    def turnstile_domains(self) -> list[str]: ...

    # Releases.
    def target_version(self) -> str: ...
    def versions(self, targets: Sequence[str]) -> dict[str, str]: ...
    def caller_version(self, caller: str) -> str: ...
    def caller_uploaded_at(self, caller: str) -> str: ...
    def caller_build_commit(self, caller: str) -> str: ...
    def commit_contains(self, repo: str, ancestor: str, commit: str) -> bool: ...
    def commit_time(self, repo: str, commit: str) -> str: ...
    def release(
        self,
        *,
        skip_pauses: bool = False,
        order: str = "",
        plant_failure: str = "",
        resume: str = "",
    ) -> ReleaseResult: ...
    def reset_release(self, version: str) -> list[str]: ...

    # Tokens, proxy and executor.
    def mint(self, company: str, kind: str) -> str: ...
    def present(self, company: str, kind: str, artifact: str) -> Answer: ...
    def container_app(self, company: str) -> str: ...
    def durable_object(self, company: str) -> str: ...
    def console_command(self, company: str) -> Answer: ...
    def egress_ips(self) -> list[str]: ...
    def set_allowlist(self, company: str, ips: Sequence[str]) -> None: ...
    def request_from(self, company: str, *, method: str, path: str) -> int: ...

    # Cost.
    def deploy_records(self, *, bench: bool) -> list[dict[str, object]]: ...
    def usage_rows(self, *, bench: bool) -> list[dict[str, object]]: ...
    def image_rebuild_seconds(self) -> float: ...
    def read_limits(self) -> dict[str, int]: ...

    # Renet.
    def fleet_machine(self) -> str: ...
    def renet_version(self, machine: str) -> str: ...
    def released_renet(self) -> str: ...
    def run_verb(self, machine: str, *, mutating: bool) -> int: ...
    def executor_upload(self, machine: str) -> Answer: ...
    def renew_with(self, machine: str, *, renet: str, worker: str) -> Answer: ...

    # GitHub.
    def dispatch_release(self, company: str) -> str: ...
    def run_surfaces(self, run_id: str) -> dict[str, str]: ...


@dataclasses.dataclass(frozen=True)
class Outcome:
    claim: str
    ok: bool
    detail: str = ""
    skipped: bool = False


@dataclasses.dataclass
class Proof:
    """The claims one verb recorded, in order, and the notes it prints beside them."""

    outcomes: list[Outcome] = dataclasses.field(default_factory=list)
    notes: list[str] = dataclasses.field(default_factory=list)
    # The protected signers `_may_stop` admitted under `asked`; each gets its note once its stop held (`_stop`).
    overridden: set[str] = dataclasses.field(default_factory=set)
    hidden: list[str] = dataclasses.field(default_factory=list)
    # The operator answer (`ASKED:<YYYY-MM-DDTHH:MM>Z`) that admits stopping a protected bench signer, or "" (`asked_refusal`).
    asked: str = ""
    # Seconds a live step took, keyed by what it measured (`_region_loss_bench_placed`: per cut, detect and restore); kept in the result record beside the claims.
    timings: dict[str, float] = dataclasses.field(default_factory=dict)

    def hide(self, *words: str) -> None:
        """Mask each word (case-insensitively) in every claim and detail recorded from now on."""
        self.hidden.extend(w for w in words if w)

    def masked(self, text: str) -> str:
        for word in sorted(set(self.hidden), key=len, reverse=True):
            text = re.sub(re.escape(word), MASK, text, flags=re.IGNORECASE)
        return text

    def check(self, claim: str, *, ok: object, detail: str = "") -> bool:
        held = bool(ok)
        self.outcomes.append(Outcome(self.masked(claim), held, "" if held else self.masked(detail)))
        return held

    def skip(self, claim: str, reason: str) -> None:
        """Record a claim deliberately not checked, with why. It is neither held nor broken."""
        self.outcomes.append(Outcome(self.masked(claim), True, self.masked(reason), skipped=True))

    def admitted(self, claim: str, answer: Answer) -> bool:
        return self.check(claim, ok=answer.ok, detail=f"refused: {answer.error or '(no error)'}")

    def refused(
        self, claim: str, answer: Answer, *, naming: str = "", waited: float | None = None
    ) -> bool:
        """`waited`: the answer is the last of a `settle` of that many seconds, which a broken detail names."""
        tail = "" if waited is None else f" (still so after a {waited:g} s wait)"
        if answer.ok:
            return self.check(claim, ok=False, detail="admitted" + tail)
        if not answer.error.strip():
            return self.check(claim, ok=False, detail="refused with no error text" + tail)
        if naming and naming not in answer.error:
            return self.check(
                claim, ok=False, detail=f"error does not name {naming}: {answer.error}{tail}"
            )
        return self.check(claim, ok=True)

    def attempt(self, claim: str, action: Callable[[], object]) -> bool:
        """Run a lab step; a lab error is a broken claim under `claim`."""
        try:
            action()
        except LAB_ERRORS as exc:
            return self.check(claim, ok=False, detail=f"{type(exc).__name__}: {exc}")
        return self.check(claim, ok=True)

    @property
    def broken(self) -> list[Outcome]:
        return [o for o in self.outcomes if not o.ok]

    @property
    def held(self) -> list[Outcome]:
        return [o for o in self.outcomes if o.ok and not o.skipped]


def settle[T](
    probe: Callable[[], T],
    done: Callable[[T], bool],
    *,
    timeout: float = SETTLE_S,
    interval: float = SETTLE_INTERVAL_S,
) -> T:
    """Ask `probe` until `done` holds for its answer or `timeout` seconds pass, `interval` apart; return the last answer. An exception from `probe` propagates."""
    deadline = clock() + timeout
    answer = probe()
    while not done(answer) and clock() < deadline:
        sleep(interval)
        answer = probe()
    return answer


def _names_unavailable(answer: Answer) -> bool:
    return not answer.ok and SIGNER_UNAVAILABLE in answer.error


def _start_and_settle(start: Callable[[], object], probe: Callable[[], Answer]) -> Answer:
    """Run `start`, then settle `probe` until admitted. A lab error from either is a refused answer, never a raise: this runs in a `finally`."""
    try:
        start()
    except LAB_ERRORS as exc:
        return Answer(ok=False, error=f"start failed: {type(exc).__name__}: {exc}")

    def asked() -> Answer:
        try:
            return probe()
        except LAB_ERRORS as exc:
            return Answer(ok=False, error=f"{type(exc).__name__}: {exc}")

    return settle(asked, lambda a: a.ok)


BENCH_SIGNER_PREFIX = "signer-bench-"
ASKED_FORM = "ASKED:<YYYY-MM-DDTHH:MM>Z"
_ASKED_RE = re.compile(r"ASKED:(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})Z")


def asked_shape_refusal(asked: str) -> str:
    """Why `asked` is not an operator answer of the form `ASKED_FORM` naming a real UTC minute, or "" when it is."""
    m = _ASKED_RE.fullmatch(asked)
    if m:
        try:
            datetime.datetime.strptime(m.group(1) + "+0000", "%Y-%m-%dT%H:%M%z")
        except ValueError:
            m = None
    return "" if m else f"the override {asked!r} is not an operator answer {ASKED_FORM}"


# The harness's id for this session (`wl_core.resolve_session_id` reads the same variable); its transcript is the one record of an operator answer the session cannot write by describing it.
SESSION_ENV = "CLAUDE_CODE_SESSION_ID"
_SESSION_ID_RE = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")


def session_transcript() -> str | None:
    """This session's transcript, `<projects>/*/<$CLAUDE_CODE_SESSION_ID>.jsonl` under `$CLAUDE_CONFIG_DIR` (else `~/.claude`), or None when the id is unset or not a session id, or no single transcript carries it. Read across every project directory, because a proof runs from the proof tree while the session's transcript lives under the checkout it started in."""
    sid = os.environ.get(SESSION_ENV, "").strip()
    if not _SESSION_ID_RE.fullmatch(sid):
        return None
    base = os.environ.get("CLAUDE_CONFIG_DIR")
    projects = (pathlib.Path(base) if base else pathlib.Path.home() / ".claude") / "projects"
    hits = sorted(projects.glob(f"*/{sid}.jsonl"))
    return str(hits[0]) if len(hits) == 1 else None


def asked_proof_refusal(asked: str) -> str:
    """Why the minute in `asked` is not proven an operator answer, or "" when it is: it must match an AskUserQuestion answer in this session's transcript (`session_transcript`) within the window of `wl_checks._asked_in_transcript`, the proof the push guards and `release.local_gates --force-asked` share (review 646208e7.1: a minute of the right form alone admitted a stop the operator never answered)."""
    transcript = session_transcript()
    if not transcript:
        return (
            f"the override {asked} is not proven: no transcript of this session was found "
            f"(${SESSION_ENV} names none), and only an operator answer the harness recorded admits the stop"
        )
    paths.on_sys_path(paths.hooks_stop_dir())
    try:
        wl_checks = importlib.import_module("wl_checks")
    except ImportError as exc:
        return f"the override {asked} is not proven: wl_checks does not import ({exc})"
    if wl_checks._asked_in_transcript(asked, transcript):
        return ""
    window = getattr(wl_checks, "ASKED_WINDOW_S", "?")
    return (
        f"the override {asked} is not proven: no AskUserQuestion answer within {window} s of that "
        f"minute in this session's transcript {transcript}"
    )


def asked_refusal(signer: str, asked: str) -> str:
    """Why the operator answer `asked` cannot admit stopping the protected signer `signer`, or "" when it can: `signer` must be a bench signer (`signer-bench-*`), `asked` well formed (`asked_shape_refusal`) and its minute either a standing ruling for that signer recorded in the bench-production declaration (`bench_production.standing_ruling`) or proven an operator answer in this session's transcript (`asked_proof_refusal`); an unreadable declaration refuses; a production signer is never stopped, whatever the answer. It lifts only a declared-subscription refusal: the lab keeps an empty or unreadable declaration's refusal (`deploy_signer.stop_refusal`)."""
    if not signer.startswith(BENCH_SIGNER_PREFIX):
        return f"the override admits only a bench signer ({BENCH_SIGNER_PREFIX}*), not {signer}"
    shape = asked_shape_refusal(asked)
    if shape:
        return shape
    # A standing ruling recorded in the bench-production declaration is its own proof: a later session's transcript never holds the earlier answer (bench_production STANDING RULINGS). The lab, asked again with the answer, still applies the backup-window check and every other refusal.
    try:
        standing = bench_production.load_standing()
    except bench_production.ProductionRefusalError as exc:
        return f"the standing rulings cannot be read: {exc}"
    if bench_production.standing_ruling(signer, asked, standing) is not None:
        return ""
    return asked_proof_refusal(asked)


def _asked_kw(p: Proof) -> dict[str, str]:
    """The `asked` keyword for a stop or cut: passed only when the run names an operator answer."""
    return {"asked": p.asked} if p.asked else {}


def _restore(lab: Lab, p: Proof, signer: str, caller: str, *, region: str = "") -> bool:
    """Put bench signing back after a stop (or, with `region`, a cut): start, settle until `caller` is issued a licence (renewed, for a region), start once more if not, and claim the result, which is returned."""
    if region:
        start = functools.partial(lab.restore_region, region)
        probe = functools.partial(lab.renew, caller)
        action = "renewal"
    else:
        start = functools.partial(lab.start_signer, signer)
        probe = functools.partial(lab.issue, caller, "licence")
        action = "issuance"
    answer = _start_and_settle(start, probe)
    if not answer.ok:
        first = answer
        answer = _start_and_settle(start, probe)
        if answer.ok:
            # The restore held on the second start; the first one's failure stays on record.
            p.notes.append(
                f"{caller}: the first start did not restore {action} ({first.error or '(no error)'})"
            )
    target = signer.removeprefix("signer-")
    return p.check(
        f"{caller}: bench signing is restored",
        ok=answer.ok,
        detail=f"{action} still refused after two starts, each settled for {SETTLE_S} s "
        f"({answer.error or '(no error)'}); run deploy_signer --target {target}",
    )


def _may_stop(lab: Lab, p: Proof, *signers: str) -> bool:
    """Ask before any of `signers` is stopped or cut. The lab's `stop_refusal` is asked for every signer, whatever its name, and a reason it gives refuses the stop: the name prefix never short-circuits that read (review 72da208f.1). A refused bench signer is admitted only when the run names an operator answer (`Proof.asked`, `--protected-stop-asked`) that `asked_refusal` accepts (well formed, and its minute an operator answer in this session's transcript) and the lab, asked again with it, lifts its refusal; the admission is printed as a note once that signer's stop or cut held (`_stop`, review 646208e7.3).
    With no reason given, a bench signer (`signer-bench-*`) may be stopped briefly (operator ruling ASKED:2026-12-08T11:36Z), and any other signer is a production signer and is refused, because the lab never stops one. Each refusal is a broken claim, and the caller then stops nothing; a lab error is a refusal too."""
    allowed = True
    for signer in signers:
        try:
            refusal = lab.stop_refusal(signer)
            if refusal and p.asked:
                why = asked_refusal(signer, p.asked)
                if why:
                    refusal = f"{refusal}; {why}"
                else:
                    refusal = lab.stop_refusal(signer, asked=p.asked)
                    if not refusal:
                        p.overridden.add(signer)
        except LAB_ERRORS as exc:
            refusal = f"{type(exc).__name__}: {exc}"
        if not refusal and not signer.startswith(BENCH_SIGNER_PREFIX):
            refusal = f"{signer} is a production signer"
        allowed &= p.check(f"{signer} may be stopped", ok=not refusal, detail=refusal)
    return allowed


def _stop(p: Proof, claim: str, signer: str, action: Callable[[], object]) -> bool:
    """`p.attempt` for a stop or cut of `signer`; only once it held does a signer `_may_stop` admitted under the operator answer get its note (review 646208e7.3), so a failed stop never reads as a stopped signer."""
    held = p.attempt(claim, action)
    if held and signer in p.overridden:
        p.notes.append(f"{signer} is protected and was stopped under the operator answer {p.asked}")
    return held


# -- the verbs --------------------------------------------------------------------


def _no_key_on_account(lab: Lab, p: Proof, *, bench: bool) -> None:
    workers = lab.account_workers(bench=bench)
    p.check("account Workers are listed", ok=workers, detail="no account Worker found")
    for w in workers:
        try:
            names = lab.secret_names(w)
        except LAB_ERRORS as exc:
            p.check(f"{w} lists its secrets", ok=False, detail=f"{type(exc).__name__}: {exc}")
            continue
        p.check(f"{w} lists its secrets", ok=names, detail="empty secret list")
        p.check(f"{w} holds no {PRIVATE_KEY}", ok=PRIVATE_KEY not in names, detail="key present")
    signers = lab.signers(bench=bench)
    p.check("signers are listed", ok=signers, detail="no signer found")
    for s in signers:
        try:
            held = lab.secret_names(s)
        except LAB_ERRORS as exc:
            p.check(f"{s} lists its secrets", ok=False, detail=f"{type(exc).__name__}: {exc}")
            continue
        p.check(f"{s} holds {PRIVATE_KEY}", ok=PRIVATE_KEY in held, detail="absent")


def _parse_time(text: str) -> datetime.datetime | None:
    """A UTC-aware time from an ISO-8601 string, or None when it is empty or unparseable."""
    try:
        when = datetime.datetime.fromisoformat(text) if text else None
    except ValueError:
        return None
    if when is not None and when.tzinfo is None:
        when = when.replace(tzinfo=datetime.UTC)
    return when


def _runs(running: str, target: str) -> bool:
    """Whether a Worker's recorded version is at least `target`; an empty or unparseable one is not."""
    try:
        return bool(running) and toolchain.compare(running, target) >= 0
    except toolchain.VersionError:
        return False


def verb_signer(lab: Lab, p: Proof, *, bench: bool) -> None:
    """V1: the binding across Workers, props honoured, a licence issued and renewed per caller, scope refused (a company caller is asked `COMPANY_SCOPE_CODES`), no key on any account Worker, certificates through the signer, a stopped signer named (settled) while a current licence works, and signing restored. A company Worker whose company no longer exists is skipped by name (`GONE_SKIP`), one whose company has no control scope row is skipped by name (`UNSCOPED_SKIP`), and a signer the lab refuses to stop, and every production signer, is never stopped (`_may_stop`, which runs first; a refusal ends the verb before the no-key claim and every other claim)."""
    callers = lab.callers(bench=bench)
    # The stop guard runs first: the only lab calls before it are the caller lookup and the guard's own signer_of and stop_refusal reads, so a refused stop ends the verb in seconds rather than after the whole probe.
    if callers and not _may_stop(lab, p, *dict.fromkeys(lab.signer_of(c) for c in callers)):
        return
    _no_key_on_account(lab, p, bench=bench)
    for gone in lab.gone_callers(bench=bench):
        p.skip(f"{gone}: signing", GONE_SKIP)
    for unscoped in lab.unscoped_callers(bench=bench):
        p.skip(f"{unscoped}: signing", UNSCOPED_SKIP)
    if not p.check("signer callers are listed", ok=callers, detail="no caller found"):
        return
    target = lab.target_version()
    judged: list[str] = []
    for caller in callers:
        want = lab.expected_props(caller)
        if want.get("tier") == "enterprise":
            missing = sorted(set(want) - set(lab.signer_props(caller)))
            if missing:
                p.skip(f"{caller}: signing", STALE_BY_PROPS_SKIP % (", ".join(missing), target))
                continue
            running = lab.caller_version(caller)
            # Both must hold: the label and the build commit; a late upload clears neither.
            if not _runs(running, target):
                p.skip(
                    f"{caller}: signing",
                    STALE_SKIP % (running or "no recorded version", target, target)
                    + " (basis: release label)",
                )
                continue
            build = lab.caller_build_commit(caller)
            if not build:
                p.skip(f"{caller}: signing", BUILD_UNREADABLE_SKIP % (SIGNER_FIX_COMMIT, running))
                continue
            if not lab.commit_contains(SIGNER_FIX_REPO, SIGNER_FIX_COMMIT, build):
                p.skip(
                    f"{caller}: signing",
                    STALE_BY_UPLOAD_SKIP % (build, SIGNER_FIX_COMMIT, running),
                )
                continue
            p.check(
                f"{caller}: its Worker is current (basis: build commit {build} holds the fix, and release label)",
                ok=True,
            )
        judged.append(caller)
    callers = judged
    if not p.check("a signer caller is current", ok=callers, detail="every caller is stale"):
        return
    for caller in callers:
        want, seen = lab.expected_props(caller), lab.signer_props(caller)
        p.check(
            f"{caller}: the signer sees its binding props",
            ok=seen == want,
            detail=f"seen {seen}, expected {want}",
        )
        p.admitted(f"{caller}: a legitimate licence is issued", lab.issue(caller, "licence"))
        p.admitted(f"{caller}: the licence is renewed", lab.renew(caller))
        codes = COMPANY_SCOPE_CODES if want.get("tier") == "enterprise" else SCOPE_CODES
        for case, code in codes.items():
            p.refused(f"{caller}: {case} is refused", lab.issue(caller, case), naming=code)
        cert = lab.issue(caller, "certificate")
        if p.admitted(f"{caller}: a legitimate certificate is issued", cert):
            cid = cert.body.get("id", "")
            audited = bool(cid) and lab.certificate_audited(lab.signer_of(caller), cid)
            p.check(f"{caller}: the certificate has an audit row", ok=audited, detail=f"id {cid!r}")

    caller = callers[0]
    signer = lab.signer_of(caller)
    try:
        if not _stop(p, f"{signer} stops", signer, lambda: lab.stop_signer(signer, **_asked_kw(p))):
            return
        p.refused(
            f"{caller}: a stopped signer is named",
            settle(lambda: lab.issue(caller, "licence"), _names_unavailable),
            naming=SIGNER_UNAVAILABLE,
            waited=SETTLE_S,
        )
        p.check(
            f"{caller}: the current licence works with the signer stopped",
            ok=lab.current_licence_works(caller),
            detail="current licence refused",
        )
    finally:
        _restore(lab, p, signer, caller)


def _restore_uncalled_region(lab: Lab, p: Proof, region: str) -> bool:
    """Put back a bench region no caller binds (signer-bench-us on bench): restore it, read its secret list for the private key, restore once more if it is absent, and claim the result. A lab error is a broken claim, never a raise: this runs in a `finally`."""
    signer = f"signer-bench-{region}"

    def attempt() -> str:
        try:
            lab.restore_region(region)
            names = lab.secret_names(signer)
        except LAB_ERRORS as exc:
            return f"start failed: {type(exc).__name__}: {exc}"
        return "" if PRIVATE_KEY in names else f"{PRIVATE_KEY} absent from its secret list"

    error = attempt()
    if error:
        first = error
        error = attempt()
        if not error:
            p.notes.append(f"{signer}: the first start did not restore it ({first})")
    return p.check(
        f"{signer}: bench signing is restored",
        ok=not error,
        detail=f"{error} after two starts; run deploy_signer --target bench-{region}",
    )


def _timed_settle(probe: Callable[[], Answer], since: float) -> tuple[Answer, float | None]:
    """`settle` the cut company's renewal until it names the signer unavailable; returns the last answer and the seconds from `since` to the first such answer (None when none came)."""
    first: list[float] = []

    def timed() -> Answer:
        answer = probe()
        if not first and _names_unavailable(answer):
            first.append(clock())
        return answer

    answer = settle(timed, _names_unavailable)
    return answer, (first[0] - since if first else None)


def _record_time(p: Proof, key: str, claim: str, seconds: float) -> None:
    p.timings[key] = seconds
    p.check(f"{claim} in {seconds:.1f} s", ok=True)


def _region_loss_bench(lab: Lab, p: Proof) -> None:
    """The bench form of V2. Bench places companies in eu only, so a us company cannot exist; the property is proven at the signer, in both directions, with one eu company.

    1. The eu company signs through signer-bench-eu (else cutting us would prove nothing about it).
    2. signer-bench-us is cut and stays cut through step 4. The eu company issues and renews at once: losing the other region costs it nothing.
    3. signer-bench-eu is cut: the eu company gets the named error (settled) and keeps its current licence; eu is restored (settled renewal).
    4. With us still cut, the eu company issues and renews again. Sampled once, after step 3's settles, so the us cut has had at least that long to propagate (step 2's sample may precede it); skipped if eu did not come back, because a refusal then would be eu's, not us's.
    5. us is restored, read from its secret list (no bench caller binds it).

    A bench signer may be stopped unless the lab refuses it (`_may_stop`).

    NOT PROVEN HERE (BENCH_REGION_LOSS_GAPS): cross-region placement, a company placed in us surviving the loss of eu, because bench has no second deploy region."""
    region, other = BENCH_COMPANY_REGION, BENCH_OTHER_REGION
    signer = f"signer-bench-{region}"
    if not _may_stop(lab, p, signer, f"signer-bench-{other}"):
        return
    caller = lab.caller_of(lab.ensure_company(f"proof-loss-{region}", region))
    bound = lab.signer_of(caller)
    if not p.check(
        f"{region} company signs through {signer}", ok=bound == signer, detail=f"bound to {bound!r}"
    ):
        return
    p.admitted(f"{region} company renews before the cut", lab.renew(caller))
    # Every cut sits inside a try whose finally restores it, so a non-LAB error from `cut_region` itself still puts the signer back.
    try:
        if not _stop(
            p,
            f"{other} signer is cut",
            f"signer-bench-{other}",
            lambda: lab.cut_region(other, **_asked_kw(p)),
        ):
            return
        p.admitted(f"{region} company issues with {other} cut", lab.issue(caller, "licence"))
        p.admitted(f"{region} company renews with {other} cut", lab.renew(caller))
        restored = False
        try:
            if not _stop(
                p,
                f"{region} signer is cut",
                signer,
                lambda: lab.cut_region(region, **_asked_kw(p)),
            ):
                return
            p.refused(
                f"{region} company gets the named error",
                settle(lambda: lab.renew(caller), _names_unavailable),
                naming=SIGNER_UNAVAILABLE,
                waited=SETTLE_S,
            )
            p.check(
                f"{region} company's current licence works with {region} cut",
                ok=lab.current_licence_works(caller),
                detail="current licence refused",
            )
        finally:
            restored = _restore(lab, p, signer, caller, region=region)
        late = f"after the {region} round trip"
        if restored:
            p.admitted(
                f"{region} company issues with {other} cut, {late}", lab.issue(caller, "licence")
            )
            p.admitted(f"{region} company renews with {other} cut, {late}", lab.renew(caller))
        else:
            reason = (
                f"{region} signing did not come back with {other} still cut, so a refusal "
                f"would not be {other}'s alone"
            )
            p.skip(f"{region} company issues and renews with {other} cut, {late}", reason)
    finally:
        _restore_uncalled_region(lab, p, other)


def _region_loss_bench_placed(lab: Lab, p: Proof, regions: Sequence[str]) -> None:
    """The two-region bench form of V2: a company is placed in each deployable bench region (eu and us, then asia), and each region's signer is cut in turn while the companies of the other regions keep issuing and renewing.

    1. Every region's company signs through its own region's bench signer (else a cut proves nothing about it), and renews before any cut.
    2. For each region R in order: signer-bench-R is cut; every other region's company issues and renews at once; R's company gets the named error (settled) and keeps its current licence; R is restored (settled renewal, started again once if needed). The restore sits in a `finally`, so a cut that raises still puts its signer back.

    `_may_stop` checks every signer before the first cut."""
    signers = {r: f"signer-bench-{r}" for r in regions}
    if not _may_stop(lab, p, *signers.values()):
        return
    callers: dict[str, str] = {}
    for region in regions:
        caller = lab.caller_of(lab.ensure_company(f"proof-loss-{region}", region))
        bound = lab.signer_of(caller)
        if not p.check(
            f"{region} company signs through {signers[region]}",
            ok=bound == signers[region],
            detail=f"bound to {bound!r}",
        ):
            return
        callers[region] = caller
    for region, caller in callers.items():
        p.admitted(f"{region} company renews before the cut", lab.renew(caller))
    for cut in regions:
        survivors = [r for r in regions if r != cut]
        # The cut sits inside a try whose finally restores it, so a non-LAB error from `cut_region` itself still puts the signer back. A failed cut (a lab error) may have half-applied, so it is restored too; restoring a signer that never stopped holds and adds no broken claim.
        try:
            if not _stop(
                p,
                f"{cut} signer is cut",
                signers[cut],
                functools.partial(lab.cut_region, cut, **_asked_kw(p)),
            ):
                return
            cut_at = clock()
            answer, detect_s = _timed_settle(functools.partial(lab.renew, callers[cut]), cut_at)
            for region in survivors:
                p.admitted(
                    f"{region} company issues with {cut} cut",
                    lab.issue(callers[region], "licence"),
                )
                p.admitted(f"{region} company renews with {cut} cut", lab.renew(callers[region]))
            p.refused(
                f"{cut} company gets the named error",
                answer,
                naming=SIGNER_UNAVAILABLE,
                waited=SETTLE_S,
            )
            if detect_s is not None:
                _record_time(p, f"{cut}.detect", f"{cut} cut detected", detect_s)
            p.check(
                f"{cut} company's current licence works with {cut} cut",
                ok=lab.current_licence_works(callers[cut]),
                detail="current licence refused",
            )
        finally:
            restore_at = clock()
            if _restore(lab, p, signers[cut], callers[cut], region=cut):
                _record_time(p, f"{cut}.restore", f"{cut} restored", clock() - restore_at)


def verb_region_loss(lab: Lab, p: Proof, *, bench: bool) -> None:
    """V2: with eu's bench signer cut (its control database stays, see deploy_signer), the us company issues and renews, the eu company gets the named error (settled) and keeps its licence, and restoring eu renews it again.

    On bench (`bench=True`) the form depends on how many bench regions can hold a company (`lab.bench_company_regions()`): two or more run `_region_loss_bench_placed`, a company in each region and a cut of each in turn, so the cross-region placement clause is proven and no gap is noted; one runs `_region_loss_bench`, the eu company proven at the signer in both directions, with the cross-region gap noted. The form below stays for a target that can place a company in us (its cut still stops the bench eu signer)."""
    if bench:
        regions = lab.bench_company_regions()
        if len(regions) >= 2:
            _region_loss_bench_placed(lab, p, regions)
            p.notes.extend(f"not proven on bench: {n}" for n in NOT_PROVEN_ON_BENCH)
            return
        _region_loss_bench(lab, p)
        p.notes.extend(f"not proven on bench: {n}" for n in NOT_PROVEN_ON_BENCH)
        p.notes.extend(f"not proven on bench: {n}" for n in BENCH_REGION_LOSS_GAPS)
        return
    eu = lab.caller_of(lab.ensure_company("proof-loss-eu", "eu"))
    us = lab.caller_of(lab.ensure_company("proof-loss-us", "us"))
    # This form needs a company in us, so it runs where companies can be placed in a second region. Cutting a region is bench-only (`deploy_signer.cut_region` stops the bench signer), so eu_signer is the bench signer name on every target.
    eu_signer = "signer-bench-eu"
    if not _may_stop(lab, p, eu_signer):
        return
    p.admitted("eu company renews before the cut", lab.renew(eu))
    try:
        if not _stop(
            p, "eu signer is cut", eu_signer, lambda: lab.cut_region("eu", **_asked_kw(p))
        ):
            return
        p.admitted("us company issues with eu cut", lab.issue(us, "licence"))
        p.admitted("us company renews with eu cut", lab.renew(us))
        p.refused(
            "eu company gets the named error",
            settle(lambda: lab.renew(eu), _names_unavailable),
            naming=SIGNER_UNAVAILABLE,
            waited=SETTLE_S,
        )
        p.check(
            "eu company's current licence works with eu cut",
            ok=lab.current_licence_works(eu),
            detail="current licence refused",
        )
    finally:
        _restore(lab, p, eu_signer, eu, region="eu")
    p.notes.extend(f"not proven on bench: {n}" for n in NOT_PROVEN_ON_BENCH)


def verb_add(lab: Lab, p: Proof, *, bench: bool) -> None:
    """V3: a killed add resumes, a rerun changes nothing, owner mail is captured, the lookup hits a listed company and misses an unlisted one, a free-mail domain is refused. Each company is taken out first (`discard_company`), so the killed add is a fresh add that stops after `d1`: on a finished company there is nothing left to kill."""
    del bench
    cases = (
        ("listed", "proof-listed", False, proof_lookup_domain("proof-listed")),
        ("unlisted", "proof-unlisted", True, proof_lookup_domain("proof-unlisted")),
    )
    for role, label, unlisted, domain in cases:
        owner = proof_owner(label)
        p.hide(label, owner, domain)
        who = f"{role} company"
        lab.discard_company(label)
        killed = lab.add(
            label, owner=owner, unlisted=unlisted, lookup_domain=domain, kill_after=KILL_AFTER
        )
        p.check(
            f"{who}: a killed add exits non-zero",
            ok=killed.rc != 0 and killed.changed[-1:] == (KILL_AFTER,),
            detail=f"rc {killed.rc}, steps run {list(killed.changed)}: {killed.error}",
        )
        resumed = lab.add(label, owner=owner, unlisted=unlisted, lookup_domain=domain)
        p.check(f"{who}: the add resumes", ok=resumed.rc == 0, detail=resumed.error)
        again = lab.add(label, owner=owner, unlisted=unlisted, lookup_domain=domain)
        p.check(
            f"{who}: a rerun changes nothing",
            ok=again.rc == 0 and not again.changed,
            detail=f"rc {again.rc}, changed {list(again.changed)}",
        )
        p.check(f"{who}: owner mail is captured", ok=lab.captured_mail(owner), detail="no mail")
        hit = lab.lookup(domain)
        if hit:
            p.hide(hit)
        if unlisted:
            p.check(f"{who}: the lookup misses", ok=hit is None, detail="lookup answered")
        else:
            host = lab.company_hosts(resumed.company)[0] if resumed.company else ""
            p.hide(host)
            detail = "lookup gave no host" if hit is None else "lookup gave another host"
            p.check(f"{who}: the lookup hits", ok=bool(host) and hit == host, detail=detail)
    p.hide(FREE_MAIL_DOMAIN, "proof-freemail")
    free = lab.add(
        "proof-freemail",
        owner=f"owner@{FREE_MAIL_DOMAIN}",
        unlisted=False,
        lookup_domain=FREE_MAIL_DOMAIN,
    )
    p.check(
        "a free-mail lookup domain is refused",
        ok=free.rc != 0 and "free-mail" in free.error,
        detail=f"rc {free.rc}: {free.error}",
    )


def _covers(names: Iterable[str], host: str) -> bool:
    for name in names:
        if name == host:
            return True
        if name.startswith("*.") and host.count(".") == name.count(".") and host.endswith(name[1:]):
            return True
    return False


def verb_routing(lab: Lab, p: Proof, *, bench: bool) -> None:
    """V4: the wildcard and routes reach each Worker, the certificate covers both company hosts, region hosts do not collide, specific records win, certificate logs lack company names, Turnstile covers the subdomains."""
    companies = [lab.ensure_company(label, "eu") for label in ("proof-route-a", "proof-route-b")]
    turnstile = lab.turnstile_domains()
    logged = {n.lower() for n in lab.cert_log_names()}
    company_workers: set[str] = set()
    for cid in companies:
        for host in lab.company_hosts(cid):
            reply = lab.fetch(host)
            want = lab.expected_worker(host)
            company_workers.add(reply.worker)
            p.check(
                f"{cid}: {_role(host)} reaches its Worker",
                ok=reply.worker == want,
                detail=f"answered by {reply.worker!r}",
            )
            p.check(
                f"{cid}: {_role(host)} certificate covers it",
                ok=_covers(reply.cert_names, host),
                detail=f"{list(reply.cert_names)}",
            )
            p.check(
                f"{cid}: {_role(host)} is absent from certificate logs",
                ok=host.lower() not in logged,
                detail="host in a logged certificate",
            )
            p.check(
                f"{cid}: Turnstile covers {_role(host)}",
                ok=any(host == d or host.endswith("." + d) for d in turnstile),
                detail="no Turnstile domain covers it",
            )
    for host in lab.region_hosts(bench=bench) + lab.specific_hosts():
        reply = lab.fetch(host)
        want = lab.expected_worker(host)
        p.check(
            f"{host} keeps its own Worker",
            ok=reply.worker == want,
            detail=f"answered by {reply.worker!r}",
        )
        p.check(
            f"{host} is not a company Worker",
            ok=reply.worker not in company_workers,
            detail="collides with a company Worker",
        )


def _role(host: str) -> str:
    return "proxy host" if host.split(".", 1)[0].endswith("-proxy") else "account host"


def verb_release(lab: Lab, p: Proof, *, bench: bool) -> None:
    """V5: four companies across the rings; a planted failure stops and names one, the later ring and the fast tier are unchanged, `--skip-pauses` without `--order` is refused, and a resume finishes.

    The rehearsal rolls out the version edge runs, which an earlier rehearsal may have rolled out or stopped on, so the target version's progress is reset first (`Lab.reset_release`) and no ring company may run it before the release starts; either failing ends the verb, since every later claim would read the earlier rehearsal."""
    del bench
    ids = {
        ring: lab.ensure_company(f"proof-ring-{ring}", "eu", ring=ring) for ring in RELEASE_RINGS
    }
    targets = [*ids.values(), "fast"]
    target = lab.target_version()
    if not p.attempt(
        f"an earlier rehearsal's progress on {target} is reset",
        lambda: lab.reset_release(target),
    ):
        return
    before = lab.versions(targets)
    if not p.check(
        f"no ring company runs {target} before the release",
        ok=all(before.get(c) != target for c in ids.values()),
        detail=f"{ {c: before.get(c) for c in ids.values()} }",
    ):
        return

    bare = lab.release(skip_pauses=True)
    p.check("--skip-pauses without --order is refused", ok=bare.rc != 0, detail="rc 0")
    p.check(
        "the refused release changed nothing",
        ok=lab.versions(targets) == before,
        detail="versions moved",
    )

    planted = ids["medium"]
    run = lab.release(plant_failure=planted)
    # A stop is a non-zero exit that names a stopped company: an rc 1 from anything else (the settle bound, an unreachable region) reached no planted step, and the 2026-11-25 bench run passed this claim on one.
    said = run.error or "no error line"
    p.check(
        "a planted failure stops the release",
        ok=run.rc != 0 and bool(run.stopped),
        detail=f"rc {run.rc}, stopped on {run.stopped!r}: {said}",
    )
    p.check(
        "the stop names the failed company",
        ok=run.stopped == planted,
        detail=f"named {run.stopped!r}: {said}",
    )
    after = lab.versions(targets)
    for ring in ("canary", "small"):
        p.check(
            f"{ring} took {target} before the stop",
            ok=after.get(ids[ring]) == target,
            detail=f"runs {after.get(ids[ring])!r}",
        )
    for key in (ids["large"], "fast"):
        p.check(
            f"{key} is unchanged by the stop",
            ok=after.get(key) == before.get(key),
            detail=f"{before.get(key)!r} -> {after.get(key)!r}",
        )

    resumed = lab.release(resume=planted)
    p.check(
        "the resume finishes",
        ok=resumed.rc == 0,
        detail=f"rc {resumed.rc}, stopped on {resumed.stopped!r}: {resumed.error or 'no error line'}",
    )
    final = lab.versions(list(ids.values()))
    p.check(
        f"every ring runs {target} after the resume",
        ok=all(final.get(c) == target for c in ids.values()),
        detail=f"{final}",
    )


def verb_replay(lab: Lab, p: Proof, *, bench: bool) -> None:
    """V6: sessions, API tokens, config tokens and E2E envelopes from one company fail on the other, and work on their own."""
    del bench
    a = lab.ensure_company("proof-replay-a", "eu")
    b = lab.ensure_company("proof-replay-b", "eu")
    for kind in REPLAY_KINDS:
        art = lab.mint(a, kind)
        p.admitted(f"{kind}: accepted by its own company", lab.present(a, kind, art))
        p.refused(f"{kind}: refused by the other company", lab.present(b, kind, art))


def verb_proxy(lab: Lab, p: Proof, *, bench: bool) -> None:
    """V7: a container app and Durable Object per company, one company's token refused by the other's proxy, a console command runs, the allowlist blocks a foreign IP while renewal passes."""
    del bench
    a = lab.ensure_company("proof-proxy-a", "eu")
    b = lab.ensure_company("proof-proxy-b", "eu")
    apps = (lab.container_app(a), lab.container_app(b))
    objs = (lab.durable_object(a), lab.durable_object(b))
    p.check(
        "each company has its own container app",
        ok=all(apps) and apps[0] != apps[1],
        detail=f"{apps}",
    )
    p.check(
        "each company has its own Durable Object",
        ok=all(objs) and objs[0] != objs[1],
        detail=f"{objs}",
    )
    tok = lab.mint(a, "proxy-token")
    p.admitted("a proxy token is accepted by its own proxy", lab.present(a, "proxy-token", tok))
    p.refused("a proxy token is refused by the other proxy", lab.present(b, "proxy-token", tok))
    try:
        p.admitted("a console command runs", lab.console_command(a))
    except LAB_ERRORS as exc:
        # A console command that cannot run yet does not keep the allowlist claims from being checked.
        p.check("a console command runs", ok=False, detail=f"{type(exc).__name__}: {exc}")

    # One vantage point: the listed case is this machine on the list, the foreign cases this machine off it.
    listed = [ip for ip in lab.egress_ips() if ip]
    if not p.check(
        "this machine's egress address is read",
        ok=listed and FOREIGN_IP not in listed,
        detail=f"{listed}",
    ):
        return
    cases = (
        ("a foreign IP is blocked on GET /", "GET", "/", True),
        (
            "a foreign IP is blocked on POST to another path",
            "POST",
            "/account/api/v1/auth/login",
            True,
        ),
        ("a foreign IP is blocked on GET of the renew path", "GET", LICENSE_RENEW_PATH, True),
        ("a foreign IP still reaches POST renew", "POST", LICENSE_RENEW_PATH, False),
    )
    try:
        if p.attempt("the allowlist names this machine", lambda: lab.set_allowlist(a, listed)):
            status = lab.request_from(a, method="GET", path="/")
            p.check(
                "a listed IP reaches GET /", ok=status != HTTP_FORBIDDEN, detail=f"status {status}"
            )
        if p.attempt(
            "the allowlist names only a foreign address",
            lambda: lab.set_allowlist(a, [FOREIGN_IP]),
        ):
            for claim, method, path, blocked in cases:
                status = lab.request_from(a, method=method, path=path)
                p.check(claim, ok=(status == HTTP_FORBIDDEN) == blocked, detail=f"status {status}")
    finally:
        p.attempt("the allowlist is cleared", lambda: lab.set_allowlist(a, []))


def verb_cost(lab: Lab, p: Proof, *, bench: bool) -> None:
    """V8: per-company cost and time from the deploy records and the usage report, the image rebuild measured, and the Cloudflare limits re-read against the plan's figures."""
    records = lab.deploy_records(bench=bench)
    p.check("deploy records exist", ok=records, detail="no record")
    seconds: dict[str, float] = {}
    for i, r in enumerate(records):
        cid, dur = str(r.get("company", "")), r.get("duration_s")
        opaque = bool(OPAQUE_ID.match(cid))
        timed = isinstance(dur, (int, float)) and dur > 0
        if not opaque:
            p.hide(cid)
        why = ("" if opaque else "company is not an opaque id; ") + (
            "" if timed else "duration is missing or not positive"
        )
        p.check(
            f"record {cid if opaque else f'#{i}'} has an opaque id and a duration",
            ok=opaque and timed,
            detail=why,
        )
        if opaque and timed and isinstance(dur, (int, float)):
            seconds[cid] = seconds.get(cid, 0.0) + float(dur)
    usage = {str(u.get("company", "")) for u in lab.usage_rows(bench=bench)}
    for cid in sorted(seconds):
        p.check(f"{cid} appears in the usage report", ok=cid in usage, detail="no usage row")
        p.notes.append(f"{cid}: {seconds[cid]:.0f} s deploying")
    rebuild = lab.image_rebuild_seconds()
    p.check("the image rebuild is measured", ok=rebuild > 0, detail=f"{rebuild}")
    p.notes.append(f"image rebuild: {rebuild:.0f} s")
    limits = lab.read_limits()
    for key, want in PLAN_LIMITS.items():
        got = limits.get(key)
        p.check(
            f"Cloudflare {key} is still {want}",
            ok=got == want,
            detail=f"read {got!r}; the plan's Limits must change",
        )


def verb_renet(lab: Lab, p: Proof, *, bench: bool) -> None:
    """V9: a mutating verb moves renet and a read-only one does not, an executor refuses to upload, and both directions of a spread release renew."""
    del bench
    m = lab.fleet_machine()
    released = lab.released_renet()
    before = lab.renet_version(m)
    p.check(
        "the machine starts behind the released renet",
        ok=before != released,
        detail=f"already on {released}",
    )
    p.check("a read-only verb runs", ok=lab.run_verb(m, mutating=False) == 0, detail="rc != 0")
    p.check("a read-only verb leaves renet", ok=lab.renet_version(m) == before, detail="moved")
    p.check("a mutating verb runs", ok=lab.run_verb(m, mutating=True) == 0, detail="rc != 0")
    now = lab.renet_version(m)
    p.check("a mutating verb moves renet", ok=now == released, detail=f"runs {now}")
    p.refused("an executor refuses to upload renet", lab.executor_upload(m))
    p.admitted(
        "the previous renet renews against the new Worker",
        lab.renew_with(m, renet="previous", worker="new"),
    )
    p.admitted(
        "the new renet renews against the previous Worker",
        lab.renew_with(m, renet="new", worker="previous"),
    )


def name_hits(surfaces: dict[str, str], words: Sequence[str]) -> list[str]:
    """`<surface>: word #<i>` for each word found in a surface, case-insensitively. Never the word itself."""
    out: list[str] = []
    for surface in sorted(surfaces):
        text = surfaces[surface].lower()
        out.extend(f"{surface}: word #{i}" for i, w in enumerate(words) if w and w.lower() in text)
    return out


def verb_github(lab: Lab, p: Proof, *, bench: bool) -> None:
    """V10: a release dispatched for a fake company by its opaque id leaves neither its name nor its hosts in the logs, the jobs API, the run API or the step summary."""
    del bench
    cid = lab.ensure_company("proof-github", "eu")
    p.check("the dispatch input is opaque", ok=OPAQUE_ID.match(cid), detail="not c<hex>")
    words = lab.company_words(cid)
    if not p.check("the company's name and hosts are known", ok=words, detail="no words"):
        return
    run_id = lab.dispatch_release(cid)
    surfaces = lab.run_surfaces(run_id)
    for s in GITHUB_SURFACES:
        p.check(f"surface {s} was read", ok=surfaces.get(s, "").strip(), detail="empty or missing")
    hits = name_hits(surfaces, words)
    p.check("no surface carries the name or a host", ok=not hits, detail="; ".join(hits))


def _logical_lines(text: str) -> list[tuple[int, str]]:
    """`(first line number, line)` with each backslash continuation joined into one line."""
    out: list[tuple[int, str]] = []
    start = 0
    parts: list[str] = []
    for n, line in enumerate(text.splitlines(), 1):
        if not parts:
            start = n
        if line.rstrip().endswith("\\"):
            parts.append(line.rstrip()[:-1])
            continue
        parts.append(line)
        out.append((start, " ".join(parts)))
        parts = []
    if parts:
        out.append((start, " ".join(parts)))
    return out


def workflow_files(root: pathlib.Path) -> list[pathlib.Path]:
    """Workflows and composite actions: `.github/workflows/*.y*ml` and `.github/actions/**/action.y*ml`."""
    gh = root / ".github"
    return sorted([*(gh / "workflows").glob("*.y*ml"), *(gh / "actions").glob("**/action.y*ml")])


def workflow_remove_calls(root: pathlib.Path) -> list[str]:
    """Each `<file>:<line>` in a workflow or composite action calling `enterprise remove`; a continued command counts at its first line."""
    out: list[str] = []
    for path in workflow_files(root):
        rel = path.relative_to(root / ".github")
        for n, line in _logical_lines(path.read_text(encoding="utf-8")):
            if WORKFLOW_REMOVE.search(line):
                out.append(f"{rel}:{n}")
    return out


def _repo_root() -> pathlib.Path:
    return pathlib.Path(__file__).resolve().parents[3]


def verb_remove(lab: Lab, p: Proof, *, bench: bool, root: pathlib.Path | None = None) -> None:
    """V11: remove refuses before an export and under GitHub Actions, removes an exported company with its data, and no workflow calls it. The company to remove is taken out first (`discard_company`) and added afresh, so it has no export: one left by an earlier run, whose remove stopped part way, holds that run's export, and its first remove would succeed."""
    del bench
    lab.discard_company("proof-remove")
    gone = lab.ensure_company("proof-remove", "eu")
    kept = lab.ensure_company("proof-remove-ci", "eu")
    p.check(
        "remove refuses before an export",
        ok=lab.remove(gone, delete_data=True, github_actions=False) != 0,
        detail="rc 0",
    )
    exports = {"removed company": lab.export(gone), "kept company": lab.export(kept)}
    failed = [who for who, rc in exports.items() if rc != 0]
    p.check("the export completes", ok=not failed, detail=f"export failed for {failed}")
    p.check(
        "remove refuses under GITHUB_ACTIONS",
        ok=lab.remove(kept, delete_data=True, github_actions=True) != 0,
        detail="rc 0",
    )
    p.check("the refused company is intact", ok=lab.leftovers(kept), detail="nothing left")
    p.check(
        "remove with data completes",
        ok=lab.remove(gone, delete_data=True, github_actions=False) == 0,
        detail="rc != 0",
    )
    left = lab.leftovers(gone)
    p.check("the removed company leaves nothing", ok=not left, detail=f"{left}")
    base = root or _repo_root()
    p.check(
        "workflows were scanned",
        ok=list((base / ".github" / "workflows").glob("*.y*ml")),
        detail="no .github/workflows file found",
    )
    calls = workflow_remove_calls(base)
    p.check("no workflow calls enterprise remove", ok=not calls, detail=", ".join(calls))


def verb_keys(lab: Lab, p: Proof, *, bench: bool) -> None:
    """X1: no account Worker holds the private key and every signer does; a licence is issued per caller on bench only, because a proof must not mint production licences (production records a skipped claim)."""
    _no_key_on_account(lab, p, bench=bench)
    callers = lab.callers(bench=bench)
    p.check("signer callers are listed", ok=callers, detail="no caller found")
    for caller in callers:
        claim = f"{caller}: a licence is issued"
        if bench:
            p.admitted(claim, lab.issue(caller, "licence"))
        else:
            p.skip(claim, "bench-only: a proof does not mint production licences")


VERBS: dict[str, Callable[..., None]] = {
    "signer": verb_signer,
    "region-loss": verb_region_loss,
    "add": verb_add,
    "routing": verb_routing,
    "release": verb_release,
    "replay": verb_replay,
    "proxy": verb_proxy,
    "cost": verb_cost,
    "renet": verb_renet,
    "github": verb_github,
    "remove": verb_remove,
    "keys": verb_keys,
}
# Verbs that run against production; every other verb drives fake companies and runs on bench only.
PRODUCTION_VERBS: frozenset[str] = frozenset({"keys"})


def run_verb(
    verb: str, lab: Lab, *, bench: bool, asked: str = "", out: Callable[[str], None] = print
) -> int:
    """Run one verb and print its claims. 0 at least one held and none broken, 1 any broken or none held. `asked` is the operator answer that admits stopping a protected bench signer (`_may_stop`)."""
    p = Proof(asked=asked)
    try:
        VERBS[verb](lab, p, bench=bench)
    except LAB_ERRORS as exc:
        p.check(f"{verb} ran to the end", ok=False, detail=f"{type(exc).__name__}: {exc}")
    for o in p.outcomes:
        if o.skipped:
            out(f"skipped {o.claim}: {o.detail}")
        else:
            out(f"ok      {o.claim}" if o.ok else f"BROKEN  {o.claim}: {o.detail}")
    for note in p.notes:
        out(f"note    {note}")
    if not p.outcomes:
        out(f"proof {verb}: no claim was recorded")
        return 1
    broken = len(p.broken)
    skipped = sum(o.skipped for o in p.outcomes)
    tail = f", {skipped} skipped" if skipped else ""
    out(f"proof {verb}: {len(p.outcomes)} claim(s), {broken} broken{tail}")
    if not p.held and not broken:
        out(f"proof {verb}: no claim held, every claim was skipped")
    return 0 if p.held and not broken else 1


def load_lab(*, bench: bool) -> Lab | None:
    try:
        module = importlib.import_module(LAB_MODULE)
    except ModuleNotFoundError as exc:
        if exc.name != LAB_MODULE:
            raise
        return None
    lab: Lab = module.build(bench=bench)
    return lab


# The verbs that stop or cut a signer, and so the only ones `--protected-stop-asked` applies to.
STOPPING_VERBS = frozenset({"signer", "region-loss"})
# The environment spelling of `--protected-stop-asked`: the proof cycle's registry argv is fixed (no passthrough), so `proof_cycle --protected-stop-asked` carries the answer to the signer step here. The flag wins; the same shape and transcript proofs apply (`asked_refusal`), so the answer stays time-boxed to the minute the operator gave it.
PROTECTED_STOP_ASKED_ENV = "ENTERPRISE_PROOF_PROTECTED_STOP_ASKED"


def parse(argv: Sequence[str]) -> argparse.Namespace:
    ap = argparse.ArgumentParser(
        prog="./run.sh enterprise proof", description=__doc__.split("\n")[0]
    )
    ap.add_argument("verb", choices=sorted(VERBS))
    ap.add_argument("--bench", action="store_true", help="run against bench with fake companies")
    ap.add_argument(
        "--protected-stop-asked",
        default=None,
        metavar=ASKED_FORM,
        type=_asked_arg,
        help="the operator answer that admits stopping a bench signer the bench-production "
        f"declaration protects ({', '.join(sorted(STOPPING_VERBS))} only; never a production signer)",
    )
    args = ap.parse_args(list(argv))
    if args.protected_stop_asked is None and args.bench and args.verb in STOPPING_VERBS:
        env_asked = os.environ.get(PROTECTED_STOP_ASKED_ENV, "").strip()
        if env_asked:
            try:
                args.protected_stop_asked = _asked_arg(env_asked)
            except argparse.ArgumentTypeError as exc:
                ap.error(f"{PROTECTED_STOP_ASKED_ENV}: {exc}")
    if args.protected_stop_asked and args.verb not in STOPPING_VERBS:
        ap.error(f"--protected-stop-asked applies to {', '.join(sorted(STOPPING_VERBS))} only")
    return args


def _asked_arg(value: str) -> str:
    why = asked_shape_refusal(value)
    if why:
        raise argparse.ArgumentTypeError(why)
    return value


def main(argv: Sequence[str], *, lab: Lab | None = None) -> int:
    try:
        args = parse(argv)
    except SystemExit as exc:
        return 0 if exc.code == 0 else 2
    if args.verb not in PRODUCTION_VERBS and not args.bench:
        print(
            f"{SELF}: proof {args.verb} drives fake companies and runs on bench only: add --bench",
            file=sys.stderr,
        )
        return 2
    if args.bench:
        # Both bench regions a proof acts on (the company's, and the one region-loss cuts) are held for the run, so no deploy or reset lands under it (PLAN-push-decoupling.md D1.6).
        # Only taking the locks is a bench-lock refusal; a ResourceBusyError the run itself raises is the run's own failure and propagates.
        with contextlib.ExitStack() as stack:
            try:
                stack.enter_context(
                    resource_lock.bench_held(BENCH_REGIONS, f"enterprise proof {args.verb}")
                )
            except resource_lock.ResourceBusyError as exc:
                print(f"{SELF}: {exc}", file=sys.stderr)
                return 1
            return _run_bound(args, lab)
    return _run_bound(args, lab)


def _run_bound(args: argparse.Namespace, lab: Lab | None) -> int:
    try:
        bound = lab if lab is not None else load_lab(bench=args.bench)
    except START_ERRORS as exc:
        print(f"{SELF}: could not start: {type(exc).__name__}: {exc}", file=sys.stderr)
        return 2
    if bound is None:
        print(
            f"{SELF}: no live lab: {LAB_MODULE} is not built yet; it binds the add, lifecycle, "
            "deploy and ring modules (boxes C1, C2, D1, K2, S2), and nothing was claimed",
            file=sys.stderr,
        )
        return 2
    return run_verb(args.verb, bound, bench=args.bench, asked=args.protected_stop_asked or "")


if __name__ == "__main__":
    # Run as `-m`, this module is `__main__` and the lab and deploy modules import `rediacc_ci.enterprise.proof` as a second module, so their `LabError` is not this one's and `LAB_ERRORS` would miss it. One module object serves the run: call the `main` of the imported module.
    raise SystemExit(importlib.import_module("rediacc_ci.enterprise.proof").main(sys.argv[1:]))
