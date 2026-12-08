"""check:ci-plan-groups -- a merge may not light a plan group that still has open boxes (merge groups R2, operator rulings 2026-12-05, #9ad8fc32).

THE RULE. Each `### Phase` heading of a live plan is a group: boxes above the first phase heading form `phase-pre`, and a plan with no phase heading is one group `all`. The group key is `<plan basename>#<slug of the heading>` (D1). Moved stubs, compacted, parked-as-compacted, removed records and anything outside the top level of `agent/plans/` have no groups. A group is LIT when its code is reachable at a tree and DARK otherwise, and a merge is refused only for a group lit at the head with an open box, a live box included (R4). A dark group merges freely, which is what lets a half-built feature ride a PR as long as nothing switches it on.

WHEN A GROUP IS LIT (D2). The switch-on step is the group's `[wire]`-tagged box (`wl_boxready.wire_tagged`; `[writer, wire]` and `[lead, wire]` both count), and the grammar is read only through `wl_boxready` and `wl_plandeps.plan_boxes`, never a second parser.

  1. Explicit: the wire box carries `Wire: <path> ~ <literal>` lines (`wl_boxready.box_wire`). The group is lit when every literal is in its file at the judged tree. This is the only form for docs, enforcement defaults and config flags.
  2. Inferred: a wire box with no Wire: line. The owned modules are every box's `Owns:` sub-line plus every backticked repo path in the group's boxes (paths under `agent/` excluded: a plan citing another plan owns no code). The group is lit when a wiring file (`wiring` in `.ci/config/plan-groups.json`) imports one: a TS/JS/Astro import specifier, relative to the wiring file, resolving to an owned path (`.js` read as `.ts`/`.tsx`, an extensionless one as a file or an `index`), or an owned Go file defining `func new<X>Cmd` that an `AddCommand(` line of a wiring file calls.
  3. No wire box: lit, because hooks, gates and workflows are live on merge.

A wiring file inside a submodule is read at the gitlink the judged tree records (`git -C <submodule> cat-file`), so a lease, a checkout and CI read the same bytes. A gitlink whose commit the local submodule does not hold, or whose tree it cannot list, is UNKNOWN, never dark: the read raises, the group is treated as lit, and a `finding` row names the file.

THE VERDICT (D3), between the merge base B of `--base` and `--head`, and `--head` H:

  refused           lit at H with an open box, and the PR touches the group: dark at B and lit at H,
                    or a box block of the group differs B..H, or the diff touches an owned path.
  carried           lit at H with an open box and untouched. Never refuses; printed every run so a
                    half-lit group cannot be forgotten.
  shipped-reopened  lit and complete at B, and H adds, reopens or removes a box. Refused: new work goes
                    in a new phase (R6).
  finding           a wire box with no Wire: line and no inferable module, two wire boxes in one group,
                    or a wiring file or submodule diff that could not be read.

PLAN SHAPE (operator addition 2026-12-05). A plan whose `First-Seen:` is on or after SHAPE_SINCE has at least one `### Phase` heading, and every group has exactly one `[wire]` box or a `Wire: none -- <reason>` line under its heading (a group live on merge: hooks, gates, workflows). A breach is a `shape` row that refuses in every mode and on a draft too; an older or undated plan gets one `shape-warn` row, retrofitted separately. `plan_shape_findings(text)` is the write-time guard's entry point.

`mode` in `.ci/config/plan-groups.json` is `advisory` (exit 0, every row printed, GitHub annotations under Actions) or `block` (exit 1 on a refused, shipped-reopened or finding row, unless `--pr` names a draft PR; a `shape` row exits 1 in both modes). Zero live plans, or zero groups, is CANNOT RUN (exit 77): a gate that saw no plans has judged nothing.

Exit codes: 0 green or advisory, 1 a blocking row in block mode, 2 bad usage, 77 cannot run.

HAND-REGISTERED, with no `---- gate ----` header: the header binder places gates in `ci-quality.yml` lanes, and this gate runs in its own top-level `ci.yml` job `plan-groups` (D4, R3) that only ci-complete needs, so a red here never cancels or skips the rest of CI. The binding lives in scripts/ci-runner/manifest.ts.
"""

from __future__ import annotations

import argparse
import dataclasses
import functools
import json
import os
import pathlib
import posixpath
import re
import subprocess
import sys

from rediacc_ci import paths

paths.on_sys_path(paths.hooks_stop_dir())

try:
    import wl_boxready as B
    import wl_planconc as X
    import wl_plandeps as D
except ImportError as _exc:  # pragma: no cover -- a tree without .claude/hooks/stop
    print(
        "VACUOUS INPUT: cannot import the plan grammar (wl_plandeps, wl_boxready, wl_planconc) from %s (%s). "
        "The box and tag grammar lives only there, so without it there is nothing to judge."
        % (paths.hooks_stop_dir(), _exc),
        file=sys.stderr,
    )
    sys.exit(77)

CONFIG_REL = ".ci/config/plan-groups.json"
PLANS_DIR = "agent/plans"
MODES = ("advisory", "block")
# Statuses whose record has no groups (D1): a pointer, a compacted record, a tombstone.
NO_GROUP_STATES = frozenset({"moved", "compacted", "removed"})
PHASE_RE = re.compile(r"^###[ \t]+(Phase\b.*?)[ \t]*#*[ \t]*$")
PRE = "phase-pre"
ALL = "all"
# A backticked token that reads as a repo path: at least one slash, no space.
_PATH_TOKEN_RE = re.compile(r"`([A-Za-z0-9_.@-]+(?:/[A-Za-z0-9_.@*{},\-\[\]]+)+/?)`")
_TS_EXTS = (".ts", ".tsx", ".js", ".mjs", ".cjs", ".jsx", ".astro")
_TS_SPEC_RE = re.compile(
    r"""(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*|\bexport\s*\*\s*from\s*)['"]([^'"\n]+)['"]"""
)
_GO_ADD_RE = re.compile(r"AddCommand\(")
_GO_CALL_RE = re.compile(r"\b(new[A-Z]\w*Cmd)\s*\(")
_GO_FUNC_RE = re.compile(r"^func\s+(new[A-Z]\w*Cmd)\s*\(", re.MULTILINE)
GITLINK = "160000"
# The plan-shape rule (operator addition 2026-12-05): a plan first seen on or after this date must have phases, each with one [wire] box or a `Wire: none -- <reason>` line. Older plans only warn.
SHAPE_SINCE = "2026-12-06"
FIRST_SEEN_RE = re.compile(r"^First-Seen:[ \t]*(\d{4}-\d{2}-\d{2})", re.MULTILINE)
STATUS_HEAD = 20
WIRE_NONE_RE = re.compile(
    r"^[ \t]*Wire:[ \t]*none\b[ \t]*(?:--[ \t]*(.*?))?[ \t]*$", re.MULTILINE | re.IGNORECASE
)


class CannotRunError(RuntimeError):
    """No verdict is possible: exit 77, which is not a pass."""


class UnknownReadError(RuntimeError):
    """A path's bytes could not be read at a tree for a reason other than absence: a submodule commit the local clone does not hold."""


# --------------------------------------------------------------------------- git at a tree, submodules included


def _git(root, *argv: str, stdin: str | None = None) -> subprocess.CompletedProcess:
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    return subprocess.run(
        ["git", *argv],
        cwd=str(root),
        env=env,
        input=stdin,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
        check=False,
    )


class Tree:
    """One commit of one repository, read without a checkout. Paths under a gitlink are read in that submodule's clone (`<root>/<gitlink path>`) at the recorded commit."""

    def __init__(self, root, rev: str):
        self.root = pathlib.Path(root)
        done = _git(self.root, "rev-parse", "--verify", "--quiet", "%s^{commit}" % rev)
        if done.returncode != 0 or not done.stdout.strip():
            raise UnknownReadError("%s is not a commit in %s" % (rev, self.root))
        self.sha = done.stdout.strip()
        self._blobs: dict[str, str | None] = {}
        self._subs: dict[str, Tree | None] = {}
        self._lists: dict[str, list[str]] = {}

    def __repr__(self) -> str:
        return "Tree(%s@%s)" % (self.root, self.sha[:10])

    @functools.cached_property
    def entries(self) -> dict[str, tuple[str, str]]:
        """{path: (mode, object id)} for every blob and gitlink at this tree, listed once by `ls-tree -r`, which reads no index. Raises UnknownReadError when the listing fails (a commit whose tree the clone lacks): an empty map would read as a tree with no files."""
        done = _git(self.root, "ls-tree", "-r", "-z", self.sha)
        if done.returncode != 0:
            raise UnknownReadError(
                "the tree of %s cannot be listed in %s: %s"
                % (self.sha[:10], self.root, done.stderr.strip()[:200])
            )
        out = {}
        for line in done.stdout.split("\0"):
            meta, _tab, path = line.partition("\t")
            parts = meta.split()
            if len(parts) == 3 and path:
                out[path] = (parts[0], parts[2])
        return out

    @functools.cached_property
    def gitlinks(self) -> dict[str, str]:
        """{gitlink path: recorded commit} at this tree."""
        return {p: oid for p, (mode, oid) in self.entries.items() if mode == GITLINK}

    def _gitlink(self, path: str) -> tuple[str, str] | None:
        """(submodule path, rest) when a directory prefix of `path` is a gitlink at this tree."""
        for prefix in self.gitlinks:
            if path.startswith(prefix + "/"):
                return prefix, path[len(prefix) + 1 :]
        return None

    def sub(self, prefix: str) -> Tree:
        """The submodule tree at gitlink `prefix`. Raises UnknownReadError when its commit is not in the local clone."""
        if prefix not in self._subs:
            sub = None
            if prefix in self.gitlinks:
                try:
                    sub = Tree(self.root / prefix, self.gitlinks[prefix])
                except UnknownReadError:
                    sub = None
            self._subs[prefix] = sub
        sub = self._subs[prefix]
        if sub is None:
            raise UnknownReadError(
                "the commit %s:%s records is not in the local clone %s; run `git submodule update --init %s`"
                % (self.sha[:10], prefix, self.root / prefix, prefix)
            )
        return sub

    def read(self, path: str) -> str | None:
        """The text of `path`, None when it does not exist at this tree. Raises UnknownReadError for a submodule commit that cannot be read."""
        return self.read_many([path])[path]

    def read_many(self, paths_: list[str]) -> dict[str, str | None]:
        """`read` for many paths: one `cat-file --batch` call per repository, a path under a gitlink read in its submodule. Absent paths map to None; an unreadable submodule raises UnknownReadError."""
        subs: dict[str, list[str]] = {}
        for p in paths_:
            link = self._gitlink(p)
            if link and p not in self._blobs:
                subs.setdefault(link[0], []).append(link[1])
        for prefix, rests in subs.items():
            got = self.sub(prefix).read_many(rests)
            for rest, text in got.items():
                self._blobs["%s/%s" % (prefix, rest)] = text
        want = [p for p in paths_ if p not in self._blobs]
        if want:
            proc = subprocess.run(
                ["git", "cat-file", "--batch"],
                cwd=str(self.root),
                env={k: v for k, v in os.environ.items() if not k.startswith("GIT_")},
                input="".join("%s:%s\n" % (self.sha, p) for p in want).encode("utf-8"),
                capture_output=True,
                check=False,
            )
            out = proc.stdout
            pos = 0
            for p in want:
                nl = out.index(b"\n", pos)
                header = out[pos:nl].decode("utf-8", "replace").split()
                pos = nl + 1
                if len(header) == 3 and header[1] == "blob":
                    size = int(header[2])
                    self._blobs[p] = out[pos : pos + size].decode("utf-8", "replace")
                    pos += size + 1
                elif len(header) == 3:
                    pos += int(header[2]) + 1
                    self._blobs[p] = None
                else:
                    self._blobs[p] = None
        return {p: self._blobs[p] for p in paths_}

    def blob_ids(self, directory: str) -> dict[str, str]:
        """{path: blob sha} for the files directly in `directory` (not recursive) at this tree. Raises UnknownReadError when the listing fails."""
        done = _git(self.root, "ls-tree", self.sha, "--", directory.rstrip("/") + "/")
        if done.returncode != 0:
            raise UnknownReadError(
                "%s/ at %s cannot be listed in %s: %s"
                % (directory.rstrip("/"), self.sha[:10], self.root, done.stderr.strip()[:200])
            )
        out = {}
        for line in done.stdout.splitlines():
            meta, _tab, path = line.partition("\t")
            parts = meta.split()
            if len(parts) == 3 and parts[1] == "blob":
                out[path] = parts[2]
        return out

    def files(self, directory: str) -> list[str]:
        """Every file under `directory` at this tree, recursing into gitlinks. Raises UnknownReadError for an unreadable submodule."""
        directory = directory.strip("/")
        if directory in self._lists:
            return self._lists[directory]
        out: list[str] = []
        link = self._gitlink(directory + "/") if directory else None
        if directory in self.gitlinks:
            out = ["%s/%s" % (directory, f) for f in self.sub(directory).files("")]
        elif link:
            out = ["%s/%s" % (link[0], f) for f in self.sub(link[0]).files(link[1].rstrip("/"))]
        else:
            prefix = directory + "/" if directory else ""
            for path, (mode, _oid) in self.entries.items():
                if not path.startswith(prefix):
                    continue
                if mode == GITLINK:
                    out.extend("%s/%s" % (path, f) for f in self.sub(path).files(""))
                else:
                    out.append(path)
        self._lists[directory] = out
        return out


def changed_paths(base: Tree, head: Tree) -> tuple[set[str], list[str]]:
    """(paths changed B..H, submodule paths whose own diff could not be read). A changed gitlink is diffed inside its submodule, so an owned path under `private/**` is matched on its real file."""
    unknown: list[str] = []
    # Two `ls-tree -r` listings compared, never `git diff` or `diff-tree`: both load the index (measured on git 2.53 under strace), which path-trace reads as a verdict over the worktree's tracked list.
    out = _differing(base.entries, head.entries)
    for path in sorted(out):
        old_mode = base.entries.get(path, ("", ""))[0]
        new_mode = head.entries.get(path, ("", ""))[0]
        if GITLINK not in (old_mode, new_mode):
            continue
        # A side whose commit is missing, or whose tree cannot be listed, is unknown: read as empty, its files would count as untouched.
        try:
            old = base.sub(path).entries if old_mode == GITLINK else {}
            new = head.sub(path).entries if new_mode == GITLINK else {}
        except UnknownReadError:
            unknown.append(path)
            continue
        out |= {"%s/%s" % (path, f) for f in _differing(old, new)}
    return out, unknown


def _differing(a: dict, b: dict) -> set[str]:
    """The paths whose (mode, object id) differ between two `Tree.entries` maps, an added or deleted path included."""
    return {p for p in a.keys() | b.keys() if a.get(p) != b.get(p)}


# --------------------------------------------------------------------------- groups


@dataclasses.dataclass(frozen=True)
class Group:
    """One plan group: its key, its plan's repo-relative path, the heading text, and its boxes (`wl_plandeps.Box`) with their blocks (box line plus continuation lines)."""

    key: str
    plan: str
    heading: str
    boxes: tuple
    blocks: tuple[str, ...]
    section: str = ""

    @property
    def open_boxes(self) -> tuple:
        return tuple(b for b in self.boxes if not b.done)

    @property
    def wire(self) -> tuple[int, ...]:
        """Indexes of the group's wire-tagged boxes."""
        return tuple(i for i, b in enumerate(self.boxes) if B.wire_tagged(b.body))

    @functools.cached_property
    def owned(self) -> tuple[str, ...]:
        """The owned globs: every box's `Owns:` sub-line and every backticked repo path, `agent/**` excluded, braces expanded."""
        raw: list[str] = []
        for block in self.blocks:
            raw.extend(B.box_owns(block))
            raw.extend(m.group(1) for m in _PATH_TOKEN_RE.finditer(block))
        out: list[str] = []
        for item in raw:
            glob = item.rstrip("/.")
            if not glob or glob.startswith(("agent/", "/", "..")):
                continue
            try:
                expanded = X.expand_braces(glob)
            except ValueError:
                expanded = [glob]
            for g in expanded:
                if g not in out:
                    out.append(g)
        return tuple(out)

    @functools.cached_property
    def owned_rx(self) -> re.Pattern[str]:
        if not self.owned:
            return re.compile(r"(?!)")
        return re.compile("|".join("(?:%s)" % X.glob_regex(g).pattern for g in self.owned))


def slug(heading: str) -> str:
    return re.sub(r"-{2,}", "-", re.sub(r"[^a-z0-9]+", "-", heading.lower())).strip("-") or "phase"


def groups(text: str, plan: str = "PLAN.md") -> list[Group]:
    """The groups of one plan text in file order, [] for a plan with no boxes. `plan` names the plan in each key (its basename) and row."""
    boxes = D.plan_boxes(text or "")
    if not boxes:
        return []
    lines = (text or "").splitlines()
    headings: list[tuple[int, str]] = []
    in_fence = False
    for i, line in enumerate(lines):
        if line.lstrip().startswith("```"):
            in_fence = not in_fence
            continue
        m = None if in_fence else PHASE_RE.match(line)
        if m:
            headings.append((i, m.group(1).strip()))
    base = posixpath.basename(plan)
    starts = [at for at, _h in headings]

    def section_of(heading_at: int | None) -> str:
        lo = 0 if heading_at is None else heading_at
        hi = (
            next((x for x in starts if x > lo), len(lines))
            if heading_at is not None
            else (starts[0] if starts else len(lines))
        )
        return "\n".join(lines[lo:hi])

    at_of: dict[str, int | None] = {}
    buckets: dict[str, tuple[str, list]] = {}
    order: list[str] = []
    for box in boxes:
        heading = ALL if not headings else PRE
        heading_at = None
        for at, text_ in headings:
            if at < box.line:
                heading, heading_at = text_, at
        key = "%s#%s" % (base, heading if heading in (ALL, PRE) else slug(heading))
        at_of.setdefault(key, heading_at)
        if key not in buckets:
            buckets[key] = (heading, [])
            order.append(key)
        buckets[key][1].append(box)
    return [
        Group(
            key=key,
            plan=plan,
            heading=buckets[key][0],
            boxes=tuple(buckets[key][1]),
            blocks=tuple(D.box_block(text, b.line) for b in buckets[key][1]),
            section=section_of(at_of[key]),
        )
        for key in order
    ]


def wire_none(group: Group) -> str | None:
    """The reason of a `Wire: none -- <reason>` line in the group's section (its heading to the next phase heading), None when there is none or its reason is shorter than 12 characters."""
    m = WIRE_NONE_RE.search(group.section)
    reason = (m.group(1) or "").strip() if m else ""
    return reason if len(reason) >= 12 else None


def shape_problems(text: str, plan: str = "PLAN.md") -> list[str]:
    """Every way `text` breaks the plan shape (operator addition 2026-12-05), whatever its First-Seen date: no `### Phase` heading, or a group with no `[wire]` box and no `Wire: none -- <reason>` line, with two wire boxes, or with both. [] for a record with no groups or a plan with no boxes."""
    if not has_groups(text):
        return []
    gs = groups(text, plan)
    if not gs:
        return []
    out = []
    if not any(PHASE_RE.match(line) for line in (text or "").splitlines()):
        out.append(
            "no `### Phase` heading; split the boxes into phases, each with one [wire] box or a `Wire: none -- <reason>` line"
        )
    for g in gs:
        wires = g.wire
        none = wire_none(g)
        loose = WIRE_NONE_RE.search(g.section) is not None and none is None
        if len(wires) > 1:
            out.append(
                "%s has %d [wire] boxes (%s); a group has exactly one switch-on step"
                % (g.key, len(wires), ", ".join(_label(g.boxes[i]) for i in wires))
            )
        elif wires and none:
            out.append("%s has a [wire] box and a `Wire: none` line; keep one" % g.key)
        elif not wires and loose:
            out.append(
                "%s has a `Wire: none` line with no reason of 12+ characters; say why the group is live on merge"
                % g.key
            )
        elif not wires and not none:
            out.append(
                "%s has no [wire] box and no `Wire: none -- <reason>` line under its heading; tag the switch-on box `[writer, wire]` "
                "or, for a group live on merge (hooks, gates, workflows), write `Wire: none -- <reason>`"
                % g.key
            )
    return out


def shape_bound(text: str) -> bool:
    """True when the plan's `First-Seen:` is on or after SHAPE_SINCE; a plan with no readable date is an older plan."""
    m = FIRST_SEEN_RE.search("\n".join((text or "").splitlines()[:STATUS_HEAD]))
    return bool(m) and m.group(1) >= SHAPE_SINCE


def plan_shape_findings(text: str, plan: str = "PLAN.md") -> list[str]:
    """The plan-shape problems that REFUSE: `shape_problems` for a plan first seen on or after SHAPE_SINCE, [] for an older plan (retrofitted separately, warned by the gate). The write-time guard's entry point."""
    return shape_problems(text, plan) if shape_bound(text) else []


def has_groups(text: str) -> bool:
    """False for a record D1 gives no groups: a moved stub, a compacted or removed record."""
    header = D.parse_header(text or "")
    return not (D.is_stub_header(header) or header.status in NO_GROUP_STATES)


def plan_groups_at(
    tree: Tree, only: set[str] | None = None, shapes: dict | None = None
) -> dict[str, list[Group]]:
    """{plan path: groups} for every top-level `agent/plans/PLAN-*.md` at `tree` that has groups; `only` limits the read to those paths."""
    ids = tree.blob_ids(PLANS_DIR)
    rels = sorted(
        p
        for p in ids
        if re.fullmatch(re.escape(PLANS_DIR) + r"/PLAN-[^/]+\.md", p)
        and (only is None or p in only)
    )
    texts = tree.read_many(rels)
    out = {}
    for rel in rels:
        text = texts.get(rel)
        if text is None or not has_groups(text):
            continue
        out[rel] = groups(text, rel)
        if shapes is not None:
            problems = shape_problems(text, rel)
            if problems:
                shapes[rel] = (shape_bound(text), problems)
    return out


# --------------------------------------------------------------------------- lit


def load_config(root=None) -> dict:
    root = pathlib.Path(root) if root else paths.repo_root()
    try:
        cfg = json.loads((root / CONFIG_REL).read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        raise CannotRunError("%s is unreadable: %s" % (CONFIG_REL, exc)) from exc
    if cfg.get("mode") not in MODES:
        raise CannotRunError(
            "%s: mode must be one of %s, got %r" % (CONFIG_REL, MODES, cfg.get("mode"))
        )
    wiring = cfg.get("wiring")
    if (
        not isinstance(wiring, list)
        or not wiring
        or not all(isinstance(w, str) and w for w in wiring)
    ):
        raise CannotRunError("%s: wiring must be a non-empty list of path globs" % CONFIG_REL)
    return cfg


def _spec_targets(wiring_path: str, spec: str) -> list[str]:
    """Every repo path a relative import specifier in `wiring_path` may resolve to; [] for a bare package specifier."""
    if not spec.startswith("."):
        return []
    joined = posixpath.normpath(posixpath.join(posixpath.dirname(wiring_path), spec))
    stem, ext = posixpath.splitext(joined)
    out = [joined]
    if ext in (".js", ".jsx", ".mjs", ".cjs"):
        out += [stem + ".ts", stem + ".tsx", stem + ".mts", stem + ".cts"]
    elif ext not in _TS_EXTS:
        out += [joined + e for e in _TS_EXTS]
        out += ["%s/index%s" % (joined, e) for e in (".ts", ".tsx", ".js", ".mjs")]
    return out


@dataclasses.dataclass
class Wiring:
    """What the wiring files at one tree reach: the candidate paths their imports resolve to, the `new<X>Cmd` names their `AddCommand(` lines call, and the files that could not be read (UNKNOWN)."""

    tree: Tree
    files: list[str]
    targets: set[str]
    go_calls: set[str]
    unknown: list[str]


def wiring_at(tree: Tree, globs: list[str]) -> Wiring:
    found: list[str] = []
    unknown: list[str] = []
    for glob in globs:
        literal = glob.split("*", 1)[0].split("?", 1)[0].split("[", 1)[0].split("{", 1)[0]
        directory = literal if "*" not in glob and "{" not in glob else posixpath.dirname(literal)
        if directory == glob:
            directory = posixpath.dirname(glob)
        try:
            listed = tree.files(directory)
        except UnknownReadError as exc:
            unknown.append("%s (%s)" % (glob, exc))
            continue
        rx = X.glob_regex(glob)
        found.extend(f for f in listed if rx.match(f) and f not in found)
    targets: set[str] = set()
    calls: set[str] = set()
    try:
        texts = tree.read_many(found)
    except UnknownReadError:
        texts = {}
    for f in found:
        try:
            text = texts[f] if f in texts else (tree.read(f) or "")
        except UnknownReadError as exc:
            unknown.append("%s (%s)" % (f, exc))
            continue
        text = text or ""
        if f.endswith(".go"):
            for line in text.splitlines():
                if _GO_ADD_RE.search(line):
                    calls.update(_GO_CALL_RE.findall(line))
        else:
            for spec in _TS_SPEC_RE.findall(text):
                targets.update(_spec_targets(f, spec))
    return Wiring(tree, found, targets, calls, unknown)


def owned_rx(group: Group) -> re.Pattern[str]:
    """One anchored regex matching any of the group's owned globs (a group owning nothing matches nothing)."""
    return group.owned_rx


def inferable(group: Group) -> bool:
    """True when the group's owned set could hold a module a wiring file imports: a TS/JS/Astro/Go file or a directory glob."""
    for g in group.owned:
        tail = posixpath.basename(g)
        if g.endswith((*_TS_EXTS, ".go", ".mts", ".cts")) or "*" in tail or "." not in tail:
            return True
    return False


def lit(group: Group, tree, wiring: Wiring | None = None, root=None) -> bool:
    """True when `group` is lit at `tree` (a Tree or a rev). Raises UnknownReadError when a Wire: file, a wiring file or an owned Go file cannot be read; the caller treats that as lit and names it."""
    if not isinstance(tree, Tree):
        tree = Tree(root or paths.repo_root(), tree)
    wires = group.wire
    if not wires:
        return True
    pairs = [p for i in wires for p in B.box_wire(group.blocks[i])]
    if pairs:
        for path, literal in pairs:
            text = tree.read(path)
            if text is None or literal not in text:
                return False
        return True
    if wiring is None:
        wiring = wiring_at(tree, load_config(root or tree.root)["wiring"])
    if wiring.unknown:
        raise UnknownReadError("wiring unreadable: %s" % "; ".join(wiring.unknown))
    rx = owned_rx(group)
    if any(rx.match(t) for t in wiring.targets):
        return True
    go_globs = [
        g for g in group.owned if g.endswith(".go") or "*" in g or "." not in posixpath.basename(g)
    ]
    if wiring.go_calls and go_globs:
        for glob in go_globs:
            literal = glob.split("*", 1)[0]
            directory = (
                literal
                if literal.endswith("/") or "." not in posixpath.basename(literal)
                else posixpath.dirname(literal)
            )
            rx = X.glob_regex(glob)
            for f in (
                tree.files(directory.rstrip("/"))
                if glob.find("*") >= 0 or not glob.endswith(".go")
                else [glob]
            ):
                if not f.endswith(".go") or not rx.match(f):
                    continue
                if set(_GO_FUNC_RE.findall(tree.read(f) or "")) & wiring.go_calls:
                    return True
    return False


# --------------------------------------------------------------------------- the verdict


@dataclasses.dataclass(frozen=True)
class Row:
    kind: str  # refused | carried | shipped-reopened | finding | shape | shape-warn
    key: str
    plan: str
    boxes: tuple[str, ...]
    why: str

    def line(self) -> str:
        boxes = (" open: %s;" % ", ".join(self.boxes)) if self.boxes else ""
        return "%-16s %s%s %s" % (self.kind.upper(), self.key, boxes, self.why)


@dataclasses.dataclass
class Verdict:
    base: str
    head: str
    plans: int
    groups: int
    lit: int
    rows: list[Row]

    def of(self, *kinds: str) -> list[Row]:
        return [r for r in self.rows if r.kind in kinds]

    def counts(self) -> dict[str, int]:
        return {
            k: len(self.of(k))
            for k in ("refused", "carried", "shipped-reopened", "finding", "shape", "shape-warn")
        }


def _label(box) -> str:
    return box.id or box.sig


def _lit_or_unknown(group, tree, wiring, findings, tag) -> bool:
    try:
        return lit(group, tree, wiring)
    except UnknownReadError as exc:
        findings.append(
            Row(
                "finding",
                group.key,
                group.plan,
                (),
                "cannot tell whether the group is lit at %s (%s); judged lit" % (tag, exc),
            )
        )
        return True


def verdict(base: str, head: str, root=None, config: dict | None = None) -> Verdict:
    """The rows for a merge of `head` onto `base`: judged between their merge base and `head`. Raises CannotRunError when a rev does not resolve or the head holds no group."""
    root = pathlib.Path(root) if root else paths.repo_root()
    cfg = config or load_config(root)
    try:
        h = Tree(root, head)
        b_rev = _git(root, "merge-base", Tree(root, base).sha, h.sha).stdout.strip()
        if not b_rev:
            raise CannotRunError("%s and %s share no merge base" % (base, head))
        b = Tree(root, b_rev)
        # The two console trees listed here, so a tree the clone cannot list is CANNOT RUN rather than a crash further in.
        if not (h.entries or b.entries):
            raise CannotRunError("neither %s nor %s lists a file" % (h.sha[:10], b.sha[:10]))
    except UnknownReadError as exc:
        raise CannotRunError(str(exc)) from exc
    shapes: dict[str, tuple[bool, list[str]]] = {}
    at_h = plan_groups_at(h, shapes=shapes)
    if not at_h:
        raise CannotRunError(
            "no live plan under %s/ at %s holds a box: the gate is not seeing the tree"
            % (PLANS_DIR, h.sha[:10])
        )
    ids_b, ids_h = b.blob_ids(PLANS_DIR), h.blob_ids(PLANS_DIR)
    moved = {p for p in set(ids_b) | set(ids_h) if ids_b.get(p) != ids_h.get(p)}
    at_b = {p: gs for p, gs in at_h.items() if p not in moved}
    at_b.update(plan_groups_at(b, only=moved))
    wh = wiring_at(h, cfg["wiring"])
    wb = wiring_at(b, cfg["wiring"])
    changed, diff_unknown = changed_paths(b, h)
    rows: list[Row] = []
    findings: list[Row] = [
        Row(
            "finding",
            sub,
            sub,
            (),
            "the submodule diff B..H cannot be read; every group owning a path under it is judged touched",
        )
        for sub in diff_unknown
    ]
    findings.extend(
        Row("finding", "wiring", CONFIG_REL, (), "wiring at head unreadable: %s" % w)
        for w in wh.unknown
    )
    findings.extend(
        Row(
            "shape" if bound else "shape-warn",
            posixpath.basename(plan),
            plan,
            (),
            "plan shape (%s): %s"
            % (
                "First-Seen on or after %s, refused in every mode" % SHAPE_SINCE
                if bound
                else "older plan, retrofitted separately",
                "; ".join(problems),
            ),
        )
        for plan, (bound, problems) in sorted(shapes.items())
    )
    by_key_b = {g.key: g for gs in at_b.values() for g in gs}
    n_groups = n_lit = 0
    for plan, gs in sorted(at_h.items()):
        for g in gs:
            n_groups += 1
            if len(g.wire) > 1:
                findings.append(
                    Row(
                        "finding",
                        g.key,
                        plan,
                        tuple(_label(g.boxes[i]) for i in g.wire),
                        "two wire boxes in one group; a group has one switch-on step",
                    )
                )
            findings.extend(
                Row(
                    "finding",
                    g.key,
                    plan,
                    (_label(g.boxes[i]),),
                    "the wire box has no `Wire: <path> ~ <literal>` line and the group owns no module a wiring file could import; add a Wire: line",
                )
                for i in g.wire
                if not B.box_wire(g.blocks[i]) and not inferable(g)
            )
            lit_h = _lit_or_unknown(g, h, wh, findings, "head")
            n_lit += lit_h
            old = by_key_b.get(g.key)
            if old is not None and old.boxes and not old.open_boxes:
                lit_b = _lit_or_unknown(old, b, wb, findings, "base")
                if lit_b:
                    old_sigs = {x.sig for x in old.boxes}
                    new_sigs = {x.sig for x in g.boxes}
                    reopened = [x for x in g.open_boxes if x.sig in old_sigs]
                    added = [x for x in g.boxes if x.sig not in old_sigs]
                    removed = [x for x in old.boxes if x.sig not in new_sigs]
                    if reopened or added or removed:
                        what = []
                        if added:
                            what.append("adds %s" % ", ".join(_label(x) for x in added))
                        if reopened:
                            what.append("reopens %s" % ", ".join(_label(x) for x in reopened))
                        if removed:
                            what.append("removes %s" % ", ".join(_label(x) for x in removed))
                        rows.append(
                            Row(
                                "shipped-reopened",
                                g.key,
                                plan,
                                tuple(_label(x) for x in g.open_boxes),
                                "the group shipped lit and complete at the merge base and this PR %s; new work goes in a new phase (R6)"
                                % "; ".join(what),
                            )
                        )
                        continue
            if not lit_h or not g.open_boxes:
                continue
            why = []
            if old is None or sorted(old.blocks) != sorted(g.blocks):
                why.append("box lines changed")
            rx = owned_rx(g)
            hit = sorted(p for p in changed if rx.match(p))
            if hit:
                why.append(
                    "owned path %s%s"
                    % (hit[0], " (+%d more)" % (len(hit) - 1) if len(hit) > 1 else "")
                )
            if any(any(o.startswith(u + "/") for o in g.owned) for u in diff_unknown):
                why.append("an owned path sits in a submodule whose diff could not be read")
            if not why and old is not None and not _lit_or_unknown(old, b, wb, findings, "base"):
                why.append("dark at the merge base and lit at head")
            opens = tuple(_label(x) for x in g.open_boxes)
            if why:
                rows.append(
                    Row(
                        "refused",
                        g.key,
                        plan,
                        opens,
                        "lit at head and touched (%s); tick the open boxes, move them to a later phase, or keep the group dark"
                        % ", ".join(why),
                    )
                )
            else:
                rows.append(
                    Row(
                        "carried",
                        g.key,
                        plan,
                        opens,
                        "lit at head with open boxes, untouched by this PR",
                    )
                )
    return Verdict(b.sha, h.sha, len(at_h), n_groups, n_lit, findings + rows)


# --------------------------------------------------------------------------- CLI


def pr_is_draft(pr: str) -> bool | None:
    """True/False from `gh pr view`, None when gh cannot answer."""
    try:
        done = subprocess.run(
            ["gh", "pr", "view", str(pr), "--json", "isDraft", "-q", ".isDraft"],
            capture_output=True,
            text=True,
            timeout=60,
            check=False,
        )
    except (OSError, subprocess.SubprocessError):
        return None
    answer = done.stdout.strip().lower()
    return {"true": True, "false": False}.get(answer) if done.returncode == 0 else None


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="plan_groups", description=__doc__.split("\n\n")[0])
    ap.add_argument(
        "--base",
        required=True,
        help="the branch the PR merges into (its merge base with --head is judged)",
    )
    ap.add_argument("--head", required=True, help="the PR head")
    ap.add_argument("--pr", help="the PR number; a draft PR never blocks")
    ap.add_argument("--root", help="judge another checkout (tests)")
    args = ap.parse_args(argv)
    root = pathlib.Path(args.root) if args.root else paths.repo_root()
    try:
        cfg = load_config(root)
        v = verdict(args.base, args.head, root, cfg)
    except CannotRunError as exc:
        print("plan-groups: CANNOT RUN: %s" % exc, file=sys.stderr)
        return 77
    draft = None
    if args.pr:
        draft = pr_is_draft(args.pr)
    blocking = v.of("refused", "shipped-reopened", "finding")
    block = cfg["mode"] == "block" and draft is not True
    shape = v.of("shape")
    gha = os.environ.get("GITHUB_ACTIONS") == "true"
    for row in v.rows:
        print(row.line())
        if gha and row.kind != "carried":
            level = "error" if block or row.kind == "shape" else "warning"
            print("::%s file=%s,title=plan-groups %s::%s" % (level, row.plan, row.kind, row.line()))
    c = v.counts()
    print(
        "plan-groups: %d plans, %d groups (%d lit, %d dark); %d refused, %d carried, %d shipped-reopened, %d findings, "
        "%d shape refused, %d shape warnings; "
        "mode %s%s; base %s head %s"
        % (
            v.plans,
            v.groups,
            v.lit,
            v.groups - v.lit,
            c["refused"],
            c["carried"],
            c["shipped-reopened"],
            c["finding"],
            c["shape"],
            c["shape-warn"],
            cfg["mode"],
            ""
            if not args.pr
            else (
                ", PR #%s %s"
                % (
                    args.pr,
                    {True: "draft", False: "ready", None: "draft state unknown (judged ready)"}[
                        draft
                    ],
                )
            ),
            v.base[:10],
            v.head[:10],
        )
    )
    if blocking and block:
        print(
            "plan-groups: %d blocking row(s) above. A lit group merges only complete; keep a half-built group dark "
            "(its [wire] box open and its wiring absent) or finish it." % len(blocking),
            file=sys.stderr,
        )
        return 1
    if shape:
        print(
            "plan-groups: %d plan(s) first seen on or after %s break the plan shape; this refuses in every mode. "
            "Give each plan `### Phase` headings and each phase one [wire] box or a `Wire: none -- <reason>` line."
            % (len(shape), SHAPE_SINCE),
            file=sys.stderr,
        )
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
