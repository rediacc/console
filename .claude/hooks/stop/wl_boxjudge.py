"""wl_boxjudge: the landing judge of one plan box (agent/plans/PLAN-box-lease-binding.md D4, box BB4).

WHY. A `Plan-Box:` trailer is a writer's claim, and a lease bound to a box is a binding, never proof. On 2026-12-03 about ten writers were started on boxes whose code had already landed with no tick, and a tick printed from a trailer alone would close a box its diff does not serve. The judge reads the landed diff against the box's clauses once, at landing, and code decides what the verdict may write.

THE INPUT, built by code (`build_input`): the box block with its sub-lines; its clause map when a `define` row exists; the landed commits naming the box, shown as a diff limited to the box's `Owns:` globs (else the plan's) with a name-only list of what they changed outside; each Accept command with its real exit code and the last ACCEPT_TAIL characters of its output. The prompt is capped at MAX_PROMPT characters; a diff cut by the cap carries CUT_MARK and can never tick.

THE ANSWER, one tool-less schema-constrained call (`SCHEMA`): `verdict` (tick, partial, not-done), `clauses` [{clause, state, anchor}], `remaining`, `note`, and `owed` (what a partial still owes, one of `wl_planrec.INV_OWED`).

THE RULE (`decide`). A `met` clause whose anchor is no line of the supplied diff is demoted to `unverifiable`, the way `wl_review` validates a finding's anchor. A tick needs all three: every Accept command at rc 0, the trailers or progress rows covering every clause (the caller's `covered`, `tick_report`'s `done`), and a validated `tick` with every clause met. Anything short of that is `partial`, with the reason in `remaining`; `not-done` stays `not-done`.

FAILURE. A timeout, an outage or an answer that fails validation is `unjudged`: nothing is cached and nothing may be written from it; the caller keeps the box open and prints the retry line.

THE CACHE. The model's answer is stored per sha256 of the box block, the clause map, the landed shas and the Accept results, so a rerun of the same landing makes no call; the verdict is recomputed from the stored answer every time, so a change to the rule needs no cache flush.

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
import tempfile
import time

# The API the verb (`worklist.py --box-judge`, BB5) and the landing step (`land --all`, BB6) call.
__all__ = [
    "Accept",
    "Judgement",
    "Landed",
    "build_input",
    "evidence_pointers",
    "judge",
    "judge_many",
    "summary",
]

MAX_PROMPT = 60_000
ACCEPT_TAIL = 2_000
BUDGET_USD = 0.50
TIMEOUT_S = 180
PARALLEL = 4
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
                "required": ["clause", "state", "anchor"],
                "properties": {
                    "clause": {"type": "string"},
                    "state": {"type": "string", "enum": list(STATES)},
                    "anchor": {"type": "string"},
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
- `remaining` names the clauses not met; `owed` says what they still need (`code` for more code, `live` for a live system, `ci` for a CI run, `post-push` for a pushed head, `operator` for an operator act); `note` is one sentence on the verdict."""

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
    why: str = ""
    cost: dict | None = None
    cached: bool = False
    capped: bool = False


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


def _commit_parts(landed: Landed, pats):
    names = [
        n
        for n in _git(
            landed.repo, "show", "--format=", "--name-only", "--no-renames", landed.sha
        ).splitlines()
        if n.strip()
    ]
    inside = [n for n in names if any(p.match(landed.prefix + n) for p in pats)]
    outside = [landed.prefix + n for n in names if n not in inside]
    diff = ""
    if inside:
        diff = _git(
            landed.repo,
            "show",
            "--no-color",
            "--no-renames",
            "--format=commit %H%n%s%n",
            "--src-prefix=a/" + landed.prefix,
            "--dst-prefix=b/" + landed.prefix,
            landed.sha,
            "--",
            *inside,
        )
    return diff, outside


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
    diffs, outside = [], []
    for landed in commits:
        diff, out = _commit_parts(landed, pats)
        if diff:
            diffs.append(diff)
        outside.extend(o for o in out if o not in outside)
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
    )
    full = "\n".join(diffs)
    room = cap - len(render_prompt(shell))
    capped = len(full) > room
    if capped:
        keep = max(0, room - len(CUT_MARK))
        cut = full[:keep]
        if "\n" in cut:
            cut = cut[: cut.rindex("\n") + 1]
        full = cut + CUT_MARK
    return dataclasses.replace(shell, diff=full, anchors=diff_anchors(full), capped=capped)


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
    return "\n".join(parts)


# ---------------------------------------------------------------- the rule


def anchor_in_diff(anchor, anchors) -> bool:
    """Whether `anchor` (`path:line` or `path:line-line`) starts on a line the supplied diff shows."""
    m = _ANCHOR_RE.match(str(anchor or ""))
    return bool(m) and (m.group(1), int(m.group(2))) in anchors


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
            and row.get("clause").strip()
            and row.get("state") in STATES
            and isinstance(row.get("anchor", ""), str)
        ):
            return None, "a clause row is not {clause, state, anchor}: %r" % (row,)
    for key in ("remaining", "note"):
        if not isinstance(answer.get(key, ""), str):
            return None, "%s is not a string" % key
    owed = answer.get("owed", "code")
    if owed not in OWED:
        return None, "owed %r is not one of %s" % (owed, ", ".join(OWED))
    return answer, ""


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
    if inp.capped:
        code_side.append("the diff was cut at the %d-character prompt cap" % MAX_PROMPT)
    remaining += code_side
    if answer["remaining"].strip():
        remaining.append(answer["remaining"].strip())
    verdict = answer["verdict"]
    if verdict == "not-done":
        outcome = "not-done"
    elif verdict == "tick" and not remaining:
        outcome = "tick"
    else:
        outcome = "partial"
    owed = ""
    if outcome == "partial":
        owed = "code" if code_side else answer.get("owed", "code")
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
        capped=inp.capped,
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
        "accept": [[a.command, a.rc, a.output] for a in inp.accept],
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
