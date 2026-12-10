"""`scripts/gates/check-pin-freshness.ts` over the devcontainer and real-provider pins, the cases of the two family gates it took over (PLAN-tooling-code-reduction.md CR4b, retired in CR4c).

Two family gates judged these pins with their own code; the pins drivers (`scripts/lib/pins/drivers/devcontainer.ts`, `realprovider.ts`) judge both families, and since CR4c no devcontainer or real-provider leaf names a family gate (`scripts/lib/pins/family-gates.ts`), so check:ci-pin-freshness judges every one of them on the real tree. Every fixture tree below is built from the LIVE registry entries, and building one fails when a picked entry names a gate of FAMILY_GATES, because check:ci-pin-freshness would leave that leaf unjudged. Every case drives check:ci-pin-freshness over that FIXTURE REGISTRY through its three test seams:

  PIN_FRESHNESS_ROOT      the fixture tree, judged instead of the console
  PIN_FRESHNESS_FIXTURE   an upstream fixture (scripts/lib/upstream.ts UpstreamFixture): release and tag lists per
                          repository, as the GitHub API returns them, and go.mod texts per `<module>@<version>`,
                          read INSTEAD of the network
  PIN_FRESHNESS_API_BASE  a stub HTTP server on 127.0.0.1 (`upstream_stub.py`) standing in for api.github.com, so the
                          request, the status handling and the retry are the gate's real code path

and PIN_FRESHNESS_TEST=1, without which a set seam is a refusal (the last case proves it).

ONE CASE PER OLD TEST. Each `test_dc_<name>` ports `test_gate_devcontainer_pin_freshness.py::test_<name>` (23) and each `test_rp_<name>` ports `test_gate_real_provider_pin_freshness.py::test_<name>` (21), so the two maps are readable from the names. The property each old test proved is asserted in check:ci-pin-freshness's own words. Where the gate reaches the same verdict by another road, the docstring of the case says which:
  - an empty release list is asked once on the devcontainer side (the drivers' upstream asks a URL once per run), then the
    tag list; when that fails too the empty answer is the finding, as an outage (devcontainer.ts releasesOf);
  - a held pin's upstream IS asked: check:ci-pin-freshness ages a held pin's newer majors too, so it needs the listing;
  - a release list with no release under the prefix falls back to the tag list (a repository that tags without
    cutting releases), and a tag list with none under the prefix is the definite answer.

The two extra cases carry the box's two named rules: a `pins hold real-provider:<pin>` is refused (the real-provider leaves carry `holds: []`, so its "no hold list" rule survives), and the seams cannot be planted into a real run.

Every case owns its fixture tree under `tmp_path`; the tracked Dockerfile, registry and lock file are only read.
"""

import datetime
import json
import os
import pathlib
import re
import shutil
from collections.abc import Mapping

from rediacc_ci import paths
from rediacc_ci.tests.gates import harness
from rediacc_ci.tests.gates.upstream_stub import (
    RATE_LIMITED,
    assert_no_token,
    closed_port,
    ok,
    sentinel,
    status,
    stub_upstream,
)

VALIDATOR = paths.from_root("scripts", "gates", "check-pin-freshness.ts")
PINS_CLI = paths.from_root("scripts", "pins", "pins.ts")
REGISTRY = paths.from_root(".ci", "config", "pins.json")
REAL_DOCKERFILE = paths.from_root(".devcontainer", "Dockerfile")
REAL_LOCK = paths.from_root("private", "account", "e2e", "real-provider.lock.json")
COPIED = (".ci/config/release-age.json", ".ci/config/pin-major-grace.json")
DC_HOLDS = ".ci/policy/.devcontainer-upgrade-blocklist"
LOCK_REL = "private/account/e2e/real-provider.lock.json"
FAMILY_GATES_FILE = paths.from_root("scripts", "lib", "pins", "family-gates.ts")

LONG_AGO = "2020-01-01T00:00:00Z"
GOPLS = "devcontainer:gopls"
GOPLS_MODULE = "golang.org/x/tools/gopls"

BITWARDEN = "bitwarden/clients"
VAULTWARDEN = "dani-garcia/vaultwarden"
RP_BW = "real-provider:bitwarden"
RP_VW = "real-provider:vaultwarden"
PIN_BW = "2026.9.3"
PIN_VW = "1.37.4"

# The devcontainer source list, read by importing it (`DEVCONTAINER_PIN_SOURCES`, selected by driver and source shape), as the old gate's test did: the fixture registry carries exactly those leaves, and an empty read fails the first case.
PROBE = (
    "import { DEVCONTAINER_PIN_SOURCES } from './scripts/lib/devcontainer-pin-sources.ts';\n"
    "process.stdout.write(JSON.stringify(DEVCONTAINER_PIN_SOURCES.map((s) => s.id)));"
)
_IDS: dict[str, list[str]] = {}

# Variables that would change what a run judges; the cases run without them whatever the caller's shell carries.
UNSET = ("PINS_TXN_SCOPE", "PINS_TXN_OUTSIDE", "REDIACC_GATE_CLOCK", "REDIACC_GATE_CLOCK_TEST")


# ---------------------------------------------------------------------------------------- the fixture tree


def registry() -> dict:
    return json.loads(REGISTRY.read_text(encoding="utf-8"))


def devcontainer_ids(gate) -> list[str]:
    """The ids of the release-listed devcontainer leaves, read out of the source list."""
    if "value" in _IDS:
        return _IDS["value"]
    npx = harness.require_tool("npx", "install node; the source list is read through tsx")
    probe = harness.run([npx, "tsx", "--eval", PROBE], cwd=paths.repo_root())
    found: list[str] = []
    if probe.rc == 0:
        try:
            found = list(json.loads(probe.out.strip().splitlines()[-1]))
        except (ValueError, IndexError):
            found = []
    if not found:
        gate.log_fail(
            "read ZERO devcontainer source(s) (rc=%d, stdout=%r, stderr=%r), so every fixture registry below "
            "would be empty" % (probe.rc, probe.out, probe.err)
        )
    _IDS["value"] = found
    return found


def family_gates(gate) -> list[str]:
    """The ids of `scripts/lib/pins/family-gates.ts` FAMILY_GATES, read from the table's keys; an empty read is a failure."""
    text = FAMILY_GATES_FILE.read_text(encoding="utf-8") if FAMILY_GATES_FILE.is_file() else ""
    body = text.split("FAMILY_GATES", 1)[-1].split("};", 1)[0]
    found = re.findall(r"^\s*'(check:[a-z0-9:-]+)':", body, re.MULTILINE)
    if not found:
        gate.log_fail(
            "read ZERO family gate id(s) from %s, so the no-family-gate check below would pass on anything"
            % paths.relative_to_root(FAMILY_GATES_FILE)
        )
    return found


def real_provider_ids() -> list[str]:
    return [e["id"] for e in registry()["entries"] if e.get("driver") == "real-provider"]


def entries_of(ids: list[str]) -> list[dict]:
    by_id = {e["id"]: e for e in registry()["entries"]}
    return [by_id[i] for i in ids]


def version_site(entry: dict) -> dict:
    return next(s for s in entry["sites"] if s.get("role") == "version")


def build_root(gate, directory: pathlib.Path, family: str, go: str = "1.26.5") -> pathlib.Path:
    """A fixture tree whose registry holds `family`'s leaves ("dc" or "rp") with no family gate, and the files they read.

    The devcontainer leaves keep their console sites (a copy of the Dockerfile); the real-provider leaves keep their lock-file sites, over a fixture lock. The image's Go is the fixture's, not the live toolchain.env, so a Go bump does not change what a case means.
    """
    if not VALIDATOR.is_file():
        gate.log_fail("subject under test is missing: %s" % paths.relative_to_root(VALIDATOR))
    root = directory / "tree"
    ids = devcontainer_ids(gate) if family == "dc" else real_provider_ids()
    if not ids:
        gate.log_fail("the registry holds no %s leaf to judge" % family)
    families = set(family_gates(gate))
    picked = []
    for entry in entries_of(ids):
        e = dict(entry)
        owned = sorted(set(e["gates"]) & families)
        if owned:
            gate.log_fail(
                "%s names the family gate(s) %s in .ci/config/pins.json, so check:ci-pin-freshness leaves it unjudged "
                "on the real tree; drop the id from its `gates` (CR4c)"
                % (e["id"], ", ".join(owned))
            )
        if family == "dc":
            e["sites"] = [s for s in e["sites"] if s["repo"] == "."]
        picked.append(e)
    reg = {
        "version": 1,
        "submodules": {"scanned": [] if family == "dc" else ["private/account"], "unscanned": []},
        "literalExclude": [],
        "entries": picked,
        "ignores": [],
        "lines": {},
    }
    for rel in COPIED:
        (root / rel).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(paths.from_root(*rel.split("/")), root / rel)
    (root / ".ci/config/pins.json").write_text(json.dumps(reg, indent=2) + "\n", encoding="utf-8")
    (root / ".devcontainer").mkdir(parents=True, exist_ok=True)
    (root / ".devcontainer/toolchain.env").write_text("GO_VERSION=%s\n" % go, encoding="utf-8")
    if family == "dc":
        shutil.copy2(REAL_DOCKERFILE, root / ".devcontainer/Dockerfile")
        write_holds(root, "# no holds; the cases do not read live policy\n")
    else:
        write_lock(root)
    return root


def write_holds(root: pathlib.Path, text: str) -> None:
    (root / DC_HOLDS).parent.mkdir(parents=True, exist_ok=True)
    (root / DC_HOLDS).write_text(text, encoding="utf-8")


def write_lock(root: pathlib.Path, **overrides: object) -> pathlib.Path:
    lock: dict[str, object] = {
        "bitwarden": {
            "version": PIN_BW,
            "publishedAt": "2026-10-01T18:08:55Z",
            "sha256": "a" * 64,
        },
        "vaultwarden": {
            "version": PIN_VW,
            "publishedAt": "2026-10-05T23:40:54Z",
            "indexDigest": "sha256:" + "b" * 64,
        },
    }
    lock.update(overrides)
    path = root / LOCK_REL
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(lock), encoding="utf-8")
    return path


def pinned(root: pathlib.Path, entry_id: str) -> str:
    """The value the fixture Dockerfile pins for a devcontainer leaf, read at its version ARG."""
    site = version_site(entries_of([entry_id])[0])
    prefix = "ARG %s=" % site["arg"]
    for line in (root / ".devcontainer/Dockerfile").read_text(encoding="utf-8").splitlines():
        if line.startswith(prefix):
            return line[len(prefix) :].split()[0]
    return ""


def patch_up(version: str, by: int) -> str:
    """A newer release on the pinned version's own line (the patch moved), so the case is a plain bump and no major."""
    parts = version.split(".")
    parts[-1] = str(int(parts[-1]) + by)
    return ".".join(parts)


def an_hour_ago() -> str:
    moment = datetime.datetime.now(datetime.UTC) - datetime.timedelta(hours=1)
    return moment.strftime("%Y-%m-%dT%H:%M:%SZ")


def release(tag: str, published: str = LONG_AGO, **flags: bool) -> dict:
    return {
        "tag_name": tag,
        "published_at": published,
        "draft": flags.get("draft", False),
        "prerelease": flags.get("prerelease", False),
    }


def source(entry_id: str) -> dict:
    return entries_of([entry_id])[0]["source"]


def dc_listing(gate, root: pathlib.Path) -> dict[str, list[dict]]:
    """Every watched repository answering with its pinned release as the newest under the prefix, beside a tag no prefix selects. Two sources can share a repository, so the lists merge per repository."""
    out: dict[str, list[dict]] = {}
    for entry_id in devcontainer_ids(gate):
        src = source(entry_id)
        value = pinned(root, entry_id)
        if not value:
            gate.log_fail("the fixture Dockerfile has no version ARG for %s" % entry_id)
        out.setdefault(src["repo"], [release("unrelated-component-v9999.0.0")]).append(
            release(src.get("tagPrefix", "") + value)
        )
    return out


def rp_listing() -> dict[str, list[dict]]:
    """Both upstreams with the pinned version as their newest stable release, beside the noise a real listing holds."""
    return {
        BITWARDEN: [
            release("web-v9999.1.0"),
            release("cli-v9999.1.0"),
            release("browser-v%s" % PIN_BW),
            release("browser-v2026.9.2"),
        ],
        VAULTWARDEN: [release(PIN_VW), release("1.37.3")],
    }


# ---------------------------------------------------------------------------------------- driving the gate


def run_env(extra: dict[str, str]) -> dict[str, str]:
    env = {k: v for k, v in os.environ.items() if k not in UNSET}
    env.update(
        {
            "PIN_FRESHNESS_TEST": "1",
            "PIN_FRESHNESS_ROOT": "",
            "PIN_FRESHNESS_FIXTURE": "",
            "PIN_FRESHNESS_API_BASE": "",
            "GITHUB_TOKEN": sentinel(),
        }
    )
    env.update(extra)
    return env


def drive(env: dict[str, str]):
    npx = harness.require_tool(
        "npx", "install node; the subject is a TypeScript program driven through tsx"
    )
    return harness.run(
        [npx, "tsx", str(VALIDATOR)], cwd=paths.repo_root(), env=env, env_replace=True
    )


def run_fixture(
    gate, root: pathlib.Path, releases: object, tags: object = None, gomod: object = None
):
    """The gate over the fixture tree and an upstream fixture. The fixture file is always written, because a seam naming no file would be a refusal and not this case."""
    fixture = root.parent / "upstream.json"
    fixture.write_text(
        json.dumps({"releases": releases, "tags": tags or {}, "gomod": gomod or {}}),
        encoding="utf-8",
    )
    result = drive(
        run_env({"PIN_FRESHNESS_ROOT": str(root), "PIN_FRESHNESS_FIXTURE": str(fixture)})
    )
    gate.assert_contains(result.out, "NOTE: test seams set", "the run names its seams")
    return result


def run_http(gate, root: pathlib.Path, base: str):
    """The gate over the fixture tree against `base` over real HTTP: no listing fixture, so the fetch, the status handling and the retry all run."""
    result = drive(run_env({"PIN_FRESHNESS_ROOT": str(root), "PIN_FRESHNESS_API_BASE": base}))
    gate.assert_contains(result.out, "NOTE: test seams set", "the run names its seams")
    return result


def route(repo: str) -> str:
    """The path the drivers ask the stub for a repository's release list (the stub drops the query)."""
    return "/repos/%s/releases" % repo


def tags_route(repo: str) -> str:
    return "/repos/%s/tags" % repo


def judged(count: int, current: int | None = None) -> str:
    return "✓ %d of %d leaf(s) compared with upstream: %d current" % (
        count,
        count,
        count if current is None else current,
    )


def fix_line(entry_id: str) -> str:
    return "  fix: npm run pins -- bump %s\n" % entry_id


# ======================================================================================== devcontainer (23)


def test_dc_fixture_keys_are_corpus_derived(gate, tmp_path):
    """Anti-vacuity: the fixture registry carries every leaf of the devcontainer source list, `devcontainer:bw` among them, and none of them names a family gate there."""
    ids = devcontainer_ids(gate)
    if "devcontainer:bw" not in ids:
        gate.log_fail(
            "the stale and fresh cases drive devcontainer:bw, which the source list no longer holds"
        )
    root = build_root(gate, tmp_path, "dc")
    reg = json.loads((root / ".ci/config/pins.json").read_text(encoding="utf-8"))
    gate.assert_eq(
        sorted(e["id"] for e in reg["entries"]),
        sorted(ids),
        "the fixture holds exactly those leaves",
    )
    gate.assert_eq(
        [e["id"] for e in reg["entries"] if set(e["gates"]) & set(family_gates(gate))],
        [],
        "no fixture leaf names a family gate, so check:ci-pin-freshness judges every one",
    )
    result = run_fixture(gate, root, dc_listing(gate, root))
    gate.assert_contains(
        result.out,
        "Pin freshness: %d registry leaf(s) with a source and no freshness gate of their own"
        % len(ids),
        "every fixture leaf is selected",
    )
    gate.assert_contains(result.out, "left to their own gate: 0", "none is left to a family gate")
    gate.log_pass("%d leaf(s) read out of the source list: %s" % (len(ids), ", ".join(ids)))


def test_dc_control_every_listing_served_over_http_is_green(gate, tmp_path):
    """The control for every red HTTP case below: the same stub, answering, is green."""
    root = build_root(gate, tmp_path, "dc")
    count = len(devcontainer_ids(gate))
    listing = dc_listing(gate, root)
    with stub_upstream({route(repo): [ok(rels)] for repo, rels in listing.items()}) as stub:
        result = run_http(gate, root, stub.base)
        gate.assert_exit(0, result, "every listing served over HTTP passes")
        gate.assert_contains(result.out, judged(count), "the count of compared pins is printed")
        gate.assert_eq(
            len(stub.requests), len(listing), "one request per repository reached the stub"
        )
        gate.assert_eq(stub.tokens_seen(), 0, "the token is not sent to a seam")
    gate.log_pass("the stub upstream, answering, is green")


def test_dc_a_stale_pin_over_http_still_fires(gate, tmp_path):
    root = build_root(gate, tmp_path, "dc")
    listing = dc_listing(gate, root)
    bw = source("devcontainer:bw")
    newer = patch_up(pinned(root, "devcontainer:bw"), 50)
    listing[bw["repo"]].insert(0, release(bw["tagPrefix"] + newer))
    with stub_upstream({route(repo): [ok(rels)] for repo, rels in listing.items()}) as stub:
        result = run_http(gate, root, stub.base)
    gate.assert_exit(1, result, "a pin behind an aged release fails over HTTP too")
    gate.assert_contains(result.err, "-> %s" % newer, "the finding names the newer version")
    gate.assert_contains(result.err, fix_line("devcontainer:bw"), "the fix is printed")
    gate.assert_not_contains(result.err, "NOT compared", "a stale pin is not a failed fetch")
    gate.log_pass("the HTTP path judges a listing the way the fixture path does")


def test_dc_an_unreachable_upstream_is_red(gate, tmp_path):
    root = build_root(gate, tmp_path, "dc")
    count = len(devcontainer_ids(gate))
    bw = source("devcontainer:bw")
    port = closed_port()
    result = run_http(gate, root, "http://127.0.0.1:%d" % port)
    gate.assert_exit(1, result, "an upstream nothing answers on fails closed")
    gate.assert_contains(
        result.err, "%d pin(s) were NOT compared with upstream" % count, "all are named"
    )
    gate.assert_contains(
        result.err,
        "devcontainer:bw (pinned %s): GET 127.0.0.1:%d%s -> network error ECONNREFUSED, after 3 attempt(s)"
        % (pinned(root, "devcontainer:bw"), port, route(bw["repo"])),
        "the finding names the pin, the host and path, the error code and the attempts",
    )
    gate.assert_contains(
        result.err,
        "UPSTREAM REACHABILITY FAILURE (127.0.0.1:%d), not a stale pin" % port,
        "the finding says what kind of red this is and names the host",
    )
    gate.assert_contains(result.err, "attempt 2 of 3 failed", "the retries are visible")
    gate.assert_contains(
        result.err, "::finding::pin-freshness:outage:devcontainer:bw", "keyed as an outage"
    )
    gate.assert_not_contains(
        result.out, "leaf(s) compared with upstream", "no green line is printed"
    )
    gate.assert_not_contains(result.err, "per_page", "the query string is not printed")
    assert_no_token(gate, result)
    gate.log_pass("an unreachable upstream is red after three attempts")


def test_dc_a_rate_limit_is_red(gate, tmp_path):
    root = build_root(gate, tmp_path, "dc")
    listing = dc_listing(gate, root)
    dlv = source("devcontainer:dlv")
    script = {route(repo): [ok(rels)] for repo, rels in listing.items()}
    script[route(dlv["repo"])] = [RATE_LIMITED]
    with stub_upstream(script) as stub:
        result = run_http(gate, root, stub.base)
        gate.assert_eq(stub.asked(route(dlv["repo"])), 1, "a primary rate limit is not asked again")
    gate.assert_exit(1, result, "a rate limit fails closed")
    gate.assert_contains(result.err, "1 pin(s) were NOT compared", "one finding")
    gate.assert_contains(
        result.err,
        "%s -> HTTP 403 (rate limit, resets 2026-10-" % route(dlv["repo"]),
        "the finding names the path, the status and the reset",
    )
    gate.assert_contains(result.err, "after 1 attempt(s)", "the attempt count is printed")
    assert_no_token(gate, result)
    gate.log_pass("a rate limit is red at once")


def test_dc_a_persistent_server_error_is_red(gate, tmp_path):
    root = build_root(gate, tmp_path, "dc")
    listing = dc_listing(gate, root)
    dlv = source("devcontainer:dlv")
    script = {route(repo): [ok(rels)] for repo, rels in listing.items()}
    script[route(dlv["repo"])] = [status(503)]
    with stub_upstream(script) as stub:
        result = run_http(gate, root, stub.base)
        gate.assert_eq(stub.asked(route(dlv["repo"])), 3, "a 5xx is asked three times and no more")
    gate.assert_exit(1, result, "a 5xx that outlasts the retry budget fails closed")
    gate.assert_contains(result.err, "-> HTTP 503, after 3 attempt(s)", "status and attempts")
    gate.log_pass("a persistent 5xx is red after the budget")


def test_dc_a_transient_failure_then_success_is_green(gate, tmp_path):
    root = build_root(gate, tmp_path, "dc")
    listing = dc_listing(gate, root)
    dlv = source("devcontainer:dlv")
    bw = source("devcontainer:bw")
    script = {route(repo): [ok(rels)] for repo, rels in listing.items()}
    script[route(dlv["repo"])].insert(0, status(503))
    script[route(bw["repo"])].insert(0, (429, {"retry-after": "1"}, {}))
    count = len(devcontainer_ids(gate))
    with stub_upstream(script) as stub:
        result = run_http(gate, root, stub.base)
        gate.assert_eq(stub.asked(route(dlv["repo"])), 2, "the 503 is asked again once")
        gate.assert_eq(stub.asked(route(bw["repo"])), 2, "the 429 is asked again once")
    gate.assert_exit(0, result, "a failure that clears inside the retry budget passes")
    gate.assert_contains(result.err, "attempt 1 of 3 failed (HTTP 503)", "the retry is visible")
    gate.assert_contains(result.out, judged(count), "every pin was compared")
    gate.log_pass("a transient failure followed by the listing is green")


def test_dc_a_listing_without_the_tag_prefix_is_red(gate, tmp_path):
    """A release list with nothing under the prefix sends the driver to the tag list (a repository that tags without cutting releases); a tag list with nothing under it either is the definite answer, red, and not an outage."""
    root = build_root(gate, tmp_path, "dc")
    listing = dc_listing(gate, root)
    dlv = source("devcontainer:dlv")
    script = {route(repo): [ok(rels)] for repo, rels in listing.items()}
    script[route(dlv["repo"])] = [ok([release("renamed-scheme-1.0.0")])]
    script[tags_route(dlv["repo"])] = [ok([{"name": "renamed-scheme-1.0.0"}])]
    with stub_upstream(script) as stub:
        result = run_http(gate, root, stub.base)
    gate.assert_exit(1, result, "a listing with no release under the prefix would pass forever")
    gate.assert_contains(result.err, "1 pin(s) could not be compared", "the definite class")
    gate.assert_contains(
        result.err,
        'devcontainer:dlv (pinned %s): not compared: no released tag starting with "%s"'
        % (pinned(root, "devcontainer:dlv"), dlv["tagPrefix"]),
        "the error names the pin and the prefix",
    )
    gate.assert_contains(
        result.err, "::finding::pin-freshness:not-compared:devcontainer:dlv", "keyed"
    )
    gate.assert_not_contains(
        result.err, "NOT compared with upstream", "an unusable answer is not an outage"
    )
    gate.log_pass("a listing that lost the tag scheme is red")


def test_dc_an_empty_release_list_is_not_compared_not_a_lost_tag_scheme(gate, tmp_path):
    """2026-10-22, during GitHub's Actions Results incident: four sources answered 200 with an empty list. An empty list is the API not answering, so it is the reachability class. The drivers' upstream asks a URL once per run, so the release list is asked once; the tag list is asked next, and when it does not answer either the empty list is the finding."""
    root = build_root(gate, tmp_path, "dc")
    listing = dc_listing(gate, root)
    dlv = source("devcontainer:dlv")
    script = {route(repo): [ok(rels)] for repo, rels in listing.items()}
    script[route(dlv["repo"])] = [ok([])]
    with stub_upstream(script) as stub:
        result = run_http(gate, root, stub.base)
        gate.assert_eq(stub.asked(route(dlv["repo"])), 1, "the release list is asked once")
        gate.assert_eq(stub.asked(tags_route(dlv["repo"])), 1, "the tag list is asked next")
    gate.assert_exit(1, result, "an empty release list with no tag list fails closed")
    gate.assert_contains(result.err, "1 pin(s) were NOT compared", "one not-compared finding")
    gate.assert_contains(
        result.err, "HTTP 200 with an empty release list", "the finding names the empty answer"
    )
    gate.assert_contains(
        result.err, "UPSTREAM REACHABILITY FAILURE", "it is reported as reachability"
    )
    gate.assert_contains(
        result.err,
        "the repository lost every release",
        "the other cause is named, so a re-run that stays empty points at the repository",
    )
    gate.assert_not_contains(result.err, "could not be compared", "it is not the definite class")
    gate.log_pass("an empty release list is not compared, not a lost tag scheme")


def test_dc_an_empty_answer_then_the_listing_is_green(gate, tmp_path):
    """Measured 2026-10-22: 3 of 10 identical calls answered 200 with an empty list. One empty answer is noise: the tag list, which answers, holds the pinned tag, and the pin is compared and green."""
    root = build_root(gate, tmp_path, "dc")
    listing = dc_listing(gate, root)
    dlv = source("devcontainer:dlv")
    script = {route(repo): [ok(rels)] for repo, rels in listing.items()}
    script[route(dlv["repo"])] = [ok([])]
    script[tags_route(dlv["repo"])] = [
        ok([{"name": dlv["tagPrefix"] + pinned(root, "devcontainer:dlv")}])
    ]
    count = len(devcontainer_ids(gate))
    with stub_upstream(script) as stub:
        result = run_http(gate, root, stub.base)
        gate.assert_eq(
            stub.asked(tags_route(dlv["repo"])), 1, "the tag list is read after the empty answer"
        )
    gate.assert_exit(0, result, "the pin is compared from the tag list")
    gate.assert_contains(result.out, judged(count), "every pin was compared")
    gate.log_pass("an empty answer followed by a listing is green")


def test_dc_a_held_pin_is_not_asked_and_is_counted(gate, tmp_path):
    """A hold is an explicit, reasoned exemption, and the green line counts it. check:ci-pin-freshness still asks a held pin's upstream (it ages a held pin's newer majors too), so the hold is proved over a newer release it holds back: held, printed with its reason, and counted."""
    root = build_root(gate, tmp_path, "dc")
    listing = dc_listing(gate, root)
    bw = source("devcontainer:bw")
    newer = patch_up(pinned(root, "devcontainer:bw"), 50)
    listing[bw["repo"]].insert(0, release(bw["tagPrefix"] + newer))
    write_holds(
        root,
        "# BLOCKER: the next Bitwarden CLI drops the native linux build this image installs; "
        "holding until it returns\nbw\n",
    )
    count = len(devcontainer_ids(gate))
    with stub_upstream({route(repo): [ok(rels)] for repo, rels in listing.items()}) as stub:
        result = run_http(gate, root, stub.base)
        gate.assert_eq(stub.asked(route(bw["repo"])), 1, "the held pin's upstream is asked once")
    gate.assert_exit(0, result, "a held pin behind a release does not fail the gate")
    gate.assert_contains(
        result.out, "  held        devcontainer:bw: held in %s" % DC_HOLDS, "named"
    )
    gate.assert_contains(result.out, "native linux build", "with its reason")
    gate.assert_contains(
        result.out, "0 major only (0 on their own line, never aged), 1 held", "counted"
    )
    gate.assert_contains(
        result.out, "✓ %d of %d leaf(s)" % (count, count), "every leaf accounted for"
    )
    gate.log_pass("a held pin is printed with its reason, and the green line counts one held")


def test_dc_a_source_with_no_arg_is_red(gate, tmp_path):
    root = build_root(gate, tmp_path, "dc")
    dockerfile = root / ".devcontainer/Dockerfile"
    text = dockerfile.read_text(encoding="utf-8")
    listing = dc_listing(gate, root)
    kept = [
        line for line in text.splitlines(keepends=True) if not line.startswith("ARG DLV_VERSION=")
    ]
    gate.assert_eq(len(text.splitlines()) - len(kept), 1, "exactly one ARG line was removed")
    dockerfile.write_text("".join(kept), encoding="utf-8")
    result = run_fixture(gate, root, listing)
    gate.assert_exit(1, result, "a watched tool with no pin was not compared, which is not a pass")
    gate.assert_contains(
        result.err, "no DLV_VERSION ARG in .devcontainer/Dockerfile", "the ARG is named"
    )
    gate.assert_not_contains(
        result.err, "fix: npm run pins -- bump devcontainer:dlv", "not a stale pin"
    )
    gate.assert_not_contains(
        result.out, "leaf(s) compared with upstream", "no green line is printed"
    )
    gate.log_pass("a source with no ARG is red")


def test_dc_passes_when_current(gate, tmp_path):
    root = build_root(gate, tmp_path, "dc")
    result = run_fixture(gate, root, dc_listing(gate, root))
    gate.assert_exit(0, result, "nothing behind upstream should pass")
    gate.assert_contains(result.out, judged(len(devcontainer_ids(gate))), "every pin was compared")
    gate.log_pass("current pins pass")


def test_dc_fires_when_stale(gate, tmp_path):
    root = build_root(gate, tmp_path, "dc")
    listing = dc_listing(gate, root)
    bw = source("devcontainer:bw")
    listing[bw["repo"]].insert(
        0, release(bw["tagPrefix"] + patch_up(pinned(root, "devcontainer:bw"), 50))
    )
    result = run_fixture(gate, root, listing)
    gate.assert_exit(1, result, "a pin behind upstream should fail")
    gate.assert_contains(result.err, "  devcontainer:bw: ", "the error names the stale pin")
    gate.assert_contains(result.err, fix_line("devcontainer:bw"), "red output gives the pins fix")
    gate.assert_contains(
        result.err, "::finding::pin-freshness:stale:devcontainer:bw", "keyed as stale"
    )
    gate.log_pass("stale pin fires")


def test_dc_defers_fresh_release(gate, tmp_path):
    root = build_root(gate, tmp_path, "dc")
    listing = dc_listing(gate, root)
    bw = source("devcontainer:bw")
    listing[bw["repo"]].insert(
        0, release(bw["tagPrefix"] + patch_up(pinned(root, "devcontainer:bw"), 50), an_hour_ago())
    )
    result = run_fixture(gate, root, listing)
    gate.assert_exit(0, result, "a just-released upstream version should be deferred, not failed")
    gate.assert_contains(
        result.out, "  deferred    devcontainer:bw: ", "reported as deferred (soak)"
    )
    gate.assert_contains(result.out, "npm run pins -- when devcontainer:bw", "with its `when` line")
    gate.log_pass("fresh release is deferred by the soak")


def test_dc_a_source_absent_from_the_fixture_is_red(gate, tmp_path):
    """A source with no upstream answer was not compared, and that is not a pass."""
    root = build_root(gate, tmp_path, "dc")
    count = len(devcontainer_ids(gate))
    result = run_fixture(gate, root, {})
    gate.assert_exit(1, result, "sources that were not compared fail the gate")
    gate.assert_contains(
        result.err, "%d pin(s) were NOT compared with upstream" % count, "every source is a finding"
    )
    gate.assert_contains(result.err, "devcontainer:bw (pinned ", "the finding names the pin")
    gate.assert_not_contains(
        result.out, "leaf(s) compared with upstream", "no green line is printed"
    )
    gate.log_pass("a source that was not compared is red")


def test_dc_blocklist_rejects_missing_reason(gate, tmp_path):
    root = build_root(gate, tmp_path, "dc")
    write_holds(root, "bw\n")
    result = run_fixture(gate, root, dc_listing(gate, root))
    gate.assert_exit(1, result, "a blocklist entry lacking a BLOCKER reason must fail the gate")
    gate.assert_contains(
        result.err,
        "%s:1: holds bw without an acceptable BLOCKER reason" % DC_HOLDS,
        "the error names the file, the line and the entry",
    )
    gate.assert_contains(
        result.err, "::finding::pin-freshness:hold:devcontainer:bw", "keyed as a hold finding"
    )
    gate.log_pass("blocklist entry without a BLOCKER reason fires under check:ci-pin-freshness")


def test_dc_blocklist_accepts_valid_reason(gate, tmp_path):
    root = build_root(gate, tmp_path, "dc")
    write_holds(
        root,
        "# BLOCKER: the next Bitwarden CLI dropped the native linux build we depend on; "
        "holding until it returns\nbw\n",
    )
    result = run_fixture(gate, root, dc_listing(gate, root))
    gate.assert_exit(
        0, result, "a blocklist entry with a substantive BLOCKER reason must be accepted"
    )
    gate.assert_not_contains(result.err, "BLOCKER", "no reason finding")
    gate.log_pass("well-formed blocklist entry is accepted")


def test_dc_pins_driver_selftest_holds_the_version_and_hash_properties_upgrade_proved(gate):
    """The retired `--upgrade` cases (the version and both sha256 ARGs moving together, and a release missing one digest refused) live in the devcontainer pins driver's selftest. Running it here keeps them proved: it must exit 0 and print a PASS line for each."""
    npx = harness.require_tool(
        "npx", "install node; the selftest is a TypeScript program driven through tsx"
    )
    result = harness.run(
        [npx, "tsx", "scripts/lib/pins/drivers/devcontainer-selftest.ts"], cwd=paths.repo_root()
    )
    gate.assert_exit(0, result, "the devcontainer pins driver selftest must pass")
    for line in (
        "bw: the version and both sha256 ARGs move together, by the asset filenames the registry names",
        "bw: a release with no digest for one hashed asset is refused, not moved with a stale hash",
    ):
        gate.assert_contains(result.out, "PASS  " + line, "the selftest proves: " + line)
    gate.log_pass("the devcontainer driver selftest proves the retired upgrade properties")


def gomod(go: str) -> str:
    return "module %s\n\ngo %s\n" % (GOPLS_MODULE, go)


def run_gomod(
    gate, tmp_path, newer: list[tuple[str, str]], gomods: dict[str, str], go: str = "1.26.5"
):
    """The gate with gopls answering `newer` releases (version, publish date) above its pin, and a go.mod fixture, on an image whose Go is `go`. Under the fixture the go.mod is read from it and never from the network, so a key it lacks is a go.mod that was not obtained."""
    if GOPLS not in devcontainer_ids(gate):
        gate.log_fail("the go.mod cases drive %s, which the source list no longer holds" % GOPLS)
    root = build_root(gate, tmp_path, "dc", go=go)
    listing = dc_listing(gate, root)
    src = source(GOPLS)
    for version, published in reversed(newer):
        listing[src["repo"]].insert(0, release(src["tagPrefix"] + version, published))
    return run_fixture(
        gate, root, listing, gomod={"%s@%s" % (GOPLS_MODULE, k): v for k, v in gomods.items()}
    )


def gopls_pin() -> str:
    for line in REAL_DOCKERFILE.read_text(encoding="utf-8").splitlines():
        if line.startswith("ARG GOPLS_VERSION="):
            return line.split("=", 1)[1].split()[0]
    return ""


def test_dc_a_release_needing_a_newer_go_defers_to_the_buildable_one(gate, tmp_path):
    """gopls `top` needs go 1.999.0, newer than the image's Go; the pin is judged against `next`, whose go.mod builds, so the pin is behind THAT one. Without the go.mod judgement the finding would name `top`."""
    top, nxt = patch_up(gopls_pin(), 99), patch_up(gopls_pin(), 98)
    result = run_gomod(
        gate,
        tmp_path,
        [(top, LONG_AGO), (nxt, LONG_AGO)],
        {top: gomod("1.999.0"), nxt: gomod("1.20.0")},
    )
    gate.assert_exit(1, result, "the pin is behind the newest release the image can build")
    gate.assert_contains(result.err, "-> %s" % nxt, "the finding names the buildable release")
    gate.assert_not_contains(result.err, "-> %s" % top, "not the one that needs a newer Go")
    gate.assert_contains(result.err, fix_line(GOPLS), "the bump is printed")
    gate.log_pass(
        "a release needing a newer Go is passed over and the newest buildable one is judged"
    )


def test_dc_every_newer_release_needing_a_newer_go_is_not_behind(gate, tmp_path):
    """The 2026-10-18 shape: the only newer gopls needs a newer Go than the image. The pin is deferred, not behind, so the gate is green. This is the case that goes red without the go.mod judgement in drivers/devcontainer.ts."""
    top = patch_up(gopls_pin(), 99)
    result = run_gomod(gate, tmp_path, [(top, LONG_AGO)], {top: gomod("1.999.0")})
    gate.assert_exit(0, result, "a pin whose every newer release needs a newer Go is not behind")
    gate.assert_contains(result.out, "  deferred    %s: " % GOPLS, "the pin is deferred")
    gate.assert_contains(result.out, "needs go 1.999.0", "the deferral names the Go it needs")
    gate.assert_not_contains(result.err, "behind a release", "the pin is not called behind")
    gate.log_pass("a pin whose newer releases all need a newer Go is deferred")


def test_dc_control_the_same_release_is_behind_once_the_image_has_its_go(gate, tmp_path):
    """CONTROL for the case above: the identical upstream and go.mod on an image whose Go meets the directive make gopls behind, so that case's green comes from the go.mod judgement and from nothing else."""
    top = patch_up(gopls_pin(), 99)
    result = run_gomod(gate, tmp_path, [(top, LONG_AGO)], {top: gomod("1.999.0")}, go="9.999.0")
    gate.assert_exit(1, result, "a release the image's Go can build makes the pin behind")
    gate.assert_contains(result.err, "pin(s) are behind a release", "the pin is called behind")
    gate.assert_contains(result.err, fix_line(GOPLS), "with its bump")
    gate.log_pass("the same release is behind on an image with a new enough Go")


def test_dc_a_go_mod_that_was_not_obtained_is_red(gate, tmp_path):
    """FAIL CLOSED: a newer gopls whose go.mod was not obtained is not eligible and not deferred; the pin was not compared, which is red."""
    top = patch_up(gopls_pin(), 99)
    result = run_gomod(gate, tmp_path, [(top, LONG_AGO)], {})
    gate.assert_exit(1, result, "a go.mod that was not obtained fails the gate")
    gate.assert_contains(result.err, "NOT compared", "the pin is reported as not compared")
    gate.assert_contains(result.err, "%s (pinned " % GOPLS, "the finding names the pin")
    gate.assert_contains(result.err, "no go.mod for it in the fixture", "and the go.mod")
    gate.assert_not_contains(
        result.out, "leaf(s) compared with upstream", "no green line is printed"
    )
    gate.log_pass("a go.mod that was not obtained is red")


# ======================================================================================== real-provider (21)


def rp_served(listing: Mapping[str, object], **answers: list[tuple]) -> dict[str, list[tuple]]:
    """A stub script: each repository answering its listing, then the `bitwarden=` / `vaultwarden=` overrides."""
    script = {route(repo): [ok(rels)] for repo, rels in listing.items()}
    repos = {"bitwarden": BITWARDEN, "vaultwarden": VAULTWARDEN}
    script.update({route(repos[name]): listed for name, listed in answers.items()})
    return script


def test_rp_control_both_listings_served_over_http_is_green(gate, tmp_path):
    """The control for every red case below: the same stub, answering, is green, so a red there is the failure and not the stub."""
    root = build_root(gate, tmp_path, "rp")
    with stub_upstream(rp_served(rp_listing())) as stub:
        result = run_http(gate, root, stub.base)
        gate.assert_exit(0, result, "two listings served over HTTP pass")
        gate.assert_contains(result.out, judged(2), "the count is printed")
        gate.assert_eq(stub.asked(route(BITWARDEN)), 1, "bitwarden is asked once")
        gate.assert_eq(stub.asked(route(VAULTWARDEN)), 1, "vaultwarden is asked once")
        gate.assert_eq(len(stub.requests), 2, "two requests reached the stub")
        gate.assert_eq(stub.tokens_seen(), 0, "the token is not sent to a seam")
    gate.log_pass("the stub upstream, answering, is green")


def test_rp_a_stale_pin_over_http_still_fires(gate, tmp_path):
    root = build_root(gate, tmp_path, "rp")
    listing = rp_listing()
    listing[VAULTWARDEN].insert(0, release("1.38.0"))
    with stub_upstream(rp_served(listing)) as stub:
        result = run_http(gate, root, stub.base)
    gate.assert_exit(1, result, "a pin behind an aged release fails over HTTP too")
    gate.assert_contains(result.err, fix_line(RP_VW), "the bump is printed")
    gate.assert_not_contains(result.err, "NOT compared", "a stale pin is not a failed fetch")
    gate.log_pass("the HTTP path judges a listing the way the fixture path does")


def test_rp_an_unreachable_upstream_is_red(gate, tmp_path):
    root = build_root(gate, tmp_path, "rp")
    port = closed_port()
    result = run_http(gate, root, "http://127.0.0.1:%d" % port)
    gate.assert_exit(1, result, "an upstream nothing answers on fails closed")
    gate.assert_contains(result.err, "2 pin(s) were NOT compared", "both are named")
    gate.assert_contains(
        result.err,
        "%s (pinned %s): GET 127.0.0.1:%d/repos/%s/releases -> network error ECONNREFUSED, after 3 attempt(s)"
        % (RP_BW, PIN_BW, port, BITWARDEN),
        "the finding names the pin, the host and path, the error code and the attempts",
    )
    gate.assert_contains(
        result.err, "%s (pinned %s)" % (RP_VW, PIN_VW), "the second pin is a finding too"
    )
    gate.assert_contains(result.err, "The comparison did not happen", "the finding says so")
    gate.assert_contains(
        result.err,
        "UPSTREAM REACHABILITY FAILURE (127.0.0.1:%d), not a stale pin" % port,
        "the finding says what kind of red this is and names the host",
    )
    gate.assert_contains(result.err, "attempt 2 of 3 failed", "the retries are visible")
    gate.assert_not_contains(
        result.out, "leaf(s) compared with upstream", "no green line is printed"
    )
    gate.assert_not_contains(result.err, "per_page", "the query string is not printed")
    assert_no_token(gate, result)
    gate.log_pass("an unreachable upstream is red after three attempts")


def test_rp_an_empty_release_list_is_not_compared(gate, tmp_path):
    """The empty-list rule the devcontainer side shares (scripts/lib/upstream.ts askFirstReleasePage, emptyReleaseList): asked again within the budget, then reachability, not an unusable listing."""
    root = build_root(gate, tmp_path, "rp")
    with stub_upstream(rp_served(rp_listing(), vaultwarden=[ok([])])) as stub:
        result = run_http(gate, root, stub.base)
        gate.assert_eq(
            stub.asked(route(VAULTWARDEN)), 3, "an empty list is asked again within the budget"
        )
    gate.assert_exit(1, result, "an empty release list fails closed")
    gate.assert_contains(result.err, "1 pin(s) were NOT compared", "one not-compared finding")
    gate.assert_contains(
        result.err, "HTTP 200 with an empty release list", "it names the empty answer"
    )
    gate.assert_contains(
        result.err, "::finding::pin-freshness:outage:%s" % RP_VW, "keyed as an outage"
    )
    gate.log_pass("an empty release list is not compared")


def test_rp_a_rate_limit_is_red(gate, tmp_path):
    root = build_root(gate, tmp_path, "rp")
    with stub_upstream(rp_served(rp_listing(), vaultwarden=[RATE_LIMITED])) as stub:
        result = run_http(gate, root, stub.base)
        gate.assert_eq(stub.asked(route(VAULTWARDEN)), 1, "a primary rate limit is not asked again")
    gate.assert_exit(1, result, "a rate limit fails closed")
    gate.assert_contains(result.err, "1 pin(s) were NOT compared", "one pin is the finding")
    gate.assert_contains(
        result.err,
        "/repos/%s/releases -> HTTP 403 (rate limit, resets 2026-10-" % VAULTWARDEN,
        "the finding names the path, the status and the reset",
    )
    gate.assert_contains(result.err, "after 1 attempt(s)", "the attempt count is printed")
    gate.assert_not_contains(result.err, RP_BW, "the other pin was judged, and is no finding")
    assert_no_token(gate, result)
    gate.log_pass("a rate limit is red at once")


def test_rp_a_refused_token_is_red(gate, tmp_path):
    root = build_root(gate, tmp_path, "rp")
    with stub_upstream(rp_served(rp_listing(), bitwarden=[status(401)])) as stub:
        result = run_http(gate, root, stub.base)
        gate.assert_eq(stub.asked(route(BITWARDEN)), 1, "a refused token is not asked again")
    gate.assert_exit(1, result, "an authentication failure fails closed")
    gate.assert_contains(result.err, "HTTP 401 (the token was refused)", "the status is named")
    gate.assert_contains(
        result.err, "::finding::pin-freshness:not-compared:%s" % RP_BW, "a definite answer"
    )
    assert_no_token(gate, result)
    gate.log_pass("a refused token is red")


def test_rp_a_persistent_server_error_is_red(gate, tmp_path):
    root = build_root(gate, tmp_path, "rp")
    with stub_upstream(rp_served(rp_listing(), vaultwarden=[status(503)])) as stub:
        result = run_http(gate, root, stub.base)
        gate.assert_eq(stub.asked(route(VAULTWARDEN)), 3, "a 5xx is asked three times and no more")
    gate.assert_exit(1, result, "a 5xx that outlasts the retry budget fails closed")
    gate.assert_contains(result.err, "-> HTTP 503, after 3 attempt(s)", "status and attempts")
    gate.log_pass("a persistent 5xx is red after the budget")


def test_rp_a_transient_failure_then_success_is_green(gate, tmp_path):
    root = build_root(gate, tmp_path, "rp")
    listing = rp_listing()
    script = rp_served(
        listing,
        bitwarden=[status(503), ok(listing[BITWARDEN])],
        vaultwarden=[(429, {"retry-after": "1"}, {}), ok(listing[VAULTWARDEN])],
    )
    with stub_upstream(script) as stub:
        result = run_http(gate, root, stub.base)
        gate.assert_eq(stub.asked(route(BITWARDEN)), 2, "the 503 is asked again once")
        gate.assert_eq(stub.asked(route(VAULTWARDEN)), 2, "the 429 is asked again once")
    gate.assert_exit(0, result, "a failure that clears inside the retry budget passes")
    gate.assert_contains(result.err, "attempt 1 of 3 failed (HTTP 503)", "the retry is visible")
    gate.assert_contains(result.out, judged(2), "both were compared")
    gate.log_pass("a transient failure followed by the listing is green")


def test_rp_a_wait_longer_than_the_budget_is_not_retried(gate, tmp_path):
    root = build_root(gate, tmp_path, "rp")
    listing = rp_listing()
    script = rp_served(
        listing, vaultwarden=[(429, {"retry-after": "3600"}, {}), ok(listing[VAULTWARDEN])]
    )
    with stub_upstream(script) as stub:
        result = run_http(gate, root, stub.base)
        gate.assert_eq(stub.asked(route(VAULTWARDEN)), 1, "an hour's wait is not slept through")
    gate.assert_exit(1, result, "a wait the budget cannot hold fails closed")
    gate.assert_contains(result.err, "HTTP 429 (rate limit), after 1 attempt(s)", "named")
    gate.log_pass("a Retry-After beyond the budget is red at once")


def test_rp_a_response_that_is_not_json_is_red(gate, tmp_path):
    root = build_root(gate, tmp_path, "rp")
    with stub_upstream(
        rp_served(rp_listing(), bitwarden=[(200, {}, b"<html>proxy</html>")])
    ) as stub:
        result = run_http(gate, root, stub.base)
    gate.assert_exit(1, result, "a 200 that is not JSON is not a pass")
    gate.assert_contains(result.err, "the response is not JSON", "the error says what answered")
    gate.assert_contains(result.err, "%s (pinned %s)" % (RP_BW, PIN_BW), "naming the pin")
    gate.assert_not_contains(
        result.out, "leaf(s) compared with upstream", "no green line is printed"
    )
    gate.log_pass("a non-JSON answer is red")


def test_rp_passes_when_the_pin_is_the_newest_release(gate, tmp_path):
    root = build_root(gate, tmp_path, "rp")
    result = run_fixture(gate, root, rp_listing())
    gate.assert_exit(0, result, "a pin equal to upstream's newest stable release passes")
    gate.assert_contains(result.out, judged(2), "the green line is printed")
    gate.log_pass("current pins pass")


def test_rp_fires_on_a_newer_release_past_the_window(gate, tmp_path):
    root = build_root(gate, tmp_path, "rp")
    listing = rp_listing()
    listing[BITWARDEN].insert(0, release("browser-v2026.10.0", "2026-10-08T12:00:00Z"))
    result = run_fixture(gate, root, listing)
    gate.assert_exit(1, result, "a pin behind an aged release fails")
    gate.assert_contains(
        result.err, "  %s: %s -> 2026.10.0" % (RP_BW, PIN_BW), "the pin, its value, the release"
    )
    gate.assert_contains(result.err, fix_line(RP_BW), "the finding gives the pins bump command")
    gate.assert_not_contains(result.err, RP_VW, "a current pin is not in the fix")
    gate.log_pass("a stale pin fires with the pin, the release and the bump command")


def test_rp_both_pins_behind_each_get_their_bump_line(gate, tmp_path):
    root = build_root(gate, tmp_path, "rp")
    listing = rp_listing()
    listing[BITWARDEN].insert(0, release("browser-v2026.10.0"))
    listing[VAULTWARDEN].insert(0, release("1.38.0"))
    result = run_fixture(gate, root, listing)
    gate.assert_exit(1, result, "two pins behind fail")
    for pin in (RP_BW, RP_VW):
        gate.assert_contains(result.err, fix_line(pin), "each stale pin names its own bump")
    gate.log_pass("two stale pins each name their pins bump")


def test_rp_defers_a_release_inside_the_window(gate, tmp_path):
    root = build_root(gate, tmp_path, "rp")
    listing = rp_listing()
    listing[VAULTWARDEN].insert(0, release("1.38.0", an_hour_ago()))
    result = run_fixture(gate, root, listing)
    gate.assert_exit(0, result, "a release published an hour ago is not a finding yet")
    gate.assert_contains(result.out, "  deferred    %s: " % RP_VW, "the pin is deferred")
    gate.assert_contains(result.out, "1.38.0", "the note names the deferred release")
    gate.assert_contains(result.out, "clears the window at", "the note says when it clears")
    gate.log_pass("a fresh release is deferred with a note")


def test_rp_the_newest_eligible_release_is_the_finding(gate, tmp_path):
    root = build_root(gate, tmp_path, "rp")
    listing = rp_listing()
    listing[BITWARDEN].insert(0, release("browser-v2026.10.0"))
    listing[BITWARDEN].insert(0, release("browser-v2026.10.1", an_hour_ago()))
    result = run_fixture(gate, root, listing)
    gate.assert_exit(1, result, "an aged release behind a fresh one is still a finding")
    gate.assert_contains(
        result.err, "  %s: %s -> 2026.10.0" % (RP_BW, PIN_BW), "the finding names the aged release"
    )
    gate.assert_not_contains(result.err, "-> 2026.10.1", "the fresh release is not the finding")
    gate.log_pass("a fresh release does not hide an aged one behind it")


def test_rp_ignores_what_is_not_a_stable_release_of_the_pin(gate, tmp_path):
    root = build_root(gate, tmp_path, "rp")
    listing = rp_listing()
    listing[BITWARDEN][:0] = [
        release("browser-v2026.11.0", prerelease=True),
        release("browser-v2026.11.1", draft=True),
        release("browser-v2026.11.2-beta.1"),
        release("desktop-v2026.11.3"),
    ]
    listing[VAULTWARDEN].insert(0, release("1.38.0", prerelease=True))
    result = run_fixture(gate, root, listing)
    gate.assert_exit(
        0, result, "a pre-release, a draft, a beta tag and another component are not findings"
    )
    gate.assert_contains(result.out, judged(2), "both compared and current")
    gate.log_pass("pre-releases, drafts, beta tags and other components are ignored")


def test_rp_a_listing_absent_from_the_fixture_is_red(gate, tmp_path):
    root = build_root(gate, tmp_path, "rp")
    listing = rp_listing()
    del listing[VAULTWARDEN]
    result = run_fixture(gate, root, listing)
    gate.assert_exit(1, result, "a pin with no listing was not compared, which is not a pass")
    gate.assert_contains(result.err, "NOT compared", "the finding says the pin was not compared")
    gate.assert_contains(
        result.err, "%s (pinned %s)" % (RP_VW, PIN_VW), "the finding names the pin"
    )
    gate.assert_not_contains(result.err, RP_BW, "the other pin is judged, and is no finding")
    gate.assert_not_contains(
        result.out, "leaf(s) compared with upstream", "no green line is printed"
    )
    gate.log_pass("a pin with no listing is red")


def test_rp_a_listing_that_is_not_a_release_list_is_red(gate, tmp_path):
    root = build_root(gate, tmp_path, "rp")
    listing: dict[str, object] = dict(rp_listing())
    listing[BITWARDEN] = {"message": "Moved Permanently"}
    result = run_fixture(gate, root, listing)
    gate.assert_exit(1, result, "an answer that is not a release list is not a network failure")
    gate.assert_contains(result.err, "could not be compared", "the definite class")
    gate.assert_contains(
        result.err,
        "%s: the releases list is not an array" % BITWARDEN,
        "the error names the repository",
    )
    gate.log_pass("a malformed listing is red")


def test_rp_a_listing_without_the_tag_scheme_is_red(gate, tmp_path):
    root = build_root(gate, tmp_path, "rp")
    listing = rp_listing()
    listing[BITWARDEN] = [release("web-v2026.10.0"), release("extension-2026.10.0")]
    result = run_fixture(gate, root, listing)
    gate.assert_exit(
        1, result, "a listing with no release under the prefix would pass forever if soft"
    )
    gate.assert_contains(
        result.err, "no published browser-v<x.y.z> release found", "the error names the prefix"
    )
    gate.log_pass("a listing that lost the tag scheme is red")


def test_rp_an_unreadable_lock_file_is_red(gate, tmp_path):
    root = build_root(gate, tmp_path, "rp")
    (root / LOCK_REL).unlink()
    missing = run_fixture(gate, root, rp_listing())
    gate.assert_exit(1, missing, "no lock file means no pins were judged")
    gate.assert_contains(
        missing.err, "submodule must be checked out", "the error says what is missing"
    )
    gate.assert_not_contains(missing.err, "fix: npm run pins -- bump", "not read as a stale pin")
    write_lock(root, bitwarden={"version": "latest", "publishedAt": LONG_AGO, "sha256": "a" * 64})
    shapeless = run_fixture(gate, root, rp_listing())
    gate.assert_exit(1, shapeless, "a pin that is not a version cannot be compared")
    gate.assert_contains(shapeless.err, "bitwarden.version", "the error names the field")
    gate.assert_not_contains(shapeless.err, "fix: npm run pins -- bump", "not read as a stale pin")
    gate.log_pass("a missing or shapeless lock file is red")


def test_rp_the_tracked_lock_file_is_readable(gate, tmp_path):
    """The one case on the real file: the gate and the account repository agree on the lock file's shape."""
    if not REAL_LOCK.is_file():
        gate.log_fail("the tracked lock file is missing: %s" % paths.relative_to_root(REAL_LOCK))
    root = build_root(gate, tmp_path, "rp")
    shutil.copy2(REAL_LOCK, root / LOCK_REL)
    listing = {BITWARDEN: [release("browser-v0.0.1")], VAULTWARDEN: [release("0.0.1")]}
    result = run_fixture(gate, root, listing)
    gate.assert_exit(0, result, "the tracked pins are read and are newer than 0.0.1")
    gate.assert_contains(result.out, judged(2), "both compared")
    gate.log_pass("the tracked lock file parses")


# ======================================================================================== the box's named rules


def test_rp_a_hold_is_refused_there_is_no_hold_list(gate, tmp_path):
    """The real-provider gate kept NO HOLD LIST: a release that must not be adopted keeps the gate red until it is. The leaves carry `holds: []` in the registry, so `npm run pins -- hold real-provider:<pin>` is refused and writes nothing."""
    for entry in entries_of(real_provider_ids()):
        gate.assert_eq(entry["holds"], [], "%s carries no hold file in the registry" % entry["id"])
    root = build_root(gate, tmp_path, "rp")
    before = sorted(str(p.relative_to(root)) for p in root.rglob("*"))
    npx = harness.require_tool("npx", "install node; the pins CLI is a TypeScript program")
    result = harness.run(
        [
            npx,
            "tsx",
            str(PINS_CLI),
            "hold",
            RP_BW,
            "--reason",
            "the next browser extension changes the PRF answer the spec walks through",
        ],
        cwd=paths.repo_root(),
        env=run_env({"PINS_ROOT": str(root)}),
        env_replace=True,
    )
    gate.assert_exit(1, result, "a hold of a real-provider pin is refused")
    gate.assert_contains(
        result.combined, "%s: this entry has no hold file" % RP_BW, "the refusal names why"
    )
    gate.assert_contains(result.combined, "nothing written", "and nothing is written")
    gate.assert_eq(
        sorted(str(p.relative_to(root)) for p in root.rglob("*")), before, "the tree is unchanged"
    )
    gate.log_pass(
        "pins hold real-provider:bitwarden is refused: the real-provider pins have no hold list"
    )


def test_seams_planted_without_the_marker_are_a_refusal(gate, tmp_path):
    """Anti-vacuity: the seams cannot turn a real run green. The same fixture that is green with PIN_FRESHNESS_TEST=1 is a refusal without it."""
    root = build_root(gate, tmp_path, "rp")
    fixture = tmp_path / "upstream.json"
    fixture.write_text(json.dumps({"releases": rp_listing()}), encoding="utf-8")
    seams = {"PIN_FRESHNESS_ROOT": str(root), "PIN_FRESHNESS_FIXTURE": str(fixture)}
    marked = drive(run_env(seams))
    gate.assert_exit(0, marked, "control: the marked run over the current fixture is green")
    unmarked = drive(run_env({**seams, "PIN_FRESHNESS_TEST": ""}))
    gate.assert_exit(1, unmarked, "the unmarked run is refused")
    gate.assert_contains(unmarked.err, "set outside a test harness", "the refusal says why")
    gate.assert_contains(unmarked.err, "::finding::pin-freshness:setup:seam-refused", "keyed")
    gate.assert_not_contains(
        unmarked.out, "leaf(s) compared with upstream", "no verdict is printed"
    )
    gate.log_pass("a seam planted without the marker is a refusal, never a verdict")
