"""wl_boxjudge: the landing judge of one plan box (agent/plans/PLAN-box-lease-binding.md D4, box BB4).

WHY. A `Plan-Box:` trailer is a writer's claim, and a lease bound to a box is a binding, never proof. On 2026-12-03 about ten writers were started on boxes whose code had already landed with no tick, and a tick printed from a trailer alone would close a box its diff does not serve. The judge reads the landed diff against the box's clauses once, at landing, and code decides what the verdict may write.

THE INPUT, built by code (`build_input`): the box block with its sub-lines; its clause map when a `define` row exists; the landed commits naming the box, shown as a diff limited to the box's `Owns:` globs (else the plan's) with a name-only list of what they changed outside, plus the diff of the outside files, labelled as outside, when the Owns-limited diff adds no line (every outside file) or a commit's `Owns-Reported:` trailer names them (those files); each Accept command with its real exit code and the last ACCEPT_TAIL characters of its output. The prompt is capped at MAX_PROMPT characters; a diff cut by the cap carries CUT_MARK, and a clause is `met` only on an anchor inside the shown part, so a cut demotes the clauses whose evidence it hid and never a verdict whose clauses all stand.

THE ANSWER, one tool-less schema-constrained call (`SCHEMA`): `verdict` (tick, partial, not-done), `clauses` [{clause, state, anchor}], `remaining`, `note`, and `owed` (what a partial still owes, one of `wl_planrec.INV_OWED`).

THE RULE (`decide`). A `met` clause whose anchor is no line of the supplied diff is demoted to `unverifiable`, the way `wl_review` validates a finding's anchor. A tick needs all three: every Accept command at rc 0, the trailers or progress rows covering every clause (the caller's `covered`, `tick_report`'s `done`), and a validated `tick` with every clause met. Anything short of that is `partial`, with the reason in `remaining`; `not-done` stays `not-done`.

FAILURE. A timeout, an outage or an answer that fails validation is `unjudged`: nothing is cached and nothing may be written from it; the caller keeps the box open and prints the retry line.

THE CACHE. The model's answer is stored per sha256 of the box block, the clause map, the landed shas, the out-of-Owns files whose diff is shown and the Accept commands with their exit codes (not their output, which carries timings), so a rerun of the same landing makes no call; the verdict is recomputed from the stored answer every time, so a change to the rule needs no cache flush.

THE MODEL CALL (`claude_call`) runs on Sonnet (`wl_models.sonnet_model`) through the launch seam `wl_review.claude_reviewer` uses (`wl_proc.run`, the prompt on stdin, `wl_judge.retry_schema_exhaustion`), with a BUDGET_USD cap, a TIMEOUT_S timeout and one retry. Tests pass `call=` and never spend a token.
"""

from __future__ import annotations

import concurrent.futures
import dataclasses
import hashlib
import json
import os
import pathlib
import re
import subprocess
import sys
import tempfile
import time
from typing import Any

# The API the verb (`worklist.py --box-judge`, BB5) and the landing step (`land --all`, BB6) call.
__all__ = [
    "Accept",
    "Judgement",
    "Landed",
    "box_parts",
    "build_input",
    "covered",
    "evidence_pointers",
    "judge",
    "judge_many",
    "landed_of",
    "run_accepts",
    "summary",
]

MAX_PROMPT = 60_000
ACCEPT_TAIL = 2_000
BUDGET_USD = 0.50
TIMEOUT_S = 180
PARALLEL = 4
# One Accept command the verb runs itself (a box's pytest run, a narrow gate) is stopped past this many seconds and judged rc 124.
ACCEPT_TIMEOUT_S = 3600
ACCEPT_TIMED_OUT = 124
CUT_MARK = (
    "\n[diff cut at the %d-character prompt cap; the rest of the landed diff is not shown]\n"
    % MAX_PROMPT
)

VERDICTS = ("tick", "partial", "not-done")
STATES = ("met", "unmet", "unverifiable")
OWED = ("live", "ci", "post-push", "operator", "code")

SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "required": ["verdict", "clauses", "remaining", "note", "owed"],
    "properties": {
        "verdict": {"type": "string", "enum": list(VERDICTS)},
        "clauses": {
            "type": "array",
            "items": {
                "type": "object",
                "additionalProperties": False,
                "required": ["clause", "state", "anchor", "owed"],
                "properties": {
                    "clause": {"type": "string"},
                    "state": {"type": "string", "enum": list(STATES)},
                    "anchor": {"type": "string"},
                    "owed": {"type": "string", "enum": list(OWED)},
                },
            },
        },
        "remaining": {"type": "string"},
        "note": {"type": "string"},
        "owed": {"type": "string", "enum": list(OWED)},
    },
}

INSTRUCTIONS = """You judge whether landed commits serve one plan box. Read the box, its clauses, the Accept results and the landed diff below, and answer with the JSON schema only.

- List every clause of the box: each id of the clause map when one is given, otherwise each requirement of the box text quoted briefly.
- A clause is `met` only when a line of the landed diff below shows it; its `anchor` is `<path>:<line>` with the path as shown after `b/` and the line number on the new side of a `+` or context line. A clause the diff cannot show (a live run, a doc elsewhere, a test result) is `unverifiable`; one the diff contradicts or omits is `unmet`.
- `verdict` is `tick` when every clause is met, `not-done` when the diff does not serve the box at all, otherwise `partial`.
- each clause's own `owed` is what that clause still needs when it is not met (a met clause says `code`); `remaining` names the clauses not met; the top-level `owed` says what they still need (`code` for more code, `live` for a live system, `ci` for a CI run, `post-push` for a pushed head, `operator` for an operator act); `note` is one sentence on the verdict."""

_ANCHOR_RE = re.compile(r"^\s*(.+?):(\d+)(?:-\d+)?\s*$")
_HUNK_RE = re.compile(r"^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@")


@dataclasses.dataclass(frozen=True)
class Landed:
    """One landed commit naming the box. `repo` is the checkout it lives in; `prefix` is that checkout's path inside the console (`private/renet/` for a submodule, "" for the console), so every path the judge shows and every anchor it accepts is console-relative."""

    sha: str
    repo: str
    prefix: str = ""


@dataclasses.dataclass(frozen=True)
class Accept:
    """One Accept command's real result. `output` is clipped to its last ACCEPT_TAIL characters by `build_input`."""

    command: str
    rc: int
    output: str = ""


@dataclasses.dataclass(frozen=True)
class JudgeInput:
    plan: str
    sig: str
    block: str
    clauses: tuple
    commits: tuple
    accept: tuple
    covered: bool
    owns: tuple
    diff: str
    outside: tuple
    anchors: frozenset
    capped: bool
    # Out-of-Owns files whose diff is shown (`outside_diff`): every outside file when the Owns-limited diff adds no line, else the ones a commit's `Owns-Reported:` trailer names.
    shown_outside: tuple = ()
    outside_diff: str = ""


@dataclasses.dataclass
class Judgement:
    """`outcome` is tick, partial, not-done or unjudged. `clauses` are the validated clause rows; `remaining` the reasons the box is not ticked; `why` the reason an unjudged box has no verdict."""

    plan: str
    sig: str
    outcome: str
    shas: tuple
    model_verdict: str = ""
    clauses: list = dataclasses.field(default_factory=list)
    remaining: tuple = ()
    note: str = ""
    owed: str = ""
    # The one live target the box names when `owed` is `live`, else "".
    target: str = ""
    why: str = ""
    cost: dict | None = None
    cached: bool = False
    capped: bool = False
    # (command, rc) of each Accept command the verdict weighed, so the writer can say `accept: none` or the count at rc 0.
    accept: tuple = ()


# ---------------------------------------------------------------- the input


def clip_accept(acc: Accept) -> Accept:
    return dataclasses.replace(acc, output=(acc.output or "")[-ACCEPT_TAIL:])


def _git(repo, *argv) -> str:
    done = subprocess.run(
        ["git", "-C", str(repo), *argv],
        check=False,
        capture_output=True,
        text=True,
        timeout=60,
        env={**os.environ, "GIT_OPTIONAL_LOCKS": "0"},
    )
    if done.returncode:
        raise RuntimeError("git %s: %s" % (" ".join(argv[:2]), (done.stderr or "").strip()[-300:]))
    return done.stdout


def _owns_patterns(globs):
    import wl_planconc as PC

    pats = []
    for glob in globs:
        for one in PC.expand_braces(glob.strip().rstrip("/")):
            pats.append(PC.glob_regex(one))
            if not any(c in one for c in "*?["):
                pats.append(re.compile("^" + re.escape(one) + "/"))
    return pats


def box_globs(block: str, plan_owns) -> tuple:
    """The box's own `Owns:` globs, else the plan's."""
    import wl_boxready as BR

    own = BR.box_owns(block)
    return tuple(own) if own else tuple(plan_owns or ())


def diff_anchors(diff: str) -> frozenset:
    """Every (path, new-side line) a `+` or context line of the unified `diff` shows."""
    out = set()
    path, line = None, 0
    for raw in diff.splitlines():
        if raw.startswith("+++ "):
            target = raw[4:].strip()
            path = target[2:] if target.startswith("b/") else None
            continue
        if raw.startswith(("--- ", "diff --git ")):
            continue
        m = _HUNK_RE.match(raw)
        if m:
            line = int(m.group(1))
            continue
        if path is None or not line:
            continue
        if raw.startswith(("+", " ")):
            out.add((path, line))
            line += 1
    return frozenset(out)


_OWNS_REPORTED_RE = re.compile(r"(?m)^Owns-Reported:[ \t]*(.*)$")


def _show(landed: Landed, names) -> str:
    """The unified diff of `landed` limited to `names` (paths relative to its repo), console-relative through its prefix."""
    return _git(
        landed.repo,
        "show",
        "--no-color",
        "--no-renames",
        "--format=commit %H%n%s%n",
        "--src-prefix=a/" + landed.prefix,
        "--dst-prefix=b/" + landed.prefix,
        landed.sha,
        "--",
        *names,
    )


def _reported_patterns(landed: Landed):
    """The `Owns-Reported:` globs of the commit's message, compiled; [] when it names none or the message cannot be read."""
    try:
        message = _git(landed.repo, "show", "-s", "--format=%B", landed.sha)
    except (RuntimeError, OSError, subprocess.SubprocessError) as exc:
        # The failure is fail-safe (the reported files drop out and their clauses demote), so it is said, not raised.
        sys.stderr.write(
            "wl_boxjudge: cannot read %s's Owns-Reported (%s)\n" % (landed.sha[:8], exc)
        )
        return []
    globs = [
        g for value in _OWNS_REPORTED_RE.findall(message) for g in re.split(r"[,\s]+", value) if g
    ]
    return _owns_patterns(globs) if globs else []


def _commit_parts(landed: Landed, pats):
    """`(inside diff, outside names, outside repo-relative names, reported repo-relative names)` of one landed commit; the reported names are the outside files its `Owns-Reported:` trailer names."""
    names = [
        n
        for n in _git(
            landed.repo, "show", "--format=", "--name-only", "--no-renames", landed.sha
        ).splitlines()
        if n.strip()
    ]
    inside = [n for n in names if any(p.match(landed.prefix + n) for p in pats)]
    outside_rel = [n for n in names if n not in inside]
    outside = [landed.prefix + n for n in outside_rel]
    reported = []
    if outside_rel:
        rpats = _reported_patterns(landed)
        reported = [n for n in outside_rel if any(p.match(landed.prefix + n) for p in rpats)]
    diff = _show(landed, inside) if inside else ""
    return diff, outside, outside_rel, reported


def _has_added_line(diff: str) -> bool:
    return any(line.startswith("+") and not line.startswith("+++ ") for line in diff.splitlines())


def _fit(text: str, room: int):
    """`(text, cut)`: `text` cut at a line end to fit `room` with CUT_MARK appended where it was cut; a `room` too small for the mark leaves "" so the result never exceeds `room`."""
    if len(text) <= room:
        return text, False
    if room < len(CUT_MARK):
        return "", True
    keep = room - len(CUT_MARK)
    cut = text[:keep]
    if "\n" in cut:
        cut = cut[: cut.rindex("\n") + 1]
    return cut + CUT_MARK, True


def build_input(
    *,
    plan,
    sig,
    block,
    plan_owns,
    commits,
    accept,
    covered,
    clauses=None,
    cap=MAX_PROMPT,
) -> JudgeInput:
    """The judge's input for one box: the Owns-limited diff of `commits`, the outside names, the clipped Accept results, and the diff cut to fit `cap` with CUT_MARK where it was cut."""
    owns = box_globs(block, plan_owns)
    pats = _owns_patterns(owns)
    diffs: list[Any] = []
    outside: list[Any] = []
    parts: list[Any] = []
    for landed in commits:
        diff, out, out_rel, reported = _commit_parts(landed, pats)
        if diff:
            diffs.append(diff)
        outside.extend(o for o in out if o not in outside)
        parts.append((landed, out_rel, reported))
    full = "\n".join(diffs)
    # An Owns-limited diff with no added line shows the model nothing to anchor a clause on (FD4, bca672536c, served its box wholly outside the box's Owns and came back 0/3 unverifiable), so every outside file is shown; otherwise only the files a commit's `Owns-Reported:` trailer names.
    every = not _has_added_line(full)
    out_diffs: list[Any] = []
    shown_outside: list[Any] = []
    for landed, out_rel, reported in parts:
        names = out_rel if every else reported
        if not names:
            continue
        out_diffs.append(_show(landed, names))
        shown_outside.extend(
            landed.prefix + n for n in names if landed.prefix + n not in shown_outside
        )
    shell = JudgeInput(
        plan=plan,
        sig=sig,
        block=block,
        clauses=tuple(
            {"id": str(c.get("id")), "text": str(c.get("text") or "")}
            for c in (clauses or ())
            if isinstance(c, dict) and c.get("id")
        ),
        commits=tuple(commits),
        accept=tuple(clip_accept(a) for a in accept),
        covered=bool(covered),
        owns=owns,
        diff="",
        outside=tuple(outside),
        anchors=frozenset(),
        capped=False,
        shown_outside=tuple(shown_outside),
    )
    outside_full = "\n".join(out_diffs)
    room = cap - len(render_prompt(shell))
    full, cut_in = _fit(full, room)
    outside_diff, cut_out = _fit(outside_full, max(0, room - len(full)))
    return dataclasses.replace(
        shell,
        diff=full,
        outside_diff=outside_diff,
        anchors=diff_anchors(full) | diff_anchors(outside_diff),
        capped=cut_in or cut_out,
    )


def render_prompt(inp: JudgeInput) -> str:
    parts = [INSTRUCTIONS, "", "## Box %s#%s" % (inp.plan, inp.sig), "", inp.block, ""]
    if inp.clauses:
        parts += ["## Clause map", ""]
        parts += ["- %s: %s" % (c["id"], c["text"]) for c in inp.clauses]
    else:
        parts += ["## Clause map", "", "none: quote each requirement of the box text as a clause"]
    parts += ["", "## Accept results", ""]
    if inp.accept:
        for a in inp.accept:
            parts += ["- `%s` rc=%d" % (a.command, a.rc), "```", a.output, "```"]
    else:
        parts.append("none: the box names no Accept command")
    parts += ["", "## Changed outside the box's Owns (%s), names only" % ", ".join(inp.owns), ""]
    parts += ["- %s" % p for p in inp.outside] or ["none"]
    parts += ["", "## Landed diff, limited to the box's Owns", "", inp.diff]
    if inp.shown_outside:
        parts += [
            "",
            "## Landed diff OUTSIDE the box's Owns (%s), weigh it as evidence the box was served elsewhere"
            % ", ".join(inp.shown_outside),
            "",
            inp.outside_diff,
        ]
    return "\n".join(parts)


# ---------------------------------------------------------------- the verb's inputs (BB5)


def box_parts(root, rel, sig):
    """`(block, accept commands, plan owns)` of the open box `sig` of plan `rel`, or None when it is no open box. `block` is the box line with its indented sub-lines, raw; the Accept commands are the backticked ones followed by `rc 0` (`wl_tickproven.accept_commands`, the land check step's rule), a `<placeholder>` command left out; `plan owns` is the plan header's `Owns:` globs."""
    import wl_planconc as PC
    import wl_planrec as R
    import wl_tickproven as TP

    try:
        text = (pathlib.Path(root) / rel).read_text(encoding="utf-8", errors="replace")
    except OSError:
        return None
    lines = text.splitlines()
    for i, _line, _body, s in R.open_boxes(text):
        if s != sig:
            continue
        block = [lines[i]]
        for raw in lines[i + 1 :]:
            if not raw.strip() or not raw[:1].isspace() or re.match(r"^\s*[-*+]\s+\[", raw):
                break
            block.append(raw)
        return (
            "\n".join(block),
            tuple(TP.accept_commands(TP.accept_text(text, i))),
            tuple(PC.declared_owns(text) or ()),
        )
    return None


def _named_clauses(message, plan, sig):
    """The clause sets the `Plan-Box:` trailers of `message` give box `plan#sig` ([] when none names it)."""
    import wl_planbox as PB

    base = str(plan).rsplit("/", 1)[-1]
    return [
        b.clauses
        for b in PB.parse_plan_box(message or "").boxes
        if b.sig == sig and b.plan.rsplit("/", 1)[-1] == base
    ]


def landed_of(root, picks, plan, sig):
    """`(landed, clause sets)` for the landed commits of one box. `picks` is `[(repo key, sha)]` (`.` for the console, `private/<sm>` for a submodule). A console commit that moves a gitlink adds the submodule commits it brings in whose `Plan-Box:` trailer names the box, so a box served inside a submodule is judged on its own diff and not on a `Subproject commit` line. The clause sets are what each landed commit's trailer names for the box."""
    root = pathlib.Path(root)
    out, sets, seen = [], [], set()

    def add(repo, sha, prefix, message):
        if (str(repo), sha) in seen:
            return
        seen.add((str(repo), sha))
        out.append(Landed(sha=sha, repo=str(repo), prefix=prefix))
        sets.extend(_named_clauses(message, plan, sig))

    for key, sha in picks:
        repo = root if key in (".", "") else root / key
        prefix = "" if key in (".", "") else key.rstrip("/") + "/"
        try:
            message = _git(repo, "show", "-s", "--format=%B", sha)
        except (RuntimeError, OSError, subprocess.SubprocessError):
            message = ""
        add(repo, sha, prefix, message)
        if prefix:
            continue
        try:
            raw = _git(repo, "diff-tree", "-r", "--no-commit-id", "--raw", sha)
        except (RuntimeError, OSError, subprocess.SubprocessError):
            continue
        for line in raw.splitlines():
            meta, _tab, path = line.partition("\t")
            parts = meta.split()
            if len(parts) < 4 or parts[1] != "160000":
                continue
            # An added gitlink has an all-zero old side: the whole submodule history up to `new` is in range.
            old = "" if not parts[2].strip("0") else parts[2]
            new = parts[3]
            sub = root / path
            rng = [new] + (["^" + old] if old else [])
            try:
                log = _git(sub, "log", "-F", "--grep=Plan-Box:", "--format=%H%x00%B%x1e", *rng)
            except (RuntimeError, OSError, subprocess.SubprocessError):
                continue
            for rec in log.split("\x1e"):
                subsha, _nul, msg = rec.strip("\n").partition("\x00")
                if subsha.strip() and _named_clauses(msg, plan, sig):
                    add(sub, subsha.strip(), path.rstrip("/") + "/", msg)
    return out, sets


def covered(root, rel, sig, clause_sets):
    """Whether the trailers (`clause_sets`) and the progress rows cover every clause of the box: `tick_report`'s `done`. A box with no clause map is covered only by an `all`."""
    import wl_planbox as PB

    rows = PB.read_progress(root)
    have = set()
    for cs in clause_sets:
        if cs == "all":
            return True
        have.update(cs)
    for clause, (state, _ref) in PB.box_state(root, rel, sig, rows).items():
        if state in ("landed", "proved"):
            have.add(clause)
    if "all" in have:
        return True
    ids = [c["id"] for c in PB.clause_map(root, rel, sig, rows) or []]
    return bool(ids) and set(ids) <= have


def accept_env(root):
    """The environment an Accept command runs in: the caller's, with the repo-local pytest toolchain (`.ci/cache/toolchain/uv-tools/pytest/bin`, the venv `.ci/bootstrap.sh` installs) first on PATH when it exists, so `python3 -m pytest` reaches an interpreter that has pytest. The system python3 has none, and on 2026-12-07 every pytest Accept the box judge ran came back rc 1 with `No module named pytest`."""
    env = dict(os.environ)
    tool_bin = os.path.join(str(root), ".ci", "cache", "toolchain", "uv-tools", "pytest", "bin")
    if os.path.isfile(os.path.join(tool_bin, "python3")):
        env["PATH"] = os.pathsep.join(p for p in (tool_bin, env.get("PATH", "")) if p)
    return env


def with_xdist(command):
    """`command` with `--with pytest-xdist` added after each `uv run ... --with pytest`, unless it already names pytest-xdist. The repo's pytest addopts (pyproject.toml) pass `--dist`, which only pytest-xdist knows, so a bare `uv run --with pytest python -m pytest` exited 4 (`unrecognized arguments: --dist`) and its box could never tick (worklist #37aeeea0). Every other command is returned unchanged."""
    if "pytest-xdist" in command or not re.search(r"\buv\s+run\b", command):
        return command
    return re.sub(r"--with[ =]pytest(?![\w.-])", "--with pytest --with pytest-xdist", command)


def run_accepts(root, commands, given=None, timeout_s=ACCEPT_TIMEOUT_S):
    """[Accept] for `commands`: the result in `given` ({command: (rc, output)}, what a landing's check step already ran) when it has one, else the command run here through `bash -c` in `root`, bounded by `timeout_s` (rc ACCEPT_TIMED_OUT past it)."""
    import wl_proc

    given = given or {}
    out = []
    for command in commands:
        key = " ".join(command.split())
        if key in given:
            rc, output = given[key]
            out.append(clip_accept(Accept(command=command, rc=int(rc), output=str(output or ""))))
            continue
        done = wl_proc.run(
            ["bash", "-c", with_xdist(command)],
            timeout=int(timeout_s),
            cwd=str(root),
            env=accept_env(root),
        )
        rc = ACCEPT_TIMED_OUT if done.timed_out else int(done.returncode)
        text = (done.stdout or "") + (done.stderr or "")
        out.append(clip_accept(Accept(command=command, rc=rc, output=text)))
    return out


# ---------------------------------------------------------------- the rule


def anchor_in_diff(anchor, anchors) -> bool:
    """Whether `anchor` (`path:line` or `path:line-line`) starts on a line the supplied diff shows."""
    m = _ANCHOR_RE.match(str(anchor or ""))
    return m is not None and (m.group(1), int(m.group(2))) in anchors


def validate(answer):
    """(answer, "") when `answer` has the schema's shape, else (None, why)."""
    if not isinstance(answer, dict):
        return None, "the answer is not an object"
    if answer.get("verdict") not in VERDICTS:
        return None, "verdict %r is not one of %s" % (answer.get("verdict"), ", ".join(VERDICTS))
    rows = answer.get("clauses")
    if not isinstance(rows, list):
        return None, "clauses is not a list"
    for row in rows:
        if not (
            isinstance(row, dict)
            and isinstance(row.get("clause"), str)
            and str(row.get("clause")).strip()
            and row.get("state") in STATES
            and isinstance(row.get("anchor", ""), str)
            and row.get("owed", "code") in OWED
        ):
            return None, "a clause row is not {clause, state, anchor}: %r" % (row,)
    for key in ("remaining", "note"):
        if not isinstance(answer.get(key, ""), str):
            return None, "%s is not a string" % key
    owed = answer.get("owed", "code")
    if owed not in OWED:
        return None, "owed %r is not one of %s" % (owed, ", ".join(OWED))
    return answer, ""


def _live_target(block: str) -> str:
    """The live target the box text names when it names exactly one, else ""."""
    try:
        import wl_survey

        named = wl_survey.targets_named(block)
    # swallowed-failure-ok: the target is an annotation; a survey import failure leaves the kind alone.
    except Exception:
        return ""
    return named[0] if len(named) == 1 else ""


_LIVE_TAG = re.compile(r"^\s*- \[.\]\s+\S+\s+\[live\]", re.IGNORECASE)
_RUN_WORDS = re.compile(
    r"testrun\.e2e|vm:check|e2e env|(?<![\w-])(?:suite \d+|free workers?|live cluster|ceph (?:cluster|fleet|set))(?![\w-])",
    re.IGNORECASE,
)


def _names_live(text: str) -> bool:
    """True when a clause text names a live target (`wl_survey.targets_named`) or a run (a suite, vm:check, testrun.e2e)."""
    try:
        import wl_survey

        if wl_survey.targets_named(text):
            return True
    # swallowed-failure-ok: the target words are an annotation; the run words still decide.
    except Exception:
        pass
    return bool(_RUN_WORDS.search(text))


def _live_box(block, clause_texts) -> bool:
    """A box tagged `[live]`, or one whose every clause text names a live target or a run, owes a live run, whatever kind the model gave its unmet clauses."""
    lines = (block or "").strip().splitlines()
    if lines and _LIVE_TAG.match(lines[0]):
        return True
    return bool(clause_texts) and all(_names_live(t) for t in clause_texts)


def _owed_kind(rows, *, omitted, code_side, fallback, live_box=False) -> str:
    """What a partial owes. A failed Accept command is code. A live box (`_live_box`) whose model-judged unmet clauses include a code one owes `live` instead, unless a ci, post-push or operator clause is unmet beside it and no live one is (that kind wins, `ci` first), and a clause the model left unjudged makes the whole partial owe code (a run cannot judge it, review cca57a4b.2). Otherwise the kinds of the clauses not met decide: every one live-dependent (live, ci, post-push, operator) names that kind (`live` first), any code clause keeps `code`. With no clause unmet the code-side reasons (an uncovered clause, a cut) stay code, and the model's own kind is the fallback."""
    if any(r.startswith("accept `") for r in code_side):
        return "code"
    judged = [r["owed"] for r in rows if r["state"] != "met"]
    unmet = judged + ["code"] * bool(omitted)
    if judged and live_box and "code" in judged and not omitted:
        # A ci, post-push or operator clause beside the code one keeps its kind unless a live clause is also unmet (review 3231f559.1).
        if "live" not in judged:
            for kind in ("ci", "post-push", "operator"):
                if kind in judged:
                    return kind
        return "live"
    if unmet:
        if "code" in unmet:
            return "code"
        for kind in ("live", "ci", "post-push", "operator"):
            if kind in unmet:
                return kind
    return "code" if code_side else fallback


def _unmet_texts(inp, rows) -> list:
    """The clause map texts of the clauses not met (all clause texts when none is unmet, and [] with no map)."""
    texts = {c["id"]: c["text"] for c in inp.clauses or ()}
    unmet = [r["clause"] for r in rows if r["state"] != "met"]
    return [texts[c] for c in (unmet or list(texts)) if c in texts]


_NO_REMAINING = frozenset(
    (
        "none",
        "n/a",
        "na",
        "nil",
        "nothing",
        "-",
        "--",
        "no remaining",
        "no remaining clauses",
        "nothing remaining",
        "nothing remains",
    )
)


def _remaining_text(text) -> str:
    """The model's `remaining` field, or "" when it only says that nothing remains (#afb9d95d: "none" demoted a full tick to a partial with that word as its reason)."""
    text = (text or "").strip()
    return "" if text.lower().rstrip(". ") in _NO_REMAINING else text


def decide(inp: JudgeInput, answer) -> Judgement:
    """The verdict code allows from a model answer: anchors checked, then the three-condition tick rule."""
    shas = tuple(c.sha for c in inp.commits)
    answer, why = validate(answer)
    if answer is None:
        return Judgement(
            inp.plan, inp.sig, "unjudged", shas, why="invalid answer: " + why, capped=inp.capped
        )
    rows, remaining = [], []
    for given in answer["clauses"]:
        row = {
            "clause": given["clause"].strip(),
            "state": given["state"],
            "anchor": given.get("anchor", "").strip(),
            "owed": given.get("owed") or answer.get("owed", "code"),
        }
        if row["state"] == "met" and not anchor_in_diff(row["anchor"], inp.anchors):
            row["state"] = "unverifiable"
            remaining.append(
                "clause %s: anchor %s is no line of the supplied diff"
                % (row["clause"], row["anchor"] or "(none)")
            )
        elif row["state"] != "met":
            remaining.append("clause %s: %s" % (row["clause"], row["state"]))
        rows.append(row)
    judged = {r["clause"] for r in rows}
    remaining += ["clause %s: not judged" % c["id"] for c in inp.clauses if c["id"] not in judged]
    if not rows:
        remaining.append("no clause was judged")
    code_side = []
    code_side += ["accept `%s` rc %d" % (a.command, a.rc) for a in inp.accept if a.rc != 0]
    if not inp.covered:
        code_side.append("the trailers and progress rows do not cover every clause")
    # A cut diff alone never demotes: each `met` clause was validated against a line the model was shown, so the cut can only hide evidence for a clause that is then not `met`.
    remaining += code_side
    if _remaining_text(answer["remaining"]):
        remaining.append(_remaining_text(answer["remaining"]))
    verdict = answer["verdict"]
    if verdict == "partial" and not remaining:
        # A filler `remaining` ("none") is dropped above, so a model partial that names nothing would otherwise be recorded with no reason.
        remaining.append("the model judged partial and named nothing remaining")
    if verdict == "not-done":
        outcome = "not-done"
    elif verdict == "tick" and not remaining:
        outcome = "tick"
    else:
        outcome = "partial"
    owed, target = "", ""
    if outcome == "partial":
        owed = _owed_kind(
            rows,
            omitted=any(r.endswith("not judged") for r in remaining),
            code_side=code_side,
            fallback=answer.get("owed", "code"),
            live_box=_live_box(inp.block, _unmet_texts(inp, rows)),
        )
        if owed == "live":
            target = _live_target(inp.block)
            if target:
                remaining.append("owed live on %s" % target)
    return Judgement(
        inp.plan,
        inp.sig,
        outcome,
        shas,
        model_verdict=verdict,
        clauses=rows,
        remaining=tuple(remaining),
        note=answer["note"].strip(),
        owed=owed,
        target=target,
        capped=inp.capped,
        accept=tuple((a.command, a.rc) for a in inp.accept),
    )


def evidence_pointers(j: Judgement) -> list:
    """The `--investigate present` pointers of a verdict: each landed commit, then each met clause's anchor."""
    out = ["commit:%s" % s[:12] for s in j.shas]
    out += ["fileline:%s" % r["anchor"] for r in j.clauses if r["state"] == "met"]
    return list(dict.fromkeys(out))


def summary(j: Judgement) -> str:
    """One line naming the verdict, the model's own verdict, the clause count and the reasons."""
    met = sum(1 for r in j.clauses if r["state"] == "met")
    head = "judge %s %s#%s" % (j.outcome, j.plan, j.sig)
    if j.outcome == "unjudged":
        return "%s: %s" % (head, j.why)
    text = "%s (model %s, %d/%d clause(s) met%s)" % (
        head,
        j.model_verdict,
        met,
        len(j.clauses),
        ", cached" if j.cached else "",
    )
    if j.remaining:
        text += ": " + "; ".join(j.remaining)
    return text


# ---------------------------------------------------------------- the cache


def cache_key(inp: JudgeInput) -> str:
    doc = {
        "block": inp.block,
        "clauses": list(inp.clauses),
        "shas": [c.sha for c in inp.commits],
        # The command and its exit code, never its output: a test run prints its own timing, so an output in the key missed the cache on every fresh run of the same landing.
        "accept": [[a.command, a.rc] for a in inp.accept],
        # Which out-of-Owns files the model was shown: the same shas judged on a names-only listing and on the outside diff are two different inputs.
        "shown_outside": list(inp.shown_outside),
    }
    return hashlib.sha256(json.dumps(doc, sort_keys=True).encode("utf-8")).hexdigest()


def default_cache_dir() -> pathlib.Path:
    return (
        pathlib.Path(os.environ.get("TMPDIR") or tempfile.gettempdir())
        / "claude-worklist"
        / "boxjudge"
    )


def _cache_read(path: pathlib.Path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def _cache_write(path: pathlib.Path, answer) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp%d" % os.getpid())
    tmp.write_text(json.dumps(answer, sort_keys=True), encoding="utf-8")
    os.replace(tmp, path)


# ---------------------------------------------------------------- the model call


def claude_call(prompt, *, model, budget_usd, timeout_s, log=None):
    """(structured_output, why, cost) from one tool-less, schema-constrained call, retried once on a sample that produced no structured output. `cost` is {"usd", "calls", "seconds"} or None when the CLI reported none."""
    import wl_judge
    import wl_proc
    import wl_review

    log = log or (lambda *_a: None)
    workdir = (
        pathlib.Path(os.environ.get("TMPDIR") or tempfile.gettempdir())
        / "claude-worklist"
        / ".boxjudge"
    )
    workdir.mkdir(parents=True, exist_ok=True)
    env = dict(os.environ)
    env["STOPHOOK_CHILD"] = "1"
    env["GIT_OPTIONAL_LOCKS"] = "0"
    argv = [
        wl_review.resolve_claude(),
        "-p",
        "--output-format",
        "json",
        "--json-schema",
        json.dumps(SCHEMA),
        "--model",
        str(model),
        "--tools",
        "",
        "--max-budget-usd",
        str(budget_usd),
    ]

    def _call():
        return wl_proc.run(
            argv, input_text=prompt, timeout=int(timeout_s), env=env, cwd=str(workdir)
        )

    spent = {"usd": 0.0, "calls": 0, "seconds": 0.0, "known": False}

    def _cost():
        if not spent["calls"] or not spent["known"]:
            return None
        return {"usd": spent["usd"], "calls": spent["calls"], "seconds": round(spent["seconds"], 1)}

    why = ""
    for attempt in (1, 2):
        started = time.time()
        proc = _call()
        if proc.timed_out:
            spent["calls"] += 1
            spent["seconds"] += time.time() - started
            return None, "model call timed out after %ss" % timeout_s, _cost()
        if proc.returncode not in (0, wl_proc.SPAWN_FAILED_RC):
            proc, retry_why = wl_judge.retry_schema_exhaustion("box judge", proc, _call)
            if proc is None:
                return None, str(retry_why)[:300], _cost()
        took = time.time() - started
        try:
            envelope = json.loads(proc.stdout or "")
        except ValueError:
            envelope = None
        cost = envelope.get("total_cost_usd") if isinstance(envelope, dict) else None
        log("box judge call %d: rc=%s %.1fs cost=%s" % (attempt, proc.returncode, took, cost))
        spent["calls"] += 1
        spent["seconds"] += took
        if isinstance(cost, (int, float)) and not isinstance(cost, bool):
            spent["usd"] += float(cost)
            spent["known"] = True
        if isinstance(envelope, dict) and envelope.get("structured_output") is not None:
            return envelope["structured_output"], "", _cost()
        if isinstance(envelope, dict):
            why = "no structured output (rc=%s, subtype=%s)" % (
                proc.returncode,
                envelope.get("subtype"),
            )
        else:
            why = "model call failed (rc=%s): %s" % (
                proc.returncode,
                ((proc.stderr or proc.stdout or "")[-300:]).strip() or "no output",
            )
        if proc.returncode == wl_proc.SPAWN_FAILED_RC:
            break
    return None, why, _cost()


# ---------------------------------------------------------------- the judge


def judge(
    inp: JudgeInput,
    *,
    call=None,
    cache_dir=None,
    model=None,
    budget_usd=BUDGET_USD,
    timeout_s=TIMEOUT_S,
    log=None,
) -> Judgement:
    """The verdict on one box. A cached answer is reused with no call; an unjudged one is never cached."""
    path = pathlib.Path(cache_dir or default_cache_dir()) / ("%s.json" % cache_key(inp))
    stored = _cache_read(path)
    if stored is not None and validate(stored)[0] is not None:
        got = decide(inp, stored)
        got.cached = True
        return got
    if model is None:
        import wl_models

        model = wl_models.sonnet_model()
    try:
        structured, why, cost = (call or claude_call)(
            render_prompt(inp), model=model, budget_usd=budget_usd, timeout_s=timeout_s, log=log
        )
    # swallowed-failure-ok: a launch that raises is an outage, and an outage is `unjudged` by D4: the box stays open and the Stop duty carries the retry line.
    except Exception as exc:
        structured, why, cost = None, "model call raised %s: %s" % (type(exc).__name__, exc), None
    shas = tuple(c.sha for c in inp.commits)
    if structured is None:
        return Judgement(
            inp.plan,
            inp.sig,
            "unjudged",
            shas,
            why=why or "no answer",
            cost=cost,
            capped=inp.capped,
        )
    got = decide(inp, structured)
    got.cost = cost
    if got.outcome != "unjudged":
        _cache_write(path, structured)
    return got


def judge_many(inputs, *, parallel=PARALLEL, **kwargs) -> list:
    """`judge` over `inputs`, at most `parallel` at once, in input order."""
    inputs = list(inputs)
    if not inputs:
        return []
    with concurrent.futures.ThreadPoolExecutor(
        max_workers=max(1, min(parallel, len(inputs)))
    ) as pool:
        return list(pool.map(lambda inp: judge(inp, **kwargs), inputs))
