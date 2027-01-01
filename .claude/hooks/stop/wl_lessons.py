"""wl_lessons: lesson pointers, and the sweep that takes an enforced lesson out of rotation.

agent/plans/PLAN-experience-feedback.md, parts P2 and P7. A lesson lives in one of four stores: a TRAPS.md entry, a HINTS.md entry, a hint proposal (agent/ledgers/hint-proposals.jsonl), or a memory note outside the repo. Once something mechanical enforces it (a guard, a gate, a test, a trapguard rule, a tool fix), repeating it in rotation costs attention and buys nothing.

POINTERS. One grammar, `<kind>:<token>`, for `worklist.py --hint-resolve` and for an `Enforced-By:` line:

  trap    a `Trap-Id:` in docs/agent-reference/TRAPS.md (wl_planrec.resolve)
  guard   .claude/rediacc_hooks/guards/<token>.py exists
  gate    a key in package.json `scripts` (wl_planrec.resolve)
  hook    a trapguard rule: `def rule_<token>(` in .claude/hooks/trapguard/dispatch.py
  test    a repo-relative test file, optionally `<path>::<name>` with `def <name>` in it
  commit  a commit reachable from HEAD or origin/main (wl_planrec.resolve)
  file    `<path>[:line]`, shape `shape:<trap id>`: the TRAPS grammar

`pointer_problem` asks the shared resolver, `trap_registry.pointer_problem` (PLAN-experience-feedback.md D3, wired by C7b), for every kind it has a grammar for (guard, gate, hook, file, shape), so a HINTS entry, a proposal and a memory note judge a pointer exactly as TRAPS and `check:ci-hint-corpus` do. Only `trap:`, `test:` and `commit:` have no TRAPS counterpart and keep their local existence checks. A resolver that cannot be loaded makes the pointer dead, never live.
"""

from __future__ import annotations

import contextlib
import importlib
import pathlib
import re
import sys

import wl_planrec as PR

POINTER_KINDS = ("trap", "guard", "gate", "hook", "test", "commit", "file", "shape")
# The kinds `trap_registry.pointer_problem` judges. The rest of POINTER_KINDS are local.
SHARED_KINDS = ("guard", "gate", "hook", "file", "shape")
CODE_ROOT = pathlib.Path(__file__).resolve().parents[3]
GUARDS_REL = ".claude/rediacc_hooks/guards"
_NAME_RE = re.compile(r"^[A-Za-z0-9_.:-]+$")
# A test path: the final component is test-*, test_*, *-test.*, *_test.* or *.test.*, or a directory is tests/ or test/. Matched over the whole path, so `latest.md` and `contest.json` are not tests. A prose document (.md, .rst, .adoc) is never a test, whatever its name or directory.
_TEST_PATH_RE = re.compile(r"(^|/)test[-_][^/]*$|[-_.]test\.[^/]*$|(^|/)tests?/")
_PROSE_EXT = (".md", ".rst", ".adoc")
TRAPGUARD_SUITE = ".claude/rediacc_hooks/tests/test_hooks_trapguard.py"


def is_test_path(rel):
    """True when `rel` (repo-relative or bare) is a non-prose file (not .md, .rst or .adoc) named like a test (test-*, test_*, *-test.*, *_test.*, *.test.*) or sitting under a tests/ or test/ directory. A prose file is never a test, so tests/README.md is False."""
    text = str(rel)
    return not text.lower().endswith(_PROSE_EXT) and bool(_TEST_PATH_RE.search(text))


def parse_pointer(text):
    """(kind, token) for `<kind>:<token>`, or (None, text) when the kind is not one of POINTER_KINDS."""
    kind, sep, token = (text or "").strip().partition(":")
    kind = kind.strip()
    if not sep or kind not in POINTER_KINDS or not token.strip():
        return None, (text or "").strip()
    return kind, token.strip()


def _read(path):
    try:
        return pathlib.Path(path).read_text(encoding="utf-8", errors="replace")
    except OSError:
        return ""


def _inside(root, rel):
    """The repo path for `rel`, or None when it escapes the root or is absolute."""
    if not rel or rel.startswith("/") or ".." in pathlib.PurePosixPath(rel).parts:
        return None
    return pathlib.Path(root) / rel


def shared_registry(root, memory_dir=None):
    """(trap_registry module, Registry over `root`), loaded from THIS checkout's code. `root` supplies the data (TRAPS, manifest, guards, tests); the shape loader stays the code's own when `root` has none. Raises on a resolver that cannot be loaded."""
    importlib.import_module("wl_proc")  # its import puts this checkout's `.ci` on sys.path
    from rediacc_ci.quality import trap_registry as TR

    seams = TR.resolve_seams(pathlib.Path(root))
    if not seams["TRAP_SHAPES"].is_file():
        seams["TRAP_SHAPES"] = TR.SHAPES_DEFAULT
    return TR, TR.Registry(seams, memory_dir=pathlib.Path(memory_dir) if memory_dir else None)


def pointer_problem(root, pointer, registry=None, memory_dir=None):
    """None when `pointer` names a live enforcer in this tree; else one line saying why not.

    guard, gate, hook, file and shape go to `trap_registry.pointer_problem`; `registry` is a `shared_registry` pair a sweep reuses, so the corpus is read once. `memory_dir` lets a `shape:` pointer resolve against memory notes, as the sweep does.
    """
    kind, token = parse_pointer(pointer)
    if kind is None:
        return "%r is not <kind>:<token> with kind one of %s" % (token, ", ".join(POINTER_KINDS))
    if kind in SHARED_KINDS:
        try:
            tr, reg = registry or shared_registry(root, memory_dir)
            why = tr.pointer_problem(reg, "%s:%s" % (kind, token))
        except Exception as exc:  # an unloadable resolver is a dead pointer, never a crash
            return "%s:%s could not be resolved (%s: %s)" % (
                kind,
                token,
                type(exc).__name__,
                exc,
            )
        return "the pointer %s" % why.rstrip(".") if why else None
    if kind in ("trap", "commit"):
        try:
            ok, detail = PR.resolve(root, kind, token)
        except Exception as exc:  # a resolver failure is a dead pointer, never a crash
            return "%s:%s could not be resolved (%s: %s)" % (
                kind,
                token,
                type(exc).__name__,
                exc,
            )
        return None if ok else "%s:%s does not resolve -- %s" % (kind, token, detail)
    # test: no TRAPS counterpart
    rel, _sep, name = token.partition("::")
    path = _inside(root, rel)
    if path is None or not path.is_file():
        return "test:%s names no file in this tree" % token
    if not is_test_path(rel):
        return (
            "test:%s names %s, which is not named like a test "
            "(a non-prose test-*, test_*, *-test.*, *_test.* or *.test.* file, or one under tests/ or test/)"
            % (token, rel)
        )
    if name and not re.search(r"^\s*def %s\(" % re.escape(name), _read(path), re.MULTILINE):
        return "test:%s has no `def %s(` in %s" % (token, name, rel)
    return None


# -- P7: Enforced-By, the rotation drop and the sweep -------------------------
#
# A lesson entry names what enforces it in an `Enforced-By:` line: TRAPS and HINTS in their trailer, a memory note anywhere outside a fenced block (its frontmatter or its body), a proposal through its `--hint-resolve` row. `JUDGMENT-ONLY` says on purpose that nothing mechanical can, which keeps it in rotation as prose.
#
# AN ENFORCER COUNTS ONLY WHEN IT IS LIVE AND TESTED. A guard nobody tests can be deleted or broken without a red, and then the lesson it replaced is gone from both places; so a live pointer whose enforcer has no test keeps the entry in rotation and sends it to the curator instead.

JUDGMENT_ONLY = "JUDGMENT-ONLY"
ENFORCED_KINDS = POINTER_KINDS
CLASSES = ("retire-now", "encode-as-guard", "encode-as-CI-gate", "fix-the-tool", "keep-as-prose")
# The class an entry gets when its named enforcer is dead or untested: finish that kind of mechanism.
KIND_CLASS = {
    "guard": "encode-as-guard",
    "hook": "encode-as-guard",
    "file": "encode-as-guard",
    "gate": "encode-as-CI-gate",
    "test": "fix-the-tool",
    "commit": "fix-the-tool",
    "trap": "keep-as-prose",
}
# Where a test file named for an enforcer can live.
TEST_GLOBS = (
    ".claude/rediacc_hooks/tests/*.py",
    ".claude/rediacc_hooks/guards/test-*.py",
    ".claude/hooks/**/test-*.py",
    ".ci/rediacc_ci/tests/**/*.py",
)


class Ctx:
    """The per-sweep caches: the shared resolver, the trapguard suite, the test stems and the TRAPS entries."""

    def __init__(self, root, memory_dir=None):
        self.root = root
        self.memory_dir = memory_dir
        self._registry = None
        self._traps = None
        self._stems = None
        self._trapguard = None

    def registry(self):
        """The shared resolver pair, built once per sweep. Raises when it cannot be loaded; `enforcer_state` names that failure and `pointer_problem` turns its own into a dead pointer."""
        if self._registry is None:
            self._registry = shared_registry(self.root, self.memory_dir)
        return self._registry

    def trapguard_text(self):
        """The trapguard suite alone: a `hook:` enforcer is tested only by a case in the file that drives its rules."""
        if self._trapguard is None:
            self._trapguard = _read(pathlib.Path(self.root) / TRAPGUARD_SUITE)
        return self._trapguard

    def test_stems(self):
        """The module stems the test files are named for: `test-<stem>.py` and `test_<stem>.py`. A `file:` enforcer counts as tested only through its own test file, since every hook file is named somewhere in some test."""
        if self._stems is None:
            base = pathlib.Path(self.root)
            names = {p.stem for pattern in TEST_GLOBS for p in base.glob(pattern)}
            self._stems = {n[5:] for n in names if n.startswith(("test-", "test_"))}
        return self._stems

    def trap_enforced(self, trap_id):
        if self._traps is None:
            import wl_store as S

            self._traps = {e["id"]: e.get("enforced", "") for e in S.trap_entries(self.root)}
        return self._traps.get(trap_id, "")


def split_enforced(value):
    """The pointers of one Enforced-By value, in order. Commas and whitespace both separate, as in trap_registry (`.replace(",", " ").split()`)."""
    return str(value or "").replace(",", " ").split()


def _commit_touches_a_test(root, token):
    names = PR._git_out(root, "show", "--name-only", "--format=", token)
    return any(is_test_path(n) for n in names.splitlines())


def _say_registry_failed(ctx, pointer, exc):
    """One stderr line per sweep naming why the shared resolver did not load. Never raises: a closed or missing stderr cannot carry the line, and a ctx that refuses the marker only means the line repeats."""
    if getattr(ctx, "_registry_failure_said", False):
        return
    with contextlib.suppress(AttributeError, TypeError):
        ctx._registry_failure_said = True
    with contextlib.suppress(OSError, ValueError, AttributeError):
        sys.stderr.write(
            "wl_lessons: shared resolver did not load for %s, resolving without the sweep's copy (%s: %s)\n"
            % (pointer, type(exc).__name__, exc)
        )


def enforcer_state(root, pointer, ctx, _trail=frozenset()):
    """(live, tested, why) for one Enforced-By pointer. `_trail` holds the trap ids being resolved, so a trap that names itself (directly or through another) is not followed twice."""
    kind, _sep, token = pointer.partition(":")
    kind, token = kind.strip(), token.strip()
    if kind in POINTER_KINDS and token:
        registry = None
        if kind in SHARED_KINDS:
            # The sweep's cached resolver, when it loads. When it does not, `pointer_problem` loads its own and its answer is the verdict: a dead pointer whose reason names that failure, or a live one after a failure that did not repeat. The failure seen HERE is named on stderr either way, once per sweep, because the second outcome would otherwise leave no trace of it.
            try:
                registry = ctx.registry()
            except Exception as exc:
                _say_registry_failed(ctx, pointer, exc)
        why = pointer_problem(root, pointer, registry=registry, memory_dir=ctx.memory_dir)
    else:
        return False, False, "%r is not one of %s" % (pointer, ", ".join(ENFORCED_KINDS))
    if why:
        return False, False, why
    if kind == "file":
        # Two `file:` shapes name a mechanism of a kind with its own test rule: a guard module, and a gate script a package.json key runs.
        rel = pathlib.PurePosixPath(token.partition(":")[0])
        if str(rel.parent) == GUARDS_REL and not rel.name.startswith("test-"):
            kind, token = "guard", rel.stem
        else:
            gate = next((k for k, v in PR._package_scripts(root).items() if str(rel) in str(v)), "")
            if gate:
                kind, token = "gate", gate
    if kind == "guard":
        stem = token.removesuffix(".py")
        # The guard's own test rule, the one `guard:` is judged by: a sibling test-<stem>.py that names it, or both hook-case directions. A `file:` pointer reaches here without it, so it is asked again; a mention in some other test proves nothing.
        try:
            tested = not ctx.registry()[1].guard_liveness(stem)
        except Exception as exc:
            return (
                True,
                False,
                "guard %s test state unreadable (%s: %s)" % (stem, type(exc).__name__, exc),
            )
        return True, tested, "guard %s %s" % (stem, "has a test" if tested else "has no test")
    if kind == "hook":
        suite = ctx.trapguard_text()
        quoted = re.search(r"[\"']%s[\"']" % re.escape(token), suite)
        named = re.search(r"\brule_%s\b" % re.escape(token.replace("-", "_")), suite)
        tested = bool(quoted or named)
        state = "has a test" if tested else "has no test"
        return True, tested, "trapguard rule %s %s" % (token, state)
    if kind == "file":
        stem = pathlib.PurePosixPath(token.partition(":")[0]).stem
        tested = stem.startswith(("test-", "test_")) or stem in ctx.test_stems()
        state = (
            "has its own test file" if tested else "has no test-%s / test_%s file" % (stem, stem)
        )
        return True, tested, "%s %s" % (stem, state)
    if kind == "gate":
        try:
            import wl_reggate as RG

            tested = bool(RG.gate_reachable(PR._package_scripts(root), token, root))
        except Exception as exc:
            return (
                True,
                False,
                "gate %s reachability unreadable (%s: %s)" % (token, type(exc).__name__, exc),
            )
        state = "runs in npm run ci" if tested else "is not reachable from npm run ci"
        return True, tested, "gate %s %s" % (token, state)
    if kind == "test":
        return True, True, "test %s exists" % token
    if kind == "commit":
        tested = _commit_touches_a_test(root, token)
        state = "touches a test" if tested else "touches no test"
        return True, tested, "commit %s %s" % (token[:12], state)
    if kind == "shape":
        # The shared resolver already required the shape's applying guard or rule to be tested in both directions.
        return True, True, "shape %s is applied by a live, tested instrument" % token
    # trap: the trap itself must name a mechanism, not judgment
    inner = [p for p in split_enforced(ctx.trap_enforced(token)) if p != JUDGMENT_ONLY]
    if not inner:
        return True, False, "trap %s is judgment-only" % token
    trail = _trail | {token}
    for ptr in inner:
        ikind, _s, itoken = ptr.partition(":")
        if ikind.strip() == "trap" and itoken.strip() in trail:
            continue
        live, tested, _why = enforcer_state(root, ptr, ctx, trail)
        if live and tested:
            return True, True, "trap %s is enforced by %s" % (token, ptr)
    return True, False, "trap %s names no live, tested enforcer (%s)" % (token, ", ".join(inner))


def classify(root, enforced, ctx, own_id=""):
    """{"class", "basis", "pointer", "why"} for one entry's Enforced-By value.

    An entry whose pointer is `shape:<its own id>` and whose enforcer is live (its Shape: lines are present, which is what the guard loads) is the rule's own data, so it is kept, never retired: deleting it would delete the enforcement. When those Shape: lines are gone the pointer is dead and the entry falls through to the provisional `curator` verdict like any other dead pointer.

    retire-now is the one mechanical verdict: a live pointer whose enforcer is tested. JUDGMENT-ONLY alone is keep-as-prose by declaration. Everything else is provisional (`basis: curator`): a dead or untested enforcer gets the class of the mechanism to finish (KIND_CLASS), and an entry with no Enforced-By gets keep-as-prose until the lesson-curator judges it.
    """
    pointers = split_enforced(enforced)
    if not pointers:
        return {
            "class": "keep-as-prose",
            "basis": "curator",
            "pointer": "",
            "why": "no Enforced-By",
        }
    if pointers == [JUDGMENT_ONLY]:
        return {"class": "keep-as-prose", "basis": "declared", "pointer": "", "why": JUDGMENT_ONLY}
    first = None
    for pointer in pointers:
        if pointer == JUDGMENT_ONLY:
            continue
        kind, _sep, target = pointer.partition(":")
        live, tested, why = enforcer_state(root, pointer, ctx)
        if live and own_id and kind.strip() == "shape" and target.strip() == own_id:
            return {
                "class": "keep-as-prose",
                "basis": "declared",
                "pointer": pointer,
                "why": "the entry carries its own Shape: lines, so it is the enforcer's data",
            }
        if live and tested:
            return {"class": "retire-now", "basis": "mechanical", "pointer": pointer, "why": why}
        if first is None:
            first = {
                "class": KIND_CLASS.get(pointer.partition(":")[0].strip(), "encode-as-guard"),
                "basis": "curator",
                "pointer": pointer,
                "why": why,
            }
    return first or {
        "class": "keep-as-prose",
        "basis": "curator",
        "pointer": "",
        "why": "no pointer",
    }


def in_rotation(root, entries, ctx=None):
    """The hint entries that stay in rotation: every one whose Enforced-By does not name a live, tested enforcer. An entry that has one leaves the draw before anyone flips its Status (the flip to `retired` is the lead's reviewed edit)."""
    ctx = ctx or Ctx(root)
    return [
        e
        for e in entries
        if not (e.get("enforced") and classify(root, e["enforced"], ctx)["class"] == "retire-now")
    ]


# -- memory notes (outside the repo; read, never written) ---------------------


def default_memory_dir(root):
    """~/.claude/projects/<root with every non-alphanumeric as '-'>/memory, where the harness keeps this project's memory notes."""
    slug = re.sub(r"[^A-Za-z0-9]", "-", str(pathlib.Path(root).resolve()))
    return pathlib.Path.home() / ".claude" / "projects" / slug / "memory"


def memory_notes(memdir):
    """[{id, title, enforced, path}] for every note in `memdir` except the MEMORY.md index. Read-only."""
    out: list = []
    base = pathlib.Path(memdir)
    if not base.is_dir():
        return out
    for path in sorted(base.glob("*.md")):
        if path.name == "MEMORY.md":
            continue
        name, desc, enforced = "", "", ""
        fence = False
        for line in _read(path).splitlines():
            stripped = line.strip()
            if stripped.startswith(("```", "~~~")):
                fence = not fence
                continue
            if fence:
                continue
            if not name and stripped.startswith("name:"):
                name = stripped[5:].strip().strip("\"'")
            elif not desc and stripped.startswith("description:"):
                desc = stripped[12:].strip().strip("\"'")
            elif not enforced and stripped.startswith("Enforced-By:"):
                enforced = stripped[len("Enforced-By:") :].strip()
        out.append(
            {
                "id": path.stem,
                "title": desc or name or path.stem,
                "enforced": enforced,
                "path": str(path),
            }
        )
    return out


def sweep(root, memdir):
    """Every lesson entry of the four stores, classified: [{store, id, title, class, basis, pointer, why}]. Reads only."""
    import wl_hints as H
    import wl_store as S

    ctx = Ctx(root, memdir)
    rows = []

    def add(store, eid, title, enforced):
        rows.append(
            dict(classify(root, enforced, ctx, own_id=eid), store=store, id=eid, title=title)
        )

    for e in S.trap_entries(root):
        add(
            "traps", e.get("id") or "line-%s" % e.get("line"), e.get("title", ""), e.get("enforced")
        )
    entries, _errors = H.load_corpus(H.hints_path(root))
    for e in entries:
        if e.get("status") != "retired":
            add("hints", e.get("id", ""), e.get("heading", ""), e.get("enforced", ""))
    latest = {}
    for res in H._jsonl(H.resolutions_path(root)):
        if res.get("id"):
            latest[str(res["id"])] = str(res.get("pointer") or "")
    for p in H.proposals(root):
        add("proposals", p["id"], p.get("text", ""), latest.get(p["id"], ""))
    for note in memory_notes(memdir):
        add("memory", note["id"], note["title"], note["enforced"])
    return rows


def render_sweep(rows, memdir):
    """The --lessons-sweep table: counts per class, then one line per entry, retire-now first."""
    counts = dict.fromkeys(CLASSES, 0)
    for r in rows:
        counts[r["class"]] += 1
    out = [
        "lessons sweep: %d entries across traps, hints, proposals and memory (%s)"
        % (len(rows), memdir),
        "  " + ", ".join("%s %d" % (c, counts[c]) for c in CLASSES),
        "  retire-now is mechanical (a live, tested enforcer); basis `curator` rows wait on the lesson-curator.",
    ]
    order = {c: i for i, c in enumerate(CLASSES)}
    out.extend(
        "  %-17s %-10s %s:%s  %s  [%s]"
        % (r["class"], r["basis"], r["store"], r["id"], r["pointer"] or "-", r["why"])
        for r in sorted(rows, key=lambda r: (order[r["class"]], r["store"], r["id"]))
    )
    return "\n".join(out)
