"""Port of `.ci/scripts/test/gates/test-gate-paths-exist.sh`, retired in W7 P5.

Gate: every hardcoded `packages/<name>/...` and `private/<name>/...` path constant in our tooling must resolve to something that exists in the tree.

WHY THIS EXISTS. PR #513 deleted `packages/web`, `packages/desktop`, `packages/e2e` and the middleware tree. 22+ scripts kept pointing at them. The paths did not throw -- they silently produced empty globs, empty Sets and empty file lists, so the gates built on top of them printed a checkmark for months
while asserting nothing at all (`check-www-only-translations.ts` compared two
empty sets). A dead path constant is the cheapest possible signal that a gate has gone vacuous, and it is fully static.

WHAT IT CHECKS.
  Tier A (package roots): the `packages/<name>` / `private/<name>` prefix of every
    literal must exist. Near-zero false-positive rate; this is the tier that
    catches a deleted workspace.
  Tier B (full paths): the whole literal must exist, but only when it is
    unambiguously a checked-in source path -- it carries a known source extension,
    or it ends in `/`. Anything else is left to Tier A.

WHAT IT DELIBERATELY DOES NOT CATCH, precision over recall, because a noisy gate gets suppressed and a suppressed gate is the bug being fixed: paths assembled at runtime from variables, glob patterns, anything inside a line comment, build outputs and vendored trees, extensionless paths, and submodule interiors when the submodule is not checked out.

THE SUBJECT IS THE SCAN ITSELF, which makes this port unlike most of the family. There is no separate `check-*.sh` to shell out to: the twin IS the detector, so porting it means re-expressing the detector in Python rather than driving a subject through a seam. The consequence is that parity here is a claim about two independent implementations agreeing on the same tree, which is
why the plant proof matters more than usual and why the extraction rules below are transcribed clause by clause from the twin's awk program rather than paraphrased.

THE CONTROLS PLANT INTO A COPY (agent/plans/PLAN-prepush-full-cpu.md PF15, 2026-10-05). Two cases used to plant a file inside the real `.ci/scripts/` and remove it again, so this module declared `XDIST_GROUP = xdist_groups.REAL_TREE_GROUP` and check:ci-pytest held an exclusive `tree:repo` claim for the whole pytest wall: a reader of that directory mid-plant, or a linter seeing a fixture vanish under it, was the flake being bought off. The walker and the extractor now take the root they read (`scan_targets(root)`, `extract_literals(rel, root)`, `collect_dead_paths(scan_root)`), and each control plants into a scratch tree shaped like this one's `.ci/scripts/` and scans THAT, with the same walk rules (suffix, the `.ci/scripts/test/` exclusion, dotfiles admitted). Literals are still resolved against the real tree, read-only, because "does `packages/<x>` exist" is a question about this repository. The scan-wholeness floor is still asserted on the real walk inside the control, which is the half that failed under load in the twin. No case writes the tree, so no group is needed.

THE SELF-SCANNING TRAP, and this file is squarely in it. The detector reports dead `packages/...` literals found in source files, and a port of it is a source file full of dead `packages/...` literals. The twin is invisible to itself because `scan_targets` excludes `.ci/scripts/test/*`; this module lives outside every scanned root, so it is invisible for a different and less
deliberate reason -- one that a future scanner widening its roots would quietly remove. So the fixture literal is RENDERED through a `%s` template and never appears whole in this file's bytes (`%` is outside the `[A-Za-z0-9._+-]` class the extractor uses, so the template cannot be extracted as a path), and `test_this_module_is_not_itself_a_finding` points the real detector at this
directory and fails BY NAME if that ever stops being true. Batch 3's `label-references` port paid for this rule; any port of a self-scanning subject owes the same treatment.
"""

import contextlib
import os
import pathlib
import re

from rediacc_ci import paths
from rediacc_ci.tests.gates import harness

ROOT = paths.repo_root()

# Where the two control cases plant their synthetic scan targets, RELATIVE TO THE SCRATCH TREE they plant into (see the docstring). `.ci/scripts` because it is a leg the walker reads; the twin chose it over `scripts/` on 2026-07-31 because a file appearing and vanishing in the linted `scripts/` raced `npm run check:lint` into `ENOENT`, a hazard the copy removes outright.
FIXTURE_REL_DIR = (".ci", "scripts")

# The fixture filenames carry THIS PROCESS's pid, and that is a correctness fix rather than tidiness. They used to be fixed names in the twin, so two concurrent invocations planted the same two paths and each cleanup deleted the OTHER run's fixture; on 2026-08-05 that surfaced as a false "detector broken".
#
# The dotfile prefix is load-bearing (it is what keeps biome and knip off
# these files) and the `.ts` suffix is what the scan globs for, so the pid goes between them. FIXTURE_NAME_PREFIX is the shape both fixtures share ACROSS pids and across the two LANGUAGES: the twin's fixtures are visible to this scan and this port's are visible to the twin's, so both sides scope themselves with it rather than assuming they are alone in the tree.
FIXTURE_PID_SUFFIX = str(os.getpid())
FIXTURE_NAME_PREFIX = ".gate-paths-exist-"

# Rendered, never written whole. See the self-scanning paragraph in the docstring.
MISSING_WORKSPACE = "definitely-not-a-workspace"
FIXTURE_BODY = 'const p = "packages/%s/src/index.ts";\n' % MISSING_WORKSPACE
# `DELETED_IN_513` is spliced in for the same reason: written whole, the comment line below would be a live unresolvable literal in this file's own bytes.
DELETED_IN_513 = "web/src/App.tsx"
NOISE_BODY = (
    "const a = `packages/${name}/src/index.ts`;\n"
    'const b = "packages/*/dist/**/*.js";\n'
    "// packages/%s was deleted in #513\n" % DELETED_IN_513
)

# Directory prefixes that are generated, vendored, or gitignored. A literal whose path traverses one of these is skipped in Tier B.
EPHEMERAL_SEGMENTS = re.compile(
    r"/(dist|build|bin|out|coverage|node_modules|\.astro|\.backups|\.cache)(/|$)"
)

# Extensions that mark a literal as a checked-in source path worth Tier B.
SOURCE_EXTENSIONS = re.compile(
    r"\.(ts|tsx|js|jsx|cjs|mjs|json|jsonc|md|mdx|sh|go|ya?ml|astro|css|html|toml|txt|py)$"
)

# The three clauses of the twin's awk program, one regex each.
#
# `PATH_RE` is the awk `match(s, /(packages|private)\/[A-Za-z0-9._+-]+(\/[A-Za-z0-9._+-]+)*\/?/)`. POSIX awk matches leftmost-LONGEST and Python matches leftmost-greedy-with- backtracking; for this pattern the two coincide, because the alternation has no shared prefix and the character class excludes `/`, so there is nothing for backtracking to give back.
PATH_RE = re.compile(r"(?:packages|private)/[A-Za-z0-9._+-]+(?:/[A-Za-z0-9._+-]+)*/?")
COMMENT_RE = re.compile(r"^\s*(//|#|\*|/\*)")
QUOTE_SPLIT_RE = re.compile("[\"'`]")
# awk's `[]*?{}$[]` bracket expression: a leading `]` is literal, so the members
# are `]`, `*`, `?`, `{`, `}`, `$`, `[`.
METACHARACTERS = "]*?{}$["

# The scan must be WHOLE before an empty result means anything. Every assertion here reads an empty finding list as "no dead paths", so a scan that silently walked a fraction of the tree hands back a clean bill of health from an instrument that barely ran.
#
# THIS IS NOT HYPOTHETICAL. Inside a full 168-gate `npm run ci` on 2026-08-05 the twin finished in 90.6s against 210-231s whenever it was healthy, and its own
# planted-defect control came back EMPTY. The signal was never a co-running gate;
# it was DURATION, the walk terminating around 40% of the way through under the pressure a full fleet applies. The floor converts that silent truncation into a loud refusal.
SCAN_FLOOR = int(os.environ.get("GATE_PATHS_SCAN_FLOOR", "150"))


def scan_targets(root: pathlib.Path = ROOT) -> list[str]:
    """The tooling files whose path constants we police, repo-relative.

    The three legs are the twin's three `find` invocations. `.ci/scripts/test/**` and every `__tests__` directory are excluded on purpose: those files name planted fixture paths that do not exist by design. `*.py` is in the list because 45 quality gates exist ONLY as `check_*.py` with no `.sh` twin left to cover them by accident.
    """
    found: list[str] = []

    def walk(rel_root: str, suffixes: tuple[str, ...], exclude_prefix: str | None = None) -> None:
        base = root / rel_root
        if not base.is_dir():
            return
        for dirpath, dirnames, filenames in os.walk(base):
            # A `__tests__` directory holds unit tests of the tooling, whose fixture arrays name made-up files on purpose (a planner fed `packages/cli/src/alpha.ts` is testing the planner), the same reason `.ci/scripts/test/` is out. The gates' own selftest fixtures are not exempt and are joined at run time instead.
            dirnames[:] = [d for d in dirnames if d not in ("node_modules", "__tests__")]
            for name in filenames:
                if not name.endswith(suffixes):
                    continue
                rel = os.path.relpath(os.path.join(dirpath, name), root)
                if exclude_prefix and rel.startswith(exclude_prefix):
                    continue
                if (root / rel).is_file():
                    found.append(rel)

    walk("scripts", (".ts", ".sh", ".py"))
    walk("packages/www/scripts", (".js",))
    walk(".ci/scripts", (".ts", ".sh", ".py"), exclude_prefix=".ci/scripts/test/")
    return found


# The head of a TypeScript selftest; its indentation is the one of the brace that closes it.
TS_SELFTEST_RE = re.compile(r"^([ \t]*)(?:async )?function selftest\(")


class UnclosedSelftestError(ValueError):
    """A selftest whose end is not in its file: everything behind it would be left out unseen."""


def typescript_selftest_lines(lines: list[str]) -> set[int]:
    """The numbers of the lines of each `function selftest(` in a TypeScript file, from its head to the brace that closes it.

    The closing brace has the indentation of the head, and `;`, a comment or anything else may stand behind it. A line such as `}): number {` closes the parameters and opens the body, so it is not the end.
    """
    inside: set[int] = set()
    start = 0
    indent = ""
    for number, line in enumerate(lines, start=1):
        if not start:
            head = TS_SELFTEST_RE.match(line)
            if not head:
                continue
            inside.add(number)
            # A function on one line ends where it begins.
            if "{" in line and line.count("{") == line.count("}"):
                continue
            start, indent = number, head.group(1)
            continue
        inside.add(number)
        if line.startswith(indent + "}") and not line.rstrip().endswith("{"):
            start = 0
    if start:
        raise UnclosedSelftestError(
            "%d: the function selftest has no closing brace in this file" % start
        )
    return inside


def extract_literals(rel_path: str, root: pathlib.Path = ROOT) -> list[tuple[str, int, str]]:
    """`(<file>, <line>, <path>)` for every quoted path literal in one file.

    A CLAUSE-BY-CLAUSE transcription of the twin's `EXTRACT_AWK`, in its order, because the order is what makes it correct: the Python docstring state machine runs BEFORE the comment skip, and the selftest cut runs before both.

    PYTHON NEEDS TWO SKIPS THAT BASH DOES NOT, and without them widening the scan to `*.py` is worse than not widening it. `.ci/scripts/test/**` is excluded wholesale by `scan_targets`, but a Python gate carries its selftest INSIDE the module, so that exclusion cannot be done by directory. Measured 2026-09-08 on the twin's first widened run, both findings were false: a path quoted
    in a DOCSTRING explaining a control, and a fixture in a selftest table whose whole point is that the path is NOT covered.

    Only text inside a quote pair is considered, which is what keeps prose out. Splitting each line on the three quote characters and dropping field 1 reproduces the twin's "a leading quote plus a run of non-quote characters" exactly: field N+1 is the run that followed the Nth quote.
    """
    try:
        text = (root / rel_path).read_text(encoding="utf-8", errors="replace")
    except OSError:
        # A scan target can VANISH mid-run: a concurrent invocation of this same detector plants and removes fixtures inside the scanned tree. The twin's awk retries file by file for the same reason. An unreadable neighbour is not this gate's finding.
        return []
    is_py = rel_path.endswith(".py")
    out: list[tuple[str, int, str]] = []
    in_doc = False
    in_self = False
    lines = text.split("\n")
    # The controls of a TypeScript gate, the same table of made-up paths as in a Python gate. What follows them is read again.
    controls = typescript_selftest_lines(lines) if rel_path.endswith(".ts") else set()
    for number, line in enumerate(lines, start=1):
        if is_py and line.startswith("def selftest("):
            in_self = True
        if in_self or number in controls:
            continue
        if is_py:
            quotes = line.count('"""') + line.count("'''")
            if in_doc:
                if quotes % 2 == 1:
                    in_doc = False
                continue
            if quotes % 2 == 1:
                in_doc = True
                continue
        if COMMENT_RE.match(line):
            continue
        for segment in QUOTE_SPLIT_RE.split(line)[1:]:
            if any(ch in segment for ch in METACHARACTERS):
                continue
            for match in PATH_RE.finditer(segment):
                candidate = match.group(0).rstrip(".")
                if candidate:
                    out.append((rel_path, number, candidate))
    return out


def declared_submodule(root: str) -> bool:
    """True when `.gitmodules` declares this path.

    A `private/<name>` that is NOT declared is an EXTERNAL repository this one does not track (private/growth and private/generative are separate GitLab repos). Such a root is legitimately missing from a fresh checkout, so its absence is not a dead path -- CI has no private/growth at all, which is what made the twin fail there while passing locally.
    """
    try:
        text = (ROOT / ".gitmodules").read_text(encoding="utf-8")
    except OSError:
        return False
    pattern = re.compile(r"^[ \t]*path[ \t]*=[ \t]*%s[ \t]*$" % re.escape(root), re.MULTILINE)
    return bool(pattern.search(text))


def submodule_checked_out(root: str) -> bool:
    """False when the `private/<name>` root is empty, meaning the submodule was never initialised in this checkout."""
    directory = ROOT / root
    if not directory.is_dir():
        return False
    return any(directory.iterdir())


def path_resolves(candidate: str) -> bool:
    """Existence check with the NodeNext `.js` -> `.ts` fallback: a `./x.js` specifier legitimately resolves to `x.ts`."""
    target = ROOT / candidate
    if target.exists():
        return True
    if candidate.endswith(".js"):
        return (ROOT / (candidate[: -len(".js")] + ".ts")).exists()
    if candidate.endswith(".jsx"):
        return (ROOT / (candidate[: -len(".jsx")] + ".tsx")).exists()
    return False


def collect_dead_paths(scan_root: pathlib.Path = ROOT) -> list[str]:
    """The twin's `collect_dead_paths`, findings sorted and de-duplicated. `scan_root` is the tree whose files are read; every literal is resolved against the real tree."""
    findings: set[str] = set()
    declared_cache: dict[str, bool] = {}
    checkout_cache: dict[str, bool] = {}
    for rel_path in scan_targets(scan_root):
        try:
            literals = extract_literals(rel_path, scan_root)
        except UnclosedSelftestError as unclosed:
            findings.add("SELFTEST %s:%s" % (rel_path, unclosed))
            continue
        for file_name, line, candidate in literals:
            rest = candidate.split("/", 1)[1] if "/" in candidate else ""
            root = candidate.split("/", 1)[0] + "/" + rest.split("/", 1)[0]
            if not (ROOT / root).is_dir():
                if root.startswith("private/"):
                    if root not in declared_cache:
                        declared_cache[root] = declared_submodule(root)
                    if not declared_cache[root]:
                        continue
                findings.add(
                    "TIER-A %s:%d: %s (workspace root %s does not exist)"
                    % (file_name, line, candidate, root)
                )
                continue
            # Tier B only: an uninitialised submodule is not a dead path.
            if root.startswith("private/"):
                if root not in checkout_cache:
                    checkout_cache[root] = submodule_checked_out(root)
                if not checkout_cache[root]:
                    continue
            if candidate == root:
                continue
            if EPHEMERAL_SEGMENTS.search(candidate):
                continue
            if not SOURCE_EXTENSIONS.search(candidate) and not candidate.endswith("/"):
                continue
            if path_resolves(candidate):
                continue
            findings.add("TIER-B %s:%d: %s" % (file_name, line, candidate))
    return sorted(findings)


def assert_scan_is_whole(gate) -> int:
    """Zero inputs is a FAILURE, never a pass, and so is a truncated walk."""
    count = len(scan_targets())
    if count < SCAN_FLOOR:
        gate.log_fail(
            "scan_targets yielded only %d file(s), floor %d: the walk TRUNCATED, so an "
            "empty finding list here would be a false clean bill rather than a clean tree"
            % (count, SCAN_FLOOR)
        )
    gate.log_pass("the scan is whole (%d files, floor %d)" % (count, SCAN_FLOOR))
    return count


@contextlib.contextmanager
def planted_fixture(stem: str, body: str):
    """Plant one scan target in a scratch tree, yield `(tree, basename)`, and remove both whatever happens.

    The tree is shaped like this repository's `.ci/scripts/` leg, so `scan_targets(tree)` walks it with exactly the rules it applies here; a fixture the walker would skip in place is skipped there too, and the control still fails. Nothing is written into the real tree (PF15).
    """
    name = "%s%s.%s.ts" % (FIXTURE_NAME_PREFIX, stem, FIXTURE_PID_SUFFIX)
    with harness.temp_dir() as tmp:
        tree = tmp / "tree"
        directory = tree.joinpath(*FIXTURE_REL_DIR)
        directory.mkdir(parents=True)
        (directory / name).write_text(body, encoding="utf-8")
        yield tree, name


# ---------------------------------------------------------------------------


def test_detector_fires_on_a_deleted_workspace(gate):
    """Control: prove the instrument can FAIL. A synthetic scan target naming a workspace that has never existed must be reported, otherwise this gate is exactly the vacuous check it was written to prevent."""
    with planted_fixture("fixture", FIXTURE_BODY) as (tree, planted):
        # Guard the CONTROL too, and for the sharper reason: this is the case that actually failed under load in the twin. Without the floor its failure message was "not in ''", which reads as "the detector is broken" when the truth was "the walk never reached the fixture". The floor is asserted on the REAL walk, the same walker the scratch tree is read with.
        assert_scan_is_whole(gate)
        dead = collect_dead_paths(tree)
        # Scoped to OUR fixture by name. A concurrent invocation plants the same dead path under its own pid, and an unscoped assertion would pass off that one -- a control that can be satisfied by somebody else's fixture is not a control. Anchored on the full fixture basename: a suffix match also catches this pid's noise fixture, whose name ends the same way.
        own = "\n".join(line for line in dead if planted in line)
        gate.assert_contains(
            own,
            "packages/%s" % MISSING_WORKSPACE,
            "detector must report a path under a nonexistent workspace",
        )
    gate.log_pass("detector fires on a deleted workspace (control case)")


def test_detector_ignores_runtime_and_glob_paths(gate):
    """Shape check: the two biggest false-positive sources must stay silent.

    Template literals carry `${}`, globs carry `*`, and comment prose names deleted
    paths on purpose. A detector that reported any of the three would be suppressed within a week, and a suppressed gate is the bug this whole file is about.
    """
    with planted_fixture("noise-fixture", NOISE_BODY) as (tree, planted):
        gate.assert_eq(
            [rel for rel in scan_targets(tree) if planted in rel] != [],
            True,
            "the walker must SEE the noise fixture, or its silence proves nothing",
        )
        dead = collect_dead_paths(tree)
        gate.assert_not_contains(
            "\n".join(dead),
            "gate-paths-exist-noise-fixture",
            "template literals, globs and comment prose must not be reported",
        )
    gate.log_pass("runtime-built paths, globs and comments are ignored")


def test_unit_test_fixture_names_are_out_of_the_scan_but_a_tooling_file_is_in(gate):
    """Control for the `__tests__` exclusion: the same dead literal is reported from a tooling file beside it and silent from a `__tests__` directory, so the exclusion cannot widen into skipping the tooling."""
    with harness.temp_dir() as tmp:
        tree = tmp / "tree"
        unit = tree / "scripts" / "__tests__"
        unit.mkdir(parents=True)
        (unit / "unit.test.ts").write_text(FIXTURE_BODY, encoding="utf-8")
        (tree / "scripts" / "tool.ts").write_text(FIXTURE_BODY, encoding="utf-8")
        seen = scan_targets(tree)
        gate.assert_eq("scripts/tool.ts" in seen, True, "the tooling file must be walked")
        gate.assert_eq("scripts/__tests__/unit.test.ts" in seen, False, "the unit test is out")
        dead = "\n".join(collect_dead_paths(tree))
        gate.assert_contains(dead, "scripts/tool.ts", "the dead literal in tooling is reported")
        gate.assert_not_contains(dead, "unit.test.ts", "the same literal in a unit test is not")
    gate.log_pass("__tests__ fixtures are skipped and tooling files are still scanned")


def test_a_typescript_selftest_is_out_but_the_code_around_it_is_in(gate):
    """The controls of a TypeScript gate name made-up files, like those of a Python gate. Only the body of `selftest` is skipped: the same dead literal before and after it is still reported."""
    dead_line = FIXTURE_BODY.strip()
    with harness.temp_dir() as tmp:
        tree = tmp / "tree"
        (tree / "scripts").mkdir(parents=True)
        for head in (
            "function selftest(): number {",
            "async function selftest(): Promise<number> {",
        ):
            (tree / "scripts" / "gate.ts").write_text(
                "\n".join([dead_line, head, "  " + dead_line, "}", dead_line, ""]),
                encoding="utf-8",
            )
            lines = [number for _, number, _ in extract_literals("scripts/gate.ts", tree)]
            gate.assert_eq(lines, [1, 5], "%s: only the lines around the body are read" % head)
    gate.log_pass("made-up paths in a TypeScript selftest are skipped, the code around it is read")


def test_a_typescript_selftest_ends_at_the_brace_with_its_indentation(gate):
    """Whatever stands behind the closing brace, the dead literal after the function is reported; the braces inside the body and of the parameters end nothing."""
    dead_line = FIXTURE_BODY.strip()
    head = "function selftest(): number {"
    shapes = {
        "};": [head, "  " + dead_line, "};"],
        "} with a comment": [head, "  " + dead_line, "} // the end"],
        "an indented function": ["  " + head, "    " + dead_line, "  }"],
        "a block in the body": [head, "  if (x) {", "  }", "  " + dead_line, "}"],
        "parameters on lines of their own": [
            *("function selftest({", "  a,", "}: {", "  a: string;", "}): number {"),
            *("  " + dead_line, "}"),
        ],
        "one line": ["function selftest(): number { return 0; }"],
    }
    with harness.temp_dir() as tmp:
        tree = tmp / "tree"
        (tree / "scripts").mkdir(parents=True)
        for name, body in shapes.items():
            (tree / "scripts" / "gate.ts").write_text(
                "\n".join([*body, dead_line, "function other() {", "}", ""]), encoding="utf-8"
            )
            lines = [number for _, number, _ in extract_literals("scripts/gate.ts", tree)]
            gate.assert_eq(lines, [len(body) + 1], "%s: only the line behind it is read" % name)
    gate.log_pass("the skip of a TypeScript selftest ends with the function")


def test_a_typescript_selftest_without_an_end_is_a_finding(gate):
    """A function that never closes would take the rest of the file out of the scan, so the file itself is reported."""
    with harness.temp_dir() as tmp:
        tree = tmp / "tree"
        (tree / "scripts").mkdir(parents=True)
        body = ["const a = 1;", "function selftest(): number {", "  return 0;", "  }", FIXTURE_BODY]
        (tree / "scripts" / "gate.ts").write_text("\n".join(body), encoding="utf-8")
        gate.assert_eq(
            collect_dead_paths(tree),
            ["SELFTEST scripts/gate.ts:2: the function selftest has no closing brace in this file"],
            "a selftest without an end is reported",
        )
    gate.log_pass("a TypeScript selftest without an end is reported")


def test_no_dead_path_constants(gate):
    """The real-tree verdict: every hardcoded workspace path still resolves."""
    assert_scan_is_whole(gate)
    # A CONCURRENT invocation of the twin plants its own control fixture, which is a deliberate dead path and would read here as a real finding. Filtering by the fixture filename shape is precise: nothing but this detector and its twin writes a `.gate-paths-exist-*` file into the scanned tree.
    dead = [line for line in collect_dead_paths() if FIXTURE_NAME_PREFIX not in line]
    if dead:
        for line in dead:
            gate.log_error(line)
        gate.log_fail("dead path constants found (see list above)")
    gate.log_pass("every hardcoded packages/* and private/* path constant resolves")


def test_this_module_is_not_itself_a_finding(gate):
    """THE SELF-SCANNING CONTROL, which the twin does not need and this port does.

    The twin is excluded from its own walk by `! -path '.ci/scripts/test/*'`, a deliberate line someone would have to delete. This module is excluded only because `.ci/rediacc_ci/` happens to be outside all three scanned roots, which a future widening would remove without anyone connecting the two. So the literals in this file are rendered through `%s` templates, and this case reds
    BY NAME if a template ever starts matching.
    """
    own = paths.relative_to_root(pathlib.Path(__file__))
    hits = ["%s:%d: %s" % (f, n, p) for f, n, p in extract_literals(own) if not path_resolves(p)]
    if hits:
        gate.log_fail(
            "this port's own source yields %d unresolvable path literal(s): %s. The "
            "fixture bodies must stay behind a `%%s` template, or a scanner that ever "
            "widens its roots to %s will report this file as a finding."
            % (len(hits), "; ".join(hits), os.path.dirname(own))
        )
    gate.log_pass("the port's own literals are all rendered, so it cannot flag itself")


def test_scripts_tsconfig_covers_both_tooling_trees(gate):
    """Same failure class, one level up: an `include` GLOB that resolves to nothing.

    A dead path constant and a dead include pattern fail identically -- both produce an empty set that every downstream check reports a checkmark over. `scripts/tsconfig.json` is the live example. It sat in the tree from creation until 2026-08-05 covering 70 files that nothing type-checked, and when it was
    finally run it produced 512 errors, ~99% of them artifacts of its own stale
    settings. A config that LOOKS like coverage is worse than no config, because it answers "is this tree type-checked?" with a yes.

    `--listFilesOnly` resolves the includes without type-checking. This is deliberately a COVERAGE assertion, not the type-check itself.
    """
    config = ROOT / "scripts" / "tsconfig.json"
    if not config.is_file():
        gate.log_fail(
            "scripts/tsconfig.json is gone; the tooling trees have no type-check target at all"
        )
    npx = harness.require_tool(
        "npx",
        "install node (the lane's setup-workspace step provides it); tsc is resolved through npx",
    )
    result = harness.run(
        [npx, "tsc", "-p", "scripts/tsconfig.json", "--listFilesOnly"], cwd=ROOT, timeout=600
    )
    if result.rc != 0:
        gate.log_fail(
            "could not resolve scripts/tsconfig.json's file list; a config that cannot be "
            "loaded checks nothing: %s" % (result.err.strip() or result.out.strip())
        )
    listed = result.out
    # CONTROL: an unresolvable or empty include would also produce a quiet pass below if we only checked for absence, so assert the list is non-trivial first. Anchored at the repo root: an unanchored "/scripts/" also matches packages/www/scripts/, which allowJs pulls in.
    prefix = os.fspath(ROOT)
    lines = listed.splitlines()
    n_scripts = len([x for x in lines if x.startswith(prefix + "/scripts/") and x.endswith(".ts")])
    n_ci = len([x for x in lines if x.startswith(prefix + "/.ci/scripts/") and x.endswith(".ts")])
    if n_scripts < 10:
        gate.log_fail(
            "scripts/tsconfig.json resolves only %d file(s) under scripts/; the include "
            "glob has gone empty or near-empty" % n_scripts
        )
    if n_ci < 1:
        gate.log_fail(
            "scripts/tsconfig.json resolves NO file under .ci/scripts/; that tree has no "
            "other tsconfig, so it is now unchecked by anything"
        )
    # And name one known file per tree, so a glob narrowed to a subdirectory still fails even while the counts stay healthy.
    gate.assert_contains(
        listed,
        "/scripts/gates/check-cli-docs.ts",
        "a known scripts/ file must be in the resolved set",
    )
    gate.assert_contains(
        listed,
        "/.ci/scripts/test/smoke-test-preview.ts",
        "the only .ci/scripts/ TypeScript file must be in the resolved set",
    )
    gate.log_pass(
        "scripts/tsconfig.json covers both tooling trees (%d under scripts/, %d under .ci/scripts/)"
        % (n_scripts, n_ci)
    )
