"""check:ci-run-animation-coverage -- every proxy-capable leaf has a verified run-animation overlay, and every overlay agrees with the contract, renet's step ids and the English console keys.

WHY. The console draws a running command through a per-command animation spec: a static half generated from the contract (packages/shared/src/cli-contract/data/animations.generated.json) and a hand overlay under packages/shared/src/cli-contract/animations/overlay/<command with dots>.json (agent/plans/PLAN-run-animations.md D2). Nothing else ties an overlay to the code it describes: a renamed renet step leaves an overlay step that never lights, a removed command leaves an orphan overlay, a typo in a key renders the key itself, and a new renet step renders as an unknown row. This gate is D7, with AN6's step-id rules carried over.

THE RULES.
- R0 inputs agree: the generated file holds exactly the contract's proxy-capable leaves (else it is stale and every verdict below would judge the wrong set), the gate's family table equals ANIMATION_FAMILIES in animation-spec.ts, and every D8 command name resolves to at least one leaf.
- R1 covered (RATCHETED): every proxy-capable leaf has an overlay whose status is `verified` or `implemented`. A missing overlay and a `gap` overlay are the same debt, keyed `R1 <command>`, so an overlay arriving as `gap` does not re-key it.
- R2 real command: an overlay names a proxy-capable leaf of the contract, its file is named after that command (spaces to dots), and no two overlays name one command.
- R3 step ids, both directions: every `emits` id is a step id renet's step timers emit (the Go scanner of renet_step_ids.py, imported) or a step the CLI labels (the `activeLabels` table of packages/cli/src/utils/timeline.ts); and every such id is claimed by some overlay's `emits` or `internal`, or by the optional `plain` list in packages/shared/src/cli-contract/animations/plain.json (RATCHETED, keyed `R3 <id>`). A `plain` id must still be emitted and may not also be claimed by an `emits`. A renet timer call whose id this gate cannot read is a finding: an unread id is an unchecked id.
- R4 sourced: an overlay at `verified` or `implemented` cites `source.files` as `path:line`, each line exists, and each `emits` id appears on at least one cited line.
- R5 keys: every i18n key the overlay holds (any `*Key` string, every `beats` entry) is `console.<path>` and resolves to a string in private/account/web/src/i18n/locales/en/console.json.
- R6 contract-owned: no overlay sets `destructive`, at the top or in any step or end state. The contract's severity wins.
Shape findings (unparseable JSON, unknown family or status) are findings too. Only R1 and the claim half of R3 are ratcheted; every other rule fails outright.

THE BASELINE (.ci/config/run-animation-coverage-baseline.json) is the debt of the day the gate landed, and it only shrinks. A ratcheted finding not in it fails as NEW (fix it; do not add it to the baseline). A baseline entry that is no longer a finding fails as STALE until `--write-baseline` drains it. `--write-baseline` refuses any addition (shrink_only.write_verdict), prints what it removed, and under a filter touches only the entries inside the filter, so parallel track writers each drain their own lines. A first seed needs `--write-baseline --seed` and refuses when the file exists.

FILTERS. `--only <regex>` judges the commands the regex matches at the START of the command path (`re.match`, so `repo|backup` is the repo and backup groups). `--family-track <A-F>` judges one track of D8: a command's track is its overlay's family's track; a command with no overlay yet belongs to the track D8 names it under (a group name such as `repo replicate` takes all its leaves), and every other command to track F. The two combine as an intersection. A filter judges R1, R2, R4, R5 and R6 for its commands and the overlays of its commands; the claim half of R3 is a property of the whole set and runs only unfiltered, which the output says. A filter that selects no command is CANNOT RUN, never a pass.

ANTI-VACUITY. Missing renet, contract, generated file, timeline.ts, animation-spec.ts or console.json is CANNOT RUN (exit 77). On the real tree the renet scan must clear renet_step_ids's floors, the contract must hold at least MIN_LEAVES animation leaves and timeline.ts at least MIN_CLI_IDS labelled steps. The overlay directory may be absent (no overlay written yet), and the success line prints how many overlays it read. The controls run before every verdict.

Exit 0 clean, 1 finding, 2 a control did not behave, 77 cannot run.

---- gate ----
step: Check run animation overlays against the contract, renet and the console keys
lane: quality-code
needs: submodules
selftest: true
why: a run animation is drawn from a per-command overlay; an uncovered leaf, an overlay for a removed
     command, a step id renet no longer emits, a new renet step no overlay claims, or a missing console
     key would each draw a wrong or empty frame with nothing failing.
---- end gate ----
"""

from __future__ import annotations

import argparse
import contextlib
import io
import json
import os
import re
import sys
import tempfile
from dataclasses import dataclass
from typing import Any

from rediacc_ci import paths
from rediacc_ci.controls import plant
from rediacc_ci.quality import renet_step_ids as spc
from rediacc_ci.quality import shrink_only

RENET_REL = spc.RENET_REL
CONTRACT_REL = "packages/shared/src/cli-contract/data/contract.json"
GENERATED_REL = "packages/shared/src/cli-contract/data/animations.generated.json"
SPEC_TS_REL = "packages/shared/src/cli-contract/animation-spec.ts"
OVERLAY_DIR_REL = "packages/shared/src/cli-contract/animations/overlay"
PLAIN_REL = "packages/shared/src/cli-contract/animations/plain.json"
TIMELINE_REL = "packages/cli/src/utils/timeline.ts"
CONSOLE_EN_REL = "private/account/web/src/i18n/locales/en/console.json"
BASELINE_REL = ".ci/config/run-animation-coverage-baseline.json"
SELF = "PYTHONPATH=.ci python3 -m rediacc_ci.quality.run_animation_coverage"

EXIT_CANNOT_RUN = 77
# Floors for the REAL tree, measured 2026-12-03: 158 animation leaves, 38 labelled CLI steps. Set well under each, so churn never trips them and a collapse always does.
MIN_LEAVES = 80
MIN_CLI_IDS = 15

DONE_STATUSES = frozenset({"verified", "implemented"})
STATUSES = DONE_STATUSES | {"gap"}

# D8 of agent/plans/PLAN-run-animations.md: the package's Phase 2 track table, kept as is.
TRACK_FAMILIES: dict[str, tuple[str, ...]] = {
    "A": ("cow-clone", "history"),
    "B": ("transfer",),
    "C": ("lifecycle", "traffic"),
    "D": ("backup-vault", "destructive"),
    "E": ("machine-lifecycle",),
    "F": ("health-check", "access", "storage", "inspect"),
}
# The commands D8 names per track, which a track judges until their overlays carry a family. Track F is every leaf no other track claims.
TRACK_COMMANDS: dict[str, tuple[str, ...]] = {
    "A": ("repo fork", "repo replicate", "repo checkout", "repo commit"),
    "B": ("repo push", "repo migrate"),
    "C": (
        "repo create",
        "repo up",
        "repo down",
        "repo freeze",
        "repo promote",
        "repo canary create",
        "repo route switch",
    ),
    "D": ("backup run", "backup restore", "repo delete"),
    "E": ("machine provision", "machine deprovision", "machine setup"),
}
FAMILY_TRACK = {fam: track for track, fams in TRACK_FAMILIES.items() for fam in fams}

RED = "\033[0;31m"
GREEN = "\033[0;32m"
YELLOW = "\033[0;33m"
NC = "\033[0m"

_FAMILIES_TS_RE = re.compile(r"\bANIMATION_FAMILIES\s*=\s*\[(.*?)\]\s*as\s+const", re.DOTALL)
_LABELS_TS_RE = re.compile(r"\bconst\s+activeLabels\b[^=]*=\s*\{(.*?)\n\};", re.DOTALL)
_LABEL_KEY_RE = re.compile(r"^\s*'?([A-Za-z_][\w-]*)'?\s*:", re.MULTILINE)
_SOURCE_LINE_RE = re.compile(r"^([^\s:]+):(\d+)$")


class CannotRunError(Exception):
    """The inputs could not be read; exit 77, never a verdict."""


@dataclass(frozen=True)
class Finding:
    rule: str
    message: str
    # The baseline id of a ratcheted finding (`R1 <command>`, `R3 <id>`); None for a finding that always fails.
    key: str | None = None


@dataclass
class Overlay:
    rel: str
    data: dict[str, Any]

    @property
    def command(self) -> str:
        cmd = self.data.get("command")
        return cmd if isinstance(cmd, str) else ""

    @property
    def family(self) -> str:
        fam = self.data.get("family")
        return fam if isinstance(fam, str) else ""

    @property
    def status(self) -> str:
        st = self.data.get("status")
        return st if isinstance(st, str) else ""

    def steps(self) -> list[dict[str, Any]]:
        steps = self.data.get("steps")
        return [s for s in steps if isinstance(s, dict)] if isinstance(steps, list) else []

    def ids(self, field: str) -> list[str]:
        out: list[str] = []
        for step in self.steps():
            vals = step.get(field)
            if isinstance(vals, list):
                out.extend(v for v in vals if isinstance(v, str))
        return out


def overlay_file_name(command: str) -> str:
    return command.replace(" ", ".") + ".json"


def parse_families(spec_ts: str) -> list[str]:
    """The ANIMATION_FAMILIES tuple of animation-spec.ts."""
    m = _FAMILIES_TS_RE.search(spec_ts)
    return re.findall(r"'([^']+)'", m.group(1)) if m else []


def parse_cli_ids(timeline_ts: str) -> set[str]:
    """The step names the CLI labels: the keys of `activeLabels` in timeline.ts."""
    m = _LABELS_TS_RE.search(timeline_ts)
    return set(_LABEL_KEY_RE.findall(m.group(1))) if m else set()


def i18n_keys(node: Any, field: str = "") -> list[str]:
    """Every i18n key an overlay holds: a string under a field ending in `Key`, and each string of a `beats` list."""
    out: list[str] = []
    if isinstance(node, dict):
        for k, v in node.items():
            if isinstance(v, str) and k.endswith("Key"):
                out.append(v)
            elif k == "beats" and isinstance(v, list):
                out.extend(x for x in v if isinstance(x, str))
            else:
                out.extend(i18n_keys(v, k))
    elif isinstance(node, list):
        for v in node:
            out.extend(i18n_keys(v, field))
    return out


def resolves(console: dict[str, Any], key: str) -> bool:
    """`console.a.b` resolves when console.json holds a string at a.b (nested), or under the flat key `a.b`."""
    if not key.startswith("console."):
        return False
    rest = key[len("console.") :]
    if isinstance(console.get(rest), str):
        return True
    node: Any = console
    for part in rest.split("."):
        if not isinstance(node, dict) or part not in node:
            return False
        node = node[part]
    return isinstance(node, str)


def destructive_sites(data: dict[str, Any]) -> list[str]:
    """Where an overlay sets `destructive`: the top, a step, or an end state."""
    sites = ["(root)"] if "destructive" in data else []
    steps = data.get("steps")
    if isinstance(steps, list):
        sites += [
            "steps[%d]" % i
            for i, s in enumerate(steps)
            if isinstance(s, dict) and "destructive" in s
        ]
    ends = data.get("endStates")
    if isinstance(ends, dict):
        sites += [
            "endStates.%s" % k
            for k, v in ends.items()
            if isinstance(v, dict) and "destructive" in v
        ]
    return sites


def d8_named(command: str) -> str | None:
    """The track D8 names `command` under, matching a leaf exactly or a group by prefix."""
    for track, names in TRACK_COMMANDS.items():
        for name in names:
            if command == name or command.startswith(name + " "):
                return track
    return None


def track_of(command: str, overlay: Overlay | None) -> str:
    if overlay is not None and overlay.family in FAMILY_TRACK:
        return FAMILY_TRACK[overlay.family]
    return d8_named(command) or "F"


def _read_json(root: str, rel: str) -> Any:
    path = os.path.join(root, rel)
    if not os.path.isfile(path):
        raise CannotRunError("%s is missing, so the gate has nothing to judge against" % rel)
    try:
        with open(path, encoding="utf-8") as fh:
            return json.load(fh)
    except (OSError, ValueError) as exc:
        raise CannotRunError("%s does not parse: %s" % (rel, exc)) from exc


def _read_text(root: str, rel: str) -> str:
    path = os.path.join(root, rel)
    if not os.path.isfile(path):
        raise CannotRunError("%s is missing, so the gate has nothing to judge against" % rel)
    with open(path, encoding="utf-8") as fh:
        return fh.read()


def load_inputs(root: str, floors: bool) -> dict[str, Any]:
    """Every input, or CannotRunError. `floors` holds the real-tree minimums."""
    if not os.path.isdir(os.path.join(root, RENET_REL, "pkg")):
        raise CannotRunError(
            "%s is not checked out, so no step id can be read; run `git submodule update --init %s`"
            % (RENET_REL, RENET_REL)
        )
    if not os.path.isfile(os.path.join(root, CONSOLE_EN_REL)):
        raise CannotRunError(
            "%s is missing; run `git submodule update --init private/account`" % CONSOLE_EN_REL
        )
    contract = _read_json(root, CONTRACT_REL)
    generated = _read_json(root, GENERATED_REL)
    console = _read_json(root, CONSOLE_EN_REL)
    families = parse_families(_read_text(root, SPEC_TS_REL))
    cli_ids = parse_cli_ids(_read_text(root, TIMELINE_REL))
    if not isinstance(contract, dict) or not isinstance(contract.get("commands"), list):
        raise CannotRunError('%s: expected {"commands": [...]}; the shape changed' % CONTRACT_REL)
    if not isinstance(generated, dict) or not isinstance(generated.get("commands"), list):
        raise CannotRunError('%s: expected {"commands": [...]}; the shape changed' % GENERATED_REL)
    if not isinstance(console, dict) or not console:
        raise CannotRunError("%s holds no keys" % CONSOLE_EN_REL)
    if not families:
        raise CannotRunError(
            "no `ANIMATION_FAMILIES = [...] as const` in %s; update this gate with its new spelling"
            % SPEC_TS_REL
        )
    leaves = sorted(
        c["command"]
        for c in generated["commands"]
        if isinstance(c, dict) and isinstance(c.get("command"), str)
    )
    contract_paths = {
        c.get("pathKey"): c
        for c in contract["commands"]
        if isinstance(c, dict) and isinstance(c.get("pathKey"), str)
    }
    renet = spc.emitted_ids(os.path.join(root, RENET_REL))
    min_leaves, min_cli = (MIN_LEAVES, MIN_CLI_IDS) if floors else (1, 1)
    min_files, min_calls, min_ids = (
        (spc.MIN_GO_FILES, spc.MIN_CALLS, spc.MIN_IDS) if floors else (1, 1, 1)
    )
    if (
        len(leaves) < min_leaves
        or len(cli_ids) < min_cli
        or renet["files"] < min_files
        or renet["calls"] < min_calls
        or len(renet["ids"]) < min_ids
    ):
        raise CannotRunError(
            "VACUOUS: %d animation leaf(s) (floor %d), %d CLI step label(s) (floor %d), %d Go file(s) / %d timer"
            " call(s) / %d renet id(s) (floors %d/%d/%d); the gate is not seeing the tree, so its green would mean nothing"
            % (
                len(leaves),
                min_leaves,
                len(cli_ids),
                min_cli,
                renet["files"],
                renet["calls"],
                len(renet["ids"]),
                min_files,
                min_calls,
                min_ids,
            )
        )
    overlays, shape = load_overlays(root)
    plain: list[str] = []
    plain_present = os.path.isfile(os.path.join(root, PLAIN_REL))
    if plain_present:
        raw = _read_json(root, PLAIN_REL)
        if not isinstance(raw, dict) or not isinstance(raw.get("plain"), list):
            shape.append(Finding("shape", '%s: expected {"plain": [id, ...]}' % PLAIN_REL))
        else:
            plain = [p for p in raw["plain"] if isinstance(p, str)]
    baseline_path = os.path.join(root, BASELINE_REL)
    baseline: list[str] | None = None
    if os.path.isfile(baseline_path):
        raw_b = _read_json(root, BASELINE_REL)
        if not isinstance(raw_b, dict) or not isinstance(raw_b.get("gaps"), list):
            raise CannotRunError(
                '%s: expected {"gaps": ["R1 <command>" | "R3 <id>", ...]}' % BASELINE_REL
            )
        baseline = [g for g in raw_b["gaps"] if isinstance(g, str)]
    return {
        "root": root,
        "contract": contract_paths,
        "leaves": leaves,
        "console": console,
        "families": families,
        "cli_ids": cli_ids,
        "renet": renet,
        "overlays": overlays,
        "shape": shape,
        "plain": plain,
        "plain_present": plain_present,
        "baseline": baseline,
    }


def load_overlays(root: str) -> tuple[list[Overlay], list[Finding]]:
    out: list[Overlay] = []
    shape: list[Finding] = []
    base = os.path.join(root, OVERLAY_DIR_REL)
    if not os.path.isdir(base):
        return out, shape
    for name in sorted(os.listdir(base)):
        rel = "%s/%s" % (OVERLAY_DIR_REL, name)
        if not name.endswith(".json"):
            continue
        try:
            with open(os.path.join(base, name), encoding="utf-8") as fh:
                data = json.load(fh)
        except (OSError, ValueError) as exc:
            shape.append(Finding("shape", "%s: does not parse (%s); fix the JSON" % (rel, exc)))
            continue
        if not isinstance(data, dict):
            shape.append(Finding("shape", "%s: an overlay is a JSON object" % rel))
            continue
        out.append(Overlay(rel, data))
    return out, shape


def evaluate(
    inp: dict[str, Any], only: str | None = None, track: str | None = None
) -> dict[str, Any]:
    """Findings for the scope the filters select. Raises CannotRunError when the scope is empty."""
    leaves: list[str] = inp["leaves"]
    leaf_set = set(leaves)
    contract: dict[str, Any] = inp["contract"]
    overlays: list[Overlay] = inp["overlays"]
    by_command: dict[str, Overlay] = {}
    findings: list[Finding] = list(inp["shape"])
    full = only is None and track is None
    only_re = re.compile(only) if only is not None else None

    # R2 duplicates and file names first, so by_command is the overlay the rest judges.
    for ov in overlays:
        if not ov.command:
            findings.append(
                Finding("R2", "%s: no `command`; name the contract pathKey it animates" % ov.rel)
            )
            continue
        if ov.command in by_command:
            findings.append(
                Finding(
                    "R2",
                    "%s: names `%s`, which %s already animates; keep one overlay per command"
                    % (ov.rel, ov.command, by_command[ov.command].rel),
                )
            )
            continue
        by_command[ov.command] = ov

    def in_scope(command: str, ov: Overlay | None) -> bool:
        if only_re is not None and not only_re.match(command):
            return False
        return not (track is not None and track_of(command, ov) != track)

    scope = [c for c in leaves if in_scope(c, by_command.get(c))]
    if not scope:
        raise CannotRunError(
            "the filter (--only %r, --family-track %r) selects no animation leaf, so its green would judge nothing"
            % (only, track)
        )

    # R0: the inputs agree with each other. Always judged: a stale input poisons every scope.
    contract_leaves = sorted(
        k
        for k, c in contract.items()
        if c.get("proxyCapable") is True and c.get("hasSubcommands") is False
    )
    if contract_leaves != leaves:
        missing = sorted(set(contract_leaves) - leaf_set)
        extra = sorted(leaf_set - set(contract_leaves))
        findings.append(
            Finding(
                "R0",
                "%s is stale against %s (missing %s, extra %s); regenerate it with `npx tsx scripts/gen/gen-animation-specs.ts`"
                % (GENERATED_REL, CONTRACT_REL, missing[:5] or "none", extra[:5] or "none"),
            )
        )
    if sorted(inp["families"]) != sorted(FAMILY_TRACK):
        findings.append(
            Finding(
                "R0",
                "ANIMATION_FAMILIES in %s (%s) and this gate's track table (%s) disagree; a family without a track is"
                " judged by no track. Update TRACK_FAMILIES here with D8 of agent/plans/PLAN-run-animations.md"
                % (
                    SPEC_TS_REL,
                    ", ".join(sorted(inp["families"])),
                    ", ".join(sorted(FAMILY_TRACK)),
                ),
            )
        )
    findings.extend(
        Finding(
            "R0",
            "D8 names `%s` under track %s, and it is no animation leaf or group of leaves; update"
            " TRACK_COMMANDS here with the plan" % (name, t),
        )
        for t, names in TRACK_COMMANDS.items()
        for name in names
        if not any(c == name or c.startswith(name + " ") for c in leaves)
    )

    renet_ids: dict[str, list[str]] = inp["renet"]["ids"]
    cli_ids: set[str] = inp["cli_ids"]
    known_ids = set(renet_ids) | cli_ids
    findings.extend(Finding("R3", msg) for msg in inp["renet"]["unresolved"])

    status_counts: dict[str, int] = {}
    for ov in by_command.values():
        status_counts[ov.status or "?"] = status_counts.get(ov.status or "?", 0) + 1
        judged = (only_re is None or only_re.match(ov.command)) and (
            track is None or track_of(ov.command, ov) == track
        )
        if not judged:
            continue
        findings.extend(judge_overlay(inp, ov, contract, leaf_set, known_ids))

    # R1, ratcheted.
    for c in scope:
        declared = by_command.get(c)
        if declared is None:
            findings.append(
                Finding(
                    "R1",
                    "`%s` (track %s) has no overlay; write %s/%s from the real step keys (D2, D8)"
                    % (c, track_of(c, None), OVERLAY_DIR_REL, overlay_file_name(c)),
                    "R1 %s" % c,
                )
            )
        elif declared.status not in DONE_STATUSES:
            findings.append(
                Finding(
                    "R1",
                    "%s: `%s` is at status `%s`; verify it against the real code and set `verified`"
                    % (declared.rel, c, declared.status or "?"),
                    "R1 %s" % c,
                )
            )

    # R3 claim direction: whole-set only.
    plain = inp["plain"]
    emitted_claims = {i for ov in by_command.values() for i in ov.ids("emits")}
    claimed = emitted_claims | {i for ov in by_command.values() for i in ov.ids("internal")}
    if full:
        seen: set[str] = set()
        for pid in plain:
            if pid in seen:
                findings.append(
                    Finding(
                        "R3", "%s: `%s` is listed twice; delete the duplicate" % (PLAIN_REL, pid)
                    )
                )
            seen.add(pid)
            if pid not in known_ids:
                findings.append(
                    Finding(
                        "R3",
                        "%s: `%s` is no step id renet or the CLI emits any more; delete it, or rename it to the id now used"
                        % (PLAIN_REL, pid),
                    )
                )
            if pid in emitted_claims:
                findings.append(
                    Finding(
                        "R3",
                        "%s: `%s` is both plain and claimed by an overlay's `emits`; keep exactly one"
                        % (PLAIN_REL, pid),
                    )
                )
        for sid in sorted(known_ids - claimed - set(plain)):
            where = renet_ids.get(sid, ["%s (activeLabels)" % TIMELINE_REL])[0]
            findings.append(
                Finding(
                    "R3",
                    "%s: step `%s` is emitted and no overlay claims it in `emits` or `internal`, nor does %s list it"
                    " as plain; claim it in the overlay of the command that runs it"
                    % (where, sid, PLAIN_REL),
                    "R3 %s" % sid,
                )
            )

    # The baseline, inside the scope.
    ratchet = sorted({f.key for f in findings if f.key})
    baseline = inp["baseline"]
    scope_set = set(scope)

    def baseline_in_scope(entry: str) -> bool:
        if entry.startswith("R1 "):
            cmd = entry[3:]
            if full:
                return True
            if cmd in leaf_set:
                return cmd in scope_set
            return in_scope(cmd, by_command.get(cmd))
        return full

    hard = [f for f in findings if not f.key]
    new: list[Finding] = []
    stale: list[str] = []
    if baseline is not None:
        bset = set(baseline)
        new = [f for f in findings if f.key and f.key not in bset]
        for entry in sorted(bset):
            if not entry.startswith(("R1 ", "R3 ")):
                hard.append(
                    Finding(
                        "baseline",
                        "%s: `%s` is not `R1 <command>` or `R3 <id>`" % (BASELINE_REL, entry),
                    )
                )
            elif baseline_in_scope(entry) and entry not in set(ratchet):
                stale.append(entry)
        if len(bset) != len(baseline):
            hard.append(
                Finding(
                    "baseline", "%s: an entry is listed twice; delete the duplicate" % BASELINE_REL
                )
            )
    else:
        new = [f for f in findings if f.key]
    return {
        "scope": scope,
        "full": full,
        "findings": findings,
        "hard": hard,
        "new": new,
        "stale": stale,
        "ratchet": ratchet,
        "by_command": by_command,
        "status_counts": status_counts,
        "known_ids": known_ids,
        "claimed": claimed,
    }


def judge_overlay(
    inp: dict[str, Any],
    ov: Overlay,
    contract: dict[str, Any],
    leaf_set: set[str],
    known_ids: set[str],
) -> list[Finding]:
    """R2-R6 and the shape rules for one overlay."""
    out: list[Finding] = []
    c = ov.command
    if c not in leaf_set:
        if c in contract:
            out.append(
                Finding(
                    "R2",
                    "%s: `%s` is in the contract but is not a proxy-capable leaf, so it has no run to animate; delete"
                    " the overlay" % (ov.rel, c),
                )
            )
        else:
            out.append(
                Finding(
                    "R2",
                    "%s: `%s` is no command of %s (removed or renamed); delete the overlay or rename it to the"
                    " command it animates now" % (ov.rel, c, CONTRACT_REL),
                )
            )
    if os.path.basename(ov.rel) != overlay_file_name(c):
        out.append(
            Finding("R2", "%s: an overlay for `%s` is named %s" % (ov.rel, c, overlay_file_name(c)))
        )
    if ov.family not in FAMILY_TRACK:
        out.append(
            Finding(
                "shape",
                "%s: family `%s` is not one of the 12 (%s)"
                % (ov.rel, ov.family, ", ".join(sorted(FAMILY_TRACK))),
            )
        )
    if ov.status not in STATUSES:
        out.append(
            Finding(
                "shape",
                "%s: status `%s` is not one of %s"
                % (ov.rel, ov.status, ", ".join(sorted(STATUSES))),
            )
        )
    out.extend(
        Finding(
            "R6",
            "%s: sets `destructive` at %s; the contract's severity owns it (D2), so delete the field"
            % (ov.rel, site),
        )
        for site in destructive_sites(ov.data)
    )
    emits = ov.ids("emits")
    out.extend(
        Finding(
            "R3",
            "%s: `emits` names `%s`, which no renet step timer emits and the CLI does not label; use the real"
            " step key (private/renet/pkg/jobs/steps.go, %s)" % (ov.rel, sid, TIMELINE_REL),
        )
        for sid in emits
        if sid not in known_ids
    )
    if ov.status in DONE_STATUSES:
        out.extend(judge_sources(inp["root"], ov, emits))
    out.extend(
        Finding(
            "R5",
            "%s: key `%s` is not a string in %s; add the English text there (keys are `console.<path>`)"
            % (ov.rel, key, CONSOLE_EN_REL),
        )
        for key in i18n_keys(ov.data)
        if not resolves(inp["console"], key)
    )
    return out


def judge_sources(root: str, ov: Overlay, emits: list[str]) -> list[Finding]:
    out: list[Finding] = []
    source = ov.data.get("source")
    files = source.get("files") if isinstance(source, dict) else None
    if not isinstance(files, list) or not files:
        return [
            Finding(
                "R4",
                "%s: status `%s` cites no `source.files`; list the `path:line` of each emitter it was verified against"
                % (ov.rel, ov.status),
            )
        ]
    lines: list[str] = []
    for entry in files:
        m = _SOURCE_LINE_RE.match(entry) if isinstance(entry, str) else None
        if m is None:
            out.append(Finding("R4", "%s: source `%s` is not `path:line`" % (ov.rel, entry)))
            continue
        path = os.path.join(root, m.group(1))
        if not os.path.isfile(path):
            out.append(
                Finding("R4", "%s: source `%s` names a file that does not exist" % (ov.rel, entry))
            )
            continue
        with open(path, encoding="utf-8", errors="replace") as fh:
            text = fh.read().split("\n")
        n = int(m.group(2))
        if n < 1 or n > len(text):
            out.append(
                Finding(
                    "R4",
                    "%s: source `%s` is past the end of the file (%d lines)"
                    % (ov.rel, entry, len(text)),
                )
            )
            continue
        lines.append(text[n - 1])
    out.extend(
        Finding(
            "R4",
            "%s: `emits` names `%s`, and none of its cited `source.files` lines contains it; cite the line"
            " that emits it" % (ov.rel, sid),
        )
        for sid in emits
        if not any(
            re.search(r"(?<![A-Za-z0-9_])%s(?![A-Za-z0-9_])" % re.escape(sid), line)
            for line in lines
        )
    )
    return out


# ---- the baseline write ---------------------------------------------------------


def write_baseline(
    root: str, result: dict[str, Any], baseline: list[str] | None, seed: bool
) -> int:
    in_scope_old = set(baseline or []) - set(result["stale"])
    # Inside the scope the new set is what the tree has; outside it the old entries stay as they are.
    candidate = sorted(in_scope_old | set(result["ratchet"]))
    added = shrink_only.baseline_additions(sorted(baseline or []), candidate)
    verdict = shrink_only.write_verdict(
        baseline_exists=baseline is not None, first_seed=seed, additions=added
    )
    if verdict == "missing-baseline":
        print(
            "%s✗%s %s is missing; a first seed is `%s --write-baseline --seed`, and deleting the baseline is not a way"
            " to switch the gate off" % (RED, NC, BASELINE_REL, SELF),
            file=sys.stderr,
        )
        return 1
    if verdict == "would-grow":
        print(
            "%s✗%s refusing: %d entry(ies) would GROW the baseline. Fix each one; do not add it to the baseline:"
            % (RED, NC, len(added)),
            file=sys.stderr,
        )
        for a in added:
            print("  + %s" % a, file=sys.stderr)
        return 1
    removed = sorted(set(baseline or []) - set(candidate))
    body = {
        "$comment": "Shrink-only debt of check:ci-run-animation-coverage (agent/plans/PLAN-run-animations.md D7): "
        "`R1 <command>` has no verified overlay, `R3 <id>` is an emitted step id nothing claims. Drained with "
        "`%s --write-baseline`, which refuses any addition; never hand-add an entry." % SELF,
        "gaps": candidate,
    }
    path = os.path.join(root, BASELINE_REL)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "w", encoding="utf-8") as fh:
        fh.write(json.dumps(body, indent=2) + "\n")
    print(
        "%s✓%s %s: %d entry(ies), %d removed, %d added%s"
        % (
            GREEN,
            NC,
            BASELINE_REL,
            len(candidate),
            len(removed),
            len(added),
            " (first seed)" if baseline is None else "",
        )
    )
    for r in removed:
        print("  - %s" % r)
    return 0


# ---- selftest ------------------------------------------------------------------

FIX_GO = {
    "pkg/output/steps.go": spc.FIX_OUTPUT,
    "cmd/renet/fork.go": (
        "package main\n"
        'import "x/pkg/output"\n'
        "func run() {\n"
        "\ttimer := output.NewStepTimer()\n"
        '\ttimer.Start("cow_clone")\n'
        '\ttimer.Start("compose_up")\n'
        '\tlegacy := "cow_clone_legacy"\n'
        "}\n"
    ),
}
FIX_TIMELINE = (
    "const activeLabels: Record<string, string> = {\n"
    "  config: 'Loading config',\n"
    "  ssh_connect: 'Connecting',\n"
    "  cow_clone: 'Cloning (CoW)',\n"
    "};\n"
)
FIX_SPEC_TS = "export const ANIMATION_FAMILIES = [\n%s] as const;\n" % "".join(
    "  '%s',\n" % f for f in sorted(FAMILY_TRACK)
)
FIX_CONSOLE = {"animations": {"fork": {"title": "Fork", "done": "Fork created"}}}


def _leaf(path: str, proxy: bool = True, sub: bool = False) -> dict[str, Any]:
    return {"pathKey": path, "proxyCapable": proxy, "hasSubcommands": sub}


# Every command D8 names, so R0's name check holds on the fixture; `repo replicate` is a group whose one leaf is track A's.
FIX_CONTRACT = {
    "commands": [
        _leaf(name, sub=(name == "repo replicate"))
        for names in TRACK_COMMANDS.values()
        for name in names
    ]
    + [_leaf("repo replicate status"), _leaf("repo list", proxy=False), _leaf("machine status")]
}
FIX_LEAVES = sorted(
    c["pathKey"] for c in FIX_CONTRACT["commands"] if c["proxyCapable"] and not c["hasSubcommands"]
)


def _overlay(command: str = "repo fork", **changes: Any) -> dict[str, Any]:
    ov: dict[str, Any] = {
        "command": command,
        "family": "cow-clone",
        "status": "verified",
        "steps": [
            {
                "id": "clone",
                "titleKey": "console.animations.fork.title",
                "emits": ["cow_clone", "compose_up"],
                "internal": ["config", "ssh_connect"],
            }
        ],
        "endStates": {"succeeded": {"summaryKey": "console.animations.fork.done"}},
        "source": {
            "files": ["private/renet/cmd/renet/fork.go:5", "private/renet/cmd/renet/fork.go:6"]
        },
    }
    ov.update(changes)
    return ov


def _fixture(
    tmp: str,
    overlays: dict[str, Any] | None = None,
    baseline: list[str] | None = None,
    go: dict[str, str] | None = None,
    plain: list[str] | None = None,
    contract: dict[str, Any] | None = None,
) -> str:
    root = os.path.join(tmp, "root%d" % len(os.listdir(tmp)))
    contract = contract or FIX_CONTRACT
    generated = {
        "$comment": "fixture",
        "commands": [
            {"command": c["pathKey"]}
            for c in contract["commands"]
            if c["proxyCapable"] and not c["hasSubcommands"]
        ],
    }
    files: dict[str, str] = {
        CONTRACT_REL: json.dumps(contract),
        GENERATED_REL: json.dumps(generated),
        SPEC_TS_REL: FIX_SPEC_TS,
        TIMELINE_REL: FIX_TIMELINE,
        CONSOLE_EN_REL: json.dumps(FIX_CONSOLE),
    }
    for rel, body in (go if go is not None else FIX_GO).items():
        files["%s/%s" % (RENET_REL, rel)] = body
    for name, body in (overlays if overlays is not None else {}).items():
        files["%s/%s" % (OVERLAY_DIR_REL, name)] = (
            body if isinstance(body, str) else json.dumps(body)
        )
    if baseline is not None:
        files[BASELINE_REL] = json.dumps({"$comment": "fixture", "gaps": baseline})
    if plain is not None:
        files[PLAIN_REL] = json.dumps({"plain": plain})
    for rel, body in files.items():
        path = os.path.join(root, rel)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "w", encoding="utf-8") as fh:
            fh.write(body)
    os.makedirs(os.path.join(root, RENET_REL, "pkg"), exist_ok=True)
    return root


# The healthy fixture: repo fork verified and claiming every emitted id; repo push and repo replicate status are baselined gaps.
HEALTHY_OVERLAYS = {"repo.fork.json": _overlay()}
HEALTHY_BASELINE = ["R1 %s" % c for c in FIX_LEAVES if c != "repo fork"]
NO_PUSH_BASELINE = [b for b in HEALTHY_BASELINE if b != "R1 repo push"]


def _verdict(result: dict[str, Any]) -> list[str]:
    return [f.message for f in result["hard"] + result["new"]] + [
        "STALE " + s for s in result["stale"]
    ]


def controls_fired() -> list[str]:
    """Each plant against a scratch tree; returns the plants that did NOT behave."""
    missed: list[str] = []

    def case(
        label: str,
        expect: str | None,
        overlays: dict[str, Any] | None = None,
        baseline: list[str] | None = None,
        only: str | None = None,
        track: str | None = None,
        **kw: Any,
    ) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            root = _fixture(
                tmp,
                HEALTHY_OVERLAYS if overlays is None else overlays,
                HEALTHY_BASELINE if baseline is None else baseline,
                **kw,
            )
            try:
                result = evaluate(load_inputs(root, floors=False), only, track)
            except CannotRunError as exc:
                if expect != "cannot-run":
                    missed.append("%s: CANNOT RUN where a verdict was expected (%s)" % (label, exc))
                return
            got = _verdict(result)
            if expect == "cannot-run":
                missed.append("%s: produced a verdict where CANNOT RUN was expected" % label)
            elif expect is None and got:
                missed.append("%s: fired on a tree that must pass: %s" % (label, got))
            elif expect is not None and not any(expect in g for g in got):
                missed.append("%s: did not report %r (got %s)" % (label, expect, got or "nothing"))

    # CONTROL 0: the healthy fixture passes, or every red below is the fixture's doing.
    case("CONTROL 0 healthy tree", None)
    if missed:
        return missed

    go = dict(FIX_GO)
    go["cmd/renet/fork.go"] = plant(
        FIX_GO["cmd/renet/fork.go"],
        '\ttimer.Start("compose_up")\n',
        '\ttimer.Start("compose_up")\n\ttimer.Start("zz_new_step")\n',
    )
    case(
        "R3 an unclaimed renet id is NEW",
        "step `zz_new_step` is emitted and no overlay claims it",
        go=go,
    )
    case(
        "R3 an unclaimed renet id is forgiven only while baselined",
        None,
        go=go,
        baseline=[*HEALTHY_BASELINE, "R3 zz_new_step"],
    )
    case(
        "R2 an overlay for a removed command",
        "`repo teleport` is no command",
        overlays={
            **HEALTHY_OVERLAYS,
            "repo.teleport.json": _overlay("repo teleport", status="gap"),
        },
    )
    case(
        "R2 an overlay for a group, not a leaf",
        "is not a proxy-capable leaf",
        overlays={
            **HEALTHY_OVERLAYS,
            "repo.replicate.json": _overlay("repo replicate", status="gap"),
        },
    )
    case(
        "R2 a file named for another command",
        "is named repo.fork.json",
        overlays={"repo.fork2.json": _overlay()},
    )
    bad_key = _overlay()
    bad_key["steps"][0]["titleKey"] = "console.animations.fork.zzMissing"
    case(
        "R5 a missing i18n key",
        "key `console.animations.fork.zzMissing` is not a string",
        overlays={"repo.fork.json": bad_key},
    )
    bad_beat = _overlay()
    bad_beat["steps"][0]["beats"] = [
        "console.animations.fork.title",
        "console.animations.fork.zzBeat",
    ]
    case(
        "R5 a beats entry naming a missing key",
        "key `console.animations.fork.zzBeat` is not a string",
        overlays={"repo.fork.json": bad_beat},
    )
    good_beat = _overlay()
    good_beat["steps"][0]["beats"] = [
        "console.animations.fork.title",
        "console.animations.fork.done",
    ]
    case("R5 beats naming resolving keys stay silent", None, overlays={"repo.fork.json": good_beat})
    end_destr = _overlay()
    end_destr["endStates"]["succeeded"]["destructive"] = True
    case(
        "R6 an end state setting destructive",
        "sets `destructive` at endStates.succeeded",
        overlays={"repo.fork.json": end_destr},
    )
    case(
        "R6 an overlay setting destructive",
        "sets `destructive` at (root)",
        overlays={"repo.fork.json": _overlay(destructive=True)},
    )
    step_destr = _overlay()
    step_destr["steps"][0]["destructive"] = True
    case(
        "R6 a step setting destructive",
        "sets `destructive` at steps[0]",
        overlays={"repo.fork.json": step_destr},
    )
    case(
        "STALE a baseline entry that is no longer a gap",
        "STALE R1 repo fork",
        baseline=[*HEALTHY_BASELINE, "R1 repo fork"],
    )
    case(
        "STALE a baseline entry for an id nothing emits",
        "STALE R3 zz_gone",
        baseline=[*HEALTHY_BASELINE, "R3 zz_gone"],
    )
    case(
        "R1 a gap not in the baseline is NEW",
        "`repo push` (track B) has no overlay",
        baseline=NO_PUSH_BASELINE,
    )
    case(
        "R1 a gap overlay keeps the R1 key, forgiven by the baseline",
        None,
        overlays={
            **HEALTHY_OVERLAYS,
            "repo.push.json": _overlay(
                "repo push", family="transfer", status="gap", source={"files": []}
            ),
        },
    )
    guess = _overlay()
    guess["steps"][0]["emits"] = ["cow_clone", "compose_up", "flush"]
    case(
        "R3 an emits id renet never emits (the package's `flush`)",
        "`emits` names `flush`",
        overlays={"repo.fork.json": guess},
    )
    case(
        "R4 verified without source lines",
        "cites no `source.files`",
        overlays={"repo.fork.json": _overlay(source={"files": []})},
    )
    case(
        "R4 a cited line that does not contain the id",
        "none of its cited `source.files` lines contains it",
        overlays={
            "repo.fork.json": _overlay(source={"files": ["private/renet/cmd/renet/fork.go:5"]})
        },
    )
    longer = _overlay(source={"files": ["private/renet/cmd/renet/fork.go:7"]})
    longer["steps"][0]["emits"] = ["cow_clone"]
    case(
        "R4 a cited line that only contains a longer id (`cow_clone_legacy`)",
        "`emits` names `cow_clone`, and none of its cited `source.files` lines contains it",
        overlays={"repo.fork.json": longer},
    )
    case(
        "shape an unknown status",
        "status `predicted` is not one of",
        overlays={"repo.fork.json": _overlay(status="predicted")},
    )
    case(
        "shape unparseable overlay",
        "does not parse",
        overlays={**HEALTHY_OVERLAYS, "repo.push.json": "{nope"},
    )
    case("R3 a stale plain id", "`zz_plain` is no step id", plain=["zz_plain"])
    case("R3 an id both plain and claimed", "both plain and claimed", plain=["cow_clone"])
    unclaimed = _overlay()
    unclaimed["steps"][0]["internal"] = ["config"]
    case(
        "NEGATIVE: a plain id claims an emitted id",
        None,
        overlays={"repo.fork.json": unclaimed},
        plain=["ssh_connect"],
    )
    contract = {"commands": FIX_CONTRACT["commands"] + [_leaf("repo teleport")]}
    with tempfile.TemporaryDirectory() as tmp:
        root = _fixture(tmp, HEALTHY_OVERLAYS, HEALTHY_BASELINE, contract=contract)
        gen = os.path.join(root, GENERATED_REL)
        with open(gen, "w", encoding="utf-8") as fh:
            fh.write(
                json.dumps(
                    {
                        "$comment": "x",
                        "commands": [
                            {"command": "repo fork"},
                            {"command": "repo push"},
                            {"command": "repo replicate status"},
                        ],
                    }
                )
            )
        got = _verdict(evaluate(load_inputs(root, floors=False)))
        if not any("is stale against" in g for g in got):
            missed.append(
                "R0 a generated file stale against the contract: did not report (got %s)" % got
            )

    # Filters: a track judges its own commands; the claim half of R3 waits for the full run.
    case("FILTER track A is green over its own commands", None, track="A")
    case("FILTER track B sees the baselined push gap only", None, track="B")
    case(
        "FILTER track B: a stale push entry fails inside the track",
        "STALE R1 repo push",
        overlays={
            **HEALTHY_OVERLAYS,
            "repo.push.json": _overlay(
                "repo push",
                family="transfer",
                steps=[],
                source={"files": ["private/renet/cmd/renet/fork.go:5"]},
            ),
        },
        track="B",
    )
    case(
        "FILTER track B ignores track A's stale entry",
        None,
        baseline=[*HEALTHY_BASELINE, "R1 repo fork"],
        track="B",
    )
    case(
        "FILTER track A: repo replicate's leaves are track A's",
        "STALE R1 repo replicate status",
        overlays={
            **HEALTHY_OVERLAYS,
            "repo.replicate.status.json": _overlay(
                "repo replicate status",
                steps=[],
                source={"files": ["private/renet/cmd/renet/fork.go:5"]},
            ),
        },
        track="A",
    )
    case("FILTER track A skips the claim half", None, go=go, track="A")
    case("FILTER --only matching nothing", "cannot-run", only="nosuch")
    case(
        "FILTER track F holds the leaves D8 does not name",
        "`machine status` (track F) has no overlay",
        baseline=[b for b in HEALTHY_BASELINE if b != "R1 machine status"],
        track="F",
    )
    case("FILTER --only repo push", None, only="repo push")
    case(
        "FILTER --only: an orphan overlay inside the regex is judged",
        "`repo teleport` is no command",
        overlays={
            **HEALTHY_OVERLAYS,
            "repo.teleport.json": _overlay("repo teleport", status="gap"),
        },
        only="repo",
    )
    case(
        "anti-vacuity: no renet timer call",
        "cannot-run",
        go={"cmd/renet/main.go": "package main\n"},
    )
    with tempfile.TemporaryDirectory() as tmp:
        try:
            load_inputs(tmp, floors=False)
            missed.append("anti-vacuity: an empty root produced inputs")
        except CannotRunError:
            pass

    # The write path: a drain removes, a growth is refused, a missing file needs --seed. Its own report lines are swallowed; only the verdict counts.
    with (
        tempfile.TemporaryDirectory() as tmp,
        contextlib.redirect_stdout(io.StringIO()),
        contextlib.redirect_stderr(io.StringIO()),
    ):
        root = _fixture(tmp, HEALTHY_OVERLAYS, [*HEALTHY_BASELINE, "R1 repo fork"])
        inp = load_inputs(root, floors=False)
        if write_baseline(root, evaluate(inp), inp["baseline"], seed=False) != 0:
            missed.append("WRITE a drain was refused")
        else:
            with open(os.path.join(root, BASELINE_REL), encoding="utf-8") as fh:
                if json.load(fh)["gaps"] != sorted(HEALTHY_BASELINE):
                    missed.append("WRITE a drain did not remove exactly the stale entry")
        root = _fixture(tmp, HEALTHY_OVERLAYS, NO_PUSH_BASELINE)
        inp = load_inputs(root, floors=False)
        if write_baseline(root, evaluate(inp), inp["baseline"], seed=False) != 1:
            missed.append("WRITE a growth (repo push) was not refused")
        root = _fixture(tmp, HEALTHY_OVERLAYS, None)
        inp = load_inputs(root, floors=False)
        if write_baseline(root, evaluate(inp), inp["baseline"], seed=False) != 1:
            missed.append("WRITE a missing baseline without --seed was not refused")
    return missed


def selftest() -> int:
    missed = controls_fired()
    if missed:
        print(
            "%s✗%s run-animation-coverage selftest: controls did not behave:" % (RED, NC),
            file=sys.stderr,
        )
        for m in missed:
            print("  %s" % m, file=sys.stderr)
        return 2
    print(
        "%s✓%s run-animation-coverage selftest: every plant fired and every negative control stayed silent"
        % (GREEN, NC)
    )
    return 0


def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n", 1)[0])
    parser.add_argument("--selftest", action="store_true", help="run the planted controls only")
    parser.add_argument(
        "--only",
        metavar="REGEX",
        help="judge the commands this regex matches at the start of the command path",
    )
    parser.add_argument(
        "--family-track", choices=sorted(TRACK_FAMILIES), help="judge one D8 track's commands"
    )
    parser.add_argument(
        "--write-baseline",
        action="store_true",
        help="drain the baseline to the tree (never grows it)",
    )
    parser.add_argument(
        "--seed",
        action="store_true",
        help="with --write-baseline: allow the first write of a missing baseline",
    )
    args = parser.parse_args(argv)
    if args.only is not None:
        try:
            re.compile(args.only)
        except re.error as exc:
            parser.error("--only is not a regex: %s" % exc)
    if args.selftest:
        return selftest()
    print("run-animation-coverage: controls first, then the verdict")
    missed = controls_fired()
    if missed:
        print(
            "✗ instrument control failed; every verdict below would be meaningless:",
            file=sys.stderr,
        )
        for m in missed:
            print("  %s" % m, file=sys.stderr)
        return 2
    print("%s✓%s every plant fired and every negative control stayed silent" % (GREEN, NC))
    root = str(paths.repo_root())
    try:
        inp = load_inputs(root, floors=True)
        result = evaluate(inp, args.only, args.family_track)
    except CannotRunError as exc:
        print("%sCANNOT RUN%s run-animation-coverage: %s" % (YELLOW, NC, exc), file=sys.stderr)
        return EXIT_CANNOT_RUN
    scope_label = (
        "all %d leaves" % len(result["scope"])
        if result["full"]
        else "%d of %d leaves (%s%s)"
        % (
            len(result["scope"]),
            len(inp["leaves"]),
            "--only %r" % args.only if args.only else "",
            (" " if args.only and args.family_track else "")
            + ("--family-track %s" % args.family_track if args.family_track else ""),
        )
    )
    if args.write_baseline:
        if result["hard"]:
            print(
                "%s✗%s refusing to write the baseline over %d finding(s) it cannot hold:"
                % (RED, NC, len(result["hard"])),
                file=sys.stderr,
            )
            for f in result["hard"]:
                print("  [%s] %s" % (f.rule, f.message), file=sys.stderr)
            return 1
        return write_baseline(root, result, inp["baseline"], args.seed)

    renet = inp["renet"]
    counts = result["status_counts"]
    by_track: dict[str, int] = {}
    for key in result["ratchet"]:
        if key.startswith("R1 "):
            cmd = key[3:]
            t = track_of(cmd, result["by_command"].get(cmd))
            by_track[t] = by_track.get(t, 0) + 1
    shape = (
        "%s; %d overlay(s) (%s); %d step id(s) known (%d renet from %d timer call(s) in %d Go file(s), %d CLI-labelled),"
        " %d claimed, %d plain%s; baseline %d entry(ies); open R1 gaps by track: %s; R3 claim half: %s"
        % (
            scope_label,
            len(result["by_command"]),
            ", ".join("%d %s" % (n, s) for s, n in sorted(counts.items())) or "none written yet",
            len(result["known_ids"]),
            len(renet["ids"]),
            renet["calls"],
            renet["files"],
            len(inp["cli_ids"]),
            len(result["claimed"] & result["known_ids"]),
            len(inp["plain"]),
            "" if inp["plain_present"] else " (no plain.json)",
            len(inp["baseline"] or []),
            ", ".join("%s %d" % kv for kv in sorted(by_track.items())) or "none",
            "judged" if result["full"] else "not judged under a filter",
        )
    )
    failed = False
    if result["hard"]:
        failed = True
        print("%s✗%s %d finding(s):" % (RED, NC, len(result["hard"])), file=sys.stderr)
        for f in result["hard"]:
            print("  [%s] %s" % (f.rule, f.message), file=sys.stderr)
    if inp["baseline"] is None:
        failed = True
        print(
            "%s✗%s %s is missing; seed it once with `%s --write-baseline --seed`"
            % (RED, NC, BASELINE_REL, SELF),
            file=sys.stderr,
        )
    elif result["new"]:
        failed = True
        print(
            "%s✗%s %d NEW gap(s) not in the baseline. Fix each one; do not add it to the baseline:"
            % (RED, NC, len(result["new"])),
            file=sys.stderr,
        )
        for f in result["new"]:
            print("  [%s] %s" % (f.rule, f.message), file=sys.stderr)
    if result["stale"]:
        failed = True
        print(
            "%s✗%s %d STALE baseline entry(ies), no longer a gap. Drain them with `%s --write-baseline%s%s`:"
            % (
                RED,
                NC,
                len(result["stale"]),
                SELF,
                " --only '%s'" % args.only if args.only else "",
                " --family-track %s" % args.family_track if args.family_track else "",
            ),
            file=sys.stderr,
        )
        for s in result["stale"]:
            print("  %s" % s, file=sys.stderr)
    if failed:
        print("  shape: %s" % shape, file=sys.stderr)
        print("  (agent/plans/PLAN-run-animations.md D2, D7, D8)", file=sys.stderr)
        return 1
    print("%s✓%s run animation coverage: %s" % (GREEN, NC, shape))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
