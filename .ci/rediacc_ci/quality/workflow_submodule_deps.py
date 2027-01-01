"""A workflow job that READS submodule source must CHECK OUT the submodules.

WHY THIS EXISTS. `Tests + Infra / Unit` ran a suite that parses `private/renet/pkg/prune/datastore.go` while its checkout took no submodules at all. It failed with ENOENT on a file it had never fetched, cancelled 26 sibling jobs, and read as a broken test rather than a missing checkout -- so the next reader goes into the test instead of the workflow. Five sibling jobs in the same
file already had the checkout; this one was added without it and nothing noticed.

WHY NO EXISTING GATE CATCHES IT. Every gate here gets a tree where the submodules are present, so the dependency is invisible: the test passes locally, passes in the lane that does check them out, and fails only in the one job that does not. The dependency lives across two files that nothing reads together -- the workflow's checkout step and a test file three call levels away.

WHAT IT CHECKS. For every job in every workflow, it walks what that job can actually execute -- `run:` lines, the repo scripts they name, `npm run` keys resolved through package.json (root and workspaces), and, crucially, the TEST FILES a test runner would sweep. If anything reachable names a real submodule path and the job configures no submodule checkout, that is the finding.

The test-runner hop is the load-bearing one and the reason this is not a grep. The defect was not in `run-unit.sh`; it was in a test file that script runs. A gate that only read the step's own text would have looked right at this bug and reported nothing, which is the failure mode this repo keeps paying for.

A GATE'S READS COME FROM ITS TRACE. A job that runs a gate of `gates.lock.json` whose traced `paths` name a submodule needs that checkout as well (`gate_run_scan`), in whichever workflow it runs it. `quality-docs-proof.yml` ran check:ci-docs-proofs with no submodule on disk, so 43 current proofs were reported missing (job 158979846842, 2026-12-23), and the text walk above cannot see it: the paths live in the docs pages. A checkout whose `if:` names an event answers only a gate step bound to the same event, because every other event runs the gate without it, and a checkout of another submodule answers nothing: the paths are compared. A run that may not hold the App key (a pull request: check:ci-bws-pr-path) passes `--partial` instead, accepted only on a gate whose own source reads that flag and which then names every proof it did not judge.

WHAT IT DOES NOT DO. It does not check that a submodule checkout is NEEDED -- an unnecessary one costs fetch time, not correctness, and pruning those is a performance question with a different owner.

THE RESTRICTED RULE (PLAN-sma-foundation.md SF3). private/ai-lab holds the private scenario suite, so it is readable by as few jobs as possible: only the jobs named in `RESTRICTED` may hold an App token that names its repository, and every other job that inits submodules skips it explicitly. Both directions are findings: an ai-lab grant off the list (an App token with no `repositories:` grants every repository the App is installed on, so it counts), a listed job whose token lacks ai-lab (its checkout would fail with "Repository not found" on GitHub only), an unlisted submodule checkout that would clone it, a listed job that skips it, and an unlisted job that reads its source. `update = none` in `.gitmodules` was refused in the plan: leases and local tooling seed submodules the same way and would silently skip it, so the skip lives in the workflow checkout steps.

A checkout is not only a checkout step. `ci.yml:initialize` runs `python3 -m rediacc_ci.ci.initialize`, which calls `git submodule update --init --recursive private/` itself, and its missing skip passed this gate and failed on GitHub with "Repository not found" (run 51447378742, 2026-12-23). So the programs a step starts are read too (`program_updates`): a `-m rediacc_ci.<module>`, a repo script the step names, and both again through an `npm run` key. Only the started program is read, never what it imports: the import closure names `release/local_gates.py`, which clones from local copies, for four jobs that never run it.

---- gate ----
step: Workflow submodule deps
needs: python-yaml
selftest: true
slow: true
---- end gate ----
"""

import functools
import json
import os
import pathlib
import re
import shlex
import sys
import tempfile
from collections.abc import Iterable

import yaml

from rediacc_ci import gitx, record_dirs

REPO = pathlib.Path(__file__).resolve().parents[3]
WORKFLOWS = REPO / ".github" / "workflows"

RED = "\033[0;31m"
GREEN = "\033[0;32m"
NC = "\033[0m"

# A job running one of these sweeps a package's test files, so those files are reachable from the job even though no step names them.
TEST_RUNNERS = re.compile(r"\b(vitest|jest|playwright)\b")

# Bounded, because a cycle in npm scripts would otherwise spin forever.
MAX_DEPTH = 6

# How far an `npm run` key is followed. See the note at its use site.
NPM_RESOLVE_DEPTH = 1


def submodule_paths() -> list[str]:
    """Submodule paths from .gitmodules, never a hardcoded list.

    A hardcoded list is how the i18n gates went blind to 379 keys: the set moved and the gate did not.
    """
    gitmodules = REPO / ".gitmodules"
    if not gitmodules.exists():
        return []
    return re.findall(r"^\s*path\s*=\s*(\S+)", gitmodules.read_text(), re.MULTILINE)


def npm_scripts() -> dict[str, str]:
    """Every npm script key in the root package.json and each workspace."""
    out: dict[str, str] = {}
    for pkg in [REPO / "package.json", *sorted(REPO.glob("packages/*/package.json"))]:
        if not pkg.exists():
            continue
        try:
            data = json.loads(pkg.read_text())
        except json.JSONDecodeError:
            continue
        for key, cmd in (data.get("scripts") or {}).items():
            # Root wins on a collision: that is the one `npm run <key>` from the repo root resolves to, which is what a workflow step does.
            out.setdefault(key, cmd)
    return out


def package_test_files(workspace: str | None = None) -> list[pathlib.Path]:
    """Test files, scoped to one workspace when the command named one.

    `npm run test:unit -w @rediacc/cli` runs the CLI's tests and nothing else. Sweeping every package's tests for any job that mentions a runner made quality-static -- which runs shell linters and no tests at all -- inherit a dependency from a package it never touches.
    """
    root = f"packages/{workspace}" if workspace else "packages/*"
    return [
        path
        for pattern in (f"{root}/src/**/*.test.ts", f"{root}/src/**/*.test.tsx")
        for path in REPO.glob(pattern)
    ]


RUNNER_WORDS = {"run", "test", "vitest", "jest", "playwright", "npx", "npm", "exec", "--"}

# Runner flags that take the next word as their value. Any other flag is read as a boolean, so a bare word after it is a filter: reading an unknown flag as value-taking let `--silent src/utils` swallow the directory and narrow the sweep.
VALUE_FLAGS = {
    "-t",
    "-c",
    "-r",
    "-w",
    "--testNamePattern",
    "--reporter",
    "--config",
    "--project",
    "--root",
    "--dir",
    "--outputFile",
    "--shard",
    "--pool",
    "--environment",
    "--mode",
    "--workspace",
}


def _has_other_filter(cmd: str, names: list[str]) -> bool:
    """Whether the command also passes a directory, glob or name filter beside the test files it names.

    `vitest run src/a.test.ts src/utils` runs every test under `src/utils` as well, so narrowing the sweep to `a.test.ts` would leave those unswept. Read after the first named file: a bare word there that is not a flag, the value of a flag in `VALUE_FLAGS`, a shell operator or another named file is a filter. A command that cannot be split reads as filtered, which keeps the whole sweep.
    """
    try:
        tokens = shlex.split(cmd)
    except ValueError:
        return True
    start = next((i for i, tok in enumerate(tokens) if tok in names), None)
    if start is None:
        return False
    after_flag = False
    for tok in tokens[start:]:
        if tok in {"&&", "||", ";", "|"}:
            break
        if tok.startswith("-"):
            after_flag = "=" not in tok and tok in VALUE_FLAGS
            continue
        if after_flag:
            after_flag = False
            continue
        if tok not in names and tok not in RUNNER_WORDS:
            return True
    return False


def named_test_files(cmd: str, workspaces: list[str], repo: pathlib.Path | None = None) -> list:
    """The test files a runner command names outright, or [] when it names none.

    `vitest run src/utils/__tests__/x.test.ts` runs that file and nothing else, so sweeping the whole workspace for it charged the job with every other test's reads (quality-secure-storage, 2026-10-13: a job that runs one file was told it reads private/renet through datastore-prune-parser.test.ts). Every named file must resolve under a workspace the job named (or any package when it named none); one that does not resolve gives [], and the caller sweeps as before, so a typo cannot shrink the sweep.
    """
    repo = repo or REPO
    names = re.findall(r"(?<![\w./-])([\w./-]+\.test\.tsx?)\b", cmd)
    if not names or _has_other_filter(cmd, names):
        return []
    found = []
    for name in names:
        roots = [repo / "packages" / ws for ws in workspaces] or sorted(
            (repo / "packages").glob("*")
        )
        hits = [root / name for root in roots if (root / name).is_file()]
        if not hits:
            return []
        found.extend(hits)
    return found


def config_test_files(
    cmd: str, workspaces: list[str], repo: pathlib.Path | None = None
) -> list[pathlib.Path]:
    """The test files a `--config <file>` vitest config names by literal, or [] when it names none.

    `npx vitest run --config vitest.windows.config.ts` runs the files that config lists and nothing else (the Windows lane lists its tier-A files by name), so sweeping the whole package charged the job with tests it never runs. A quoted string in the config is a test file when `src/<string>.test.ts` exists, or when the string itself ends in `.test.ts(x)` or `.spec.ts(x)` and is an existing path or glob, resolved from the workspace root (not only under `src/`), under a workspace the job named (any package when it named none). A config that lists none gives [], and the caller sweeps as before.
    """
    repo = repo or REPO
    try:
        tokens = shlex.split(cmd)
    except ValueError:
        return []
    conf = next(
        (
            tokens[i + 1] if tok in {"--config", "-c"} else tok.split("=", 1)[1]
            for i, tok in enumerate(tokens)
            if (tok in {"--config", "-c"} and i + 1 < len(tokens)) or tok.startswith("--config=")
        ),
        None,
    )
    if not conf:
        return []
    roots = [repo / "packages" / ws for ws in workspaces] or sorted((repo / "packages").glob("*"))
    found: dict[pathlib.Path, None] = {}
    for root in roots:
        cfg = root / conf
        if not cfg.is_file():
            continue
        for lit in re.findall(r"""['"]([\w./@*-]+)['"]""", cfg.read_text(errors="replace")):
            if re.search(r"\.(?:test|spec)\.tsx?$", lit):
                hits = list(root.glob(lit)) if "*" in lit else [root / lit]
            else:
                hits = [root / "src" / f"{lit}.test.ts"]
            found.update((h, None) for h in hits if h.is_file())
    return list(found)


# Build OUTPUTS are not source. A bundler inlines the paths it read at build time, so dist/cli-bundle.cjs contains the string "private/renet/..." without the job ever opening that file. Flagging those would train a reader to ignore this gate, which is worse than not having it.
GENERATED = re.compile(r"(^|/)(dist|build|out|coverage|node_modules|\.cache|\.ci/cache)(/|$)")


# Memo of `_referenced` on the real repository, keyed by the text. Every job re-walks the same script bodies (constants.sh, the ci-runner, the gate scripts), and the regex scan of those bodies was most of the gate's wall time: `scan` over the real tree took 49.9 s without it and 9.8 s with it (2026-12-08). Only the default root is memoised; the controls pass their own temporary roots, whose files appear and vanish, and are always read fresh.
_REFERENCED_MEMO: dict[str, list[tuple[str, pathlib.Path]]] = {}


def _referenced(text: str, repo: pathlib.Path | None = None) -> list[tuple[str, pathlib.Path]]:
    """`(token as written, its location in the repo)` for every script path named in a command that exists on disk with its LOCATION inside the repository."""
    if repo is None:
        if text not in _REFERENCED_MEMO:
            _REFERENCED_MEMO[text] = _referenced_uncached(text, REPO)
        return list(_REFERENCED_MEMO[text])
    return _referenced_uncached(text, repo)


@functools.cache
def _repo_text(path: pathlib.Path) -> tuple[str, str] | None:
    """`(repo-relative label, text)` of a file of this repository, None when it cannot be read. Read once per process: every job walks the same scripts and sweeps the same tests, which came to 72,000 reads of about 4,000 files. Nothing in one process changes a file of the repository: the controls and the tests plant theirs in a temporary folder."""
    try:
        return str(path.relative_to(REPO)), path.read_text(errors="replace")
    except OSError:
        return None


def _foreign_private(rel: str) -> bool:
    """A path under private/ that is in no submodule: another repository that one computer keeps there (private/growth), which no job has."""
    return rel.startswith("private/") and not rel.startswith(_submodule_prefixes())


@functools.cache
def _submodule_prefixes() -> tuple[str, ...]:
    return tuple(sub.rstrip("/") + "/" for sub in submodule_paths())


def _referenced_uncached(text: str, root: pathlib.Path) -> list[tuple[str, pathlib.Path]]:
    out: list[tuple[str, pathlib.Path]] = []
    # The lookahead ends the extension at a word boundary: without it `epics.jsonl`, `record-paths.json` and `x.pyc` were read as `epics.js`, `record-paths.js` and `x.py`, and each phantom was stat'ed (the path trace read the agent/ ones as this gate citing records, 2026-11-29).
    for token in re.findall(r"[\w./-]+\.(?:sh|ts|tsx|js|mjs|cjs|py)(?![\w])", text):
        # NOT lstrip("./"): that strips a CHARACTER SET, so ".ci/scripts/x.sh" became "ci/scripts/x.sh", resolved to nothing, and the whole reachability walk stopped at the step text. The gate then passed a replay of the very bug it was written for.
        rel = token.removeprefix("./")
        if GENERATED.search(rel):
            continue
        # A path under a record directory (record_dirs.TOP_LEVEL) is never a script a job runs; it is a plan, a review or a fixture string naming one, and probing it made the path trace cite the records.
        if record_dirs.under(os.path.normpath(rel)):
            continue
        if _foreign_private(os.path.normpath(rel)):
            continue
        location = pathlib.Path(os.path.normpath(root / rel))
        if location.is_relative_to(root) and location.is_file():
            out.append((token, location))
    return out


def referenced_repo_files(text: str, repo: pathlib.Path | None = None) -> list[pathlib.Path]:
    """Repo-relative paths named in a command that actually exist on disk, by their LOCATION inside the repository.

    A TOKEN IS JOINED ONTO THE REPO, AND A JOIN CAN LEAVE IT. `REPO / "/tmp/x.sh"` is `/tmp/x.sh` (pathlib drops the left side for an absolute right side), and `REPO / "../x.sh"` climbs out. Either one that happened to exist on disk was walked, and its label (`relative_to(REPO)`) raised `ValueError`, crashing the gate: hookcases.py names `/tmp/rediacc-guard-bashwrite/bash-side-suite.sh`, which the hook tests leave behind (2026-10-11).
    A file outside the repo is not a repo file a job reads, so it is not a candidate.

    THE LOCATION, NOT THE TARGET (review 79a0a35c.1). Containment is judged on the lexically normalised path (`os.path.normpath`), never the resolved one: a repo-internal symlink is a file the job references by a repo path, whatever it points at, and resolving first dropped one whose target lies outside the repo. Where a symlink LEADS is judged separately (`symlinked_reads`). `repo` is the root to read against (the repository by default; the controls pass their own).
    """
    return [location for _token, location in _referenced(text, repo)]


def symlinked_reads(text: str, repo: pathlib.Path | None = None) -> list[str]:
    """The command once more for every symlinked script it names, with that symlink's TARGET written in its place (repo-relative when the target is inside the repository): `bash scripts/run.sh`, where `scripts/run.sh` links into `private/renet`, is read as `bash private/renet/...`. Scanned under the same access context as the command, so a job reaching submodule source through a link is seen (review 79a0a35c.1)."""
    root = repo or REPO
    resolved_root = root.resolve()
    out: list[str] = []
    for token, location in _referenced(text, repo):
        target = location.resolve()
        if target == location.absolute():
            continue
        shown = (
            str(target.relative_to(resolved_root))
            if target.is_relative_to(resolved_root)
            else str(target)
        )
        out.append(text.replace(token, shown))
    return out


def named_workspaces(commands: Iterable[str]) -> list[str]:
    """The workspace names (`-w X`, `--workspace X`, `--workspace=@scope/X`) the walked commands name, sorted, scope removed.

    EVERY workspace named, not the first one found. A caller's command set is a SET, so picking one was nondeterministic: run-unit.sh names @rediacc/shared and @rediacc/cli, and whenever the set yielded shared first the CLI's tests went unswept and the gate passed a replay of the exact bug it was written for.
    """
    return sorted(
        {
            m.group(1)
            for cmd in commands
            for m in re.finditer(r"(?:-w\s+|--workspace[=\s])(?:@[\w-]+/)?([\w-]+)", cmd)
        }
    )


def entered_packages(cmd: str) -> list[str]:
    """The packages a runner command starts in (`cd packages/X && npx vitest run`), sorted; [] unless EVERY runner of `cmd`, each one on a line included, enters one.

    A runner started inside a package reads that package's config only: packages/mobile is a standalone npm tree (no root workspace), so `(cd packages/mobile && npx vitest run)` is the only way to run its tests, and sweeping every package for it charged the Android build with packages/shared's private/renet reads. Read from the runner command itself, never from walked script bodies (a body that says `cd packages/cli` scopes nothing the job runs), and a runner line with no `cd packages/X &&` before it keeps the whole sweep.
    """
    entered: set[str] = set()
    for line in cmd.splitlines():
        # EVERY runner on the line is judged (review 1a01c898.1): `(cd packages/mobile && npx vitest run) && npx vitest run` ends with a root-level runner that sweeps every package. Each runner is read against the text since the previous runner; with no `cd` of its own it inherits that runner's package only while no `)`, `;`, `||` or `|` closed the scope between them.
        previous: str | None = None
        cursor = 0
        for runner in TEST_RUNNERS.finditer(line):
            segment = line[cursor : runner.start()]
            found = re.findall(r"\bcd\s+packages/([\w-]+)/?\s*&&", segment)
            if found:
                package = found[-1]
            elif previous and not re.search(r"[);|]|\bcd\b", segment):
                package = previous
            else:
                return []
            entered.add(package)
            previous = package
            cursor = runner.end()
    return sorted(entered)


def reachable_text(commands: list[str], scripts: dict[str, str]) -> list[tuple[str, str, bool]]:
    """(label, text, scannable) for everything a job's commands can reach.

    scannable marks the entries whose CONTENT is evidence of a read: the commands a job runs, and the test files a runner sweeps. Script bodies are walked for further commands but not scanned, because naming a path is not reading one.
    """
    seen_cmds: set[str] = set()
    seen_files: set[pathlib.Path] = set()
    out: list[tuple[str, str, bool]] = []
    swept_whole = False
    swept_named: set[pathlib.Path] = set()

    # The queue carries the scannable flag with each entry. Without it a script BODY popped off the queue was relabelled "<step run:>" and scanned as though the job had typed it, which put every false positive straight back after they had just been removed.
    queue = [(c, 0, True) for c in commands]
    while queue:
        cmd, depth, scannable = queue.pop()
        if depth > MAX_DEPTH or cmd in seen_cmds:
            continue
        seen_cmds.add(cmd)
        out.append(("<step run:>" if scannable else "<script body>", cmd, scannable))

        # DEPTH-CAPPED. scripts/ci-runner/manifest.ts lists `npm run <key>` for every gate in the repo as DATA, so walking it once pulled in every gate and attributed account-config-auth to quality-static, which does not run it -- quality-go does, and that job checks out its submodules. A step and the script it runs are within two hops; a manifest reached through another script is
        # further out and is a catalogue, not a call.
        if depth <= NPM_RESOLVE_DEPTH:
            # An npm script IS executed, so its text is scannable -- BUT ONLY IF THE THING THAT NAMED IT WAS. `scannable`, not `True`, and the literal `True` here re-opened the exact hole the queue's own scannable flag was added to close.
            #
            # A referenced FILE body is queued non-scannable because naming a path is not reading one. It then arrived here and promoted every `npm run` inside it back to scannable, so a job that merely NAMES a script which happens to mention `npm run test:unit` was treated as running the tests. That triggered the whole-package test sweep and attributed
            # packages/cli/src/commands/__tests__/datastore-prune-parser.test.ts -- which really does read private/renet/pkg/prune/datastore.go -- to `quality-static`, a job that runs no tests at all. The test's own header names the lane it belongs to: L6 PACKAGES, which does check out submodules.
            #
            # The intended hop still works, because it starts scannable: a STEP running `npm run test:unit` reaches `vitest` with the flag True the whole way down.
            queue.extend(
                (scripts[key], depth + 1, scannable)
                for key in re.findall(r"npm run ([\w:.-]+)", cmd)
                if key in scripts
            )

        # A symlinked script is read where it LEADS as well as where it sits (`symlinked_reads`): judged under the command's own access context, and only when that command is one the job runs.
        if scannable:
            out.extend(
                ("<step run: via a symlink>", via, True)
                for via in symlinked_reads(cmd)
                if via not in seen_cmds
            )

        for path in referenced_repo_files(cmd):
            if path in seen_files:
                continue
            seen_files.add(path)
            read = _repo_text(path)
            if read is None:
                continue
            label, body = read
            # WALKED, NOT SCANNED. A shell library names paths as constants and is sourced almost everywhere: .ci/config/constants.sh defines a private/renet Dockerfile path and is reachable from ten jobs that never open it. Treating a definition as a read produced ten false positives at once, and a gate that cries wolf gets ignored the one time it is right. Bodies are still WALKED
            # for further commands, which is how `npm run test:unit` reaches `vitest`, and that hop is what catches the real defect.
            out.append((label, body, False))
            queue.append((body, depth + 1, False))

        # THE HOP THAT MATTERS. A test runner reaches files no step names. Only a command the job RUNS triggers the sweep. Letting a walked script body trigger it made every job that transitively mentions vitest sweep all 227 test files, which flagged eight jobs that never run a test.
        if scannable and not swept_whole and TEST_RUNNERS.search(cmd):
            workspaces = entered_packages(cmd) or named_workspaces(seen_cmds)
            named = named_test_files(cmd, workspaces) or config_test_files(cmd, workspaces)
            if named:
                # A command that names its files sweeps those, and ONLY those: a later whole-workspace runner command in the same job is still swept in full.
                sweep = [path for path in named if path not in swept_named]
                swept_named.update(sweep)
            else:
                swept_whole = True
                # No workspace named means every package, which package_test_files spells as None.
                scopes: list[str | None] = list(workspaces) or [None]
                sweep = [path for ws in scopes for path in package_test_files(ws)]
            for path in sweep:
                read = _repo_text(path)
                if read is not None:
                    # SCANNED: a test runner really does execute these.
                    out.append((*read, True))

    return out


# A path NAMED is not a path READ. check-locale-sources.ts explains itself with the sentence "the ONE deliberate copy: private/account/Dockerfile compiles this
# package in isolation", and nothing there opens anything. Flagging prose would
# make this gate noise, so a hit only counts when the same line also carries something that actually reaches the filesystem or executes the file.
ACCESS = re.compile(
    r"readFileSync|readFile|existsSync|statSync|createReadStream|"
    r"path\.resolve|path\.join|fileURLToPath|"
    r"\bopen\(|Path\(|\bcat\b|\bsource\b|"
    r"\btsx\b|\bnode\b|\bbash\b|\bsh\b|\bgo run\b|\bpython3?\b"
)


# The window is LINES, not one line, and that is the whole difference between a gate that works and one that ships green. The defect this exists for looks like
#     const RENET_PRUNE_GO = path.resolve(
# path.dirname(fileURLToPath(import.meta.url)), '../../../../../private/renet/pkg/prune/datastore.go'
#     );
# where the path literal sits alone on its line and every access verb is above it. A one-line window read straight past the real bug: replaying it against the gate was the only reason this was caught before shipping.
ACCESS_WINDOW = 4

# An existence check next to the read means the caller already handles absence.
GUARDED = re.compile(
    r"existsSync|\.exists\(|isFile\(|skipIf|skipUnless|"
    r"test -[fder]\b|\[ -[fder] |os\.path\.exists|pathlib\.Path\([^)]*\)\.exists"
)


LINE_COMMENT = re.compile(r"(^|\s)(//|#)\s.*$", re.MULTILINE)


@functools.cache
def _workflow(text: str):
    """A workflow document, parsed once per process: three scans read the same files and none of them changes a document."""
    return yaml.safe_load(text)


@functools.lru_cache(maxsize=4096)
def strip_comments(text: str) -> str:
    """Blank out line comments, keeping line COUNT so windows still line up.

    A comment that cites a file is documentation, not a dependency: datastore-relocate.test.ts explains an ordering rule by pointing at "private/renet/pkg/datastore/adopt.go:22-28" and never opens it. Treating a citation as a read punishes the habit of citing sources, which this repo wants more of, not less.
    """
    return LINE_COMMENT.sub(lambda m: m.group(1), text)


@functools.lru_cache(maxsize=65536)
def first_read(text: str, sub_pattern: re.Pattern) -> re.Match | None:
    """The first submodule path used in a file-ACCESS context, if any."""
    text = strip_comments(text)
    lines = text.splitlines()
    starts = []
    pos = 0
    for line in lines:
        starts.append(pos)
        pos += len(line) + 1

    for hit in sub_pattern.finditer(text):
        idx = 0
        for i, start in enumerate(starts):
            if start > hit.start():
                break
            idx = i
        lo = max(0, idx - ACCESS_WINDOW)
        hi = min(len(lines), idx + ACCESS_WINDOW + 1)
        window = "\n".join(lines[lo:hi])
        # A GUARDED read is not a dependency. crypto.test.ts wraps its cross-language fixtures in describe.skipIf(!existsSync(...)) precisely so the suite still runs without the account submodule, and flagging that would punish the correct pattern. The datastore-prune test throws on purpose instead, and says so in its own comment, which is what makes it a real dependency rather
        # than an optional one.
        if GUARDED.search(window):
            continue
        if ACCESS.search(window):
            return hit
    return None


# A gate run with this flag judges what is on disk and names the rest, so it needs no submodule checkout.
PARTIAL_FLAG = "--partial"
EVENT_TEST = re.compile(r"github\.event_name\s*(==|!=)\s*'([^']*)'")
FUNCTION_CALL = re.compile(r"\w+\([^()]*\)")


def event_alternatives(condition: str) -> list[tuple[set[tuple[str, str]], bool]] | None:
    """An `if:` as its `||` alternatives, each `(event comparisons joined by &&, whether it holds anything else)`. None when a parenthesis groups terms: that shape is not parsed."""
    text = condition.strip()
    if text.startswith("${{") and text.endswith("}}"):
        text = text[3:-2]
    text = FUNCTION_CALL.sub(lambda m: "event_name" if "event_name" in m.group(0) else "call", text)
    if "(" in text or "${{" in text:
        return None
    out: list[tuple[set[tuple[str, str]], bool]] = []
    for alternative in text.split("||"):
        terms = [term.strip() for term in alternative.split("&&")]
        tests = [EVENT_TEST.fullmatch(term) for term in terms]
        events = {(m.group(1), m.group(2)) for m in tests if m}
        out.append((events, not all(tests)))
    return out


def _implies(held: set[tuple[str, str]], wanted: tuple[str, str]) -> bool:
    operator, event = wanted
    return wanted in held or (
        operator == "!=" and any(op == "==" and name != event for op, name in held)
    )


def runs_whenever(earlier: str, later: str) -> bool:
    """Whether a step with the condition EARLIER runs on every event a step with the condition LATER runs on.

    `||` means either side, so EACH alternative of LATER must be answered, and only `&&` narrows. A condition that names no event is not about events and answers all of them. Beside `||` an alternative of EARLIER that holds anything but event comparisons answers nothing, and a condition naming an event in a shape this does not parse answers only its own exact text.
    """
    if earlier.strip() == later.strip() or "event_name" not in earlier:
        return True
    offered = event_alternatives(earlier)
    if offered is None:
        return False
    if len(offered) > 1:
        offered = [(events, other) for events, other in offered if not other]
    elif len(EVENT_TEST.findall(earlier)) != earlier.count("event_name"):
        return False
    needed = event_alternatives(later) or [(set(), True)]
    return all(
        any(all(_implies(held, want) for want in events) for events, _ in offered)
        for held, _ in needed
    )


def absent_at(
    job: dict, index: int, needed: list[str], scripts: dict[str, str], repo: pathlib.Path
) -> list[str]:
    """The submodules of NEEDED that JOB has not taken when its step INDEX starts. An earlier step bound to an event the step is not bound to does not count: on every other event it did not run."""
    steps = job["steps"]
    condition = str(steps[index].get("if") or "")
    before = {
        "steps": [
            s
            for s in steps[:index]
            if isinstance(s, dict) and runs_whenever(str(s.get("if") or ""), condition)
        ]
    }
    root = None if repo == REPO else repo  # None reads the real tree through its memo.
    return [path for path in needed if not submodule_access(before, path, scripts, root)[0]]


def runs_partial(text: str, command: str, entry: dict, repo: pathlib.Path) -> bool:
    """Whether every run of COMMAND in TEXT passes PARTIAL_FLAG to a gate whose own source reads it."""
    rests = re.findall(re.escape(command) + r"(?![\w:.-])([^\n;&|]*)", text)
    if not rests or not all(PARTIAL_FLAG in rest.split() for rest in rests):
        return False
    return any(
        (repo / leaf).is_file() and f"'{PARTIAL_FLAG}'" in (repo / leaf).read_text()
        for leaf in entry.get("leaves") or []
    )


def job_takes_submodules(job: dict) -> bool:
    # A job may init its submodules with an explicit `git submodule update` instead of actions/checkout's flag, and ops-housekeeping.yml does exactly that. Recognising only the actions/checkout form would report a job that is perfectly correct, and a gate that cries wolf gets ignored the one time it is right.
    for step in job.get("steps") or []:
        if isinstance(step, dict) and re.search(
            r"git submodule (update|init)", str(step.get("run") or "")
        ):
            return True
    for step in job.get("steps") or []:
        if not isinstance(step, dict):
            continue
        uses = str(step.get("uses") or "")
        if "actions/checkout" not in uses:
            continue
        with_block = step.get("with") or {}
        value = str(with_block.get("submodules", "")).strip().lower()
        if value and value not in {"false", "none", ""}:
            return True
    return False


def job_commands(job: dict) -> list[str]:
    return [
        str(step["run"])
        for step in job.get("steps") or []
        if isinstance(step, dict) and step.get("run")
    ]


def scan(workflow_files: list[pathlib.Path], subs: list[str], scripts: dict[str, str]):
    """Returns (findings, jobs_scanned)."""
    findings: list[tuple[str, str, str]] = []
    jobs_scanned = 0
    if not subs:
        return findings, jobs_scanned

    # The lookbehind rejects a WORD character only. It must NOT reject a preceding slash: the defect this gate exists for names its file as '../../../../../private/renet/pkg/prune/datastore.go', and excluding a leading slash made the rule blind to every relative reference -- which is most of them. The gate ran green against a replay of the real bug until this was found, so the
    # replay, not the green, is what proved it.
    def read_pattern(lacking: list[str]) -> re.Pattern:
        return re.compile(r"(?<![\w])(" + "|".join(re.escape(s) for s in lacking) + r")/[\w./-]+")

    for wf in workflow_files:
        try:
            doc = _workflow(wf.read_text())
        except yaml.YAMLError as exc:
            # A workflow this gate cannot parse is a build failure elsewhere; do not let it pass as "no violations found".
            findings.append((str(wf), "<unparseable>", f"cannot parse: {exc}"))
            continue
        if not isinstance(doc, dict):
            continue
        for job_name, job in (doc.get("jobs") or {}).items():
            if not isinstance(job, dict) or not job.get("steps"):
                continue
            jobs_scanned += 1
            commands = job_commands(job)
            if not commands:
                continue
            lacking = [s for s in subs if not submodule_access(job, s, scripts)[0]]
            if not lacking:
                continue
            sub_pattern = read_pattern(lacking)
            for label, text, scannable in reachable_text(commands, scripts):
                if not scannable:
                    continue
                hit = first_read(text, sub_pattern)
                if hit:
                    # The controls scan a planted file outside the repo, so this must not assume the path is relative to it.
                    try:
                        where = str(wf.relative_to(REPO))
                    except ValueError:
                        where = str(wf)
                    findings.append((where, job_name, f"{label} reads {hit.group(0)}"))
                    break
    return findings, jobs_scanned


# ---- the restricted rule (PLAN-sma-foundation.md SF3) ----
#
# Submodule path -> {"<workflow file>:<job id>": reason}. "<workflow file>:*" admits every job of a workflow that exists for that submodule alone. Every entry carries the reason the job reads the submodule, and every run prints each entry with whether its job exists yet, so an entry cannot go quiet.
RESTRICTED: dict[str, dict[str, str]] = {
    "private/ai-lab": {
        "ci-quality.yml:quality-submodule-branches": (
            "check_submodule_branches.py reads every submodule's gitlink, history and PRs"
        ),
        "ci-quality.yml:quality-code": (
            "check:ci-npmrc reads ai-lab's .npmrc and project files, and check:ci-override-ranges its lockfile; operator ruling ASKED:2026-12-14T04:59Z"
        ),
        "ci-quality.yml:quality-ai-lab": (
            "runs ai-lab's own lint, format, typecheck and vitest (PLAN-sma-foundation SF4)"
        ),
        "ai-scenarios.yml:*": (
            "the AI Scenarios verifier recomputes keys from the private scenario files "
            "(PLAN-sma-gpu-check GC8)"
        ),
    },
}

TOKEN_ACTIONS = ("/app-token", "create-github-app-token")


def skip_command(path: str) -> str:
    """The step text that makes a later submodule checkout pass over `path`. actions/checkout copies the runner's global git config into its own HOME, which is also how the app-token action's global url rewrite reaches the submodule fetch, so a global `update = none` is read by its `git submodule update` and prints "Skipping submodule"."""
    return f"git config --global submodule.{path}.update none"


def gitmodules_entries(text: str) -> dict[str, str]:
    """`{path: url}` for every `[submodule]` section of a .gitmodules text."""
    out: dict[str, str] = {}
    for block in re.split(r"^\s*\[submodule\b[^\]]*\]\s*$", text, flags=re.MULTILINE)[1:]:
        path = re.search(r"^\s*path\s*=\s*(\S+)", block, re.MULTILINE)
        url = re.search(r"^\s*url\s*=\s*(\S+)", block, re.MULTILINE)
        if path and url:
            out[path.group(1)] = url.group(1)
    return out


def restricted_repos(
    gitmodules_text: str, restricted: dict[str, dict[str, str]]
) -> tuple[dict[str, str], list[str]]:
    """`({path: repository name}, [restricted paths .gitmodules does not register])`. The name is the url's last segment, which is what an App token's `repositories:` lists. A restricted path that is not registered is reported, never skipped: the rule would match nothing and pass forever."""
    entries = gitmodules_entries(gitmodules_text)
    repos: dict[str, str] = {}
    missing: list[str] = []
    for path in sorted(restricted):
        url = entries.get(path)
        if url is None:
            missing.append(path)
            continue
        repos[path] = url.rstrip("/").rsplit("/", 1)[-1].removesuffix(".git")
    return repos, missing


def token_grants(job: dict) -> list[frozenset[str] | None]:
    """One entry per App token the job mints: the repositories it is scoped to, or None when it names none (scoped to every repository the App is installed on) or names them through an expression this gate cannot evaluate. Unknown is judged as everything, never as nothing."""
    out: list[frozenset[str] | None] = []
    for step in job.get("steps") or []:
        if not isinstance(step, dict):
            continue
        if not any(mark in str(step.get("uses") or "") for mark in TOKEN_ACTIONS):
            continue
        value = (step.get("with") or {}).get("repositories")
        if value is None or "${{" in str(value):
            out.append(None)
        else:
            out.append(frozenset(r.strip() for r in str(value).split(",") if r.strip()))
    return out


# A `git submodule update` line. Its positional words are the paths it clones; none means every registered submodule.
SUBMODULE_UPDATE = re.compile(r"\bgit\b[^\n]*?\bsubmodule\s+update\b([^\n]*)")
UPDATE_VALUE_FLAGS = {"--depth", "--jobs", "-j", "--reference", "--filter"}


# The same call as an argument list, in Python or TypeScript: `["git", "submodule", "update", "--init", "private/"]`. The first group is the list before it (a `-c submodule.<path>.update=none` lives there), the second its literal arguments, the third any argument that is not a literal.
SUBMODULE_UPDATE_ARGV = re.compile(
    r"""([^\[\](){}]*)["']submodule["']\s*,\s*["']update["']((?:\s*,\s*["'][^"'\n]*["'])*)\s*,?\s*([^\s\])]?)"""
)
# The same call as ONE STRING handed to a function that runs it (`execSync('git submodule update ...')`, `os.system(...)`, zx's `$`) or to a shell's `-c`. The callee is required, so a message quoting the command is not a call. A string built in a variable first is not seen.
SUBMODULE_UPDATE_STRING = re.compile(
    r"""(?:(?<!\w)(?:exec\w*|spawn\w*|system|[pP]open|run|call|check_call|check_output|getoutput|getstatusoutput|sh|\$)\s*\(\s*|\$\s*(?=`)|["'](?:-c|-lc|-ec)["']\s*,\s*)"""
    r"""(?:[rfbRFB]{0,2})(?P<q>\"{3}|'{3}|["'`])(?P<body>(?:(?!(?P=q)).)*)""",
    re.DOTALL,
)
# What each of the two patterns above cannot match without. They scan every position of a file, and the argument-list one reads to the next bracket from each of them (14 s over the 589 programs of the real tree, 2026-12-24), so a file is asked for the core of the call first.
SUBMODULE_UPDATE_ARGV_CORE = re.compile(r"""["']submodule["']\s*,\s*["']update["']""")
SUBMODULE_UPDATE_CORE = re.compile(r"\bsubmodule\s+update\b")
STARTED_MODULE = re.compile(r"-m\s+(rediacc_ci(?:\.\w+)*)")


def started_programs(
    text: str, scripts: dict[str, str], repo: pathlib.Path | None = None
) -> list[pathlib.Path]:
    """The repo files a step's command starts: `-m rediacc_ci.<module>` modules and the scripts it names, in the command and in the npm scripts it runs."""
    root = repo or REPO
    commands = [text]
    commands += [scripts[key] for key in re.findall(r"npm run ([\w:.-]+)", text) if key in scripts]
    out: dict[pathlib.Path, None] = {}
    for command in commands:
        for module in STARTED_MODULE.findall(command):
            base = root.joinpath(".ci", *module.split("."))
            for candidate in (base.with_suffix(".py"), base / "__main__.py"):
                if candidate.is_file():
                    out[candidate] = None
                    break
        out.update(dict.fromkeys(referenced_repo_files(command, repo)))
    return list(out)


# Programs of the real tree are read once per process; a control's planted program is read every time.
_UPDATES_MEMO: dict[pathlib.Path, list[tuple[str, list[str]]]] = {}


def program_updates(path: pathlib.Path) -> list[tuple[str, list[str]]]:
    """`_program_updates`, memoised for a file of this repository."""
    if not path.is_relative_to(REPO):
        return _program_updates(path)
    if path not in _UPDATES_MEMO:
        _UPDATES_MEMO[path] = _program_updates(path)
    return _UPDATES_MEMO[path]


def _program_updates(path: pathlib.Path) -> list[tuple[str, list[str]]]:
    """`(the call as written, the paths it names)` for every `git submodule update` a program makes. A shell script is read for the command, any other program for the argument list or for the string it hands to a function that runs it, so a message or a docstring quoting the command is not a call. An argument that is not a literal may be any path: the call then counts as naming none, which clones every submodule."""
    body = path.read_text(encoding="utf-8", errors="replace")
    if "submodule" not in body:
        return []
    if path.suffix == ".sh":
        return [
            (m.group(0), _update_paths(m.group(1)))
            for m in SUBMODULE_UPDATE.finditer(strip_comments(body))
        ]
    calls: list[tuple[str, list[str]]] = []
    for m in (
        SUBMODULE_UPDATE_ARGV.finditer(body) if SUBMODULE_UPDATE_ARGV_CORE.search(body) else ()
    ):
        words = re.findall(r"""["']([^"'\n]*)["']""", m.group(2))
        calls.append((m.group(0), [] if m.group(3) else _update_paths(" ".join(words))))
    for call in (
        SUBMODULE_UPDATE_STRING.finditer(body) if SUBMODULE_UPDATE_CORE.search(body) else ()
    ):
        for m in SUBMODULE_UPDATE.finditer(call.group("body")):
            named = _update_paths(m.group(1))
            literal = not any(ch in word for word in named for ch in "$%{}")
            calls.append((m.group(0), named if literal else []))
    return calls


def _covers(named: list[str], path: str) -> bool:
    """Whether a pathspec list reaches `path` through a parent directory (`private/`) or by naming nothing."""
    return not named or any(
        word.rstrip("/") in {"", "."} or path.startswith(word.rstrip("/") + "/") for word in named
    )


def _update_paths(rest: str) -> list[str]:
    """The paths a `git submodule update` names, read from the text after `update` up to the first shell operator."""
    words: list[str] = []
    take_value = False
    for word in rest.split():
        if any(ch in word for ch in ";&|<>)"):
            break
        if take_value:
            take_value = False
            continue
        if word.startswith("-"):
            take_value = word in UPDATE_VALUE_FLAGS
            continue
        words.append(word.strip("'\""))
    return words


def submodule_access(
    job: dict,
    path: str,
    scripts: dict[str, str] | None = None,
    repo: pathlib.Path | None = None,
) -> tuple[bool, bool]:
    """`(inits, skips)` for one submodule in one job, read in step order. `skips` is an explicit skip anywhere in the job; `inits` is a checkout or update, made by the step itself or by a program it starts, that would clone the submodule because no skip came before it. git honours the skip for an update that names a parent directory (test_ci_initialize.py runs the real one)."""
    inits = skips = skipped = False
    skip_flag = f"submodule.{path}.update=none"
    for step in job.get("steps") or []:
        if not isinstance(step, dict):
            continue
        text = str(step.get("run") or "")
        if skip_command(path) in text:
            skips = skipped = True
        updates = [(m.group(0), _update_paths(m.group(1))) for m in SUBMODULE_UPDATE.finditer(text)]
        for program in started_programs(text, scripts or {}, repo):
            updates += program_updates(program)
        for call, named in updates:
            if skip_flag in call:
                skips = True
                continue
            if (_covers(named, path) and not skipped) or path in named:
                inits = True
        if "actions/checkout" in str(step.get("uses") or ""):
            value = str((step.get("with") or {}).get("submodules", "")).strip().lower()
            # An expression cannot be evaluated here, so it may init submodules: unknown is judged as initing, like token_grants judges an expression `repositories:`.
            if (value in {"true", "recursive"} or "${{" in value) and not skipped:
                inits = True
    return inits, skips


def _allowed(wf_name: str, job_id: str, allow: dict[str, str]) -> str | None:
    """The allow-list key admitting this job, or None."""
    for key in (f"{wf_name}:{job_id}", f"{wf_name}:*"):
        if key in allow:
            return key
    return None


def restricted_scan(
    workflow_files: list[pathlib.Path],
    restricted: dict[str, dict[str, str]],
    repos: dict[str, str],
    scripts: dict[str, str] | None = None,
    repo_root: pathlib.Path | None = None,
):
    """`(findings, shape)` for the restricted rule. `shape` counts what was judged: jobs, listed jobs taking each submodule, unlisted jobs skipping it, and the allow-list keys present and absent."""
    findings: list[tuple[str, str, str]] = []
    shape: dict = {"jobs": 0, "taking": 0, "skipping": 0, "present": set(), "absent": []}
    for wf in workflow_files:
        try:
            doc = _workflow(wf.read_text())
        except yaml.YAMLError as exc:
            findings.append((str(wf), "<unparseable>", f"cannot parse: {exc}"))
            continue
        if not isinstance(doc, dict):
            continue
        try:
            where = str(wf.relative_to(REPO))
        except ValueError:
            where = str(wf)
        for job_id, job in (doc.get("jobs") or {}).items():
            if not isinstance(job, dict) or not job.get("steps"):
                continue
            shape["jobs"] += 1
            grants = token_grants(job)
            # Only the restricted paths are judged: `repos` may name other submodules, and those stay unrestricted.
            for path, allow in sorted(restricted.items()):
                repo = repos.get(path)
                if repo is None:
                    continue
                key = _allowed(wf.name, job_id, allow)
                granted = [g for g in grants if g is None or repo in g]
                inits, skips = submodule_access(job, path, scripts, repo_root)
                if key is not None:
                    shape["present"].add(key)
                    wildcard = key.endswith(":*")
                    if not granted and (not wildcard or grants or job_takes_submodules(job)):
                        findings.append(
                            (
                                where,
                                job_id,
                                (
                                    f"on the {path} allow-list ({key}) but its App token lacks {repo}: "
                                    f"add {repo} to its repositories, or its checkout fails with "
                                    "'Repository not found' on GitHub and nowhere else"
                                ),
                            )
                        )
                    if skips:
                        findings.append(
                            (
                                where,
                                job_id,
                                (
                                    f"on the {path} allow-list ({key}) but skips {path}: "
                                    "remove the skip, or remove the allow-list entry"
                                ),
                            )
                        )
                    if granted and not skips:
                        shape["taking"] += 1
                    continue
                if skips and not inits:
                    shape["skipping"] += 1
                if granted:
                    why = (
                        "no repositories: list scopes it to every repository the App is installed on"
                        if any(g is None for g in granted)
                        else "its repositories: names it"
                    )
                    findings.append(
                        (
                            where,
                            job_id,
                            (
                                f"App token grants {repo} ({why}), but the job is not on the {path} "
                                "allow-list (RESTRICTED in .ci/rediacc_ci/quality/workflow_submodule_deps.py): "
                                f"name the repositories it needs, without {repo}"
                            ),
                        )
                    )
                if inits:
                    findings.append(
                        (
                            where,
                            job_id,
                            (
                                f"inits {path} but is not on its allow-list: add the step "
                                f"`run: {skip_command(path)}` before the submodule checkout, or before the "
                                "step whose program runs `git submodule update`"
                            ),
                        )
                    )
    shape["absent"] = sorted(
        key for allow in restricted.values() for key in allow if key not in shape["present"]
    )
    return findings, shape


# `WORKFLOW_SUBMODULE_DEPS_LOCK` points the reader rule at another lock file, so a control can plant a reader in a copy of the real lock and drive the real invocation (the lock itself is generated and never hand-edited).
LOCK = pathlib.Path(
    os.environ.get("WORKFLOW_SUBMODULE_DEPS_LOCK")
    or REPO / "scripts" / "ci-runner" / "gates.lock.json"
)


def lock_readers(
    lock: list[dict],
    restricted: dict[str, dict[str, str]],
    all_subs: list[str] | None = None,
) -> tuple[list[tuple[str, str, str]], int]:
    """`(findings, gates judged)`: a gate whose TRACED `paths` names a restricted submodule reads it, so the CI job that runs it must be on that submodule's allow-list.

    The lock and not a regex walk of the job, because the trace already answers "what does this gate read" (path-trace.ts records a read inside a submodule as the bare gitlink path), and walking every job's scripts here widened this gate's own inputs from 17 paths to 22.8% of the tree. `lists` hold names only (a listing of private/ is not a read of the suite), so only `paths` count. A gate run outside a CI step (local-only, or driven by a test) has no job to judge.
    """
    findings: list[tuple[str, str, str]] = []
    judged = 0
    every = set(all_subs or [])
    for entry in lock:
        ci = entry.get("ci") or {}
        if ci.get("kind") != "step":
            continue
        judged += 1
        wf_name = pathlib.PurePosixPath(str(ci.get("workflow", ""))).name
        job_id = str(ci.get("job", ""))
        entry_paths = entry.get("paths") or []
        # `git ls-files --recurse-submodules` is traced as every gitlink at once, and a read inside one submodule is traced as that same bare gitlink, so the two are told apart only by the set: a trace naming ALL gitlinks is a listing. A gate that reads ai-lab source AND lists every submodule is not caught here, and cannot succeed in an unlisted job either: the checkout rule above keeps ai-lab off that job's disk, and a listing tolerates its absence.
        enumerates = bool(every) and every <= set(entry_paths)
        for path, allow in sorted(restricted.items()):
            reads = [
                p for p in entry_paths if (p == path and not enumerates) or p.startswith(path + "/")
            ]
            if reads and _allowed(wf_name, job_id, allow) is None:
                findings.append(
                    (
                        str(ci.get("workflow", "")),
                        job_id,
                        (
                            f"runs {entry.get('id')}, whose traced paths read {reads[0]}, but the job "
                            f"is not on the {path} allow-list: add `{wf_name}:{job_id}` to RESTRICTED "
                            "with that gate as its reason, and give the job's App token the repository"
                        ),
                    )
                )
    return findings, judged


def gate_run_scan(
    workflow_files: list[pathlib.Path],
    lock: list[dict],
    subs: list[str],
    repo: pathlib.Path = REPO,
    scripts: dict[str, str] | None = None,
) -> tuple[list[tuple[str, str, str]], int]:
    """`(findings, gate runs judged)`: every job step that runs a locked gate, by `npm run <id>` or by the gate's own command, must come after a checkout, on the same events, of every submodule the gate's traced paths read, or pass PARTIAL_FLAG. A trace naming every unrestricted gitlink is a listing (see `lock_readers`), which tolerates their absence."""
    every = set(subs) - set(RESTRICTED)
    reads: dict[str, list[str]] = {}
    commands: dict[str, str] = {}
    entries: dict[str, dict] = {}
    for entry in lock:
        gate_id = str(entry.get("id"))
        entries[gate_id] = entry
        paths = entry.get("paths") or []
        listing = bool(every) and every <= set(paths)
        reads[gate_id] = (
            []
            if listing
            else [s for s in subs if any(p == s or p.startswith(s + "/") for p in paths)]
        )
        if entry.get("run"):
            commands[gate_id] = str(entry["run"])
    findings: list[tuple[str, str, str]] = []
    judged = 0
    for wf in workflow_files:
        try:
            doc = _workflow(wf.read_text())
        except yaml.YAMLError:
            continue  # `scan` reports an unparseable workflow.
        for job_id, job in ((doc or {}).get("jobs") or {}).items():
            if not isinstance(job, dict) or not job.get("steps"):
                continue
            ran: set[str] = set()
            lacking: dict[str, list[str]] = {}
            for index, step in enumerate(job["steps"]):
                text = str(step.get("run") or "") if isinstance(step, dict) else ""
                if not text:
                    continue
                here = {key for key in re.findall(r"npm run ([\w:.-]+)", text) if key in reads}
                here |= {gate_id for gate_id, command in commands.items() if command in text}
                ran |= here
                for gate_id in here:
                    absent = absent_at(job, index, reads[gate_id], scripts or {}, repo)
                    if not absent:
                        continue
                    spelled = {f"npm run {gate_id}", commands.get(gate_id) or ""} - {""}
                    used = [c for c in spelled if c in text]
                    if not all(runs_partial(text, c, entries[gate_id], repo) for c in used):
                        lacking.setdefault(gate_id, absent)
            judged += len(ran)
            where = str(wf.relative_to(REPO)) if wf.is_relative_to(REPO) else str(wf)
            findings += [
                (
                    where,
                    job_id,
                    f"runs {gate_id}, whose traced paths read {', '.join(absent)}",
                )
                for gate_id, absent in sorted(lacking.items())
            ]
    return findings, judged


def restricted_controls() -> list[str]:
    """The restricted rule fires on an unlisted grant and on a listed job without one, and stays quiet on the compliant shapes. Planted in fixture workflows against a fixture allow-list, so the controls do not depend on which jobs the real list names."""
    failures: list[str] = []
    path, repo = "private/ai-lab", "ai-lab"
    allow = {path: {"c.yml:listed": "control"}}
    repos = {path: repo}

    def job(job_id: str, repositories: str, *steps: str) -> str:
        return (
            f"jobs:\n  {job_id}:\n    steps:\n"
            "      - uses: ./.github/actions/app-token\n"
            "        with:\n"
            f"          repositories: {repositories}\n" + "".join(f"      {s}\n" for s in steps)
        )

    checkout = "- uses: actions/checkout@v7\n        with:\n          submodules: true"
    cases = [
        (
            "an unlisted ai-lab grant",
            job("other", f"console,{repo}", f"- run: {skip_command(path)}", checkout),
            True,
        ),
        ("a listed job without ai-lab in its token", job("listed", "console", checkout), True),
        ("an unlisted checkout without the skip", job("other", "console", checkout), True),
        (
            "a listed job with ai-lab in its token",
            job("listed", f"console,{repo}", checkout),
            False,
        ),
        (
            "an unlisted checkout that skips first",
            job("other", "console", f"- run: {skip_command(path)}", checkout),
            False,
        ),
    ]
    with tempfile.TemporaryDirectory() as tmp:
        planted = pathlib.Path(tmp) / "c.yml"
        for label, text, must_fire in cases:
            planted.write_text(text)
            found, _ = restricted_scan([planted], allow, repos)
            if must_fire and not found:
                failures.append(f"restricted rule: {label} was not flagged")
            if not must_fire and found:
                failures.append(f"restricted rule: {label} was flagged: {found}")
    # A program the step starts that runs the update itself, the shape of ci.yml's Initialize job.
    with tempfile.TemporaryDirectory() as tmp:
        root = pathlib.Path(tmp)
        module = root / ".ci" / "rediacc_ci" / "ci" / "initialize.py"
        module.parent.mkdir(parents=True)
        module.write_text('run(["git", "submodule", "update", "--init", "private/"])\n')
        planted = root / "c.yml"
        start = "- run: PYTHONPATH=.ci python3 -m rediacc_ci.ci.initialize"
        for label, steps, must_fire in (
            ("a module that inits private/ without the skip", [start], True),
            ("a module that inits after the skip", [f"- run: {skip_command(path)}", start], False),
        ):
            planted.write_text(job("other", "console", *steps))
            found, _ = restricted_scan([planted], allow, repos, repo_root=root)
            if bool(found) != must_fire:
                failures.append(f"restricted rule: {label} was judged wrongly: {found}")
    step = {"kind": "step", "workflow": ".github/workflows/c.yml"}
    reader = {"id": "check:x", "paths": [f"{path}/README.md"], "ci": {**step, "job": "other"}}
    if not lock_readers([reader], allow)[0]:
        failures.append("restricted rule: a gate reading ai-lab in an unlisted job was not flagged")
    listed = {**reader, "ci": {**step, "job": "listed"}}
    lister = {"id": "check:y", "lists": ["private"], "ci": {**step, "job": "other"}}
    # A gate tracing every gitlink (a `--recurse-submodules` listing) is not a reader of one.
    every = {
        "id": "check:z",
        "paths": [path, "private/other"],
        "ci": {**step, "job": "other"},
    }
    if lock_readers([every], allow, [path, "private/other"])[0]:
        failures.append("restricted rule: a listing of every gitlink was flagged as a read")
    if not lock_readers([every], allow, [path, "private/other", "private/third"])[0]:
        failures.append("restricted rule: a partial gitlink set was taken for a listing")
    alone = {**every, "paths": [path]}
    if not lock_readers([alone], allow, [path, "private/other"])[0]:
        failures.append("restricted rule: the bare ai-lab gitlink alone was taken for a listing")
    inside = {**every, "paths": [f"{path}/README.md", "private/other"]}
    if not lock_readers([inside], allow, [path, "private/other"])[0]:
        failures.append("restricted rule: a read inside ai-lab among every gitlink was missed")
    if lock_readers([listed, lister], allow)[0]:
        failures.append("restricted rule: a listed reader or a listing of private/ was flagged")
    return failures


def run_controls(subs: list[str], scripts: dict[str, str]) -> list[str]:
    """Prove the rule can FIRE and that it is not always firing.

    Both directions, because always-on and always-off are different bugs and a control that only checks one of them certifies half a gate.
    """
    failures: list[str] = []
    if not subs:
        return [".gitmodules named no submodules, so the rule matches nothing and passes forever"]

    # A runner command that names its files is swept as those files only, and a name that does not resolve falls back to the whole sweep.
    with tempfile.TemporaryDirectory() as tmp:
        root = pathlib.Path(tmp) / "repo"
        (root / "packages" / "cli" / "src").mkdir(parents=True)
        one = root / "packages" / "cli" / "src" / "one.test.ts"
        one.write_text("// one\n")
        if named_test_files("vitest run src/one.test.ts", ["cli"], root) != [one]:
            failures.append("a runner command naming one test file was not narrowed to that file")
        if named_test_files("vitest run src/missing.test.ts", ["cli"], root) != []:
            failures.append("a named test file that does not exist still narrowed the sweep")
        if named_test_files("vitest run", ["cli"], root) != []:
            failures.append("a runner command naming no file was narrowed")
        # A directory or name filter beside the file runs more than the file, so the sweep is not narrowed.
        if named_test_files("vitest run src/one.test.ts src/utils", ["cli"], root) != []:
            failures.append("a runner command that also passes a directory filter was narrowed")
        if named_test_files("vitest run src/one.test.ts -t 'a name'", ["cli"], root) != [one]:
            failures.append("a flag's value was read as a second filter")
        # A boolean flag between the file and the directory does not consume the directory.
        if named_test_files("vitest run src/one.test.ts --silent src/utils", ["cli"], root) != []:
            failures.append(
                "a boolean flag before a directory filter hid the filter, narrowing the sweep"
            )
    # A vitest `--config` that lists its files by name sweeps those files only; one that lists none sweeps as before.
    with tempfile.TemporaryDirectory() as tmp:
        root = pathlib.Path(tmp) / "repo"
        (root / "packages" / "cli" / "src" / "a").mkdir(parents=True)
        listed = root / "packages" / "cli" / "src" / "a" / "x.test.ts"
        listed.write_text("// x\n")
        (root / "packages" / "cli" / "src" / "y.test.ts").write_text("// y\n")
        (root / "packages" / "cli" / "w.config.ts").write_text("const t = ['a/x'];\n")
        (root / "packages" / "cli" / "empty.config.ts").write_text("export default {};\n")
        if config_test_files("npx vitest run --config w.config.ts", [], root) != [listed]:
            failures.append("a vitest config listing one file was not narrowed to that file")
        # A config mixing a test glob with a spec glob runs both, so both are swept; a config with only the test glob does not sweep the spec file.
        spec = root / "packages" / "cli" / "src" / "a" / "z.spec.ts"
        spec.write_text("// z\n")
        (root / "packages" / "cli" / "mix.config.ts").write_text(
            "const t = ['src/**/*.test.ts', 'src/**/*.spec.ts'];\n"
        )
        (root / "packages" / "cli" / "testonly.config.ts").write_text(
            "const t = ['src/**/*.test.ts'];\n"
        )
        mixed = sorted(config_test_files("npx vitest run --config mix.config.ts", [], root))
        if mixed != sorted([listed, root / "packages" / "cli" / "src" / "y.test.ts", spec]):
            failures.append(
                "a vitest config listing a test glob and a spec glob did not sweep the spec file: "
                f"{[str(m) for m in mixed]}"
            )
        if spec in config_test_files("npx vitest run --config testonly.config.ts", [], root):
            failures.append("a vitest config listing only a test glob swept a spec file")
        if config_test_files("npx vitest run --config empty.config.ts", [], root) != []:
            failures.append("a vitest config listing no file narrowed the sweep")
        if config_test_files("npx vitest run", [], root) != []:
            failures.append("a runner command with no --config was narrowed")
        # A config that mixes a .test glob with a .spec glob runs both, so both are swept.
        spec_top = root / "packages" / "cli" / "src" / "z.spec.ts"
        spec_top.write_text("// z\n")
        (root / "packages" / "cli" / "m.config.ts").write_text(
            "const t = ['src/a/x.test.ts', 'src/**/*.spec.ts'];\n"
        )
        # `src/**/*.spec.ts` also matches the spec file planted above under src/a, so both are swept beside the listed test file.
        if set(config_test_files("npx vitest run --config m.config.ts", [], root)) != {
            listed,
            spec,
            spec_top,
        }:
            failures.append(
                "a vitest config naming a .spec glob beside a .test file dropped the spec files"
            )
    # Every spelling of a workspace flag is parsed, `--workspace=@scope/pkg` included.
    spelled = named_workspaces(["npm test -w @rediacc/shared", "npm test --workspace=@rediacc/cli"])
    if spelled != ["cli", "shared"]:
        failures.append(f"workspace flags were parsed as {spelled}, not ['cli', 'shared']")
    # A runner started inside one package (`cd packages/mobile && npx vitest run`) sweeps that package only; a `cd` elsewhere names none.
    entered = entered_packages(
        "(cd packages/mobile && npx vitest run)\nnpm run mobile -- android test"
    )
    if entered != ["mobile"]:
        failures.append(
            f"a runner started inside a package was scoped to {entered}, not ['mobile']"
        )
    # Every runner on one line is judged, so two runners each scoped to the same package stay scoped.
    twice = entered_packages(
        "(cd packages/mobile && npx vitest run) && (cd packages/mobile && npx vitest run)"
    )
    if twice != ["mobile"]:
        failures.append(f"two scoped runners on one line were scoped to {twice}, not ['mobile']")
    failures.extend(
        f"a runner line that does not start inside a package was scoped: {unscoped!r}"
        for unscoped in (
            "cd scripts && npx vitest run",
            "(cd packages/mobile && npx vitest run)\nnpx vitest run",
            "npx vitest run && cd packages/mobile",
            "(cd packages/mobile && npx vitest run) && npx vitest run",
            "(cd packages/mobile && npx vitest run) && (cd packages/cli && npx vitest run) && npx vitest run",
        )
        if entered_packages(unscoped)
    )

    # A path OUTSIDE the repository is never a repo file, however it is spelled (2026-10-11: an absolute `/tmp/...sh` token that existed on disk crashed the gate). Planted outside a fake repo root that holds one real script, so the in-repo direction is asserted too.
    with tempfile.TemporaryDirectory() as tmp:
        root = pathlib.Path(tmp) / "repo"
        (root / "scripts").mkdir(parents=True)
        (root / "scripts" / "inside.sh").write_text("echo in\n")
        outside = pathlib.Path(tmp) / "outside.sh"
        outside.write_text("echo out\n")
        named = f"bash {outside} && bash ../outside.sh && bash scripts/inside.sh"
        got = referenced_repo_files(named, root)
        if got != [root / "scripts" / "inside.sh"]:
            failures.append(
                "an absolute or `..` path outside the repo was read as a repo file, or the one "
                f"inside was missed: {[str(g) for g in got]}"
            )
        # The cache of this checkout is no source: a script that names a file in it says nothing about what a job reads, and the file is there on one computer and not on the next (2026-12-27).
        cached = root / ".ci" / "cache" / "x" / "probe.mjs"
        cached.parent.mkdir(parents=True)
        cached.write_text("// built\n")
        if referenced_repo_files("node .ci/cache/x/probe.mjs", root):
            failures.append("a file in .ci/cache was read as a repo file")
        # A folder under private/ that is no submodule belongs to another repository.
        for folder, wanted in (("private/no-submodule", False), (subs[0], True)):
            other = pathlib.Path(tmp) / "other"
            planted = other / folder / "run.sh"
            planted.parent.mkdir(parents=True, exist_ok=True)
            planted.write_text("echo\n")
            if bool(referenced_repo_files(f"bash {folder}/run.sh", other)) != wanted:
                failures.append(
                    f"{folder}/run.sh: read as a repo file is {not wanted}, wanted {wanted}"
                )
        # A repo-internal SYMLINK whose target lies outside the repo is a file the job references by its repo location (review 79a0a35c.1): kept, by that location.
        (root / "scripts" / "linked.sh").symlink_to(outside)
        got = referenced_repo_files("bash scripts/linked.sh", root)
        if got != [root / "scripts" / "linked.sh"]:
            failures.append(
                "a repo symlink whose target lies outside the repo was dropped: "
                f"{[str(g) for g in got]}"
            )
        # ...and where a symlink LEADS is judged too: a link into a submodule is a read of submodule source under the naming command's own access context.
        if subs:
            target = root / subs[0] / "tool.sh"
            target.parent.mkdir(parents=True)
            target.write_text("echo tool\n")
            (root / "scripts" / "tool.sh").symlink_to(target)
            sub_rx = re.compile(r"(?<![\w])(" + re.escape(subs[0]) + r")/[\w./-]+")
            reads = symlinked_reads("bash scripts/tool.sh", root)
            if not any(first_read(r, sub_rx) for r in reads):
                failures.append(
                    f"a repo symlink into {subs[0]} was not read as submodule source: {reads}"
                )

    sub = subs[0]
    with tempfile.TemporaryDirectory() as tmp:
        planted = pathlib.Path(tmp) / "planted.yml"

        planted.write_text(
            "jobs:\n"
            "  bad:\n"
            "    steps:\n"
            "      - uses: actions/checkout@v7\n"
            f"      - run: cat {sub}/some/file.go\n"
        )
        found, _ = scan([planted], subs, scripts)
        if not found:
            failures.append(
                "a job reading submodule source with NO submodule checkout was not flagged"
            )

        planted.write_text(
            "jobs:\n"
            "  good:\n"
            "    steps:\n"
            "      - uses: actions/checkout@v7\n"
            "        with:\n"
            "          submodules: true\n"
            f"      - run: cat {sub}/some/file.go\n"
        )
        found, _ = scan([planted], subs, scripts)
        if found:
            failures.append(
                "a job WITH a submodule checkout was flagged; the rule would fire on everything"
            )

        planted.write_text(
            "jobs:\n"
            "  unrelated:\n"
            "    steps:\n"
            "      - uses: actions/checkout@v7\n"
            "      - run: echo hello\n"
        )
        found, _ = scan([planted], subs, scripts)
        if found:
            failures.append("a job touching no submodule source was flagged")

        # A gate whose TRACE reads a submodule: no step text names the path.
        traced = [{"id": "check:x", "run": "npx tsx x.ts", "paths": [sub]}]
        steps = "jobs:\n  j:\n    steps:\n      - uses: actions/checkout@v7\n"
        planted.write_text(steps + "      - run: npm run check:x\n")
        if not gate_run_scan([planted], traced, [*subs, "private/other"])[0]:
            failures.append("a job running a gate that reads a submodule it lacks was not flagged")
        planted.write_text(
            steps + "        with:\n          submodules: true\n      - run: npm run check:x\n"
        )
        if gate_run_scan([planted], traced, [*subs, "private/other"])[0]:
            failures.append("a job that checks out the submodules its gate reads was flagged")

    failures.extend(restricted_controls())
    return failures


def main() -> int:
    print("Workflow jobs that read submodule source: do they check it out?")
    print("=" * 62)

    subs = submodule_paths()
    scripts = npm_scripts()

    control_failures = run_controls(subs, scripts)
    if control_failures:
        for f in control_failures:
            print(f"{RED}x{NC} control: {f}")
        print(f"{RED}x{NC} the rule itself is broken, so no verdict it produces means anything.")
        return 1
    print(f"{GREEN}v{NC} control fired: a missing checkout is caught, a present one is not")

    workflow_files = sorted(WORKFLOWS.glob("*.yml")) + sorted(WORKFLOWS.glob("*.yaml"))
    if not workflow_files:
        print(
            f"{RED}x{NC} no workflow files found; linting nothing exits 0 exactly like linting everything"
        )
        return 1

    findings, jobs_scanned = scan(workflow_files, subs, scripts)

    # A rule that inspected no jobs passes forever.
    if jobs_scanned < 5:
        print(
            f"{RED}x{NC} only {jobs_scanned} job(s) inspected; the rule has been unhooked from the workflows"
        )
        return 1

    repos, missing = restricted_repos((REPO / ".gitmodules").read_text(), RESTRICTED)
    if missing:
        for path in missing:
            print(
                f"{RED}x{NC} {path} is on RESTRICTED but .gitmodules does not register it, so its rule matches nothing"
            )
        return 1
    # The gates that list the tree leave gitx.RESTRICTED_SUBMODULES out so their traced inputs never name a restricted path; a key added here and not there would let those gates read it again.
    if set(RESTRICTED) != set(gitx.RESTRICTED_SUBMODULES):
        print(
            f"{RED}x{NC} RESTRICTED names {sorted(RESTRICTED)} but gitx.RESTRICTED_SUBMODULES names "
            f"{sorted(gitx.RESTRICTED_SUBMODULES)}: make them one set"
        )
        return 1
    restricted, shape = restricted_scan(workflow_files, RESTRICTED, repos, scripts)
    try:
        lock = json.loads(LOCK.read_text())
    except (OSError, json.JSONDecodeError) as exc:
        print(f"{RED}x{NC} {LOCK} cannot be read ({exc}), so no gate's reads can be judged")
        return 1
    lock_findings, gates_judged = lock_readers(lock, RESTRICTED, submodule_paths())
    if gates_judged == 0:
        print(f"{RED}x{NC} the gate lock names no CI step, so the reader rule judged nothing")
        return 1
    restricted += lock_findings
    gate_findings, gate_runs = gate_run_scan(workflow_files, lock, subs, scripts=scripts)
    if gate_runs == 0:
        print(f"{RED}x{NC} no workflow job runs a locked gate, so the trace rule judged nothing")
        return 1
    findings += gate_findings

    rc = 0
    if findings:
        for wf, job, why in findings:
            print(f"{RED}x{NC} {wf}: job '{job}': {why}")
        print()
        print(f"{RED}x{NC} {len(findings)} read(s) of submodule source with no checkout of it.")
        print("  The job will fail on a file it never fetched, which reads as a broken test")
        print("  rather than a missing checkout. Add the app-token + submodule checkout that")
        print("  sibling jobs already use:")
        print("      - uses: ./.github/actions/bws-secrets")
        print("        with:")
        print("          access-token: ${{ secrets.BWS_ACCESS_TOKEN }}")
        print("          secrets: |")
        print("            GITHUB_APP_PRIVATE_KEY > BWS_GITHUB_APP_PRIVATE_KEY")
        print("            GITHUB_APP_ID > BWS_APP_ID")
        print("      - uses: ./.github/actions/app-token")
        print("        id: app-token")
        print("        with:")
        print("          client-id: ${{ env.BWS_APP_ID }}")
        print("          private-key: ${{ env.BWS_GITHUB_APP_PRIVATE_KEY }}")
        print("          repositories: console,renet,account,elite,homebrew-tap")
        for path in sorted(repos):
            print(f"      - name: Skip {path} (off its allow-list)")
            print(f"        run: {skip_command(path)}")
        print("      - uses: actions/checkout@<pinned>")
        print("        with:")
        print("          submodules: true")
        print("          token: ${{ steps.app-token.outputs.token }}")
        rc = 1
    else:
        print(
            f"{GREEN}v{NC} {jobs_scanned} job(s) across {len(workflow_files)} workflow(s), {gate_runs} gate run(s): every reader checks out its submodules or runs its gate with {PARTIAL_FLAG}"
        )

    for path, allow in sorted(RESTRICTED.items()):
        print(f"  {path} allow-list:")
        for key, reason in sorted(allow.items()):
            state = "present" if key in shape["present"] else "absent, no such job yet"
            print(f"    {key} [{state}]: {reason}")
    if restricted:
        for wf, job, why in restricted:
            print(f"{RED}x{NC} {wf}: job '{job}': {why}")
        print(
            f"{RED}x{NC} {len(restricted)} restricted-submodule finding(s). Do not widen the allow-list to pass;"
        )
        print("  a job joins it only when a gate it runs reads the submodule, with that reason.")
        return 1
    print(
        f"{GREEN}v{NC} {shape['jobs']} job(s): {shape['taking']} listed job(s) take "
        f"{', '.join(sorted(repos))}, {shape['skipping']} skip {', '.join(sorted(repos))} explicitly, "
        f"{len(shape['absent'])} allow-list entr{'y' if len(shape['absent']) == 1 else 'ies'} not yet present, "
        f"{gates_judged} CI gate(s) judged for reads"
    )
    return rc


if __name__ == "__main__":
    from rediacc_ci.quality import gate_args

    gate_args.parse("check_workflow_submodule_deps.py", sys.argv[1:], switches=())
    sys.exit(main())
