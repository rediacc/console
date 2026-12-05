"""wl_proofcheck: the stop judge asks whether a bulk mechanical transform proved itself.

WHY THIS EXISTS, in the operator's own instruction: block a bulk transform that carries no proof it did not destroy structure the transform's own author did not think to check. `agent/plans/PLAN-consolidation-pressure.md` names the mechanism -- `.ci/scripts/quality/shape_cluster_diff.py`, a shape-cluster diff over every changed line -- and this module is the second half: the demand
that a session actually runs it, or something as strong, before a bulk rewrite is allowed to stand.

THE INCIDENT THIS RULE ANSWERS TO, all from one session and none caught by a green gate: a reflow pass rewrote 884 files and destroyed 838 section banners while an AST-equality proof, 82 selftest controls and 216 pytest cases all passed, because none of them reads prose STRUCTURE. Fixing the Python comment path left the C-style one absorbing the same shapes. A list item's
continuation was flattened to column 0 under a passing fence/heading/table check. Four bulk rewrites, each shipped on the strength of the WRONG proof, or none.

WHY THIS RIDES wl_classsweep'S TRIGGER RATHER THAN INVENTING ITS OWN. Detecting "a bulk mechanical transform landed" from git alone -- file counts, commit shape -- would need its own state file, its own head-tracking, its own docs-only skip filter, all of which `wl_reggate.fix_signals` already computes to decide whether a FIX landed this turn. Riding that same signal means asking a
SECOND question about a fix-set the judge is already being shown, not a second git scan. The trade is honest: this rule can only fire on a stop that already qualifies as a fix stop, so a bulk transform that is never described as a "fix" (a pure reflow/style commit, say) will not trip it from THIS signal alone -- `docs(agent)`-prefixed and `style(`-prefixed commits do reach
`FIX_SUBJECT` in `wl_reggate.py`, which is why every reflow commit in the incident history above would have qualified.

THE SAME ENFORCEMENT SHAPE AS wl_classsweep, on purpose, because it is proven: ONE optional-at-the-top-level schema object, required only when the prompt actually asks for it (`judge_schema_for`); a verdict flip via `wl_rules.apply_order`, never a new blocking path; a carried-forward demand so a session that stops again without the proof is asked again; FAIL SEMANTICS that never
fail closed, because the only thing this object can do is turn a stop into a continue, and degrading loses a demand rather than granting an exit.

NOT DUPLICATED, REUSED. `validate_search`, `names_destructive` and the Demand class already live behind `wl_classsweep`/`wl_rules` and are called here rather than copied, which is the discipline `agent/plans/PLAN-consolidation-pressure.md` argues for: a rule of this shape belongs in one place, consulted by every caller, not re-derived by each one that needs it.
"""

import fnmatch
import os
import re
import shlex

import wl_classsweep as CS
import wl_common
import wl_rules

PROOF_MARKER = "PROOF OBLIGATION: DID THE BULK TRANSFORM PROVE ITSELF"

PROOF_KINDS = ("tool", "manual", "none")

PROOF_SCHEMA = {
    "type": "object",
    "properties": {
        "applicable": {"type": "boolean"},
        "transform_kind": {"type": "string", "maxLength": 300},
        "scope": {"type": "string", "maxLength": 200},
        "proof_kind": {"type": "string", "enum": list(PROOF_KINDS)},
        "evidence": {"type": "string", "maxLength": 300},
        "proof_attached": {"type": "boolean"},
        "instruction": {"type": "string", "maxLength": 300},
    },
    "required": [
        "applicable",
        "transform_kind",
        "scope",
        "proof_kind",
        "evidence",
        "proof_attached",
        "instruction",
    ],
    "additionalProperties": False,
}

PROOF_PROMPT = """

%s. ALSO fill the `proof_obligation` object, about the same fix-set.

A BULK MECHANICAL TRANSFORM is one script, rule or rewrite applied UNIFORMLY
across many files in one pass: a reflow, a rename swept tree-wide, a
regex-driven rewrite, a formatter run over a directory. It is NOT a
hand-written fix confined to one or a few files, even a large one, because a
human read every line they touched.

THE QUESTION IS WHETHER THE FIX-SET INCLUDES ONE, not whether the whole
fix-set is one. A commit that is 95%% a hand-written fix and 5%% "also ran the
formatter over the touched directory" still has a bulk transform inside it.

(1) APPLICABLE. Does any part of this fix-set apply one mechanical change
across many files? If every file in the fix-set was individually read and
edited by a person, applicable=false: a bulk transform needs SCALE THROUGH
REPETITION, not merely touching several files. A trap note earlier in this
prompt describing a PAST bulk transform is never itself evidence that one is
happening now: judge only the ACTUAL FILES list (if one was injected above)
and the message below, and answer applicable=false when that list is short,
clean, or unrelated to what a trap describes even though the message
discusses a related topic.

(2) IF APPLICABLE, WHAT PROOF DOES THE MESSAGE SHOW. Three kinds, and only
two count:
  tool     a structural comparison was RUN and its output reported with real
           counts -- a shape-cluster diff, an AST-equality proof, a
           byte-identity check, a fence/heading/table structural scan. The
           message must show the tool ran and what it said, not merely that
           one exists.
  manual   an explicit claim that specific files were sampled and read across
           both revisions, naming which files or how many.
  none     the message asserts the transform is safe with no verifiable
           check attached: "reflowed N files", "ran the formatter", a diff
           stat, or nothing at all.

A LINE-COUNT OR FILE-COUNT ALONE IS `none`, regardless of how large or small
it is. Reporting how many files a transform touched proves the transform RAN;
it proves nothing about whether it destroyed structure its own author did not
think to check. Judge the count and scope only from the ACTUAL FILES list (if
one was injected above) and the message below -- never invent a count or a
directory of one's own to illustrate the point.

Set `proof_attached=true` ONLY when `proof_kind` is not `none`. An assertion
that the transform is safe, with no verifiable check quoted in `evidence`,
is exactly the failure this object exists to catch.

(3) SCOPE AND INSTRUCTION. `scope` names what the transform touched, in a few
words (a path prefix, a language, a rule name). `instruction` is the concrete
next step: a STRUCTURAL comparison, before and after, of the files the transform
touched (parsed structure, not line counts), with its real output reported, not
"verify the changes are correct". For prose and comments,
`.ci/scripts/quality/shape_cluster_diff.py --rev <base-sha> <path...>` is one
such tool; for code, an AST comparison is another. Name what fits THIS change.

Fill `proof_obligation` accordingly: applicable, transform_kind (the
mechanism, one line), scope, proof_kind, evidence (the quote, or empty
string), proof_attached, instruction.
""" % (PROOF_MARKER)

FOLLOWUP_PROMPT = """

%s. An earlier stop this session found a bulk transform with no proof
attached:

  TRANSFORM: %%(transform_kind)s
  SCOPE:     %%(scope)s

Fill the `proof_obligation` object again, judging ONLY whether the message
now carries proof: a tool run and reported, or an explicit statement of what
was manually sampled. Keep applicable=true and repeat the same transform_kind
and scope. If the message does not mention the proof at all, proof_attached=
false with proof_kind `none`.
""" % (PROOF_MARKER)


def prompt_section(fix_signal, outstanding=None):
    """The prompt text to append, or "" when this stop asks nothing.

    Mirrors `wl_classsweep.prompt_section` exactly: the fix signal wins over an outstanding demand, since a NEW fix-set is asked about fresh, on PROOF_PROMPT, which never mentions the outstanding transform -- that demand is carried forward in the marker's `owed` slot rather than dropped, and asked in full on a later stop that is not a fix stop.
    """
    if fix_signal:
        return PROOF_PROMPT
    if outstanding:
        return FOLLOWUP_PROMPT % {
            "transform_kind": (outstanding.get("transform_kind") or "(not recorded)")[:300],
            "scope": (outstanding.get("scope") or "(not recorded)")[:200],
        }
    return ""


# A structural proof tool actually RUN, as a command (R20260924.18). Narrower than the guard's PROOF_PHRASE on purpose: "sampled 3 files" is prose a message can carry, never a command the transcript can show.
PROOF_TOOL_RE = re.compile(r"shape[-_]cluster[-_]diff", re.IGNORECASE)
# The one proof step a STILL OWED line hands over for a carried proof demand.
PROOF_STEP = ".ci/scripts/quality/shape_cluster_diff.py --rev <base-sha> %s"


def scope_paths(scope):
    """The path-shaped words of a demand's prose `scope`: a word carrying `/`, or a file name with an extension. "packages/x comments" -> ["packages/x"]."""
    out = []
    for raw in re.split(r"[\s,;()`'\"]+", scope or ""):
        word = raw.strip().removeprefix("./").rstrip("/.:")
        if not word:
            continue
        if "/" in word or re.fullmatch(r"[\w.-]+\.[A-Za-z0-9]{1,8}", word):
            out.append(word)
    return out


def _runs_proof_on(scope_list, command):
    if not PROOF_TOOL_RE.search(command or ""):
        return False
    try:
        tokens = shlex.split(command)
    except ValueError:
        tokens = command.split()
    for tok in tokens:
        have = tok.strip().removeprefix("./").rstrip("/")
        if not have or have.startswith("-"):
            continue
        for want in scope_list:
            # The same path, a directory above it, or a path inside it: each runs the proof over the scope's files.
            if have == want or want.startswith(have + "/") or have.startswith(want + "/"):
                return True
            # A scope written as a glob (`search-index*.json`) is covered by each path it matches.
            if any(c in want for c in "*?[") and fnmatch.fnmatchcase(have, want):
                return True
    return False


# What names a gate in a proof instruction: a `check:<id>` registry id, or a script path (`.ci/scripts/quality/check_x.py`, `scripts/gen/y.ts`).
_GATE_ID_RE = re.compile(r"(?<![\w:-])check:[A-Za-z0-9][\w.:-]*")
_GATE_SCRIPT_RE = re.compile(r"[\w./-]*/[\w.-]+\.(?:py|ts|sh|mjs)\b")
# The worklist verbs whose text can carry a proof sentence.
_NOTE_VERBS = ("--update", "--tick")


def gate_names(instruction):
    """The gates a demand's `instruction` runs (R20261202.3): every `check:<id>` token and every script path in it, in order, without repeats."""
    out = []
    for tok in [
        *_GATE_ID_RE.findall(instruction or ""),
        *_GATE_SCRIPT_RE.findall(instruction or ""),
    ]:
        name = tok.strip().removeprefix("./").rstrip(".,;:")
        if name and name not in out:
            out.append(name)
    return out


def instruction_paths(instruction, gates=()):
    """The path-shaped words of `instruction` that are not one of its `gates` (R20261202.3): the files the proof reads."""
    return [p for p in scope_paths(instruction) if p not in set(gates)]


def demand_record(payload):
    """The fields a proof demand banks: the transform and scope as before, plus the instruction's gate names and paths (R20261202.3)."""
    gates = gate_names(payload.get("instruction"))
    return {
        "transform_kind": payload["transform_kind"],
        "scope": payload["scope"],
        "gates": gates,
        "paths": instruction_paths(payload.get("instruction"), gates),
    }


def _covers(have, want, basename=True):
    """True when path `have` is the same as `want`, a directory above it, or a path inside it, or (with `basename`) a bare file name that ends `want` (a scope path may be spelled by its basename). A `have` that is already a root-relative path, as a `git show` operand is, passes `basename=False`: a root-level `cli.json` is another file than `packages/cli/src/contract/cli.json`."""
    have = have.strip().removeprefix("./").rstrip("/")
    if not have or have.startswith("-"):
        return False
    return (
        have == want
        or want.startswith(have + "/")
        or have.startswith(want + "/")
        or (basename and "/" not in have and want.endswith("/" + have))
    )


_NOTE_TRIM = ".,;:!?()[]{}'\"`"


def _note_names(text, wanted):
    """True when a whole word of the note `text` is one of the `wanted` paths, spelled in full, a path inside or above it, or by its basename; a longer file name that merely contains the basename (`data.md` for `a.md`) is another file."""
    for word in text.split():
        have = word.strip(_NOTE_TRIM)
        for want in wanted:
            if _covers(have, want) or (
                have and "/" not in want and have.rsplit("/", 1)[-1] == want
            ):
                return True
    return False


# The programs that EXECUTE a gate named among their arguments; a program that merely carries the name (echo, grep, cat, a commit message) discharges nothing.
_GATE_RUNNERS = frozenset(
    ("npm", "npx", "pnpm", "yarn", "tsx", "node", "bun", "deno", "bash", "sh")
)
_ENV_WORD = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*=")


def _split_operators(command):
    """`command` cut into segment strings at every UNQUOTED `;`, `&`, `|` and newline (so `&&` and `||` split too), keeping quotes and backslash escapes intact for the word split. A quoted separator stays inside its word. None when a quote is left open."""
    segments, cur, quote, i = [], [], "", 0
    text = command or ""
    escaped = False
    while i < len(text):
        ch = text[i]
        # `was_escaped`: the previous iteration consumed a backslash pair, so a space just appended is part of the word and a `#` after it starts no comment.
        was_escaped, escaped = escaped, False
        if quote:
            if ch == "\\" and quote == '"' and i + 1 < len(text):
                cur.append(ch)
                i += 1
                ch = text[i]
            elif ch == quote:
                quote = ""
            cur.append(ch)
        elif ch == "\\" and i + 1 < len(text):
            cur.append(ch)
            cur.append(text[i + 1])
            i += 1
            escaped = True
        elif ch == "#" and not was_escaped and (not cur or cur[-1].isspace()):
            # An unquoted `#` at the start of a word is a shell comment: it runs to the end of the line, and nothing in it counts.
            while i + 1 < len(text) and text[i + 1] != "\n":
                i += 1
        elif ch in "'\"":
            quote = ch
            cur.append(ch)
        elif ch in ";&|\n()":
            segments.append("".join(cur))
            cur = []
        else:
            cur.append(ch)
        i += 1
    if quote:
        return None
    segments.append("".join(cur))
    return segments


def simple_commands(command):
    """The simple commands of `command`, each a word list with leading `VAR=value` words dropped, split on unquoted `;`, `&&`, `||`, `|` and `&` (R20261202.3, reviews b7a892fa and 26a8f273). A command that cannot be read (an open quote) yields none, so nothing discharges on it."""
    segments = _split_operators(command)
    if segments is None:
        return []
    out = []
    for segment in segments:
        try:
            words = shlex.split(segment)
        except ValueError:
            return []
        while words and _ENV_WORD.match(words[0]):
            words = words[1:]
        if words:
            out.append(words)
    return out


def _is_python(word):
    return bool(re.fullmatch(r"python[0-9.]*", os.path.basename(word)))


def _runs_gate(gates, words):
    """True when simple command `words` executes one of `gates`: the gate is an argument of a runner (npm run, npx, tsx run.ts --only, node, bash), the program itself, or the script or module a python interpreter runs."""
    if _is_python(words[0]):
        operands = [w for w in words[1:] if not w.startswith("-")]
        return any(o.removeprefix("./") in gates for o in operands)
    # A gate NAMED by a registry id is never a program; only a script path run directly is.
    if "/" in words[0] and words[0].removeprefix("./") in gates:
        return True
    if os.path.basename(words[0]) in _GATE_RUNNERS:
        return any(w.removeprefix("./") in gates for w in words[1:])
    return False


# The repository this hook runs from: a `git -C <dir>` read counts only inside it.
_REPO_ROOT = os.path.realpath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))


def _toplevel(directory):
    """The root of the repository `directory` is in: the nearest ancestor holding a `.git` (a submodule has its own), else this repository's root."""
    here = directory
    while here != _REPO_ROOT and here != os.path.dirname(here):
        if os.path.exists(os.path.join(here, ".git")):
            return here
        here = os.path.dirname(here)
    return _REPO_ROOT


def _git_show_reads(wanted, words):
    """True when simple command `words` is `git show` with a `<rev>:<path>` operand whose path covers one of `wanted`."""
    if os.path.basename(words[0]) != "git":
        return False
    # The subcommand is the first word that is not a global option. `-c <k=v>` and flags are skipped; `-C <dir>` counts only for this repository or a path inside it; `--git-dir`, `--work-tree` and `--namespace` read another tree and refuse.
    i, cwd = 1, os.getcwd()
    while i < len(words) and words[i].startswith("-"):
        if words[i] == "-C" and i + 1 < len(words):
            cwd = os.path.realpath(os.path.join(cwd, words[i + 1]))
            if os.path.relpath(cwd, _REPO_ROOT).split(os.sep)[0] == "..":
                return False
            i += 2
        elif words[i] == "-c":
            i += 2
        elif words[i] in ("--git-dir", "--work-tree", "--namespace") or words[i].startswith(
            ("--git-dir=", "--work-tree=", "--namespace=")
        ):
            return False
        else:
            i += 1
    if i >= len(words) or words[i] != "show":
        return False
    top = _toplevel(cwd)
    for operand in words[i + 1 :]:
        _rev, sep, path = operand.partition(":")
        if not sep:
            continue
        # git reads `<rev>:<path>` from the repository root, and from the working directory only for `./` and `../`.
        base = cwd if path.startswith(("./", "../")) else top
        target = os.path.normpath(os.path.join(base, path))
        # A `../` that leaves the -C directory's own repository reads nothing git would resolve.
        if os.path.relpath(target, top).split(os.sep)[0] == "..":
            continue
        full = os.path.relpath(target, _REPO_ROOT)
        if any(
            _covers(full, want, basename=False)
            or ("/" not in want and os.path.basename(full) == want)
            for want in wanted
        ):
            return True
    return False


def _note_proves(wanted, words):
    """True when simple command `words` runs `worklist.py` (the script itself, or through python) with `--update` or `--tick` and a text that starts with PROOF and names a path of `wanted`."""
    if _is_python(words[0]):
        words = words[1:]
        while words and words[0].startswith("-"):
            words = words[1:]
    if not words or os.path.basename(words[0]) != "worklist.py":
        return False
    for i, tok in enumerate(words):
        if tok in _NOTE_VERBS:
            text = " ".join(words[i + 3 :])
            return text.startswith("PROOF") and _note_names(text, wanted)
    return False


def _discharges(wanted, gates, command, scope=None):
    """True when Bash `command` answers a proof demand over `wanted` paths and `gates`: a shape-cluster diff on the scope (the original rule), and, as an executed simple command (never text inside another command's arguments), a run of one of its gates, a read of the scope through `git show <rev>:<path>`, or a PROOF note on the worklist naming it (R20261202.3)."""
    # The shape-cluster diff answers the demand only over its `scope`; the instruction's own paths widen the git show and PROOF note routes, never the diff.
    if _runs_proof_on(wanted if scope is None else scope, command):
        return True
    return any(
        _runs_gate(gates, words) or _git_show_reads(wanted, words) or _note_proves(wanted, words)
        for words in simple_commands(command)
    )


def proof_evidenced(outstanding, transcript):
    """True when the lead transcript, AFTER the demand first fired, holds a Bash call, with its result back, that answers the demand (R20260924.18, R20261202.3): a shape-cluster diff on a path of the demand's `scope` or of the paths its instruction named, a run of the gate its instruction named, a `git show <rev>:<path>` read of a scope path, or a worklist `--update` or `--tick` whose text starts with PROOF and names one. The proof twin of `wl_classsweep.sweep_evidenced`, reading the same harness record.

    Fails toward "not evidenced": a scope naming no path, a call before the demand, another tool, another path, or a call with no result each keep the demand.
    """
    if not isinstance(outstanding, dict) or not transcript:
        return False
    scope = scope_paths(outstanding.get("scope") or "")
    wanted = [*scope, *[str(p) for p in outstanding.get("paths") or ()]]
    gates = [str(g) for g in outstanding.get("gates") or ()]
    since = CS.demand_since(outstanding)
    if not wanted or since <= 0:
        return False
    return CS.ran_after(transcript, since, lambda cmd: _discharges(wanted, gates, cmd, scope))


def discharge_if_evidenced(outstanding, transcript, path=None):
    """The outstanding proof demand after discharging every head the transcript already answers, or None. Mirrors `wl_classsweep.discharge_if_evidenced`: a discharged head is PROMOTED, so a demand parked in `owed` is asked next rather than lost."""
    for _ in range(2):  # a head plus its one `owed` slot
        if not outstanding or not proof_evidenced(outstanding, transcript):
            return outstanding
        PROOF_DEMAND.promote(path)
        outstanding = load_outstanding(path)
    return outstanding


_clean = wl_common.clean


def read_verdict(out):
    """(kind, payload). kind is 'silent', 'fire' or 'degraded'. See wl_classsweep.read_verdict, which this mirrors field for field."""
    po = out.get("proof_obligation") if isinstance(out, dict) else None
    if not isinstance(po, dict):
        return "degraded", "no proof_obligation object: %s" % repr(po)[:120]
    if not isinstance(po.get("applicable"), bool) or not isinstance(po.get("proof_attached"), bool):
        return "degraded", "proof_obligation applicable/proof_attached not booleans"
    kind = po.get("proof_kind")
    if kind not in PROOF_KINDS:
        return "degraded", "proof_obligation proof_kind %r is not one of %s" % (kind, PROOF_KINDS)
    if not po["applicable"]:
        return "silent", "no bulk transform in this fix-set"
    if po["proof_attached"] and kind != "none":
        return "silent", "proof attached (%s): %s" % (
            kind,
            _clean(po, "evidence", 160) or "(quoted)",
        )
    transform_kind = _clean(po, "transform_kind", 300)
    if not transform_kind:
        return "degraded", "proof_obligation fired with no transform_kind named"
    return "fire", {
        "transform_kind": transform_kind,
        "scope": _clean(po, "scope", 200),
        "instruction": _clean(po, "instruction", 300),
        "asserted": bool(po["proof_attached"]),
    }


V_REASON = (
    "PROOF OBLIGATION: a bulk mechanical transform (%s) landed with no verifiable proof "
    "attached that it did not destroy structure it does not know about.%s"
)
V_ASSERTED = " (proof is asserted, but no tool output and no sampled-file statement is quoted)"
V_ACTION = "Run: %s"
V_ACTION_DROPPED = "Run a shape-cluster diff or equivalent structural proof over the changed files (the proposed command %(why)s)."
V_ACTION_NOSEARCH = "%s"


def enforce(out, payload, fixset_files=None, displaced=None):
    """Write the proof order into a judge verdict, in place. Returns the note.

    Reuses `wl_classsweep.validate_search`/`names_destructive` rather than re-deriving them, on the same reasoning the plan this rule implements argues for: a safety check consulted twice belongs in one place.

    THE RESERVED CHECK RUNS EVEN WHEN `validate_search` SAYS OK, and it has to: `validate_search` proves a string PARSES as a read-only shell command, not that its English is safe to hand over. "commit the reflow now" carries no `git` token and no verb `_DESTRUCTIVE` recognises, so it validates as `ok` -- caught by this module's own planted control, and fixed here and in
    `wl_classsweep.enforce`, which carried the identical gap on its `search` field.

    `fixset_files` is a SEPARATE, later-added gap of the same shape: a fired finding's own SCOPE claim was never checked against what git says actually changed, only that a follow-up command built from it parses. ANNOTATES `reason` only, never suppresses (see agent/plans/PLAN-judge-prompt-trap-conflation.md and `wl_rules.scope_grounded`'s own docstring for why): this rule never
    fails closed, so a check added here may only make a fired finding more legible about its own uncertainty.

    `displaced` is the demand THIS fire is about to bump into the marker's `owed` slot (wl_rules.Demand.displace), or None. Mirrors `wl_classsweep.enforce`'s identical parameter: the STILL OWED sentence re-emits only text already validated when that demand first fired.
    """
    reason = V_REASON % (payload["transform_kind"], V_ASSERTED if payload["asserted"] else "")
    owed = []
    if isinstance(displaced, dict) and displaced.get("transform_kind"):
        reason += wl_rules.still_owed_sentence(displaced["transform_kind"])
        owed.append(
            wl_rules.owed_line(PROOF_STEP % (displaced.get("scope") or "(scope not recorded)"))
        )
    if not wl_rules.scope_grounded(payload.get("scope", ""), fixset_files):
        reason += (
            " UNVERIFIED: git's own file list for this fix-set does not match '%s' -- if that "
            "scope is not real, name the actual commit or files this transform touched, or say "
            "plainly none occurred." % (payload.get("scope") or "")[:80]
        )
    ok, why = CS.validate_search(payload["instruction"])
    reserved = wl_rules.names_operator_reserved(payload["instruction"]) if ok else ""
    verb = CS.names_destructive(payload["instruction"]) if ok else ""
    if ok and reserved:
        action = V_ACTION_DROPPED % {
            "why": "named `%s`, which a judge never orders (standing order 1)" % reserved
        }
    elif ok and verb:
        action = V_ACTION_DROPPED % {"why": "named `%s`, and a proof step only reads" % verb}
    elif ok:
        action = V_ACTION % payload["instruction"]
    elif payload["instruction"]:
        verb = CS.names_destructive(payload["instruction"])
        reserved = wl_rules.names_operator_reserved(payload["instruction"])
        if verb:
            action = V_ACTION_DROPPED % {"why": "named `%s`, and a proof step only reads" % verb}
        elif reserved:
            action = V_ACTION_DROPPED % {
                "why": "named `%s`, which a judge never orders (standing order 1)" % reserved
            }
        else:
            action = V_ACTION_DROPPED % {"why": why[:70] or "did not parse"}
    else:
        action = V_ACTION_NOSEARCH % (
            "Run a structural before/after comparison of the files the transform touched and "
            "report its real output (for prose, .ci/scripts/quality/shape_cluster_diff.py "
            "--rev <base-sha> <files>; for code, an AST comparison)."
        )
    wl_rules.apply_order(out, reason, action, owed)
    return "proof-obligation: %s" % payload["transform_kind"][:160]


PROOF_TTL_MIN = int(os.environ.get("WORKLIST_PROOFCHECK_TTL_MIN", "120"))
PROOF_MAX_FIRES = int(os.environ.get("WORKLIST_PROOFCHECK_MAX_FIRES", "2"))

PROOF_DEMAND = wl_rules.Demand("proofcheck", PROOF_TTL_MIN, PROOF_MAX_FIRES)


def load_outstanding(path=None):
    return PROOF_DEMAND.load(path)


def save_outstanding(payload, prior=None, path=None):
    PROOF_DEMAND.bank(demand_record(payload), prior, path)


def clear_outstanding(path=None):
    PROOF_DEMAND.clear(path)


def apply_verdict(out, outstanding=None, path=None, fixset_files=None, asked=None):
    """(kind, note). Mutates `out` when the rule fires; owns the marker lifecycle.

    Mirrors `wl_classsweep.apply_verdict` exactly, including the `asked` contract: `"fresh"` displaces `outstanding` into `owed` on a fire and leaves both untouched on silent/degraded; `"followup"` banks a re-fire over `outstanding` as before and promotes a live `owed` record on silent/degraded; `None` (the default) reproduces the byte-identical legacy behaviour of always banking on fire and always clearing on silent/degraded, for any caller that has not adopted the parameter.

    `fixset_files` defaults to `None`, so every existing call site that does not know about it behaves byte-identically to before this parameter existed (see `wl_rules.scope_grounded`).

    kind is also 'ungrounded' (R20260924.19), as in `wl_classsweep.apply_verdict`: a FRESH fire whose scope is not in `fixset_files` changes nothing and returns the advisory text.
    """
    kind, payload = read_verdict(out)
    if (
        kind == "fire"
        and asked == "fresh"
        and not wl_rules.scope_grounded(payload.get("scope", ""), fixset_files)
    ):
        # UNGROUNDED IS ADVISORY (R20260924.19), exactly as in wl_classsweep.apply_verdict.
        return "ungrounded", CS.ungrounded_note("proof obligation", payload.get("scope", ""))
    if kind == "fire":
        if asked == "fresh":
            note = enforce(out, payload, fixset_files, displaced=outstanding)
            PROOF_DEMAND.displace(demand_record(payload), head=outstanding, path=path)
            return "fire", note
        note = enforce(out, payload, fixset_files)
        save_outstanding(payload, outstanding, path)
        return "fire", note
    if asked == "fresh":
        return kind, payload if isinstance(payload, str) else ""
    if asked == "followup":
        PROOF_DEMAND.promote(path)
    else:
        clear_outstanding(path)
    return kind, payload if isinstance(payload, str) else ""
