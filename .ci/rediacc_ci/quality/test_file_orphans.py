"""Every test/control file must be REACHED by something that CI runs.

THE DEFECT THIS CLOSES, paid for on 2026-08-23. `.claude/hooks/stop/ test-teammate-idle.py` was added with 20 controls, passed 20/20 when invoked by hand, was committed, and ran NOWHERE. Its only mention anywhere else in the tree was inside a code comment. Both existing wiring gates were green throughout:

  * `check-ci-parity.ts` compares the MANIFEST against the CI workflow surface.
    A file absent from the manifest is absent from both sides, so the two agree
    and it reports success.
  * `check_gate_reachability_coverage.py` asks whether every MANIFEST
    registration is reachable. It cannot ask about a file that never registered.

Both answer "is what we declared wired up?". Neither answers "is there anything here we forgot to declare?" -- and that second question is the one an orphan fails. A test nobody runs is worse than no test: it reports 20/20 to whoever runs it by hand, and it is counted as coverage in review.

WHAT COUNTS AS REACHED, deliberately generous. This gate is not trying to model the runner; it is trying to catch a file with NO path to CI at all. There are four ways in, and they are checked in this order:

  1. the file sits under a pytest root the ini collects (collected_roots),
  2. a gate manifest entry NAMES it, read structurally from gates.lock.json
     rather than text-matched in manifest.ts (manifest_tokens),
  3. its basename appears outside itself, on a non-comment line, in a shell
     script, a workflow, or package.json (referencing_files),
  4. it sits directly in a directory `test_hooks_delegates.py` globs `test-*.py`
     from at runtime (delegate_globbed).

Way 4 exists because way 3 stopped being true for a class of file on 2026-09-22: `test_hooks_delegates.py`'s TAILED table moved from a hand-maintained list of literal filenames to a runtime glob, closing the gap that let `test-block_push_to_protected_branch.py` ship wired to nothing for a full session (its test file existed, passed by hand, and was never in the list). A
glob has no literal basenames for `referencing_files` to find, so the files it now discovers need their own "collected, not mentioned" criterion -- the same shape as `collected_roots()` for pytest.

That admits a reference from an unreachable caller -- but a caller that is itself unreachable is a manifest problem, which is precisely what the other two gates DO see. The gaps are complementary on purpose.

DRILL LEGS are judged too (box J5 of agent/plans/PLAN-backup-program.md): every leg a drill declares in `KNOWN_LEGS` must be run by a workflow line (`./run.sh drill <name>` runs its `DEFAULT_LEGS`, `--legs` names others) or be named in `DRILL_LEG_EXEMPT` with a `BLOCKER:` reason; see `check_drill_legs`.

ANTI-VACUITY. Zero discovered files is a failure, not a pass: a glob that stops matching would otherwise report success having checked nothing. The success line prints the counts so a collapse is visible rather than silent.

---- gate ----
step: Test-file orphan check
needs: none
selftest: true
lane: quality-security
---- end gate ----
"""

import ast
import json
import os
import pathlib
import re
import subprocess
import sys
import tomllib

REPO = pathlib.Path(__file__).resolve().parents[3]

# Where test/control files live. Kept explicit rather than globbing the whole tree: node_modules and vendored fixtures are full of test-*.js that this gate has no business ruling on. THE ONE EDIT, per the driver contract: all three pytest roots land together rather than one per workstream. Six test files under .ci/rediacc_ci/tests and the shellscan differential under
# .claude/rediacc_hooks/tests were invisible to this gate until now, which is the shape it exists to catch -- a test file nothing runs.
SEARCH_DIRS = (
    ".claude/hooks",
    ".claude/rediacc_hooks/tests",
    # `.ci/scripts/test/gates` LEFT THIS TUPLE on 2026-10-08: W11-A/B/C and section 12 U1-U3 deleted its last test-*.sh, so it held no subject.
    ".ci/rediacc_ci/tests",
)
# Ignored folders the hooks and their tests write while they run.
LOCAL_STATE = frozenset({".claude/hooks/context/state", ".claude/rediacc_hooks/tests/.artifacts"})
NAME_RE = re.compile(r"^test[-_].*\.(py|sh|ts)$")

# TSX CONTROL HARNESSES. `scripts/__tests__/*.control.ts` and `*.test.ts` are named `<subject>.control.ts`, not `test-*`, so the `test[-_]*` pattern above never saw them: `git-listing-maxbuffer.control.ts` sat wired to nothing until it was added to check-standalone-selftests.ts by hand. They are judged by a different route, since no pytest root collects them: a manifest entry names the
# file, or a non-comment line in package.json, a TypeScript source under `scripts/` (the SELFTESTS table, a gate that imports its control) or a vitest config names it. Vitest never runs at the repository root, so a file is not reached just by sitting where a vitest include could glob it.
SCRIPT_TEST_DIRS = ("scripts/__tests__",)
# EVERY `__tests__` folder under this root is scanned too, not only the one above: `scripts/gates/__tests__` and `scripts/ci-runner/__tests__` (ten `*.test.ts` files) were invisible to this gate while it read a single hard-coded folder. Discovered rather than listed, so a new `scripts/<x>/__tests__` is judged the day it appears.
SCRIPT_TEST_ROOT = "scripts"
SCRIPT_NAME_RE = re.compile(r"^.+\.(control|test)\.ts$|^.+\.control\.test\.ts$")
SCRIPT_REF_DIRS = ("package.json", "scripts", ":(glob)**/vitest.config.*")

# Files that legitimately run only by hand, each with a stated reason. Adding to this list is a deliberate act; forgetting to wire a NEW test file is not, which is the asymmetry that makes this gate work.
EXEMPT: dict[str, str] = {
    # <basename>: reason
}

# Where a reference would live if the file were wired. DIRECTORIES, not globs. `.claude/hooks/**/*.sh` was the first spelling and it silently missed `.claude/hooks/test-hooks.sh` -- the single most likely caller in the tree -- because `**/` requires at least one intermediate directory and that file sits at depth 1. The gate reported the freshly-wired file as an orphan, which is how
# the bug was caught: a pathspec that is wrong in the narrowing direction produces FALSE POSITIVES here, so it announced itself. Had it been wrong the other way it would have gone quiet instead.
#
# `scripts/ci-runner` USED TO BE IN THIS TUPLE and was removed on 2026-09-06 (W2.4a). It was here for exactly one reason -- to text-match a basename inside the 5,700-line TypeScript literal in manifest.ts -- and registration is not a text fact, it is a structured one. See manifest_reached() below, which reads the committed JSON projection instead. The two were run side by side over
# the live tree before the swap; the evidence is in that function's docstring.
#
# `.claude/rediacc_hooks/tests` AND `.py` JOINED THE TUPLES when `.claude/hooks/test-hooks.sh` was retired, and the pair is one change rather than two. Eleven control suites under `.claude/hooks/` were named by that harness and by nothing else; their new caller is `test_hooks_delegates.py`, which pytest collects because the directory is a `testpaths` root. Adding the directory
# without the suffix would have matched no file in it, and the suffix without the directory would have widened four unrelated roots, so this gate would have gone on reporting eleven wired suites as orphans -- a pathspec wrong in the narrowing direction, which this comment already records once.
REF_DIRS = (
    ".claude/hooks",
    ".claude/rediacc_hooks/tests",
    ".ci/scripts",
    ".github/workflows",
    "package.json",
)
REF_SUFFIXES = (".sh", ".yml", ".yaml", ".ts", ".mts", ".mjs", ".json", ".py")

# REGISTRATION DATA IS NOT A RUNNER, the same rule as DATA_SOURCE in scripts/gates/check-selftest-reachability.ts. The gate manifest and its generated JSON inventories (gates.lock.json above all) list every file a gate was TRACED reading in its `paths`, and every control file is such a file, so a text mention there certified all 31 controls
# whatever happened to their real runner: on 2026-12-10, deleting the one line that ran check-account-page-docs.control.ts left this gate at rc 0, held up by manifest.ts and gates.lock.json alone. The registration route is manifest_reached(), which reads `run`, `leaves` and `ci.test` structurally; the mention route only counts a runner (a package.json script, a SELFTESTS row,
# an import, a workflow step). package.json is the one JSON kept: its scripts are commands, and nothing else here reads them.
DATA_MANIFEST = "scripts/ci-runner/manifest.ts"


def is_data_source(rel):
    """True for a file whose mention of a path is registration data, never a call: the gate manifest and every JSON but a package.json."""
    if rel == DATA_MANIFEST:
        return True
    return rel.endswith(".json") and rel.rsplit("/", 1)[-1] != "package.json"


# The manifest's machine-readable projection. Generated by scripts/gen/gen-gates-lock.ts, kept faithful to scripts/ci-runner/manifest.ts by check:ci-gates-lock.
LOCK = REPO / "scripts" / "ci-runner" / "gates.lock.json"


def manifest_tokens():
    """Every file path the gate manifest names, as a set of strings.

    THE THIRD WAY OF BEING REACHED, and the one this gate got by accident until 2026-09-06. `scripts/ci-runner` was simply a REF_DIR, so "wired into the gate manifest" was decided by whether the basename appeared as text anywhere in a 5,700-line TypeScript literal. That is the same shape of reader that shipped wrong twice in this repo -- see `_manifest_entries` in
    .claude/hooks/stop/wl_reggate.py (259 of 261 entries seen, found 2026-08-20) and the gate-id-convention gate (373 of 420, found 2026-09-06). A text match is not a registration; it happens to agree with one most of the time.

    PROVED EQUIVALENT BEFORE THE SWAP, which is the only thing that makes a drain a drain rather than a silent re-scoping. Both readers were run over the live tree at commit ac817a647 on 2026-09-06:

        checked: 164
        OLD orphan set size: 0      NEW orphan set size: 0
        SET EQUAL: True             per-file verdict differences: []
        reached ONLY via scripts/ci-runner text: 115, all 115 reached by the lock

    115 of the 164 files depended on that directory alone, so this was not a cosmetic swap; every one of them is covered structurally now.

    THREE FIELDS, deliberately, and `ci.test` is the arguable one. It declares which CI job covers a gate rather than what the gate runs -- check-gate-id- convention.sh says so at length and refuses to police it. Including it here is still right, because this gate asks the strictly weaker question "does ANYTHING point at this file", and its own header calls that generosity a design
    choice: a reference from an unreachable caller is a manifest problem, which the other two wiring gates DO see.

    And the worry is empirically empty anyway, which is worth recording so the
    next reader does not re-litigate it: all 13 `ci.kind == "test"` entries name
    a path that `run` or `leaves` already contributes, so `ci.test` widens the token set by exactly nothing today. Re-measure rather than trust:

        python3 -c "import json;d=json.load(open('scripts/ci-runner/gates.lock.json'));
        rl={w for e in d for v in [e.get('run')]+(e.get('leaves') or [])
            if isinstance(v,str) for w in [v]+v.split()};
        print([e['ci']['test'] for e in d if isinstance(e.get('ci'),dict)
               and e['ci'].get('kind')=='test' and e['ci'].get('test') not in rl])"
    """
    try:
        with LOCK.open(encoding="utf-8") as fh:
            parsed = json.load(fh)
    except (OSError, ValueError):
        return None  # cannot tell; the caller treats this as a failure, not a pass
    if not isinstance(parsed, list):
        return None
    toks = set()
    for entry in parsed:
        if not isinstance(entry, dict):
            continue
        values = [entry.get("run")]
        leaves = entry.get("leaves")
        if isinstance(leaves, list):
            values.extend(leaves)
        ci = entry.get("ci")
        if isinstance(ci, dict):
            values.append(ci.get("test"))
        for value in values:
            if isinstance(value, str):
                # A `run` is a command line, not always a bare path: split it so `bash x/y.sh --flag` still contributes `x/y.sh`.
                toks.add(value)
                toks.update(value.split())
    return toks


def manifest_reached(name, toks):
    """True when a manifest entry names this file, by full path or by basename."""
    return any(t == name or t.endswith("/" + name) for t in toks)


def registration_route_selfcheck(toks):
    """Prove the registration route can answer BOTH ways, on every invocation.

    This route decides 148 of the 176 subjects, so if `manifest_reached` ever answered True unconditionally -- a token set containing "" would do it, and so would a looser suffix rule -- this gate would report a clean tree while checking nothing, which is the exact shape its own header exists to catch in other files. The discovery floor below does not cover this: it proves files
    were FOUND, not that the verdict on them can vary.

    Two directions, both cheap:
      * a name the manifest registers nowhere must NOT be reached, and
      * a name the manifest genuinely registers MUST be.

    Returns None when both hold, else the message to print.
    """
    if not toks:
        return "manifest_tokens() produced no tokens; the registration route cannot reach anything"
    absent = "test-no-such-gate-script-0000000000.sh"
    if manifest_reached(absent, toks):
        return (
            "CONTROL: %s is registered nowhere yet manifest_reached() says it is reached, "
            "so the match is too loose and every subject would pass this route" % absent
        )
    # RETARGETED 2026-10-08. This picked a `.ci/scripts/test/gates/` token, and that directory emptied; any manifest token whose basename is test-shaped (NAME_RE) is the same claim, and on that day the manifest named eleven `.ci/rediacc_ci/tests/gates/test_gate_*.py`.
    present = next(
        (b for b in (t.rsplit("/", 1)[-1] for t in sorted(toks)) if NAME_RE.match(b)),
        None,
    )
    if present is None:
        return (
            "CONTROL: no test-shaped file among the manifest tokens; the lock has changed "
            "shape and this route now recognises nothing"
        )
    if not manifest_reached(present, toks):
        return (
            "CONTROL: %s is named by the manifest yet manifest_reached() denies it, so real "
            "registrations would be reported as orphans" % present
        )
    return None


def collected_roots():
    """The pytest roots, read from pyproject.toml's `testpaths`.

    A SECOND WAY OF BEING REACHED, and without it this gate is wrong about an entire testing style. Everywhere else in this repo a test file is wired by something NAMING it -- a workflow step, a package.json key, a case list in test-hooks.sh -- so "nothing mentions the file" is a sound proxy for "nothing runs the file". pytest does not work that way: it COLLECTS by convention from the roots
    the ini names, and a correctly wired pytest file is mentioned nowhere.

    Adding the two pytest roots to SEARCH_DIRS on 2026-09-06 therefore reported all eight of them as orphans at once -- eight files that a green `check:ci-pytest` had just collected and passed. Eight simultaneous findings of the same shape is a gate being wrong, not a tree being broken.

    Read from the ini rather than restated, so the two cannot drift; a root that disappears from `testpaths` stops conferring reachability the same day.
    """
    try:
        with (REPO / "pyproject.toml").open("rb") as fh:
            cfg = tomllib.load(fh)
    except OSError:
        return ()
    listed = cfg.get("tool", {}).get("pytest", {}).get("ini_options", {}).get("testpaths", [])
    return tuple(p.rstrip("/") + "/" for p in listed)


# Directories `test_hooks_delegates.py`'s TAILED table globs `test-*.py` from at runtime, since 2026-09-22.
# Kept as a plain directory tuple rather than importing that module: it pulls in pytest, and this gate must not gain a pytest dependency to answer a reachability question a directory listing already answers.
# `test_hooks_delegates.py`'s own `test_tailed_discovery_meets_its_floor` is the anti-vacuity check on THAT side of the same claim -- this gate checks that a discovered file is REACHED, that one checks that discovery still finds ENOUGH; neither substitutes for the other.
DELEGATE_GLOBBED_DIRS = (
    ".claude/hooks/context/",
    ".claude/hooks/post-bash/",
    ".claude/hooks/stop/",
    ".claude/rediacc_hooks/guards/",
)


def delegate_globbed(rel):
    """True when `rel` sits DIRECTLY (not nested further) in a globbed directory and is a `.py` file -- the same shape `pathlib.Path.glob("test-*.py")` matches, non-recursive."""
    return rel.endswith(".py") and any(
        rel.startswith(d) and "/" not in rel[len(d) :] for d in DELEGATE_GLOBBED_DIRS
    )


def discover():
    out: list[pathlib.Path] = []
    for d in SEARCH_DIRS:
        base = REPO / d
        if not base.is_dir():
            continue
        for cur, subdirs, files in os.walk(base):
            # Pruned before descending: what a run leaves there is no test and no input of this gate.
            subdirs[:] = [
                n
                for n in subdirs
                if (pathlib.Path(cur) / n).relative_to(REPO).as_posix() not in LOCAL_STATE
            ]
            named = (pathlib.Path(cur) / n for n in files if NAME_RE.match(n))
            out.extend(p for p in named if p.is_file())
    return sorted(out)


def script_test_dirs():
    """SCRIPT_TEST_DIRS plus every `__tests__` folder under SCRIPT_TEST_ROOT (node_modules skipped), as repo-relative posix paths."""
    dirs = set(SCRIPT_TEST_DIRS)
    root = REPO / SCRIPT_TEST_ROOT
    if root.is_dir():
        for cur, subdirs, _files in os.walk(root):
            # Prune before descending: a rglob would walk all of node_modules first and discard the matches after.
            subdirs[:] = [d for d in subdirs if d != "node_modules"]
            if "__tests__" in subdirs:
                dirs.add((pathlib.Path(cur) / "__tests__").relative_to(REPO).as_posix())
    return sorted(dirs)


def discover_script_tests():
    """The tsx control harnesses under every script test folder (the files `discover()` cannot see by name)."""
    out: set[pathlib.Path] = set()
    for d in script_test_dirs():
        base = REPO / d
        if base.is_dir():
            out.update(p for p in base.rglob("*") if p.is_file() and SCRIPT_NAME_RE.match(p.name))
    return sorted(out)


_CORPUS: dict[tuple[str, tuple[str, ...]], dict[str, str] | None] = {}


def ref_corpus(ref_dirs=REF_DIRS):
    """The tracked files under `ref_dirs` that could hold a reference, read once: {rel: text}, or None when git cannot list them.

    `git ls-files` rather than a Python walk: it lists tracked files only, so a stale copy in an untracked scratch directory cannot make an orphan look reached. It replaced `git grep -l` on 2026-12-10 because every `git grep` opens the object store (the pack directory), which path-trace.ts reads as unpinned git history and answers with a whole-tree verdict, so this gate could
    declare no inputs and re-ran on every commit. A name-only `ls-files` plus a plain read of each file is traced as exactly the names listed and the bytes read. Registration data (is_data_source) is dropped before it is read, so it is neither a reference nor an input.
    """
    key = (str(REPO), tuple(ref_dirs))
    if key not in _CORPUS:
        try:
            r = subprocess.run(
                ["git", "ls-files", "-z", "--", *ref_dirs],
                cwd=REPO,
                capture_output=True,
                text=True,
                check=False,
            )
        except OSError:
            r = None
        if r is None or r.returncode != 0:
            _CORPUS[key] = None  # cannot tell; the caller treats this as a failure, not a pass
            return None
        corpus = {}
        for rel in r.stdout.split("\0"):
            if not rel or not rel.endswith(REF_SUFFIXES) or is_data_source(rel):
                continue
            try:
                corpus[rel] = (REPO / rel).read_text(encoding="utf-8", errors="replace")
            except OSError:
                continue  # tracked but deleted in the worktree: it references nothing
        _CORPUS[key] = corpus
    return _CORPUS[key]


def referencing_files(name, ref_dirs=REF_DIRS):
    """Files that mention `name` anywhere in their text (the caller drops the file itself and comment-only lines)."""
    corpus = ref_corpus(ref_dirs)
    if corpus is None:
        return None
    return [rel for rel, text in corpus.items() if name in text]


# --------------------------------------------------------------------------- drill legs
#
# A DRILL LEG IS A TEST TOO (box J5 of agent/plans/PLAN-backup-program.md), and the same question applies: is it reached by something CI runs? A drill declares its legs as a module-level `KNOWN_LEGS` list and, when some are opt-in, the default subset as `DEFAULT_LEGS` (a comma string); a workflow line that runs `./run.sh drill <name>` or `rediacc_ci.drills.<name>` runs the default legs, or exactly the `--legs` it names. A
# known leg no workflow runs must be named in DRILL_LEG_EXEMPT with a `BLOCKER:` reason; an exempt leg that a workflow does run, or that the drill no longer declares, fails as stale, so the list only shrinks. When box J8 adds leg `l` to the backup drill's defaults, the CI drill job reaches it with no edit here.
DRILLS_DIR = REPO / ".ci" / "rediacc_ci" / "drills"
WORKFLOWS_DIR = REPO / ".github" / "workflows"
DRILL_RUN_RE = re.compile(r"(?:\brun\.sh\s+drill\s+|\brediacc_ci\.drills\.)([a-z_]+)\b")
LEGS_FLAG_RE = re.compile(r"--legs[=\s]+([a-z0-9,]+)")
DRILL_REASON_MIN = 40
_LICENSE_DRILL_BLOCKER = (
    "BLOCKER: the license drill needs an ops VM worker running an enforcing renet build, "
    "which no CI job provides; legs c-f run under `npm run vm:check` (account phase A2.3) "
    "and its push receipt, legs a and b by hand"
)
# drill -> {leg: reason}. Each reason starts with `BLOCKER:`.
DRILL_LEG_EXEMPT = {
    "backup": {
        "i": (
            "BLOCKER: leg i runs `rdc backup verify` on a real repository and needs an ops VM; "
            "the CI drill job has no machine, so the leg is opt-in (`--legs i`) and runs by hand"
        ),
        "t": (
            "BLOCKER: leg t drives session expiry through real renet (`--renet --vm`) and the "
            "gateway's session-TTL seam; the CI drill job has no ops VM, so the leg is opt-in "
            "(`--legs t`) and runs by hand"
        ),
        "u": (
            "BLOCKER: leg u kills a real renet run and checks the reconcile (`--renet --vm`); "
            "the CI drill job has no ops VM, so the leg is opt-in (`--legs u`) and runs by hand"
        ),
        "v": (
            "BLOCKER: leg v runs a real database container through the backup hooks (`--renet --vm`); "
            "the CI drill job has no ops VM, so the leg is opt-in (`--legs v`) and runs by hand"
        ),
        "w": (
            "BLOCKER: leg w runs the tier-cadence verify against a real repository (`--renet --vm`); "
            "the CI drill job has no ops VM, so the leg is opt-in (`--legs w`) and runs by hand"
        ),
        "x": (
            "BLOCKER: leg x restores through real renet (`--renet --vm`); "
            "the CI drill job has no ops VM, so the leg is opt-in (`--legs x`) and runs by hand"
        ),
    },
    "license": dict.fromkeys(tuple("abcdefghi"), _LICENSE_DRILL_BLOCKER),
}


def _module_legs(path):
    """(KNOWN_LEGS, default legs) a drill module declares, or None when it declares no KNOWN_LEGS."""
    try:
        tree = ast.parse(path.read_text(encoding="utf-8"))
    except (OSError, SyntaxError, ValueError):
        return None
    values = {}
    for node in tree.body:
        if isinstance(node, ast.Assign) and len(node.targets) == 1:
            target = node.targets[0]
            if isinstance(target, ast.Name) and target.id in ("KNOWN_LEGS", "DEFAULT_LEGS"):
                try:
                    values[target.id] = ast.literal_eval(node.value)
                except ValueError:
                    continue
    known = values.get("KNOWN_LEGS")
    if not isinstance(known, list) or not all(isinstance(x, str) for x in known):
        return None
    default = values.get("DEFAULT_LEGS", known)
    if isinstance(default, str):
        default = [x for x in default.split(",") if x]
    return list(known), [x for x in default if x in known]


def declared_drills(drills_dir=DRILLS_DIR):
    """{drill name: (known legs, default legs)} for every drill module that declares KNOWN_LEGS."""
    out = {}
    for path in sorted(drills_dir.glob("*.py")):
        legs = _module_legs(path)
        if legs is not None:
            out[path.stem] = legs
    return out


def ci_drill_runs(text, drills):
    """{drill name: legs a workflow line runs} over one workflow's text; comment lines are skipped and a backslash continuation is read as one line."""
    runs: dict[str, set[str]] = {}
    joined = re.sub(r"\\\n", " ", text)
    for line in joined.splitlines():
        if line.lstrip().startswith("#"):
            continue
        for match in DRILL_RUN_RE.finditer(line):
            name = match.group(1)
            if name not in drills:
                continue
            known, default = drills[name]
            flag = LEGS_FLAG_RE.search(line[match.end() :])
            legs = [x for x in flag.group(1).split(",") if x] if flag else default
            runs.setdefault(name, set()).update(x for x in legs if x in known)
    return runs


def drill_leg_findings(drills, runs, exempt):
    """(unreached legs, problems, exempted count): every declared leg no workflow runs and no exemption names, and every stale or reasonless exemption."""
    unreached, problems, exempted = [], [], 0
    for name, (known, _default) in sorted(drills.items()):
        reached = runs.get(name, set())
        named = exempt.get(name, {})
        for leg in known:
            if leg in reached:
                if leg in named:
                    problems.append(
                        "drill %s leg %s is exempt but a CI job runs it (debt paid: delete the entry)"
                        % (name, leg)
                    )
                continue
            if leg in named:
                exempted += 1
                continue
            unreached.append("%s:%s" % (name, leg))
    for name, legs in sorted(exempt.items()):
        known = drills.get(name, ([], []))[0]
        for leg, reason in sorted(legs.items()):
            if leg not in known:
                problems.append(
                    "drill %s declares no leg %s, yet DRILL_LEG_EXEMPT names it (stale: delete it)"
                    % (name, leg)
                )
            if not (
                isinstance(reason, str)
                and reason.startswith("BLOCKER:")
                and len(reason) >= DRILL_REASON_MIN
            ):
                problems.append(
                    "drill %s leg %s needs a reason starting `BLOCKER:` of %d+ characters"
                    % (name, leg, DRILL_REASON_MIN)
                )
    return unreached, problems, exempted


def check_drill_legs():
    """0 when every declared drill leg is reached by a workflow or exempt by BLOCKER, else 1; prints the shape either way."""
    drills = declared_drills()
    if not drills:
        print(
            "✗ found ZERO drills declaring KNOWN_LEGS under %s -- the drill-leg check is not"
            % DRILLS_DIR.relative_to(REPO).as_posix()
        )
        print("  seeing the tree, so its green would mean nothing.")
        return 1
    runs: dict[str, set[str]] = {}
    workflows = sorted(WORKFLOWS_DIR.glob("*.yml"))
    for wf in workflows:
        for name, legs in ci_drill_runs(wf.read_text(encoding="utf-8"), drills).items():
            runs.setdefault(name, set()).update(legs)
    unreached, problems, exempted = drill_leg_findings(drills, runs, DRILL_LEG_EXEMPT)
    total = sum(len(known) for known, _ in drills.values())
    if problems or unreached:
        if problems:
            print("✗ DRILL_LEG_EXEMPT in %s is stale:\n" % pathlib.Path(__file__).name)
            for p in problems:
                print("  %s" % p)
            print()
        if unreached:
            print("✗ drill leg(s) that no CI job runs:\n")
            for leg in unreached:
                print("  %s" % leg)
            print("\n  Run the leg from a workflow (`./run.sh drill <name>` runs the drill's")
            print("  DEFAULT_LEGS, `--legs` names others), or, only when CI genuinely cannot run")
            print("  it, name it in DRILL_LEG_EXEMPT with a `BLOCKER:` reason.")
        return 1
    print(
        "✓ all %d drill leg(s) of %d drill(s) are reached by a CI job or exempt by BLOCKER "
        "(%d run by %d workflow file(s), %d exempt)"
        % (total, len(drills), total - exempted, len(workflows), exempted)
    )
    return 0


def main():
    """Both checks run, so one red never hides the other."""
    # Both reference corpora are read up front, whichever files end up needing the mention route, so a trace of this gate (path-trace.ts) sees every file a mention could come from and the declared inputs do not depend on which branch today's tree happens to take. An empty corpus means the gate cannot see the tree.
    for ref_dirs in (REF_DIRS, SCRIPT_REF_DIRS):
        corpus = ref_corpus(ref_dirs)
        if not corpus:
            print(
                "✗ %s reference files under %s -- every mention verdict would be UNCHECKED"
                % ("could not list" if corpus is None else "found ZERO", ", ".join(ref_dirs))
            )
            return 1
    drills = check_drill_legs()
    files = check_test_files()
    toks = manifest_tokens()
    if toks is None:
        print("✗ could not read %s -- control files UNCHECKED" % LOCK.relative_to(REPO).as_posix())
        return 1
    scripts_rc, _ = check_script_tests(toks)
    return 1 if drills or files or scripts_rc else 0


def names_file(line, name):
    """True when `line` names the file `name` itself, not a longer file whose name ends or starts with it (`buffer.control.ts` inside `git-listing-maxbuffer.control.ts`)."""
    return re.search(r"(?<![\w.-])%s(?![\w-]|\.\w)" % re.escape(name), line) is not None


def imports_as_js(line, name):
    """True when `line` imports the TypeScript file `name` through its ESM `.js` specifier (`import('./__tests__/x.test.js')`), the NodeNext spelling that `check-settings-ui-lint-exclusions.ts` uses to run its controls from `--selftest`. The `.ts` basename never appears on such a line, so `names_file` alone reported a control the gate runs as an orphan."""
    if not name.endswith(".ts") or not re.search(r"\b(import|require)\b", line):
        return False
    return names_file(line, name[:-3] + ".js")


def mention_reach(f, rel, ref_dirs=REF_DIRS):
    """(non-comment referencing files, all referencing files) for `f`, or None when git cannot list the reference files."""
    refs = referencing_files(f.name, ref_dirs)
    if refs is None:
        return None
    if f.name.endswith(".ts"):
        js_refs = referencing_files(f.name[:-3] + ".js", ref_dirs)
        if js_refs is None:
            return None
        refs = sorted({*refs, *js_refs})
    # A mention inside the file itself proves nothing.
    outside = [r for r in refs if r != rel]
    # A mention only in a comment is not a call. Cheap heuristic: require at least one reference line that is not comment-only.
    corpus = ref_corpus(ref_dirs) or {}
    real = []
    for r in outside:
        for line in corpus.get(r, "").splitlines():
            if (
                names_file(line, f.name) or imports_as_js(line, f.name)
            ) and not line.lstrip().startswith(("#", "//", "*")):
                real.append(r)
                break
    return real, outside


def check_script_tests(toks):
    """Judge the tsx control harnesses. Returns (exit code, reached count); zero discovered is a failure."""
    files = discover_script_tests()
    if not files:
        print(
            "✗ discovered ZERO control files under %s -- the glob is broken, and a green here "
            "would mean nothing." % ", ".join(script_test_dirs())
        )
        return 1, 0
    orphans, reached = [], 0
    for f in files:
        rel = f.relative_to(REPO).as_posix()
        if manifest_reached(f.name, toks):
            reached += 1
            continue
        found = mention_reach(f, rel, SCRIPT_REF_DIRS)
        if found is None:
            print(
                "✗ could not list the reference files for %s -- reporting UNCHECKED rather than fine"
                % rel
            )
            return 1, reached
        real, outside = found
        if real:
            reached += 1
        else:
            orphans.append((rel, outside))
    if orphans:
        print(
            "✗ control file(s) under %s that nothing CI runs reaches:\n"
            % ", ".join(script_test_dirs())
        )
        for rel, outside in orphans:
            print("  %s" % rel)
            if outside:
                print("      mentioned only in comments, by: %s" % ", ".join(outside))
            else:
                print(
                    "      named by no runner (registration data such as the gate manifest does not count)"
                )
        print("\n  Wire it: add a row to SELFTESTS in scripts/gates/check-standalone-selftests.ts,")
        print("  or call it from a package.json script or a manifest entry. Do NOT suppress it.")
        return 1, reached
    print(
        "✓ all %d control file(s) under %s are reached by a manifest entry or a non-comment mention"
        % (len(files), ", ".join(script_test_dirs()))
    )
    return 0, reached


def check_test_files():
    files = discover()
    if not files:
        print(
            "✗ discovered ZERO test files under %s -- the glob is broken, and a"
            % ", ".join(SEARCH_DIRS)
        )
        print("  green here would mean nothing. Fix the discovery before trusting this gate.")
        return 1

    roots = collected_roots()
    toks = manifest_tokens()
    if toks is None:
        print(
            "✗ could not read %s -- reporting UNCHECKED rather than fine.\n"
            "  115 of this gate's subjects reach CI through a manifest registration and\n"
            "  nothing else, so an unreadable lock would turn them into a wall of false\n"
            "  orphans. It is generated by scripts/gen/gen-gates-lock.ts and guarded by\n"
            "  check:ci-gates-lock, which is the gate that should be reporting this."
            % LOCK.relative_to(REPO).as_posix()
        )
        return 1

    broken = registration_route_selfcheck(toks)
    if broken is not None:
        print("\u2717 %s" % broken)
        print("  This gate declares selftest: true. It has just failed its own control,")
        print("  so its verdict on every other file is worthless. Fix manifest_reached()")
        print("  or manifest_tokens() before trusting anything below.")
        return 1

    orphans, checked, exempted, collected, delegated = [], 0, 0, 0, 0
    registered = 0
    for f in files:
        rel = f.relative_to(REPO).as_posix()
        if f.name in EXEMPT:
            exempted += 1
            continue
        # Reached by COLLECTION, not by mention. Not an exemption: the file must still sit under a root pytest is configured to collect, and check:ci-pytest runs that collection in CI and floors it.
        if rel.endswith(".py") and any(rel.startswith(r) for r in roots):
            collected += 1
            continue
        # Reached by REGISTRATION. `npm run ci` dispatches every manifest entry through scripts/ci-runner, so an entry naming this file IS a path to CI, and it is the path 115 of the 164 subjects take.
        if manifest_reached(f.name, toks):
            registered += 1
            continue
        # Reached by DELEGATE DISCOVERY: test_hooks_delegates.py globs this directory at runtime rather than naming files by hand.
        if delegate_globbed(rel):
            delegated += 1
            continue
        checked += 1
        found = mention_reach(f, rel)
        if found is None:
            print(
                "✗ could not list the reference files for %s -- reporting UNCHECKED rather than fine"
                % rel
            )
            return 1
        real, outside = found
        if not real:
            orphans.append((rel, outside))

    if orphans:
        print("✗ test file(s) that nothing CI runs reaches:\n")
        for rel, outside in orphans:
            print("  %s" % rel)
            if outside:
                print("      mentioned only in comments, by: %s" % ", ".join(outside))
            else:
                print(
                    "      named by no runner (registration data such as the gate manifest does not count)"
                )
        print("\n  A test nobody runs is worse than no test: it reports green to whoever")
        print("  runs it by hand and is counted as coverage in review.")
        print("\n  Wire it, by whichever of these fits:")
        print(
            "    - invoke it from a suite CI already runs (e.g. the delegate table in"
            " .claude/rediacc_hooks/tests/test_hooks_delegates.py),"
        )
        print("    - or register it in scripts/ci-runner/manifest.ts with its CI step, then")
        print("      regenerate scripts/ci-runner/gates.lock.json (check:ci-gates-lock),")
        print("      which is the file this gate now reads.")
        print("  Do NOT add it to EXEMPT to get past this; that list is for files that")
        print("  genuinely must not run in CI, and each entry states why.")
        return 1

    print(
        "✓ all %d test file(s) are reached by something CI runs "
        "(%d registered in the gate manifest, %d collected by pytest, %d delegate-globbed, "
        "%d exempt, %d reached by mention)"
        % (
            registered + collected + delegated + exempted + checked,
            registered,
            collected,
            delegated,
            exempted,
            checked,
        )
    )
    return 0


if __name__ == "__main__":
    from rediacc_ci.quality import gate_args

    gate_args.parse("check_test_file_orphans.py", sys.argv[1:], switches=())
    sys.exit(main())
