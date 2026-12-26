#!/usr/bin/env python3
"""The open code steps that can be written now in ONE shared worktree, in waves (`/r-sprint`).

    python3 scripts/dev/step_order.py <survey.md> [--verdicts <journal.jsonl>] [--without <file>] [--json <out>]

WHY. The survey calls a step startable when everything before it has LANDED. In a shared worktree the next step sees the previous one at once, so only a step that waits for something no writer can produce (a live run, a decision, a date) is held. On 2026-12-24 the survey named 13 startable code steps and this order 161 of 256.

A step is writable when each step on its `Depends on:` line is ticked or sits in an earlier wave. The lines are read from the plan files; the survey gives the class of each step only. `--verdicts` takes the journal of a read-only round, whose verdict per step outranks the survey's class. `--without` names steps other sessions write, one `<PLAN-file>.md#<step or sig>` or `<PLAN-file>.md` per line; they are left out, and so is what waits for them.

Reads only, except the file `--json` names.
"""

from __future__ import annotations

import argparse
import collections
import importlib
import importlib.util
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[2]
STOP_HOOKS = ROOT / ".claude" / "hooks" / "stop"
PATHS_FILE = ROOT / ".ci" / "rediacc_ci" / "paths.py"

Step = tuple[str, str]
BOX = re.compile(r"- \[([ x])\] \*{0,2}([A-Z][\w.\-]*)")
DEPENDS = re.compile(r"Depends on:\s*(.*?)(?=\s+(?:Owns|Accept|Tests first):|$)")
REF = re.compile(r"(?:(PLAN-[\w-]+\.md)#)?\b([A-Z][A-Za-z]*-?[A-Za-z]*\d+[a-z]?(?:\.\d+)?)\b")
NOTHING = re.compile(r"\W*(?:(?:none|nothing|no step)\W*(?:\([^)]*\)\W*)?)?$", re.IGNORECASE)
WRITABLE = frozenset({"code-to-write", "nearly-done", "waits-step"})


def survey_classes(text: str) -> dict[Step, str]:
    """{(plan, sig): class} from the survey's plan tables."""
    out: dict[Step, str] = {}
    plan = ""
    for line in text.split("\n## Totals", maxsplit=1)[0].splitlines():
        if not line.startswith("|"):
            named = re.search(r"PLAN-[\w-]+\.md", line)
            plan = named[0] if named else plan
            continue
        cells = [c.strip().strip("`") for c in line.strip().strip("|").split("|")]
        if len(cells) >= 4 and re.fullmatch(r"[0-9a-f]{8}", cells[0]):
            out[(plan, cells[0])] = cells[2]
    return out


def read_plan(plan: str, text: str) -> tuple[dict[Step, bool], dict[Step, set[Step]]]:
    """(ticked, needs) by step name for one plan file."""
    ticked: dict[Step, bool] = {}
    needs: dict[Step, set[Step]] = {}
    current: Step | None = None
    for line in text.splitlines():
        box = BOX.match(line)
        if box:
            current = (plan, box[2])
            ticked[current] = box[1] == "x"
        elif current is None or (line.strip() and not line.startswith("  ")):
            current = None
            continue
        found = DEPENDS.search(line)
        if found and not ticked[current]:
            names = {(p or plan, name) for p, name in REF.findall(found[1])}
            # A whole plan, or words that name no step: kept as a need nothing meets.
            names |= {(p, "?") for p in re.findall(r"(PLAN-[\w-]+\.md)(?!#[A-Z])", found[1])}
            if not names and not NOTHING.match(found[1]):
                names = {(plan, "?")}
            needs[current] = needs.get(current, set()) | names
    return ticked, needs


def _paths():
    """`rediacc_ci/paths.py`, loaded by its own path: this script starts without the package on the search path."""
    spec = importlib.util.spec_from_file_location("_step_order_paths", PATHS_FILE)
    if spec is None or spec.loader is None:
        raise ImportError("cannot load %s" % PATHS_FILE)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def signatures(plan: str, text: str) -> dict[Step, str]:
    """{step: sig} of a plan's open steps, from the hook's own box parser."""
    before = list(sys.path)
    _paths().on_sys_path(STOP_HOOKS)
    try:
        planrec = importlib.import_module("wl_planrec")
    finally:
        sys.path[:] = before
    out = {}
    for _no, raw, _body, sig in planrec.open_boxes(text):
        box = BOX.match(raw.strip())
        if box:
            out[(plan, box[2])] = sig
    return out


def waves(
    code: set[Step], ticked: dict[Step, bool], needs: dict[Step, set[Step]]
) -> tuple[list[list[Step]], dict[Step, set[Step]]]:
    """(the waves, {step left out: what it waits for}). A name no plan file holds stops its step: a dependency nobody can read is not a met one."""
    done = {s for s, t in ticked.items() if t}
    left = set(code)
    out: list[list[Step]] = []
    while now := sorted(s for s in left if needs.get(s, set()) <= done):
        out.append(now)
        done |= set(now)
        left -= set(now)
    return out, {s: needs[s] - done for s in left}


def roots(step: Step, held: dict[Step, set[Step]]) -> set[Step]:
    """What a held step waits for in the end: the needs outside `held`, through every held step between."""
    seen, stack, out = {step}, [step], set()
    while stack:
        for need in held[stack.pop()] - seen:
            seen.add(need)
            if need in held:
                stack.append(need)
            else:
                out.add(need)
    return out


def verdicts(journal: str) -> dict[Step, str]:
    """{(plan, sig): verdict} from a workflow journal."""
    out: dict[Step, str] = {}
    for line in journal.splitlines():
        result = json.loads(line).get("result")
        for s in result.get("steps", []) if isinstance(result, dict) else []:
            if "verdict" in s:
                out[(s["plan"].rsplit("/", 1)[-1], s["sig"])] = s["verdict"]
    return out


def writable(kind: str, verdict: str | None) -> bool:
    """Is this step a writer's? A verdict of a read-only round outranks the survey's class; a lead's own step is never a writer's by class."""
    if verdict is not None:
        return verdict in WRITABLE
    return kind.startswith("CODE") and "CODE-LEAD" not in kind


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    p.add_argument("survey", type=pathlib.Path)
    p.add_argument("--verdicts", type=pathlib.Path)
    p.add_argument("--without", type=pathlib.Path)
    p.add_argument("--json", type=pathlib.Path)
    p.add_argument("--plans", type=pathlib.Path, default=ROOT / "agent" / "plans")
    args = p.parse_args(argv)
    classes = survey_classes(args.survey.read_text(encoding="utf-8"))
    judged = verdicts(args.verdicts.read_text(encoding="utf-8")) if args.verdicts else {}
    without = set(args.without.read_text(encoding="utf-8").split()) if args.without else set()
    ticked: dict[Step, bool] = {}
    needs: dict[Step, set[Step]] = {}
    sigs: dict[Step, str] = {}
    for path in sorted(args.plans.glob("PLAN-*.md")):
        text = path.read_text(encoding="utf-8")
        t, n = read_plan(path.name, text)
        ticked |= t
        needs |= n
        sigs |= signatures(path.name, text)
    if not classes or not sigs:
        print(
            "VACUOUS: %d step(s) in the survey's tables, %d open step(s) in %s; an order over nothing is no order"
            % (len(classes), len(sigs), args.plans),
            file=sys.stderr,
        )
        return 2
    code: set[Step] = set()
    for (plan, name), sig in sigs.items():
        kind = classes.get((plan, sig))
        names = {plan, "%s#%s" % (plan, name), "%s#%s" % (plan, sig)}
        if kind is None or names & without:
            continue
        if writable(kind, judged.get((plan, sig))):
            code.add((plan, name))
    found, held = waves(code, ticked, needs)
    print(
        "%d code steps: %d writable in %d waves, %d held"
        % (len(code), sum(map(len, found)), len(found), len(held))
    )
    for no, wave in enumerate(found, 1):
        by_plan: dict[str, list[str]] = {}
        for plan, name in wave:
            by_plan.setdefault(plan[5:-3], []).append(name)
        shown = "; ".join("%s: %s" % (k, " ".join(v)) for k, v in by_plan.items())
        print("wave %d (%d): %s" % (no, len(wave), shown))
    why = collections.Counter("%s#%s" % root for step in held for root in roots(step, held))
    for ref, count in why.most_common(20):
        print("held by %s: %d" % (ref, count))
    if args.json:
        rows = [[{"plan": a, "step": b, "sig": sigs[(a, b)]} for a, b in w] for w in found]
        args.json.write_text(json.dumps(rows, indent=1) + "\n", encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
