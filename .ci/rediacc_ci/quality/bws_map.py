"""check:ci-bws-map -- every secret a workflow requests from Bitwarden must be one the committed map can resolve, and the map must be fresh.

THE GATE THIS REPLACES. check-workflow-gates.sh CHECK 2 proves that a reusable workflow reads only secrets its caller passes, by comparing `secrets.X` reads against `secrets:` declarations. It exists because OTLP_CLIENT_CREDENTIALS once shipped EMPTY to every account Worker and nothing caught it. The moment secrets arrive as $GITHUB_ENV injections from bitwarden/sm-action, there is
no `secrets.X` left to read, CHECK 2's USE_RE matches nothing, and it goes green asserting nothing. This gate is its replacement on the Bitwarden side, and it must be in place BEFORE the first workflow flips.

WHAT IS ASSERTED
  1. every NAME requested through .github/actions/bws-secrets exists in
     .ci/config/bws-secret-map.json  -- a name the map lacks fails the job at
     run time, but only at run time, in whatever job first needs it;
  2. every env name produced is a legal shell identifier;
  3. the map is not stale (refreshed within MAX_MAP_AGE_DAYS);
  4. the map is not vacuous (a floor on entries, and a per-entry UUID shape).

DELIBERATELY NOT ASSERTED
  - that a UUID is live in Bitwarden. That needs the machine-account token,
    and a gate that needs a token is a gate that silently degrades to "passed"
    wherever the token is absent -- the same reasoning check_secret_reachability
    records at its own top. Liveness is proven at run time, where a missing
    UUID fails the whole fetch (verified 2026-09-02: /secrets/get-by-ids returns
    404 for the entire request if ANY id is missing).
  - that a value is non-empty. sm-action exports "" without complaint and zod
    normalises "" to undefined; that is the deploy scripts' non-empty guards.

CALLER FLOOR. The shadow-run wired 20 workflow files to the composite on 2026-09-02, so MIN_CALLERS is 20: an edit that silently drops the wiring from a file now fails here instead of quietly narrowing what the shadow compares. Raise it when a new workflow gains the composite; never lower it to get past a red.

COVERAGE, ADDED 2026-09-02, AND WHY ONE DIRECTION WAS NEVER ENOUGH.
Assertion 1 is `requested SUBSET-OF map`. Measured on the real tree, 53 secrets were mapped and 35 requested, and the 18-name gap was an EXACT BIJECTION with "has no GitHub secret of that name" -- the shadow's left operand is a GitHub secret, so a name with no twin has nothing to compare against. That is one mechanical consequence, not eighteen decisions. But nothing said so, and
nothing would have noticed a nineteenth that was a real omission. Three more assertions, each the converse of something already checked:

  5. COVERAGE. Every name in the map is requested by some call site, or carries
     an entry in .ci/config/bws-unrequested.json whose `kind` this gate
     RE-DERIVES. An allowlist nobody re-derives rots into a lie; `no-github-twin`
     goes red the moment the org secret is created, and `deferred` goes red on
     its own stated date.
  6. PER-JOB. Every `secrets.X` a job reads DIRECTLY must be requested by that
     job's own bws step. Counting names hides this: CLOUDFLARE_API_TOKEN was
     shadow-compared in 2 of the 12 jobs that spend it, so a name-level count
     showed it covered. Passthrough jobs -- those calling a reusable workflow,
     which requests inside -- are computed and excluded, not exempted; a
     file-level version of this rule opens with 48 false positives.
  7. SUFFIX EXPANSION. `VAR="PREFIX_${SUFFIX}"` followed by `${!VAR}` in a deploy
     script demands names that appear as a literal NOWHERE, so no scan on either
     side can see them. This is not hypothetical: OBS_OTLP_CREDENTIALS_{EU,US,
     ASIA} are built that way at set-account-worker-secrets.sh:134 and none of
     the three was in the map -- the founding OTLP incident, reproduced by the
     migration built to prevent it.

  9. REVERSE. Every org secret a workflow READS must be mapped, exempt, or
     carry a pre-image row. Assertion 6 skips names the map lacks, so a workflow
     that starts reading a brand-new org secret is invisible to 5, 6 and 7.
 10. THE SCAFFOLD DOES NOT ROT. The migration could not rename the secrets on
     GitHub -- `gh secret set` cannot re-supply a value it is forbidden to read,
     and two of the chosen names are illegal there outright (`gh secret set
     GITHUB_ZZ_PROBE` -> `HTTP 422: Secret names must not start with GITHUB_.`,
     probed 2026-09-02). So `${{ secrets.X }}`, and only there, keeps the old
     spelling, and .ci/config/github-secret-preimage.json is the dictionary.
     That file is a second escape hatch and a more dangerous one than the
     allowlist: an allowlist entry says "do not look", a pre-image row says
     "look somewhere ELSE", so a wrong row makes 9 report a clean resolution for
     a read that resolves to nothing. Hence both legs: a row whose STORE name is
     unmapped is refused, and so is a row whose GITHUB name nothing reads any
     more. The file is temporary and is deleted with the org secrets, after
     which 9 goes back to demanding an exact match.

     It is here because it was NOT here: secret-rename.py rewrote both sides of
     `NEW: ${{ secrets.OLD }}` across 267 expressions, GitHub substituted "" for
     every one of them, and nothing said so. secret-rename.py now refuses a
     `secrets.` context the way it already refused a `vars.` one.

 14. THE SELLER ENTITY'S FIELDS. The contracting entity is ten separate vault
     entries. The ten names `rediacc_ci.core.bws_env.SELLER_FIELDS` declares
     must equal the SELLER_* LOCAL names each of the `account-dev` and
     `legal-entity` profiles in .ci/config/secret-supply.json binds, parsed
     with bws_env's own `parse_spec`. Either side empty refuses rather than
     passing. The bank and invoice-footer names `bws_env.SELLER_BANK_FIELDS`
     declares are SELLER_* by name but not the entity, so they are left out.

 15. NO ARCHIVE CLONE IS MAPPED, AND THE PATTERN HAS ONE MEANING. A rotation
     copies the pre-rotation value to `<NAME>__ROTATED_<UTC stamp>` and deletes
     the copy to Trash at once. A clone that survived a crash and then a map
     refresh would be a plaintext credential with a UUID every workflow could
     fetch, so no mapped name may match `bws_env.ARCHIVE_PATTERN`, and the
     literal must be the `ARCHIVE_RE` declaration, at line start, in
     bitwarden-sm.ts (the sweeper) and in scripts/ops/bws-map-refresh.py (the
     exclusion), so the three cannot drift into three different shapes. A
     comment or docstring quoting it does not count.

 16. NO MAPPED OR BOUND NAME IS PARKED. `bws_env park` renames a retired
     entry to `__<NAME>` (same id, same value) and keeps it for recovery
     only: agent/plans/PLAN-production-key-only.md parks the six retired
     ACCOUNT_*_DEV entries that way. A parked name in the map, in a
     secret-supply profile spec (either half), or in a workflow's
     bws-secrets request would bind a retired value again, so each is named.
     The literal `bws_env.PARKED_PATTERN` must also be the `PARKED_RE`
     declaration in scripts/ops/bws-map-refresh.py (the exclusion), parsed
     the way assertion 15 parses ARCHIVE_RE.

Control-first: the parser is proven on synthetic input in both directions before any verdict, and the failure direction is proven by a planted name.

---- gate ----
step: Bitwarden secret map
needs: submodules
selftest: true
lane: quality-security
---- end gate ----
"""

from __future__ import annotations

import ast
import datetime as dt
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path

from rediacc_ci import workflows

# IMPORTED, NOT RE-TYPED. Assertion 14d asks whether the fields `bws_env` declares are the fields the `account-dev` and `legal-entity` profiles actually bind, and a second copy of the ten names (or of the `STORE > LOCAL` grammar) here would make that question compare this file against itself. `bws_env` declares; this re-derives.
from rediacc_ci.core.bws_env import ARCHIVE_PATTERN as BWS_ENV_ARCHIVE_PATTERN
from rediacc_ci.core.bws_env import PARKED_PATTERN as BWS_ENV_PARKED_PATTERN
from rediacc_ci.core.bws_env import SELLER_BANK_FIELDS as BWS_ENV_SELLER_BANK_FIELDS
from rediacc_ci.core.bws_env import SELLER_FIELDS as BWS_ENV_SELLER_FIELDS
from rediacc_ci.core.bws_env import parse_spec as bws_parse_spec
from rediacc_ci.quality import seams

# Overridable so a gate-test can drive the REAL scan against a fixture tree instead of only the pure-logic selftest. This is not an escape hatch: every anti-vacuity clause below (MIN_MAP_ENTRIES, MIN_CALLERS, the blind-corpus and blind-suffix refusals) FAILS on a tree that holds nothing, so pointing this at an empty directory reds rather than passes.
_SEAM = seams.scratch_root("BWS_MAP_ROOT", os.environ.get("BWS_MAP_ROOT"))
ROOT = _SEAM or Path(__file__).resolve().parents[3]
MAP = ROOT / ".ci" / "config" / "bws-secret-map.json"
ACTION_REF = "./.github/actions/bws-secrets"

EXEMPT = ROOT / ".ci" / "config" / "bws-unrequested.json"
REACH = ROOT / ".ci" / "config" / "secret-reachability.json"
PREIMAGE = ROOT / ".ci" / "config" / "github-secret-preimage.json"
RENAME_TABLE = ROOT / "scripts" / "ops" / "secret-rename.py"
REGIONS = ROOT / "regions.json"
DEPLOY_DIR = ROOT / ".ci" / "scripts" / "deploy"
# Where the region fan-ins live since c34439827f (2026-10-08) ported the Worker-deploy bash twins: `SUFFIXED_PREFIXES` in a module here, each prefix read as `<PREFIX>_<SUFFIX>`.
DEPLOY_PY_DIR = ROOT / ".ci" / "rediacc_ci" / "deploy"

# Call sites live in two places. .ci/breakpoint/workflow/ is a REAL bws-secrets caller that this gate used to miss entirely, because it globbed .github only (recorded as a blind spot in the migration plan's Part 16).
EXTRA_WORKFLOW_DIRS = [ROOT / ".ci" / "breakpoint" / "workflow"]

# Own-git repositories console's index cannot see. Same list secret-rename.py carries, and for the same reason.
SIBLING_REPOS = ("private/growth", "private/generative")

MAX_MAP_AGE_DAYS = 45

# The two population floors are env-overridable ONLY so the gate-test can judge a small fixture tree. Lowering them against the REAL tree would be suppressing a finding, which is why the defaults live here and the test sets them explicitly.
MIN_MAP_ENTRIES = seams.floor(
    "BWS_MIN_MAP_ENTRIES", os.environ.get("BWS_MIN_MAP_ENTRIES"), 30, honoured=bool(_SEAM)
)
# 19 since 2026-09-05, down from 20: ops-watchdog-monitor.yml's fetch was REMOVED on purpose. It existed solely to feed the shadow comparator, and that comparator is gone -- the org
# secrets it compared against were deleted, so every comparison read "EMPTY (github=unset)
# -- nothing was compared" and took all of CI down with it. That job's own read stays on GitHub deliberately (CLAUDE_CODE_OAUTH_TOKEN is repo-scoped and survives), so nothing consumed the fetch any more.
#
# 20 since 2026-09-04, down from 22: the breakpoint session job's fetch was REMOVED on purpose (it exported four credentials into a job that hands a human a shell), and the frozen template counts as a second file. A floor that is lowered to match a deliberate removal is honest; one lowered to match a finding is not, which is why the reason is written here rather than in a commit
# nobody re-reads.
MIN_CALLERS = seams.floor(
    "BWS_MIN_CALLERS", os.environ.get("BWS_MIN_CALLERS"), 19, honoured=bool(_SEAM)
)  # files, not jobs; see the docstring

# A BARE REFERENCE, not a whole expression. This used to demand the reference BE the
# entire `${{ ... }}`, so `env.BWS_X` inside a compound expression was INVISIBLE --
# and a multi-line ternary is exactly how the deploy workflows pick between the live and sandbox Stripe keys:
#     STRIPE_SECRET_KEY: ${{ inputs.target == 'stable'
# && env.BWS_STRIPE_SECRET_KEY
#       || env.BWS_STRIPE_SANDBOX_SECRET_KEY }}
# Four live reads read as DEAD FETCHES under the old pattern, and assertion 13 inherited the same blind spot: it could not check the ordering of a read it could not see. Matching the reference itself is both simpler and correct.
BWS_READ_RE = re.compile(r"\benv\.(BWS_[A-Z0-9_]+)")
UUID_RE = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")
ENV_NAME_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")


def parse_requests(yaml_text: str) -> list[tuple[int, str, str]]:
    """[(line_no, name, env_name)] for every `secrets:` block under a `uses: ./.github/actions/bws-secrets` step. A hand parser on purpose: the shape is fixed and pulling in a YAML dependency for it would add a way for this gate to go stale."""
    out: list[tuple[int, str, str]] = []
    lines = yaml_text.split("\n")
    i = 0
    while i < len(lines):
        if re.search(r"^\s*-?\s*uses:\s*" + re.escape(ACTION_REF) + r"\b", lines[i]):
            # find the `secrets: |` under this step's `with:`
            j = i + 1
            while j < len(lines) and not re.match(r"^\s*-\s+(name|uses):", lines[j]):
                m = re.match(r"^(\s*)secrets:\s*\|\s*$", lines[j])
                if m:
                    base = len(m.group(1))
                    k = j + 1
                    while k < len(lines):
                        raw = lines[k]
                        if raw.strip() == "":
                            k += 1
                            continue
                        ind = len(raw) - len(raw.lstrip(" "))
                        if ind <= base:
                            break
                        text = re.sub(r"#.*$", "", raw).strip()
                        if text:
                            if ">" in text:
                                name, env = (p.strip() for p in text.split(">", 1))
                            else:
                                name = env = text
                            out.append((k + 1, name, env))
                        k += 1
                    break
                j += 1
        i += 1
    return out


# --------------------------------------------------------------------------- Coverage helpers (assertions 5-7). Each RE-DERIVES what an allowlist would otherwise be trusted for. ---------------------------------------------------------------------------

# JOB_RE, call_sites, job_index and job_at ARE IMPORTED, NOT DEFINED, and that is the point of the lift. This file grew all four first; `check_actions_vars.py` then needed the same corpus and the same "which job owns line N" answer, and a second copy of either is a second answer to one question -- the exact defect class this gate exists to find in the secret tables it reads.
# `rediacc_ci.workflows` now holds the single copy (see its own note at the `JOB_RE` definition, citing PLAN-github-actions-to-bitwarden.md Decision 4).
#
# `call_sites` IS WRAPPED RATHER THAN RE-EXPORTED because the shared one takes an explicit root while this gate resolves everything against its own overridable ROOT, which `BWS_MAP_ROOT` repoints so a gate test can drive the real scan over a fixture tree. Passing ROOT at the one call site keeps that override working; importing the bare function would silently scan the real
# repository from inside a fixture run.
JOB_RE = workflows.JOB_RE
job_index = workflows.job_index
job_at = workflows.job_at

USE_RE = re.compile(r"(?<![\w./-])secrets\.([A-Za-z_][A-Za-z0-9_]*)")
CALLS_REUSABLE_RE = re.compile(r"^\s*uses: \./\.github/workflows/")
# Never compared, never fetched: the implicit token and the two bootstrap credentials. BWS_RELEASE_ACCESS_TOKEN (the `release` environment's token) is a bootstrap credential that cannot live in the store it unlocks, the same as BWS_ACCESS_TOKEN.
NOT_SHADOWED = {"GITHUB_TOKEN", "BWS_ACCESS_TOKEN", "BWS_RELEASE_ACCESS_TOKEN"}


def suffixed_prefixes(directory: Path) -> list[tuple[Path, str]]:
    """(module, prefix) for every string in a module-level `SUFFIXED_PREFIXES` tuple or list under `directory`.

    RETARGETED 2026-10-08. Assertion 7 grepped `.ci/scripts/deploy/*.sh` for `VAR="PREFIX_${SUFFIX}"`; c34439827f ported those scripts, and the port names its fan-ins as DATA, `SUFFIXED_PREFIXES`, read through `<PREFIX>_<SUFFIX>`. Read by `ast`, so a prefix in a comment or a docstring is not a construction, and a nested assignment of the same name is not the module's.
    """
    out: list[tuple[Path, str]] = []
    for module in sorted(directory.glob("*.py")):
        try:
            tree = ast.parse(module.read_text(encoding="utf-8"))
        except (OSError, SyntaxError, UnicodeDecodeError):
            continue
        for node in tree.body:
            if isinstance(node, ast.Assign):
                targets, value = node.targets, node.value
            elif isinstance(node, ast.AnnAssign) and node.value is not None:
                targets, value = [node.target], node.value
            else:
                continue
            if not any(isinstance(t, ast.Name) and t.id == "SUFFIXED_PREFIXES" for t in targets):
                continue
            if isinstance(value, (ast.Tuple, ast.List)):
                out.extend(
                    (module, e.value)
                    for e in value.elts
                    if isinstance(e, ast.Constant) and isinstance(e.value, str)
                )
    return out


def call_sites() -> list[Path]:
    """Every file that may carry a bws-secrets request block, from the shared corpus."""
    return workflows.call_sites(ROOT)


def rename_pairs() -> list[tuple[str, str]]:
    """(old, new) from secret-rename.py's RENAMES, read as data.

    Read with `ast.literal_eval` of the table's own source rather than a second copy, because a second copy of the table is a second thing to get wrong -- and this gate's whole subject is two records disagreeing about a name."""
    text = RENAME_TABLE.read_text(encoding="utf-8")
    m = re.search(r"^RENAMES: list\[tuple\[str, str\]\] = \[.*?^\]", text, re.DOTALL | re.MULTILINE)
    if not m:
        return []
    node = ast.parse(m.group(0), str(RENAME_TABLE)).body[0]
    if not isinstance(node, ast.AnnAssign) or node.value is None:
        return []
    try:
        return list(ast.literal_eval(node.value))
    except (ValueError, TypeError) as exc:
        # A concatenation or a name in the table, or an unhashable element (`TypeError`), is not data this gate can read: say so, rather than a bare traceback.
        msg = f"{RENAME_TABLE.relative_to(ROOT)}: RENAMES must hold only literal strings ({exc})"
        raise SystemExit(msg) from exc


def superseded_problems(name: str, rec: dict, suffixes: list[str]) -> list[str]:
    """Re-derive a `superseded-at-runtime` claim against the ACTUAL branch.

    The first version of this asked whether `== "ASIA"` and `${PREFIX_EU`
    appeared ANYWHERE in the script, which an audit defeated three ways in one sitting: invert the condition so the substitution applies to the other regions, comment the assignments out, or delete the whole block and leave a comment naming both strings. All three kept the exemption. A substring test over a whole file is not a re-derivation, it is a coincidence detector.

    So: find the branch that tests this suffix, take its BODY up to the matching `fi`, strip comments, and require the reassignment to be in there.
    """
    other = str(rec.get("superseded_by", ""))
    if not other:
        return [f"superseded-at-runtime exemption {name!r} names no superseded_by"]
    suffix = next((sfx for sfx in suffixes if name.endswith(f"_{sfx}")), "")
    if not suffix:
        return [
            (
                f"superseded-at-runtime exemption {name!r} does not end in a region suffix "
                f"({', '.join(suffixes)}), so nothing can locate the branch that supersedes it"
            )
        ]
    prefix = name[: -(len(suffix) + 1)]
    target = f"{prefix}_{other}"
    found = []
    for script in sorted(DEPLOY_DIR.glob("*.sh")):
        text = script.read_text(encoding="utf-8")
        for m in re.finditer(
            r"^([ \t]*)if\s+\[\[[^\n]*==\s*\"%s\"[^\n]*\]\][^\n]*$" % re.escape(suffix),
            text,
            re.MULTILINE,
        ):
            if "!" in text[m.start() : m.end()].split("==")[0]:
                continue  # an inverted test supersedes the OTHER regions
            rest = text[m.end() :]
            end = re.search(r"^%s(fi|else|elif)\b" % re.escape(m.group(1)), rest, re.MULTILINE)
            body = rest[: end.start()] if end else rest
            live = "\n".join(ln for ln in body.split("\n") if not ln.lstrip().startswith("#"))
            if f"${{{target}" in live or f"${{{target}:" in live:
                found.append(f"{script.name}:{text.count(chr(10), 0, m.start()) + 1}")
    if not found:
        return [
            (
                f"exemption {name!r} claims {suffix} is superseded by {other} at runtime, but no "
                f'deploy script has a live `if [[ ... == "{suffix}" ]]` branch whose body '
                f"reassigns from {target} -- an inverted condition, a commented-out assignment or "
                f"a deleted block all mean the secret is needed again"
            )
        ]
    return []


def represented_problems(secrets: dict, exemptions: dict) -> tuple[list[str], tuple[int, int]]:
    """Assertion 8: every stored name must APPEAR IN THE CODE.

    Operator, 2026-09-02: "we should always have what we have at bitwarden side in the code. That way we can also do proper renaming." Assertions 1 and 5 only reach names a WORKFLOW requests. A secret consumed by a deploy script, a submodule, or a sibling repo can sit in the store while nothing in the tree ever spells it -- which is precisely the state that makes a rename unsafe,
    because a rename tool can only move a name it can see.

    Two exclusions, both deliberate:
      * a name beginning with `_` is skipped. That is the operator's marker for
        an entry parked on purpose; there are none today.
      * the map and this gate's own allowlist do not count as an appearance, or
        every name would satisfy the rule by being written down in the file that
        lists it. Neither does `agent/`: a plan discussing a name is not the code
        using it.

    Submodules are IN, via --recurse-submodules, and so are the gitignored sibling repos, which have their own git and are invisible to console's index -- the blindness that let a rename break private/growth's publish pipeline.
    """
    names = sorted(n for n in secrets if not n.startswith("_"))
    if not names:
        return (["the map holds no non-underscore names; refusing to pass vacuously"], (0, 0))

    seen: set[str] = set()
    pat = "\n".join(names)
    cmds = [
        [
            "git",
            "grep",
            "-h",
            "-o",
            "-F",
            "--recurse-submodules",
            "-f",
            "-",
            "--",
            ".",
            ":(exclude).ci/config/bws-secret-map.json",
            ":(exclude).ci/config/bws-unrequested.json",
            ":(exclude)agent/",
        ]
    ]
    cmds.extend(
        ["git", "-C", str(ROOT / repo), "grep", "-h", "-o", "-F", "-f", "-"]
        for repo in SIBLING_REPOS
        if (ROOT / repo / ".git").exists()
    )
    ran = 0
    for cmd in cmds:
        try:
            out = subprocess.run(
                cmd, cwd=ROOT, input=pat, capture_output=True, text=True, check=False
            )
        except OSError:
            continue
        ran += 1
        seen.update(line.strip() for line in out.stdout.split("\n") if line.strip())
    if ran == 0:
        return (["no corpus could be searched; refusing to pass vacuously"], (0, len(names)))

    problems = [
        f"Bitwarden holds {n!r} but NOTHING in the tree spells it -- not console, not a "
        f"submodule, not a sibling repo. A name the code never mentions cannot be renamed "
        f"safely, and nothing proves the stored value is still wanted. Wire it, delete it, "
        f"or exempt it in {EXEMPT.relative_to(ROOT)}"
        for n in names
        if n not in seen and n not in exemptions
    ]
    return problems, (len(seen & set(names)), len(names))


def load_preimage(path: Path | None = None) -> tuple[dict[str, str], list[str]]:
    """{github name it is READ under} -> {name the store holds}, plus problems.

    WHY THIS RELATION EXISTS AT ALL. The migration gave every credential one name at every layer it controls. It does not control GitHub: the operator ruled the org secrets are being DELETED, not renamed, and `gh secret set` cannot re-supply a value it is forbidden to read, so renaming there means
    retyping 45 values by hand. So `${{ secrets.X }}` -- and only there -- keeps
    the old spelling, and this file is the dictionary.

    It is SCAFFOLD, and the assertions below are what stop it becoming a second exemption list. Every entry must earn its place twice: the store side must be a name the map really holds, and the GitHub side must really be read by a workflow. An entry that fails either is dead weight to be deleted, not a licence. When the org secrets go, so does the file, and assertion 9 goes back
    to demanding an exact match.
    """
    src = path or PREIMAGE
    try:
        doc = json.loads(src.read_text(encoding="utf-8"))
    except FileNotFoundError:
        # ABSENT IS LEGAL, and it is the END STATE. Once the org secrets are deleted every read is an exact match and there is nothing to alias.
        return {}, []
    except (OSError, ValueError) as exc:
        return {}, [f"cannot read {src} ({exc}); assertion 9 is blind"]

    alias: dict[str, str] = {}
    problems: list[str] = []

    def bind(github_name: str, store_name: str, where: str) -> None:
        if github_name == store_name:
            problems.append(
                f"{where}: {github_name!r} maps to itself. An identity entry documents "
                f"nothing and silently widens assertion 9 by one name -- delete the row"
            )
            return
        if github_name in alias and alias[github_name] != store_name:
            problems.append(
                f"{where}: {github_name!r} is claimed by both {alias[github_name]!r} and "
                f"{store_name!r}; one GitHub name cannot stand for two stored secrets"
            )
            return
        alias[github_name] = store_name

    for store_name, github_name in (doc.get("preimage") or {}).items():
        if store_name.startswith("$"):
            continue
        bind(github_name, store_name, "preimage")
    # renamed_away is the reverse shape: the STORE keeps the illegal name and the workflow layer uses GitHub's. `gh secret set GITHUB_ZZ_PROBE` answers HTTP 422 "Secret names must not start with GITHUB_." (probed 2026-09-02), so these are not deferred renames, they are impossible ones.
    for store_name, github_name in (doc.get("renamed_away") or {}).items():
        if store_name.startswith("$"):
            continue
        bind(github_name, store_name, "renamed_away")
    for store_name, rec in (doc.get("regional_preimage") or {}).items():
        if store_name.startswith("$") or not isinstance(rec, dict):
            continue
        bind(rec.get("github_name", ""), store_name, "regional_preimage")
    return alias, problems


def preimage_problems(alias: dict[str, str], secrets: dict, read: set[str]) -> list[str]:
    """Assertion 10: no row of the pre-image file may be dead scaffold.

    Both directions, because each hides a different mistake. A row whose STORE name is not in the map is a typo that would make assertion 9 forgive a read resolving to nothing -- the precise failure this whole file exists to stop. A row whose GITHUB name nothing reads is a rename that already finished, and leaving it behind is how a temporary list becomes permanent.
    """
    out = []
    for github_name, store_name in sorted(alias.items()):
        if store_name not in secrets:
            out.append(
                f"{PREIMAGE.relative_to(ROOT)} says GitHub's {github_name!r} stands for "
                f"{store_name!r}, but the map holds no {store_name!r}. Either the store "
                f"name is misspelled or the secret was never seeded -- as written, this "
                f"row makes assertion 9 forgive a read that resolves to nothing"
            )
        if github_name not in read:
            out.append(
                f"{PREIMAGE.relative_to(ROOT)} carries {github_name!r}, but no workflow "
                f"reads secrets.{github_name} any more. The rename it describes is done; "
                f"delete the row so the file keeps naming only live scaffold"
            )
    return out


# The gh CLI reads these from the environment; they are not shadow legs and never were. Measured 2026-09-02: they are the ONLY two `GH_*` names across all 22 caller files that are not part of a shadow triple, which is what makes assertion 11 an equality rather than a subset.
GH_CLI_ENV = frozenset({"TOKEN", "APP_TOKEN", "REPO"})
SHADOW_NAMES_RE = re.compile(r"^\s*SHADOW_NAMES:\s*(.+)$", re.MULTILINE)
GH_ENV_RE = re.compile(r"^\s*GH_([A-Z0-9_]+):", re.MULTILINE)
BWS_TARGET_RE = re.compile(r">\s*BWS_([A-Z0-9_]+)\s*$", re.MULTILINE)


EXPECTED_MISMATCH_RE = re.compile(r"^\s*SHADOW_EXPECTED_MISMATCH:\s*(.+)$", re.MULTILINE)
EXPECTED_MISMATCH_LEDGER = ROOT / ".ci" / "config" / "shadow-expected-mismatches.json"
MIN_LEDGER_REASON = 80


def expected_mismatch_problems() -> tuple[list[str], int, int]:
    """Assertion 12: every excused shadow mismatch is recorded, and every record is used.

    SHADOW_EXPECTED_MISMATCH stops a KNOWN value drift from failing its job. That is the right call -- the drift is already the operator's, and blocking on it took the CI watchdog down on 2026-09-03 without it monitoring anything -- but it is also an escape hatch, and an escape hatch with no liveness rule becomes a blanket exemption. The runtime half is in the compare step itself
    (an excused name that starts MATCHING fails until its entry is deleted). This is the static half:

      a. an excused name must have a ledger entry carrying a substantive BLOCKER
         reason, the run that found it, and the door that says who can resolve it;
      b. a ledger entry must be excused by at least one workflow, or it is describing
         a drift nothing acts on.

    Both directions, because they fail in opposite ways: (a) is an exemption nobody wrote down, (b) is a reason that outlived the thing it excused.
    """
    problems: list[str] = []
    # Collect what the tree excuses FIRST. A tree that excuses nothing needs no ledger, and demanding one anyway would make this assertion fail on every fixture tree instead of on a real defect. The moment anything IS excused the ledger becomes mandatory, and unreadable means refuse rather than forgive.
    excusing: list[tuple[str, str, set[str]]] = []
    for path in sorted((ROOT / ".github" / "workflows").glob("*.yml")):
        text = path.read_text(encoding="utf-8", errors="replace")
        shadow = {w for line in SHADOW_NAMES_RE.findall(text) for w in line.split()}
        excusing.extend((path.name, line, shadow) for line in EXPECTED_MISMATCH_RE.findall(text))

    try:
        ledger = (
            json.loads(EXPECTED_MISMATCH_LEDGER.read_text(encoding="utf-8")).get(
                "expected_mismatches"
            )
            or {}
        )
    except (OSError, ValueError) as exc:
        if not excusing:
            return [], 0, 0
        return (
            [
                (
                    f"{len(excusing)} workflow step(s) excuse a shadow mismatch but "
                    f"{EXPECTED_MISMATCH_LEDGER.name} cannot be read ({exc}); refusing a verdict"
                )
            ],
            0,
            0,
        )

    used: set[str] = set()
    n_steps = 0
    for fname, line, shadow in excusing:
        n_steps += 1
        for name in line.split():
            used.add(name)
            if name not in shadow:
                problems.append(
                    f".github/workflows/{fname}: excuses {name!r} but no SHADOW_NAMES "
                    f"in the file lists it, so the excuse applies to nothing."
                )
            entry = ledger.get(name)
            if not entry:
                problems.append(
                    f".github/workflows/{fname}: excuses {name!r} with no entry in "
                    f"{EXPECTED_MISMATCH_LEDGER.name}. An exemption nobody wrote down is "
                    f"indistinguishable from a secret quietly going unchecked."
                )
                continue
            reason = entry.get("reason") or ""
            if not reason.startswith("BLOCKER:") or len(reason) < MIN_LEDGER_REASON:
                problems.append(
                    f"{EXPECTED_MISMATCH_LEDGER.name}: {name!r} has no substantive reason. "
                    f"It must start with 'BLOCKER:' and say what drifted and why only the "
                    f"operator can fix it."
                )
            problems.extend(
                f"{EXPECTED_MISMATCH_LEDGER.name}: {name!r} is missing {field!r}. "
                f"Without it the finding cannot be traced back to the run that "
                f"produced it."
                for field in ("found_in_run", "door")
                if not entry.get(field)
            )

    problems.extend(
        f"{EXPECTED_MISMATCH_LEDGER.name}: {name!r} is recorded but no workflow excuses it. "
        f"Either the drift is resolved and the entry should go, or a job is failing on a "
        f"mismatch this file already explains."
        for name in sorted(set(ledger) - used)
    )
    return problems, len(ledger), n_steps


def shadow_triple_problems() -> tuple[list[str], int]:
    """Assertion 11: within a file, SHADOW_NAMES, GH_* and BWS_* must be the SAME set.

    THE COMPARE STEP DERIVES BOTH SIDES BY STRING CONCATENATION -- `gv="GH_$n"`,
    `bv="BWS_$n"` over the words in SHADOW_NAMES -- so a name that is renamed in one
    of the three places and not the others produces `GH_<new>` unset, which the step reports as "EMPTY ... nothing was compared". It fails LOUDLY, which is right, but it fails in CI, minutes after a push, on a defect that is a pure text property of the file.

    It cost a CI round to learn: a rename pass rewrote the bare `GITHUB_APP_PRIVATE_KEY` in SHADOW_NAMES but not the `GH_`/`BWS_`-prefixed forms, because its lookbehind treated the `_` in `GH_` as a word character. 104 lines across 15 files, and the first thing that noticed was run 33690518859. secret-rename.py's own pattern has carried an optional `(GH_|BWS_)` group for exactly
    this reason since it was written; the repair script did not, and nothing compared them.

    Set equality, not containment, in both directions: an orphan `GH_X` with no SHADOW_NAMES entry is a leg that will never be compared, which is the silent half.

    ONE EXEMPTION, AND THE CUTOVER IS WHY. This assertion was written when every fetch was a SHADOW -- fetched only to be compared -- so a fetched name absent from SHADOW_NAMES could only mean a broken triple. After a name is cut over that is no
    longer true: the fetch feeds a LIVE READ (`${{ env.BWS_X }}`) and its comparator is
    deleted along with the GitHub secret it compared against. Reported 26 such names the moment the first three were retired, every one of them correct. So a fetched name is accounted for when it is EITHER compared (in SHADOW_NAMES) or CONSUMED (read in that file). Not neither -- that is still the silent case this assertion exists for, and assertion 13 separately proves each
    consumer has its fetch above it.
    """
    problems: list[str] = []
    files = call_sites()
    checked = 0
    for f in files:
        text = f.read_text(encoding="utf-8")
        shadow = {w for line in SHADOW_NAMES_RE.findall(text) for w in line.split()}
        gh = set(GH_ENV_RE.findall(text)) - GH_CLI_ENV
        bws = set(BWS_TARGET_RE.findall(text)) - {"ACCESS_TOKEN"}
        consumed = {n[len("BWS_") :] for n in BWS_READ_RE.findall(text)}
        if not (shadow or gh or bws):
            continue
        checked += 1
        rel = f.relative_to(ROOT)
        problems.extend(
            f"{rel}: SHADOW_NAMES lists {missing!r} but no GH_{missing} is exported. "
            f"The compare step builds that name by concatenation, so it will report "
            f"'shadow {missing} EMPTY -- nothing was compared' and fail the job"
            for missing in sorted(shadow - gh)
        )
        problems.extend(
            f"{rel}: exports GH_{orphan} but SHADOW_NAMES does not list {orphan!r}, "
            f"so that leg is never compared -- a shadow that verifies nothing"
            for orphan in sorted(gh - shadow)
        )
        problems.extend(
            f"{rel}: SHADOW_NAMES lists {missing!r} but nothing is requested into "
            f"BWS_{missing}; the Bitwarden side of that comparison cannot exist"
            for missing in sorted(shadow - bws)
        )
        problems.extend(
            f"{rel}: fetches into BWS_{orphan} but nothing lists {orphan!r} in "
            f"SHADOW_NAMES and nothing reads ${{{{ env.BWS_{orphan} }}}} -- the value "
            f"is fetched, never compared and never used"
            for orphan in sorted(bws - shadow - consumed)
        )
    return problems, checked


def unmapped_read_problems(
    secrets: dict, exemptions: dict, alias: dict[str, str]
) -> tuple[list[str], int, set[str]]:
    """Assertion 9: an org secret a workflow READS must be in the map, or exempt.

    Assertion 6 checks the other direction and, by construction, only reaches names the map ALREADY holds (`if bw_name not in secrets ... continue`). So a workflow that starts reading a brand-new org secret nobody put in the store is invisible to 5 (map -> requested), 6 (skips unmapped) and 7 (only SUFFIX literals under .ci/scripts/deploy). That is the cutover-ships-blank shape
    with no scan on it.

    Scoped to secrets the reachability record says console can actually READ, so a typo'd `secrets.FOO` is left to actionlint rather than reported twice here.

    `alias` is the pre-image relation (see load_preimage): during the cutover a workflow reads GitHub's older spelling while the store holds the new one, so a read is satisfied by EITHER. Aliasing is the one thing this gate must not do generously -- every row is itself asserted by assertion 10, in both directions, so a typo here cannot quietly forgive a read that resolves to
    nothing.
    """
    read: set[str] = set()
    for f in call_sites():
        read |= set(USE_RE.findall(f.read_text(encoding="utf-8")))
    read -= NOT_SHADOWED
    try:
        rows = json.loads(REACH.read_text(encoding="utf-8"))["repos"]["console"]
    except (OSError, ValueError, KeyError) as exc:
        return ([f"cannot read {REACH.relative_to(ROOT)} ({exc}); assertion 9 is blind"], 0, read)
    org = {k for k, v in rows.items() if isinstance(v, dict) and v.get("reachable")}
    if not org:
        return ([f"{REACH.relative_to(ROOT)} lists no reachable console secret; blind"], 0, read)
    resolved = set(secrets) | set(exemptions) | {n for n in read if alias.get(n) in secrets}
    gap = sorted((read & org) - resolved)
    problems = [
        f"a workflow reads secrets.{n}, an org secret console can reach, but the map does "
        f"not hold it, it carries no exemption, and {PREIMAGE.name} does not say which "
        f"stored name it stands for -- at cutover the fetch resolves nothing "
        f"and the value ships EMPTY"
        for n in gap
    ]
    return problems, len(read & org), read


def load_no_fetch_jobs(path: Path | None = None) -> dict:
    """The `no_fetch_jobs` half of the allowlist file: "<path>#<job>" -> {reason}.

    Deliberately returns {} on any read failure rather than a problem list, because
    load_exemptions() already refuses a missing or unparseable file -- and {} is the
    STRICT direction here: with no entries, every unfetched read is reported.
    """
    src = path or EXEMPT
    try:
        return json.loads(src.read_text(encoding="utf-8")).get("no_fetch_jobs") or {}
    except (OSError, ValueError):
        return {}


def load_exemptions(path: Path | None = None) -> tuple[dict, list[str]]:
    """The only escape hatch, and it is re-derived rather than believed.

    `path` is injectable so selftest() can drive every refusal against a fixture instead of against the real allowlist."""
    src = path or EXEMPT
    label = src.relative_to(ROOT) if src.is_relative_to(ROOT) else src
    problems: list[str] = []
    if not src.exists():
        return {}, [f"{label} is missing; refusing to pass vacuously"]
    try:
        doc = json.loads(src.read_text(encoding="utf-8"))
    except ValueError as exc:
        return {}, [f"{label} is unparseable: {exc}"]
    ex = doc.get("exemptions") or {}
    if not ex:
        problems.append(
            f"{label} declares no exemptions -- an empty allowlist and a "
            f"missing one look identical to a naive check, so both fail here"
        )
    today = dt.datetime.now(dt.UTC).date()
    for name, rec in sorted(ex.items()):
        kind = rec.get("kind")
        if kind not in ("no-github-twin", "deferred", "superseded-at-runtime"):
            problems.append(
                f"exemption {name!r} has kind {kind!r}; expected no-github-twin, deferred "
                f"or superseded-at-runtime"
            )
            continue
        if kind == "superseded-at-runtime" and not str(rec.get("superseded_by", "")).strip():
            problems.append(
                f"superseded-at-runtime exemption {name!r} does not name the region that "
                f"replaces it (`superseded_by`), so nothing can re-derive the claim"
            )
        if not str(rec.get("reason", "")).strip():
            problems.append(f"exemption {name!r} carries no reason")
        if kind == "deferred":
            if not str(rec.get("worklist", "")).strip():
                problems.append(f"deferred exemption {name!r} names no worklist id")
            try:
                expires = dt.date.fromisoformat(str(rec.get("expires", "")))
            except ValueError:
                problems.append(
                    f"deferred exemption {name!r} has no parseable `expires` (YYYY-MM-DD)"
                )
                continue
            if expires < today:
                problems.append(
                    f"deferred exemption {name!r} EXPIRED on {expires} -- it was a real gap with a "
                    f"real fix, and the date was the whole point of writing it down"
                )
    return ex, problems


def read_order_problems() -> tuple[list[str], int]:
    """Assertion 13: every `${{ env.BWS_X }}` read has a fetch of X EARLIER in its job.

    THE CONVERSE OF ASSERTION 12, and the one the cutover can actually break. That one asks whether a job that reads a GitHub secret also fetches its twin; this asks whether a job that reads a BITWARDEN value ever fetched it. The failure it catches is silent by construction: `env.BWS_GITHUB_APP_PRIVATE_KEY` with no fetch is an EMPTY STRING, not an error, and app-token's complaint then
    names the App rather than the key.

    ORDER, not just presence, because seven jobs on this branch had the fetch step AFTER app-token -- the shape that made the cutover a reordering rather than a substitution. A fetch that runs later supplies nothing to a read above it.

    It matters most for what CI never runs. Nine of these files are cron- or dispatch-only (cd-deploy-*, promote-stable, housekeeping, edge-clone-d1, cleanup-preview, backfill-release-sentinel); a mistake there ships and waits.
    """
    problems: list[str] = []
    n = 0
    for f in call_sites():
        try:
            lines = f.read_text(encoding="utf-8").split("\n")
        except OSError:
            continue
        ps, k = read_order_in(lines, str(f.relative_to(ROOT)))
        problems += ps
        n += k
    if n == 0:
        problems.append(
            "no ${{ env.BWS_* }} read anywhere: either the cutover was reverted or this "
            "scan lost its subject; refusing to pass vacuously"
        )
    return problems, n


def read_order_in(lines: list[str], label: str) -> tuple[list[str], int]:
    """The pure half of assertion 13, so the controls can plant a workflow instead of a repo. Returns (problems, reads seen)."""
    problems: list[str] = []
    n = 0
    index = job_index(lines)
    for i, line in enumerate(lines):
        if line.lstrip().startswith("#"):
            continue
        for name in BWS_READ_RE.findall(line):
            n += 1
            job = job_at(index, i)
            if job is None:
                problems.append(
                    f"{label}:{i + 1} reads {name} outside any job, where the "
                    f"env context a fetch writes to does not exist"
                )
                continue
            supply = [
                k
                for k, ln in enumerate(lines)
                if job_at(index, k) == job and re.match(rf"^\s+\S+\s*>\s*{name}\s*$", ln)
            ]
            if not supply:
                problems.append(
                    f"{label}:{i + 1} job {job!r} reads {name} but no "
                    f"bws-secrets step in that job fetches it -- that is an empty string at "
                    f"run time, not an error"
                )
            elif min(supply) > i:
                problems.append(
                    f"{label}:{i + 1} job {job!r} reads {name} but the fetch "
                    f"that supplies it is at line {min(supply) + 1}, AFTER the read. The "
                    f"step needs to move above its first consumer."
                )
    return problems, n


# --------------------------------------------------------------------------- Assertion 14: the seller entity's fields. Every local secret arrives through a named profile in `.ci/config/secret-supply.json`, and `check:ci-secret-supply` proves each profile's specs resolve in the map. What that gate cannot see is whether the profiles that carry the contracting entity bind the same ten fields `bws_env` declares. ---------------------------------------------------------------------------

SUPPLY = ROOT / ".ci" / "config" / "secret-supply.json"
# The profile `./run.sh account dev` runs under, and the only one that binds the invoice seller's identity.
SELLER_PROFILES = ("account-dev", "legal-entity")


def seller_field_problems(
    supply: Path | None = None, declared: set[str] | None = None
) -> tuple[list[str], int]:
    """Assertion 14d. (problems, SELLER_* fields compared).

    The ten names `bws_env.SELLER_FIELDS` declares must be exactly the SELLER_* LOCAL names each profile in SELLER_PROFILES binds. A field added to a profile without being declared there, or dropped from a profile, leaves the entity partial: a blank line on an invoice or a projection that omits a field.

    Specs are parsed with `bws_env.parse_spec`, imported rather than re-typed, so the `STORE > LOCAL` grammar this compares is the one the fetch applies. `supply` and `declared` are injectable so selftest() drives the real function against fixtures.
    """
    src = SUPPLY if supply is None else supply
    want = set(BWS_ENV_SELLER_FIELDS) if declared is None else set(declared)
    try:
        doc = json.loads(src.read_text(encoding="utf-8"))
        consumers = doc["consumers"]
        per_profile = {
            name: list(consumers[name].get("required") or [])
            + list(consumers[name].get("optional") or [])
            for name in SELLER_PROFILES
        }
    except (OSError, ValueError, KeyError, TypeError, AttributeError) as exc:
        return [
            f"cannot read the {' and '.join(map(repr, SELLER_PROFILES))} profiles from {src} ({exc}); assertion 14 is blind, which is not a pass"
        ], 0
    problems: list[str] = []
    for name, specs in per_profile.items():
        bound = set()
        for raw in specs:
            spec = bws_parse_spec(str(raw))
            # The bank and invoice-footer fields are SELLER_* by name but not the entity, so a profile may bind them freely.
            if spec and spec[1].startswith("SELLER_") and spec[1] not in BWS_ENV_SELLER_BANK_FIELDS:
                bound.add(spec[1])
        # ANTI-VACUITY. Two empty sets are equal, so a profile that lost every SELLER field and a declaration that lost the constant would agree perfectly and pass. Either side empty means the comparison has no subject.
        if not want or not bound:
            problems.append(
                f"bws_env.SELLER_FIELDS declares {len(want)} field(s) and the {name!r} profile binds "
                f"{len(bound)} SELLER_* name(s) -- an empty side makes the comparison vacuous, so it "
                f"refuses rather than passes"
            )
        elif want != bound:
            problems.append(
                f"bws_env.SELLER_FIELDS and the {name!r} profile in {src.name} disagree about the "
                f"entity's fields (profile-only: {sorted(bound - want) or 'none'}; declared-only: "
                f"{sorted(want - bound) or 'none'}) -- the entity would be a partial record"
            )
    return problems, len(want)


ARCHIVE_PIN_FILES = (
    "private/account/scripts/rotation/consumers/bitwarden-sm.ts",
    "scripts/ops/bws-map-refresh.py",
)


def archive_pin_declaration(rel: str, pattern: str) -> str:
    """The declaration that pins the archive regex in a pinned file, by language (the form a problem message names)."""
    if rel.endswith(".ts"):
        return f"export const ARCHIVE_RE = /{pattern}/"
    return f'ARCHIVE_RE = re.compile(r"{pattern}")'


# One pass over TypeScript source: string, template and regex literals are matched FIRST so a `//` or `/*` inside one is never read as a comment start (a `"/*"` string used to swallow the real declaration up to the next `*/`). Group 1 = a literal (kept), the rest are comments (dropped). A regex literal is a `/` that follows `= ( , : ; ! & | ? { } [` or the line start (whitespace between allowed), so a division (`a / b; /* x */`) is passed over; a misread only keeps text, never drops it.
_TS_TOKEN_RE = re.compile(
    r"""("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'|`(?:\\.|[^`\\])*`)"""
    r"""|((?:[=(,:;!&|?{}\[]|^)[ \t]*)(/(?![/*])(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n\[])+/[a-z]*)"""
    r"""|/\*.*?\*/|//[^\n]*""",
    re.DOTALL | re.MULTILINE,
)


def strip_ts_comments(text: str) -> str:
    """`text` with every TypeScript comment removed and every string, template and regex literal left whole."""
    return _TS_TOKEN_RE.sub(
        lambda m: m.group(1) or (m.group(2) + m.group(3) if m.group(3) else ""), text
    )


def blank_multiline_ts_literals(code: str) -> str:
    """`code` with every string or template literal that spans a line removed, so a line inside one is never read as a declaration."""
    return _TS_TOKEN_RE.sub(lambda m: "" if m.group(1) and "\n" in m.group(1) else m.group(0), code)


def archive_pin_declared(rel: str, text: str, pattern: str, symbol: str = "ARCHIVE_RE") -> bool:
    """Does the file's CODE declare `symbol` (ARCHIVE_RE unless told otherwise) with exactly this pattern?

    Python is parsed: a module-level `ARCHIVE_RE = re.compile(<str>)` whose string equals the pattern, so a comment or docstring can never count. TypeScript has no parser here, so `/* */` and `//` comments are stripped first and the declaration must then start a line. A file that does not parse pins nothing.
    """
    if rel.endswith(".ts"):
        code = blank_multiline_ts_literals(strip_ts_comments(text))
        decl = archive_pin_declaration(rel, pattern)
        return any(line.startswith(decl) for line in code.splitlines())
    try:
        tree = ast.parse(text)
    except SyntaxError:
        return False
    # The LAST module-level assignment wins at import time, so it alone is compared: an earlier correct pin followed by a drifted reassignment is a drifted pin.
    last: ast.expr | None = None
    for node in tree.body:
        if isinstance(node, ast.Assign) and [getattr(t, "id", None) for t in node.targets] == [
            symbol
        ]:
            last = node.value
    if not isinstance(last, ast.Call):
        return False
    fn, args = last.func, last.args
    return bool(
        isinstance(fn, ast.Attribute)
        and fn.attr == "compile"
        and getattr(fn.value, "id", None) == "re"
        and args
        and isinstance(args[0], ast.Constant)
        and args[0].value == pattern
    )


def archive_clone_problems(
    secrets: dict, pattern: str = BWS_ENV_ARCHIVE_PATTERN, pins: dict[str, str] | None = None
) -> list[str]:
    """Assertion 15. No mapped name matches the archive pattern, and each pinned file's code declares ARCHIVE_RE with it.

    `pins` maps a label to that file's text (None reads ARCHIVE_PIN_FILES from the tree); a file that cannot be read is a problem, not a skip, because a pin nobody can read pins nothing.
    """
    problems: list[str] = []
    rx = re.compile(pattern)
    problems += [
        (
            f"mapped name {name!r} is a rotation archive clone (matches {pattern}); delete it "
            f"(./run.sh rotation bws-gc --apply) and refresh the map"
        )
        for name in sorted(secrets)
        if rx.search(name)
    ]
    if pins is None:
        pins = {}
        for rel in ARCHIVE_PIN_FILES:
            try:
                pins[rel] = (ROOT / rel).read_text(encoding="utf-8")
            except OSError as exc:
                problems.append(f"cannot read {rel} ({exc}); the archive pattern pin is blind")
    # The pin is the ARCHIVE_RE declaration in each file's CODE (archive_pin_declared): a comment, docstring or trailing note quoting the literal pins nothing.
    for rel, text in pins.items():
        if not archive_pin_declared(rel, text, pattern):
            problems.append(
                f"{rel} does not declare {archive_pin_declaration(rel, pattern)!r} in code; its ARCHIVE_RE has drifted from bws_env.ARCHIVE_PATTERN"
            )
    return problems


PARKED_PIN_FILE = "scripts/ops/bws-map-refresh.py"


def parked_pin_declaration(pattern: str) -> str:
    """The declaration that pins the parked regex in the refresher (the form a problem message names)."""
    return f'PARKED_RE = re.compile(r"{pattern}")'


def supply_bound_names(supply: Path | None = None) -> tuple[dict[str, str], list[str]]:
    """({name: where} for both halves of every secret-supply spec, problems). An unreadable file is a problem, not a skip."""
    src = SUPPLY if supply is None else supply
    try:
        consumers = json.loads(src.read_text(encoding="utf-8"))["consumers"]
        items = list(consumers.items())
    except (OSError, ValueError, KeyError, TypeError, AttributeError) as exc:
        return {}, [f"cannot read the profiles in {src} ({exc}); assertion 16 is blind"]
    bound: dict[str, str] = {}
    for profile, body in items:
        if not isinstance(body, dict):
            continue
        for raw in list(body.get("required") or []) + list(body.get("optional") or []):
            spec = bws_parse_spec(str(raw))
            if spec:
                for half in spec:
                    bound.setdefault(half, f"{src.name} consumers.{profile}")
    return bound, []


def parked_problems(
    secrets: dict,
    bound: dict[str, str],
    pattern: str = BWS_ENV_PARKED_PATTERN,
    pin_text: str | None = None,
) -> list[str]:
    """Assertion 16. No mapped or bound name is parked, and the refresher's PARKED_RE is bws_env.PARKED_PATTERN.

    `bound` maps a name to where it is bound (a profile, a workflow line). `pin_text` is the refresher's text (None reads PARKED_PIN_FILE from the tree); an unreadable pin is a problem, not a skip.
    """
    rx = re.compile(pattern)
    problems = [
        f"mapped name {name!r} is a parked entry (matches {pattern}); it is a retired value, "
        f"drop it from the map (scripts/ops/bws-map-refresh.py excludes it)"
        for name in sorted(secrets)
        if rx.search(name)
    ]
    problems += [
        f"{where} binds {name!r}, a parked entry (matches {pattern}); bind the live name instead"
        for name, where in sorted(bound.items())
        if rx.search(name)
    ]
    if pin_text is None:
        try:
            pin_text = (ROOT / PARKED_PIN_FILE).read_text(encoding="utf-8")
        except OSError as exc:
            return [
                *problems,
                f"cannot read {PARKED_PIN_FILE} ({exc}); the parked pattern pin is blind",
            ]
    if not archive_pin_declared(PARKED_PIN_FILE, pin_text, pattern, symbol="PARKED_RE"):
        problems.append(
            f"{PARKED_PIN_FILE} does not declare {parked_pin_declaration(pattern)!r} in code; "
            f"its PARKED_RE has drifted from bws_env.PARKED_PATTERN"
        )
    return problems


def coverage_problems(secrets: dict, exemptions: dict, no_fetch: dict | None = None) -> list[str]:
    """Assertions 5, 6 and 7. Every one is the converse of assertion 1.

    `no_fetch` maps "<path>#<job>" to a record whose `reason` says why that ONE job must not fetch a secret it reads. Name-scoped exemptions cannot express that: the names in question are read by nearly every job in the tree.
    """
    problems: list[str] = []
    no_fetch = no_fetch or {}
    seen_no_fetch: set[str] = set()
    renames = dict(rename_pairs())
    pre_images: dict[str, list[str]] = {}
    for old, new in renames.items():
        pre_images.setdefault(new, []).append(old)

    try:
        reach = json.loads(REACH.read_text(encoding="utf-8"))["repos"]["console"]
        reachable = {k for k, v in reach.items() if isinstance(v, dict) and v.get("reachable")}
    except (OSError, ValueError, KeyError) as exc:
        return [f"cannot read {REACH.relative_to(ROOT)} ({exc}); coverage cannot be re-derived"]
    if not reachable:
        return [
            f"{REACH.relative_to(ROOT)} lists no reachable console secret; refusing to pass vacuously"
        ]

    # ---- gather every request and every DIRECT read, per job -----------------
    requested: set[str] = set()
    direct_reads = 0
    # THE SCAN'S OWN PULSE, separate from `direct_reads`. Once the last GitHub-side rename is gone (2026-09-14: BREAKPOINT_TUNNEL_TOKEN was the final one -- `github-secret-preimage.json` was itself deleted as its own docstring's documented end state), `direct_reads` legitimately reaches ZERO: every consumer reads its Bitwarden-sourced env var, none reads `secrets.X` for a mapped
    # name any more. A vacuity guard keyed on `direct_reads` cannot tell that apart from `USE_RE` silently breaking or `call_sites()` returning nothing, which is the actual failure this assertion exists to catch. This counter proves the scan MACHINERY still runs across real content -- every `secrets.X` reference the regex finds on an uncommented line, mapped or not, shadowed or not
    # -- so the guard below fires on a broken scan and stays silent on a finished migration.
    total_secret_uses = 0
    for f in call_sites():
        text = f.read_text(encoding="utf-8")
        lines = text.split("\n")
        index = job_index(lines)
        reqs_by_job: dict[str | None, set[str]] = {}
        for line_no, name, _env in parse_requests(text):
            requested.add(name)
            reqs_by_job.setdefault(job_at(index, line_no - 1), set()).add(name)
        if not index:
            continue
        # A job that CALLS a reusable workflow declares `secrets:` to pass down;
        # the callee requests them itself. Computed, never exempted -- the file-level version of this rule opens with 48 false positives.
        passthrough = {
            job_at(index, i) for i, line in enumerate(lines) if CALLS_REUSABLE_RE.match(line)
        }
        reads_by_job: dict[str | None, dict[str, int]] = {}
        for i, line in enumerate(lines):
            if line.lstrip().startswith("#"):
                continue
            for gh_name in USE_RE.findall(line):
                total_secret_uses += 1
                if gh_name in NOT_SHADOWED:
                    continue
                bw_name = renames.get(gh_name, gh_name)
                if bw_name not in secrets and gh_name not in renames:
                    continue
                reads_by_job.setdefault(job_at(index, i), {}).setdefault(bw_name, i + 1)
        for job, reads in sorted(reads_by_job.items(), key=lambda kv: kv[0] or ""):
            if job in passthrough:
                continue
            direct_reads += len(reads)
            unfetched = sorted(set(reads) - reqs_by_job.get(job, set()))
            key = f"{f.relative_to(ROOT)}#{job}"
            if key in no_fetch and unfetched:
                # Claimed AND live: the entry only stands while the job really does read something it does not fetch. The converse -- an entry naming a job with nothing left to forgive -- is reported below, not silently tolerated.
                seen_no_fetch.add(key)
                continue
            for bw_name in unfetched:
                if exemptions.get(bw_name, {}).get("kind") == "deferred":
                    continue
                problems.append(
                    f"{f.relative_to(ROOT)}:{reads[bw_name]} job {job!r} reads a secret it never "
                    f"requests ({bw_name}); at cutover that job fetches nothing for it"
                )
    if total_secret_uses == 0:
        problems.append(
            "not one `secrets.X` reference was found anywhere in the scanned workflows; "
            "the per-job scan lost its subject (broken regex, empty corpus, or a "
            "call_sites() that stopped returning files) -- ZERO direct reads of a "
            "Bitwarden-mapped name is the expected, GREEN end state once migration is "
            "complete, so this counts EVERY `secrets.X` use, mapped or not, to tell a "
            "finished migration apart from a scan that stopped running"
        )
    for key, rec in sorted(no_fetch.items()):
        # A MALFORMED ENTRY MUST REPORT, NOT CRASH. Writing the reason as a bare string
        # instead of {"reason": ...} raised AttributeError out of this gate, which reads
        # as a broken gate rather than a broken config -- and the traceback names this line, not the file the author actually edited.
        if not isinstance(rec, dict):
            problems.append(
                f"no_fetch_jobs entry {key!r} is a {type(rec).__name__}, not an object. "
                f'Write it as {{"reason": "BLOCKER: ..."}}.'
            )
            continue
        reason = rec.get("reason", "")
        if not reason.startswith("BLOCKER:") or len(reason) < 60:
            problems.append(
                f"no_fetch_jobs entry {key!r} carries no substantive reason. It must start "
                f"with 'BLOCKER:' and say what makes that job different, or the list becomes "
                f"a place to put anything inconvenient."
            )
        elif key not in seen_no_fetch:
            problems.append(
                f"no_fetch_jobs entry {key!r} forgives nothing: that job either no longer "
                f"exists or fetches everything it reads. Delete it -- an exemption that "
                f"suppresses nothing is how a list outlives its reasons."
            )

    # ---- 5. every mapped name is requested or exempt -------------------------
    for name in sorted(set(secrets) - requested):
        rec = exemptions.get(name)
        if rec is None:
            problems.append(
                f"map holds {name!r} but no call site requests it, and it carries no entry in "
                f"{EXEMPT.relative_to(ROOT)} -- the shadow proves nothing about it"
            )
            continue
        if rec.get("kind") == "no-github-twin":
            twins = [g for g in [name, *pre_images.get(name, [])] if g in reachable]
            if twins:
                problems.append(
                    f"exemption {name!r} claims no GitHub twin, but {', '.join(twins)} IS a "
                    f"console-reachable org secret -- the shadow is possible now, so add a "
                    f"request line and drop the exemption"
                )

    # ---- 7. names built at runtime by SUFFIX expansion -----------------------
    try:
        suffixes = [
            r["secretSuffix"] for r in json.loads(REGIONS.read_text(encoding="utf-8"))["regions"]
        ]
    except (OSError, ValueError, KeyError) as exc:
        return [*problems, f"cannot read region suffixes from {REGIONS.name} ({exc})"]
    fan_ins = suffixed_prefixes(DEPLOY_PY_DIR)
    for module, prefix in fan_ins:
        for suffix in suffixes:
            built = f"{prefix}_{suffix}"
            if built in secrets or built in exemptions:
                continue
            where = module.relative_to(ROOT) if module.is_relative_to(ROOT) else module
            problems.append(
                f"{where} builds {built!r} at runtime (SUFFIXED_PREFIXES "
                f"{prefix!r} + '_' + SUFFIX) and the map does not hold it -- the name appears as "
                f"a literal nowhere, so nothing else can see this"
            )
    if not fan_ins:
        problems.append(
            f"no SUFFIXED_PREFIXES fan-in found under {DEPLOY_PY_DIR.relative_to(ROOT)}; "
            f"the runtime-name scan lost its subject"
        )

    # ---- an exemption that no longer describes anything ----------------------
    built_names = {f"{prefix}_{suffix}" for _, prefix in fan_ins for suffix in suffixes}
    # Re-derived for EVERY such exemption, mapped or not. Assertion 7 used to be the only caller, and it short-circuits on `built in secrets` -- so the same kind applied to a MAPPED name was accepted on nothing but a non-empty string, making the weakest-checked kind also the one with no expiry and no worklist id. Found by audit, not by design.
    for name, rec in sorted(exemptions.items()):
        if rec.get("kind") == "superseded-at-runtime":
            problems.extend(superseded_problems(name, rec, suffixes))

    problems.extend(
        f"exemption {name!r} names nothing: it is not in the map and no deploy script builds "
        f"it. Delete it -- a stale exemption is how an allowlist stops meaning anything"
        for name in sorted(set(exemptions) - set(secrets) - built_names)
    )
    problems.extend(
        f"exemption {name!r} is unnecessary: a call site requests it, so it IS shadowed. "
        f"Delete the exemption"
        for name in sorted(set(exemptions) & requested)
    )
    return problems


def selftest() -> int:
    fixture = """\
jobs:
  x:
    steps:
      - uses: ./.github/actions/bws-secrets
        with:
          access-token: ${{ secrets.BWS_ACCESS_TOKEN }}
          secrets: |
            SELFTEST_PLAIN_NAME
            SELFTEST_ALIASED > SELFTEST_ENV_NAME   # alias

            SELFTEST_AFTER_BLANK
      - name: next step
        run: echo hi
      - uses: actions/checkout@abc
        with:
          secrets: |
            DECOY_NOT_OURS"""
    got = parse_requests(fixture)
    # SYNTHETIC names on purpose. This fixture used real ones, and secret-rename.py's table collapsed the aliased line -- the old name and its replacement are the SAME token once a collapse row applies, so the one case proving aliases parse became name-equals-env, while every assertion still passed because the `want` list was rewritten in lockstep. A control whose point survives
    # only until a find-and-replace runs is not a control. (Write
    # a retiring name in braced form, FOO_{EU,US,ASIA}, or this comment gets
    # rewritten by the rename it is describing -- which is how it read at first.)
    want = [
        (8, "SELFTEST_PLAIN_NAME", "SELFTEST_PLAIN_NAME"),
        (9, "SELFTEST_ALIASED", "SELFTEST_ENV_NAME"),
        (11, "SELFTEST_AFTER_BLANK", "SELFTEST_AFTER_BLANK"),
    ]
    ok = got == want
    print(
        f"  {'PASS' if ok else 'FAIL'}  parser reads names, aliases, skips comments/blank, ignores other actions"
    )
    if not ok:
        print(f"        got  {got}\n        want {want}")
        return 1
    # ---- assertion 7's reader, both directions -----------------------------------
    with tempfile.TemporaryDirectory() as d:
        mod = Path(d) / "deployer.py"
        mod.write_text(
            '"""SUFFIXED_PREFIXES = ("IN_A_DOCSTRING",)"""\n'
            '# SUFFIXED_PREFIXES = ("IN_A_COMMENT",)\n'
            'SUFFIXED_PREFIXES: tuple[str, ...] = (\n    "SELFTEST_FAN_IN",\n)\n'
            'def f():\n    SUFFIXED_PREFIXES = ("NESTED",)\n',
            encoding="utf-8",
        )
        got7 = [p for _, p in suffixed_prefixes(Path(d))]
        empty7 = suffixed_prefixes(Path(d) / "absent")
    ok7 = got7 == ["SELFTEST_FAN_IN"] and empty7 == []
    print(
        f"  {'PASS' if ok7 else 'FAIL'}  the fan-in reader takes the module tuple and nothing in a "
        f"docstring, comment or function"
    )
    if not ok7:
        print(f"        got {got7} / {empty7}")
        return 1

    # the failure direction must be detectable
    fake = {"secrets": {"SELFTEST_PLAIN_NAME": {"id": "x"}}}
    missing = [n for _, n, _ in got if n not in fake["secrets"]]
    ok2 = missing == ["SELFTEST_ALIASED", "SELFTEST_AFTER_BLANK"]
    print(f"  {'PASS' if ok2 else 'FAIL'}  a requested name absent from the map is reported")
    if not ok2:
        return 1

    # ---- the escape hatch's own integrity, both directions ------------------- The allowlist is the one place this gate can be talked out of a finding, so every way of writing a bad entry is planted here and required to red WITH the matching message. The clean case is required to stay silent, because "every fixture reds" is a check that cannot pass.
    def probe(doc: object) -> list[str]:
        with tempfile.TemporaryDirectory() as d:
            f = Path(d) / "ex.json"
            f.write_text(json.dumps(doc), encoding="utf-8")
            return load_exemptions(f)[1]

    clean = {
        "exemptions": {
            "A": {"kind": "no-github-twin", "reason": "r"},
            "B": {"kind": "deferred", "worklist": "abc123", "expires": "2999-01-01", "reason": "r"},
            "C": {"kind": "superseded-at-runtime", "superseded_by": "EU", "reason": "r"},
        }
    }
    cases: list[tuple[str, object, str]] = [
        (
            "an unknown kind",
            {"exemptions": {"A": {"kind": "because-i-said-so", "reason": "r"}}},
            "expected no-github-twin",
        ),
        (
            "an entry with no reason",
            {"exemptions": {"A": {"kind": "no-github-twin", "reason": "  "}}},
            "carries no reason",
        ),
        (
            "a deferral naming no worklist item",
            {"exemptions": {"A": {"kind": "deferred", "expires": "2999-01-01", "reason": "r"}}},
            "names no worklist id",
        ),
        (
            "a deferral with no expiry",
            {"exemptions": {"A": {"kind": "deferred", "worklist": "x", "reason": "r"}}},
            "no parseable `expires`",
        ),
        (
            "a deferral past its own date",
            {
                "exemptions": {
                    "A": {
                        "kind": "deferred",
                        "worklist": "x",
                        "expires": "2020-01-01",
                        "reason": "r",
                    }
                }
            },
            "EXPIRED",
        ),
        (
            "a superseded claim naming no region",
            {"exemptions": {"A": {"kind": "superseded-at-runtime", "reason": "r"}}},
            "`superseded_by`",
        ),
        ("an emptied allowlist", {"exemptions": {}}, "declares no exemptions"),
    ]
    bad = 0
    for label, doc, needle in cases:
        refusals = probe(doc)
        hit = any(needle in g for g in refusals)
        print(f"  {'PASS' if hit else 'FAIL'}  {label} is refused")
        if not hit:
            bad += 1
            print(f"        refusals {refusals}")
    refusals = probe(clean)
    ok3 = refusals == []
    print(f"  {'PASS' if ok3 else 'FAIL'}  CONTROL: a well-formed allowlist is silent")
    if not ok3:
        print(f"        refusals {refusals}")
        bad += 1

    # ---- the pre-image relation, in BOTH directions -------------------------- This is the second escape hatch, and it is younger and more dangerous than the allowlist: an allowlist entry says "do not look", while a pre-image row says "look somewhere ELSE", so a wrong row makes assertion 9 report a clean resolution for a read that resolves to nothing. Every way of writing one
    # badly is planted, and the clean case is required to stay silent.
    def probe_pre(doc: object) -> list[str]:
        with tempfile.TemporaryDirectory() as d:
            f = Path(d) / "pre.json"
            f.write_text(json.dumps(doc), encoding="utf-8")
            return load_preimage(f)[1]

    pre_cases: list[tuple[str, object, str]] = [
        (
            "a pre-image row that maps a name to itself",
            {"preimage": {"SAME_NAME": "SAME_NAME"}},
            "maps to itself",
        ),
        (
            "one GitHub name standing for two stored secrets",
            {"preimage": {"STORE_A": "GH_SHARED", "STORE_B": "GH_SHARED"}},
            "cannot stand for two",
        ),
    ]
    for label, doc, needle in pre_cases:
        refusals = probe_pre(doc)
        hit = any(needle in g for g in refusals)
        print(f"  {'PASS' if hit else 'FAIL'}  {label} is refused")
        if not hit:
            bad += 1
            print(f"        refusals {refusals}")
    ok_pre_clean = probe_pre({"preimage": {"STORE_A": "GH_OLD_A"}}) == []
    print(f"  {'PASS' if ok_pre_clean else 'FAIL'}  CONTROL: a well-formed pre-image is silent")
    if not ok_pre_clean:
        bad += 1

    # Assertion 10, both legs. A row is dead scaffold if its STORE side is not in the map (which would forgive a read resolving to nothing) or if its GITHUB side is no longer read (a finished rename left behind). Neither leg is visible to assertion 9, which is exactly why they are planted separately.
    ok10a = any(
        "the map holds no" in m
        for m in preimage_problems({"GH_OLD": "STORE_TYPO"}, {"STORE_REAL": {}}, {"GH_OLD"})
    )
    print(f"  {'PASS' if ok10a else 'FAIL'}  a pre-image row naming an unmapped secret is refused")
    if not ok10a:
        bad += 1
    ok10b = any(
        "no workflow reads" in m
        for m in preimage_problems({"GH_OLD": "STORE_REAL"}, {"STORE_REAL": {}}, set())
    )
    print(f"  {'PASS' if ok10b else 'FAIL'}  a pre-image row nothing reads any more is refused")
    if not ok10b:
        bad += 1
    ok10c = preimage_problems({"GH_OLD": "STORE_REAL"}, {"STORE_REAL": {}}, {"GH_OLD"}) == []
    print(f"  {'PASS' if ok10c else 'FAIL'}  CONTROL: a live pre-image row is silent")
    if not ok10c:
        bad += 1

    # Assertion 8's two pure-logic edges. The corpus scan itself shells out to git and is exercised against the real tree; what is pinned here is the underscore skip and the refusal to judge an empty name set -- together they are the only ways this assertion can go quiet without looking.
    only_underscore = represented_problems({"_PARKED_ON_PURPOSE": {"id": "x"}}, {})[0]
    ok5 = any("refusing to pass vacuously" in m for m in only_underscore)
    print(
        f"  {'PASS' if ok5 else 'FAIL'}  a map of only underscore names refuses rather than passing"
    )
    if not ok5:
        bad += 1

    # Assertion 12, the per-job escape hatch, in all three directions. It is the ONE place this gate forgives a job for not fetching what it reads, so a plant that survives here is a door anyone can walk through.
    real_ex = load_exemptions()[0]
    real_map = (json.loads(MAP.read_text(encoding="utf-8")) if MAP.exists() else {}).get(
        "secrets"
    ) or {}
    live_key = ".github/workflows/breakpoint.yml#session"
    weak = coverage_problems(real_map, real_ex, {live_key: {"reason": "because"}})
    ok12a = any("carries no substantive reason" in m for m in weak)
    print(f"  {'PASS' if ok12a else 'FAIL'}  a no_fetch_jobs entry with a thin reason is refused")
    if not ok12a:
        bad += 1
    dead = coverage_problems(
        real_map,
        real_ex,
        {"absent.yml#nojob": {"reason": "BLOCKER: " + "x" * 60}},
    )
    ok12b = any("forgives nothing" in m for m in dead)
    print(
        f"  {'PASS' if ok12b else 'FAIL'}  a no_fetch_jobs entry that forgives nothing is refused"
    )
    if not ok12b:
        bad += 1

    # ASSERTION 13, all four answers. It is the only check that looks at the BITWARDEN side of a read, and its failure mode is an EMPTY STRING rather than an error, so a control set that only proved the happy path would prove nothing worth having.
    good = [
        "jobs:",
        "  j:",
        "    steps:",
        "      - uses: ./.github/actions/bws-secrets",
        "        with:",
        "          secrets: |",
        "            GITHUB_APP_PRIVATE_KEY > BWS_GITHUB_APP_PRIVATE_KEY",
        "      - uses: ./.github/actions/app-token",
        "        with:",
        "          private-key: ${{ env.BWS_GITHUB_APP_PRIVATE_KEY }}",
    ]
    r13 = [
        ("read order CONTROL: a fetch above its consumer is silent", good, None),
        (
            "read order: a fetch BELOW its consumer is reported (the seven-job shape)",
            good[:3] + good[7:] + good[3:7],
            "AFTER the read",
        ),
        (
            "read order: a read with no fetch at all is reported, not read as empty",
            good[:3] + good[7:],
            "fetches it",
        ),
        (
            "read order: a fetch in ANOTHER job does not supply this one",
            [*good[:7], "  k:", "    steps:", *good[7:]],
            "fetches it",
        ),
        # The compound-expression case. Under the old whole-expression pattern this read was invisible, so the fetch below it raised nothing at all -- the check passed by not looking.
        (
            "read order: a read inside a MULTI-LINE ternary is seen",
            [
                *good[:3],
                "      - uses: ./.github/actions/x",
                "        env:",
                "          K: ${{ inputs.t == 'stable'",
                "            && env.BWS_GITHUB_APP_PRIVATE_KEY",
                "            || '' }}",
                *good[3:7],
            ],
            "AFTER the read",
        ),
    ]
    for label, doc, wanted in r13:
        refusals, seen = read_order_in(doc, "x.yml")
        ok = (
            (refusals == [] and seen == 1) if wanted is None else any(wanted in m for m in refusals)
        )
        print(f"  {'PASS' if ok else 'FAIL'}  {label}")
        if not ok:
            bad += 1
            print(f"        refusals {refusals}")

    missing_file = load_exemptions(Path("/nonexistent/ex.json"))[1]
    ok4 = any("refusing to pass vacuously" in m for m in missing_file)
    print(f"  {'PASS' if ok4 else 'FAIL'}  a missing allowlist refuses rather than passing")
    if not ok4:
        bad += 1

    # ---- assertion 14: the seller entity's fields, both directions plus vacuity ----
    #
    # Driven through the REAL function against a synthetic supply file, so each probe exercises the code path the live run takes.
    fields = [f"SELLER_F{i}" for i in range(9)]

    def seller14(bound: list[str], declared: list[str]) -> list[str]:
        with tempfile.TemporaryDirectory() as d:
            sup = Path(d) / "secret-supply.json"
            specs = ["AWS_SES_ACCESS_KEY_ID_EU > AWS_SES_ACCESS_KEY_ID", *bound]
            sup.write_text(
                json.dumps({"consumers": {name: {"optional": specs} for name in SELLER_PROFILES}}),
                encoding="utf-8",
            )
            return seller_field_problems(sup, set(declared))[0]

    checks14 = [
        (
            "CONTROL: a profile binding exactly the declared fields is silent",
            lambda: seller14(fields, fields) == [],
        ),
        (
            "14d: a profile missing one declared SELLER field is named",
            lambda: any("SELLER_F8" in m for m in seller14(fields[:-1], fields)),
        ),
        (
            "14d: a profile binding an undeclared SELLER field is named",
            lambda: any("SELLER_EXTRA" in m for m in seller14([*fields, "SELLER_EXTRA"], fields)),
        ),
        (
            "14d: a bank or invoice-footer field (SELLER_BANK_FIELDS) is not an entity field",
            lambda: seller14([*fields, *BWS_ENV_SELLER_BANK_FIELDS], fields) == [],
        ),
        (
            "14d: an aliased spec is compared by its LOCAL name",
            lambda: seller14([*fields[:-1], "SELLER_F8_EU > SELLER_F8"], fields) == [],
        ),
        (
            "14d: both sides empty REFUSES rather than passing",
            lambda: any("vacuous" in m for m in seller14([], [])),
        ),
        (
            "14d: a missing supply file refuses rather than passing",
            lambda: any(
                "blind" in m
                for m in seller_field_problems(Path("/nonexistent/supply.json"), set(fields))[0]
            ),
        ),
    ]
    for label, probe14 in checks14:
        good14 = probe14()
        print(f"  {'PASS' if good14 else 'FAIL'}  {label}")
        if not good14:
            bad += 1

    # ---- assertion 15: no archive clone mapped, and the pattern pinned verbatim ----
    pat = BWS_ENV_ARCHIVE_PATTERN
    good_pins = {
        "a.ts": archive_pin_declaration("a.ts", pat) + ";",
        "b.py": archive_pin_declaration("b.py", pat),
    }
    # The pin inside a NON-raw docstring: each backslash doubled, so the fixture parses without an
    # invalid-escape SyntaxWarning and its docstring value is still the pinned text.
    escaped_pin = good_pins["b.py"].replace("\\", "\\\\")
    checks15 = [
        (
            "CONTROL: a map without clones and with verbatim pins is silent",
            lambda: archive_clone_problems({"A_EU": {}}, pat, good_pins) == [],
        ),
        (
            "15: a mapped clone key is named",
            lambda: any(
                "A_EU__ROTATED_20260902T164500Z" in m
                for m in archive_clone_problems(
                    {"A_EU__ROTATED_20260902T164500Z": {}}, pat, good_pins
                )
            ),
        ),
        (
            "15: an unstamped suffix is NOT a clone (the match is anchored and strict)",
            lambda: (
                archive_clone_problems(
                    {"X__ROTATED_NOTATIMESTAMP": {}, "Y__ROTATED_20260902": {}}, pat, good_pins
                )
                == []
            ),
        ),
        (
            "15: a pinned file that drifted from the pattern is named",
            lambda: any(
                "b.py" in m
                for m in archive_clone_problems(
                    {},
                    pat,
                    {
                        "a.ts": good_pins["a.ts"],
                        "b.py": r"ARCHIVE_RE = re.compile(r'__ROTATED_\d+')",
                    },
                )
            ),
        ),
        (
            "15: a pin kept only in a trailing comment or a docstring is named",
            lambda: all(
                any(
                    "b.py" in m
                    for m in archive_clone_problems(
                        {}, pat, {"a.ts": good_pins["a.ts"], "b.py": body}
                    )
                )
                for body in (
                    f"RX = re.compile(r'__ROTATED_\\d+')  # {pat}",
                    f'"""\n    {escaped_pin}\n"""',
                    f'"""\n{escaped_pin}\n"""',
                    f'r"""\n    {good_pins["b.py"]}\n"""',
                    f'r"""\n{good_pins["b.py"]}\n"""',
                )
            ),
        ),
        (
            "15: a TS pin kept only inside a column-0 block comment is named",
            lambda: any(
                "a.ts" in m
                for m in archive_clone_problems(
                    {},
                    pat,
                    {"a.ts": "/*\n" + good_pins["a.ts"] + "\n*/", "b.py": good_pins["b.py"]},
                )
            ),
        ),
        (
            "15: a pin kept only in a comment is named",
            lambda: any(
                "b.py" in m
                for m in archive_clone_problems(
                    {}, pat, {"a.ts": good_pins["a.ts"], "b.py": f"# {pat}\nRX = r'__ROTATED_\\d+'"}
                )
            ),
        ),
        (
            "15: a later drifted reassignment of ARCHIVE_RE wins over an earlier verbatim pin",
            lambda: any(
                "b.py" in m
                for m in archive_clone_problems(
                    {},
                    pat,
                    {
                        "a.ts": good_pins["a.ts"],
                        "b.py": good_pins["b.py"] + "\nARCHIVE_RE = re.compile(r'__ROTATED_\\d+')",
                    },
                )
            ),
        ),
        (
            "15: a later verbatim pin wins over an earlier drifted one",
            lambda: (
                archive_clone_problems(
                    {},
                    pat,
                    {
                        "a.ts": good_pins["a.ts"],
                        "b.py": "ARCHIVE_RE = re.compile(r'x')\n" + good_pins["b.py"],
                    },
                )
                == []
            ),
        ),
        (
            "15: a `/*` inside a TS string does not swallow the real declaration",
            lambda: (
                archive_clone_problems(
                    {},
                    pat,
                    {
                        "a.ts": 'const g = "/*";\n' + good_pins["a.ts"] + "\n/* end */",
                        "b.py": good_pins["b.py"],
                    },
                )
                == []
            ),
        ),
        (
            "15: `//` inside a TS string or regex literal is not a comment",
            lambda: (
                strip_ts_comments('const a = "x//y", b = /p\\/\\/q/; // gone\nrest')
                == 'const a = "x//y", b = /p\\/\\/q/; \nrest'
            ),
        ),
        (
            "15: a declaration line inside a multi-line template literal pins nothing",
            lambda: (
                archive_clone_problems(
                    {},
                    pat,
                    {
                        "a.ts": "const doc = `\n" + good_pins["a.ts"] + "\n`;",
                        "b.py": good_pins["b.py"],
                    },
                )
                != []
            ),
        ),
        (
            "15: a division is not a regex literal, so a block comment after it is still stripped",
            lambda: (
                strip_ts_comments("const a = x / b; /* c */ const d = 1 / 2; /* e */ z")
                == "const a = x / b;  const d = 1 / 2;  z"
            ),
        ),
    ]
    for label, probe15 in checks15:
        good15 = probe15()
        print(f"  {'PASS' if good15 else 'FAIL'}  {label}")
        if not good15:
            bad += 1

    # ---- assertion 16: no mapped or bound name is parked, and the refresher pins the pattern ----
    ppat = BWS_ENV_PARKED_PATTERN
    good_pin = "import re\n" + parked_pin_declaration(ppat) + "\n"
    checks16 = [
        (
            "CONTROL: a clean map, clean bindings and a verbatim pin are silent",
            lambda: parked_problems({"A": {}}, {"A": "w.yml:1"}, ppat, good_pin) == [],
        ),
        (
            "16: a mapped parked name is named",
            lambda: any(
                "'__A_DEV'" in m for m in parked_problems({"__A_DEV": {}}, {}, ppat, good_pin)
            ),
        ),
        (
            "16: a bound parked name is named with where it is bound",
            lambda: any(
                "consumers.p" in m and "'__A_DEV'" in m
                for m in parked_problems({}, {"__A_DEV": "s.json consumers.p"}, ppat, good_pin)
            ),
        ),
        (
            "16: an archive clone is NOT a parked name (assertion 15 owns it)",
            lambda: (
                parked_problems({"__A__ROTATED_20260101T000000Z": {}}, {}, ppat, good_pin) == []
            ),
        ),
        (
            "16: a single leading underscore is not parked",
            lambda: parked_problems({"_A": {}}, {}, ppat, good_pin) == [],
        ),
        (
            "16: a drifted refresher pin is named",
            lambda: any(
                "drifted" in m
                for m in parked_problems(
                    {}, {}, ppat, 'import re\nPARKED_RE = re.compile(r"^__")\n'
                )
            ),
        ),
        (
            "16: a pin kept only in a comment is named",
            lambda: any(
                "drifted" in m
                for m in parked_problems({}, {}, ppat, "# " + parked_pin_declaration(ppat) + "\n")
            ),
        ),
        (
            "16: an unreadable supply file refuses rather than passing",
            lambda: any("blind" in m for m in supply_bound_names(Path("/nonexistent/s.json"))[1]),
        ),
    ]
    for label, probe16 in checks16:
        good16 = probe16()
        print(f"  {'PASS' if good16 else 'FAIL'}  {label}")
        if not good16:
            bad += 1
    return 1 if bad else 0


def main() -> int:
    if "--selftest" in sys.argv[1:]:
        return selftest()
    if selftest() != 0:
        print(
            "✗ instrument control failed; every verdict below would be meaningless", file=sys.stderr
        )
        return 1

    if not MAP.exists():
        print(f"✗ {MAP.relative_to(ROOT)} is missing; refusing to pass vacuously", file=sys.stderr)
        return 1
    doc = json.loads(MAP.read_text(encoding="utf-8"))
    secrets = doc.get("secrets") or {}
    problems: list[str] = []

    # 4. not vacuous
    if len(secrets) < MIN_MAP_ENTRIES:
        problems.append(
            f"map holds {len(secrets)} entries, floor is {MIN_MAP_ENTRIES} -- regenerate it, or the scan lost the file"
        )
    for name, rec in secrets.items():
        if not UUID_RE.match(str(rec.get("id", ""))):
            problems.append(f"map entry {name!r} has a malformed id {rec.get('id')!r}")

    # 3. not stale
    try:
        refreshed = dt.datetime.strptime(doc["refreshed_at"], "%Y-%m-%dT%H:%M:%SZ").replace(
            tzinfo=dt.UTC
        )
        age = (dt.datetime.now(dt.UTC) - refreshed).days
        if age > MAX_MAP_AGE_DAYS:
            problems.append(
                f"map refreshed_at is {age} days old (limit {MAX_MAP_AGE_DAYS}); regenerate from the release and pr-safe projects"
            )
    except (KeyError, ValueError) as e:
        problems.append(f"map has no parseable refreshed_at: {e}")

    # 1 + 2. every request resolves
    callers = 0
    # Assertion 16's workflow half: every name a bws-secrets step requests, with where.
    requested: dict[str, str] = {}
    workflows = sorted((ROOT / ".github" / "workflows").glob("*.yml"))
    if not workflows:
        # ZERO FILES is not "zero callers". Zero callers among real workflows is the pre-cutover state and passes with a note below; zero workflow files means the scan lost its subject entirely, and a gate that passes over an empty set is the failure mode this repo names most often. `.ci/rediacc_ci/tests/gates/test_gate_gate_anti_vacuity.py` caught exactly this on the first run: the map is copied into its empty
        # tree, so without this clause the gate exited 0 there asserting nothing.
        print(
            "✗ no workflow files under .github/workflows; refusing to pass vacuously",
            file=sys.stderr,
        )
        return 1
    # call_sites() rather than a second hand-built list: assertions 1 and 2 used to glob .github only, so .ci/breakpoint/workflow/breakpoint.yml was covered by assertion 5 and invisible to the two that check map membership and env-name shape. A gate keeping two lists of its own inputs will drift between them, which is the same defect it exists to find elsewhere.
    files = call_sites()
    for f in files:
        reqs = parse_requests(f.read_text(encoding="utf-8"))
        if reqs:
            callers += 1
        for line, name, env in reqs:
            rel = f.relative_to(ROOT)
            requested.setdefault(name, f"{rel}:{line}")
            requested.setdefault(env, f"{rel}:{line}")
            if name not in secrets:
                problems.append(
                    f"{rel}:{line} requests {name!r}, which the map does not hold -- the job would fail at run time"
                )
            if not ENV_NAME_RE.match(env):
                problems.append(f"{rel}:{line} exports to {env!r}, not a legal shell identifier")
    if callers < MIN_CALLERS:
        problems.append(f"only {callers} workflow(s) use {ACTION_REF}; floor is {MIN_CALLERS}")

    # 5, 6, 7. Coverage -- the converse direction. See the docstring.
    reads_seen = 0
    exemptions, ex_problems = load_exemptions()
    problems += ex_problems
    alias, alias_problems = load_preimage()
    problems += alias_problems
    if not ex_problems:
        problems += coverage_problems(secrets, exemptions, load_no_fetch_jobs())
        ro_problems, n_reads = read_order_problems()
        problems += ro_problems
        reads_seen = n_reads
        rep_problems, represented = represented_problems(secrets, exemptions)
        problems += rep_problems
        read_problems, n_read, read = unmapped_read_problems(secrets, exemptions, alias)
        problems += read_problems
        # 10. The scaffold does not rot. Run even when 9 found nothing: a dead row is invisible to 9 by construction (it only widens what 9 forgives).
        if not alias_problems:
            problems += preimage_problems(alias, secrets, read)
        # 11. The shadow triple agrees. Independent of everything above: it is a text property of one file, and it is the one the compare step turns into a CI failure minutes after a push.
        tri_problems, tri_files = shadow_triple_problems()
        problems += tri_problems
        # 12. Every excused mismatch is recorded, and every record is used. Also a text property, and the one that decides whether a known drift stays visible or quietly becomes permanent.
        exp_problems, n_ledger, n_excusing = expected_mismatch_problems()
        problems += exp_problems

    # 14. The seller entity's fields agree. Deliberately OUTSIDE the block above: that block is skipped when the map itself is unusable, and 14d compares `bws_env` against `secret-supply.json`, neither of which depends on the map being readable today.
    seller_problems, n_seller = seller_field_problems()
    problems += seller_problems

    # 15. No archive clone is mapped, and the archive pattern has one spelling across bws_env, the archiver and the refresher.
    problems += archive_clone_problems(secrets)

    # 16. No mapped or bound name is parked, and the refresher's PARKED_RE is bws_env's.
    bound, bound_problems = supply_bound_names()
    problems += bound_problems
    problems += parked_problems(secrets, {**requested, **bound})

    if problems:
        print(f"✗ bws map check ({len(problems)} problem(s)):", file=sys.stderr)
        for p in problems:
            print(f"    {p}", file=sys.stderr)
        return 1

    exemptions, _ = load_exemptions()
    print(
        f"✓ bws map: {len(secrets)} secret(s) mapped, {callers} caller file(s) all resolve "
        f"(floor {MIN_CALLERS}), {reads_seen} env.BWS_* read(s) each supplied by a fetch above it"
    )
    print(
        f"✓ coverage: every mapped name is requested or exempt ({len(exemptions)} exemption(s), "
        f"each kind re-derived), every job requests every ALREADY-MAPPED secret it "
        f"reads, and every "
        f"PREFIX_${{SUFFIX}} name a deploy script builds is mapped"
    )
    print(
        f"✓ represented: {represented[0]} of {represented[1]} stored name(s) appear in the "
        f"tree (console + submodules + sibling repos); the rest carry an exemption"
    )
    print(
        f"✓ reverse: all {n_read} org secret(s) a workflow reads are mapped, exempt, or "
        f"carry a pre-image row ({len(alias)} row(s)); the direction assertion 6 cannot "
        f"see, because it skips unmapped names"
    )
    print(
        f"✓ shadow triple: SHADOW_NAMES, GH_* and BWS_* name the same set in all "
        f"{tri_files} shadowed file(s) -- the compare step derives both sides by "
        f"concatenation, so a name renamed in one place and not the others fails in CI"
    )
    if alias:
        print(
            f"✓ pre-image: all {len(alias)} row(s) name a mapped secret AND a name some "
            f"workflow still reads -- none is dead scaffold. This file is temporary: it "
            f"is deleted with the org secrets."
        )
    if n_ledger:
        print(
            f"✓ expected mismatches: all {n_ledger} recorded drift(s) are excused by a workflow "
            f"({n_excusing} step(s)) and every excuse names a ledger entry with its run and its "
            f"door -- none is a blanket exemption"
        )
    print(
        f"✓ seller entity: the {n_seller} SELLER_* field(s) bws_env declares are exactly the "
        f"ones the {' and '.join(map(repr, SELLER_PROFILES))} profiles in secret-supply.json bind"
    )
    print(
        f"✓ archive clones: no mapped name matches {BWS_ENV_ARCHIVE_PATTERN}, and "
        f"{len(ARCHIVE_PIN_FILES)} file(s) declare it as ARCHIVE_RE"
    )
    print(
        f"✓ parked: no mapped, profile-bound or requested name matches {BWS_ENV_PARKED_PATTERN} "
        f"({len(bound)} profile name(s), {len(requested)} requested name(s)), and "
        f"{PARKED_PIN_FILE} declares it as PARKED_RE"
    )
    print("  Blind spot: this proves NAMES resolve. Liveness in Bitwarden is proven at run time,")
    print(
        "  where a missing UUID fails the whole fetch; an EMPTY value is the deploy scripts' job."
    )
    return 0


if __name__ == "__main__":
    from rediacc_ci.quality import gate_args

    gate_args.parse("check_bws_map.py", sys.argv[1:], switches=("--selftest",))
    sys.exit(main())
