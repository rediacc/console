"""The OpenBao secret map and its access policies: their generator (`--write`) and their gate.

    PYTHONPATH=.ci python3 -m rediacc_ci.quality.bao_map            # the gate
    PYTHONPATH=.ci python3 -m rediacc_ci.quality.bao_map --selftest # the instrument controls alone
    PYTHONPATH=.ci python3 -m rediacc_ci.quality.bao_map --write    # regenerate the map and .ci/config/bao-policies/

SPLIT BY READER (operator ruling ASKED:2026-12-10T10:31Z, agent/plans/PLAN-openbao-migration.md). A secret's KV v2 path says WHO reads it, not which Bitwarden project it came from. Every name of `.ci/config/bws-secret-map.json`, plus every name a class list below holds, is placed by the first rule that matches:

    in the `admin` list            -> admin/<NAME>              the local admin token (the release token reads the ruling's four duplicates)
    in the `archive` list          -> admin/archive/<NAME>      the local admin token ONLY: no JWT role, no CI token, not the release token
    in the `bin` list              -> admin/bin/<NAME>          the local admin token ONLY, like the archive
    in the `local` list            -> ci/local/<NAME>           the local release token
    ENTERPRISE_ name               -> enterprise/_shared/<NAME> release roles and `enterprise`
    pr-safe in bws-pr-path.json    -> ci/pr-safe/<NAME>         every role and token
    requested, no environment      -> ci/main/<NAME>            role `main` and the release roles
    requested, release envs only   -> ci/deploy/<NAME>          `release` and `release-stable`
    bound by a consumer profile    -> ci/local/<NAME>           the local release token
    anything else                  -> PENDING DECISION          no bao path, printed by name on every run

EVERY BITWARDEN NAME LANDS SOMEWHERE (operator ruling ASKED:2026-12-10T10:54Z, replacing the earlier "not migrated" state): a name kept for future use goes to `archive`, a name nothing uses to `bin`, and neither prefix is readable by any JWT role, CI token or the release token.

THE CLASS LISTS ARE THE HAND-EDITED PART. The map's `classes` block holds one plain, sorted list of names per decided class (`admin`, `archive`, `bin`, `local`). `--write` READS them from the committed map and writes them back sorted; every other block is generated. Moving a name is moving one line between lists: out of `archive` into `local`, out of the pending set into `bin`, and so on. A listed name wins over the derived rules, so a listed name a workflow or a profile still reads makes rules 2 and 3 red rather than being overridden in silence.

"Requested" means a `secrets:` line of a `./.github/actions/bws-secrets` or `./.github/actions/bao-secrets` step in any workflow or action file (the `workflows.call_sites` corpus); the step's job's `environment:` decides main against deploy. "Consumer profile" means `.ci/config/secret-supply.json` `consumers`; only the STORE half of a `STORE > LOCAL` spec counts. Per-company enterprise roles are out of scope (the same ruling); `enterprise/<id>/*` is unchanged.

ONE SOURCE, THREE RENDERINGS. The map's `scopes`, `grants`, `roles`, `token_roles` and `local_tokens` blocks are generated from the constants below; the HCL policies and the role JSON under `.ci/config/bao-policies/` are rendered from those blocks, never typed. Nothing here is applied to the live server: `PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_policies apply --as root --write` writes the rendered policies there.

WHAT THE GATE ASSERTS
  1. every NAME a bao-secrets step requests is mapped, and its env name is a legal shell identifier;
  2. a bao-secrets step's credential can read every name it requests: a `role` is a declared JWT role whose policies read each path and whose bound environment is the job's own, and a `token` is BAO_PR_TOKEN, whose token role's policy reads only ci/pr-safe/;
  3. each consumer profile's local token kind (`admin` for a `token_file` admin profile, else `release`) has a policy that reads every name the profile binds;
  4. no name sits in two class lists, a listed name outside the admin, archive and bin lists is a Bitwarden name or one that `classes.openbao_only` names, and every name is mapped or pending (never silently absent);
  5. every map path is the one its class demands;
  6. every archive and bin path is readable by the local admin policy and by no other policy;
  7. the map equals what the generator produces now, and every file under .ci/config/bao-policies/ equals what the renderer produces (a missing, changed or extra file is red);
  8. the doors (`classes.doors`, below) are well formed: each listed test profile exists and reads with the release token, no hand-listed test name is root material or an admin name, the production door reads and writes exactly what the local release token does, and the test door writes nothing and reads no whole prefix;
  9. nothing is vacuous: at least MIN_MAP_ENTRIES mapped names, MIN_REQUESTED_NAMES requested names and MIN_PROFILES profiles, since a generator that sees no workflow would push every name into the pending set and still agree with itself.

TWO DOORS FOR AGENTS (operator rulings ASKED:2026-12-31T13:06Z and ASKED:2026-12-31T13:13Z). `rediacc_ci.ops.bao_door` mints a short token on the token role `agent-test` or `agent-production`. The policy `agent-production` is the local release token's, admin duplicates included. The policy `agent-test` reads exact paths only: the names a profile listed in `classes.doors.test_profiles` binds, and the names of `classes.doors.test_names`. A name that no such profile binds is production, so a new name and a new profile start outside the test door. The gate prints the names of the test door that production uses too.

PENDING IS REPORTED, NOT RED. A pending name has no bao path (the safe direction: nothing is copied), and the gate prints every one by name on every run until a class list takes it. The operator asked for that state while the per-name trace runs.

DELIBERATELY NOT ASSERTED: that a path or a policy is live in OpenBao. That needs a token, and a gate that needs a token degrades to "passed" wherever the token is absent; liveness is proven at run time, where a missing path fails the step naming it, and `PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_policies check` reads the live policies and token bindings against this rendering.

Control-first: `selftest()` plants each defect in memory and requires a finding for it, and requires the clean fixture to produce none, before any verdict on the tree.

---- gate ----
step: OpenBao secret map
needs: none
selftest: true
lane: quality-security
why: the OpenBao secret map and its rendered policies equal what the generator
     derives from the Bitwarden names, the workflow requests, the consumer profiles
     and the hand-edited class lists, and every requesting step's credential reads
     every name it asks for.
---- end gate ----
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
from pathlib import Path
from typing import Any

from rediacc_ci import workflows
from rediacc_ci.controls import plant
from rediacc_ci.core import bao_env
from rediacc_ci.quality import seams
from rediacc_ci.well_known import BAO_ORIGIN, GH_REPO

_SEAM = seams.scratch_root("BAO_MAP_ROOT", os.environ.get("BAO_MAP_ROOT"))
ROOT = _SEAM or Path(__file__).resolve().parents[3]
MAP_REL = ".ci/config/bao-secret-map.json"
BWS_MAP_REL = ".ci/config/bws-secret-map.json"
PR_PATH_REL = ".ci/config/bws-pr-path.json"
SUPPLY_REL = ".ci/config/secret-supply.json"
POLICY_DIR_REL = ".ci/config/bao-policies"
ACTION_REF = "./.github/actions/bao-secrets"
BWS_REF = "./.github/actions/bws-secrets"
ADDR = BAO_ORIGIN
FIELD = "value"
MOUNTS = ["ci", "admin", "enterprise"]
REPOSITORY = GH_REPO
MAIN_REF = "refs/heads/main"
PR_PATH_GITHUB_NAME = "BAO_PR_TOKEN"
ENTERPRISE_PREFIX = "ENTERPRISE_"
MIN_MAP_ENTRIES = 30
MIN_REQUESTED_NAMES = 10
MIN_PROFILES = 3
ENV_NAME_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")
RULING = "operator rulings ASKED:2026-12-10T10:31Z and ASKED:2026-12-10T10:54Z (agent/plans/PLAN-openbao-migration.md): secrets go into OpenBao split by who reads them; every Bitwarden name lands somewhere, a name kept for future use under admin/archive/ and an unused one under admin/bin/, both readable with the admin token only; per-company enterprise roles are decided by a later review."

PR_SAFE = "ci/pr-safe/"
MAIN = "ci/main/"
DEPLOY = "ci/deploy/"
LOCAL = "ci/local/"
ADMIN = "admin/"
ARCHIVE = "admin/archive/"
BIN = "admin/bin/"
SEALED = (ARCHIVE, BIN)
SHARED = "enterprise/_shared/"
COMPANY = "enterprise/"

# The hand-edited class lists, in precedence order, and the prefix each places its names under.
CLASS_PREFIX = {"admin": ADMIN, "archive": ARCHIVE, "bin": BIN, "local": LOCAL}
# Class lists that may hold a name the Bitwarden release map does not (the admin project's own names).
OFF_MAP_CLASSES = ("admin", "archive", "bin")
# The ruling's four admin duplicates the local release token also reads, while they sit in the `admin` list.
RELEASE_READS_ADMIN = (
    "AWS_OPS_ACCESS_KEY_ID",
    "AWS_OPS_SECRET_ACCESS_KEY",
    "CF_EMAIL",
    "CF_GLOBAL_API_KEY",
)
# A name OpenBao alone holds has no row in the Bitwarden map, so it sits in the `admin` list, or in the `local` list when the test door reads it too; these `admin` names are read by a release profile all the same, each with its reason.
RELEASE_READS_OWN = {
    "ANTHROPIC_API_KEY_PRODUCTION": "a production deploy of the proxy uploads it as the Worker secret AI_ANTHROPIC_KEY (profile deploy-proxy)",
}

LOCAL_RELEASE = "local-release"
LOCAL_ADMIN = "local-admin"
AGENT_TEST = bao_env.DOOR_POLICIES["test"]
AGENT_PRODUCTION = bao_env.DOOR_POLICIES["production"]
DOOR_OPENER = "door-opener"
# The production door is the local release token for an hour: every block that names one names the other.
RELEASE_HOLDERS = [LOCAL_RELEASE, AGENT_PRODUCTION]
DOOR_RULING = "operator rulings ASKED:2026-12-31T13:06Z and ASKED:2026-12-31T13:13Z: an agent reaches the store through a door a person opened, `test` for up to 12 hours or `production` for up to one."
# What never enters the test door by hand. A listed test profile that binds one brings it in, and the policy file shows it.
ROOT_MATERIAL_RE = re.compile(
    r"ROOT_PASSWORD|ROOT_TOTP_SEED|ROOT_API_TOKEN_(?!BENCH).*|.*_PRIVATE_KEY|.*ESCROW.*|LINODE_.*"
)
PR_POLICY = "pr-safe"
ALL_POLICIES = (
    "pr-safe",
    "pr-minter",
    "main",
    "release",
    "release-stable",
    "enterprise",
    *RELEASE_HOLDERS,
    LOCAL_ADMIN,
)

# prefix -> which policies read it, which write it (data create/update, metadata read/list) and which may delete (data and metadata). A policy reads a path when ANY prefix granting it matches.
SCOPES = {
    PR_SAFE: {
        "why": "Names a pull-request job may read: BAO_PR_TOKEN's token role reads only this prefix, and every other policy reads it too.",
        "read": list(ALL_POLICIES),
        "write": RELEASE_HOLDERS,
        "delete": [],
    },
    MAIN: {
        "why": "Release-only names a job with no `environment:` requests (ops-*, ci, ct, ci-quality, cd-stage): the JWT role `main` (ref main, no environment) and the release roles.",
        "read": ["main", "release", "release-stable", *RELEASE_HOLDERS],
        "write": RELEASE_HOLDERS,
        "delete": [],
    },
    DEPLOY: {
        "why": "Names requested only by jobs under the release or release-stable environment.",
        "read": ["release", "release-stable", *RELEASE_HOLDERS],
        "write": RELEASE_HOLDERS,
        "delete": [],
    },
    LOCAL: {
        "why": "Names no workflow requests that a consumer profile binds or the `local` list holds: the local release token only, no JWT role.",
        "read": RELEASE_HOLDERS,
        "write": RELEASE_HOLDERS,
        "delete": [],
    },
    ADMIN: {
        "why": "The `admin` list: the local admin token only. The release token reads the ruling's four duplicates by exact path (`grants`).",
        "read": [LOCAL_ADMIN],
        "write": [LOCAL_ADMIN],
        "delete": [LOCAL_ADMIN],
    },
    ARCHIVE: {
        "why": "The `archive` list: retired names kept readable with the local admin token only; no grant may name a path here.",
        "read": [LOCAL_ADMIN],
        "write": [LOCAL_ADMIN],
        "delete": [LOCAL_ADMIN],
    },
    BIN: {
        "why": "The `bin` list: names nothing uses, kept readable with the local admin token only; no grant may name a path here.",
        "read": [LOCAL_ADMIN],
        "write": [LOCAL_ADMIN],
        "delete": [LOCAL_ADMIN],
    },
    SHARED: {
        "why": "Enterprise names every company shares (ENTERPRISE_ prefix): the release roles, `enterprise`, and the local release token (deploy-workers binds ENTERPRISE_LOOKUP_PEPPER). The local admin token writes them, as it does under enterprise/.",
        "read": ["release", "release-stable", *RELEASE_HOLDERS],
        "write": [LOCAL_ADMIN],
        "delete": [],
    },
    COMPANY: {
        "why": "Company secrets at enterprise/<id>/<KEY> and the shared prefix above: the `enterprise` role reads them, the local admin token writes and tears them down. Unchanged by the ruling.",
        "read": ["enterprise", LOCAL_ADMIN],
        "write": [LOCAL_ADMIN],
        "delete": [LOCAL_ADMIN],
    },
}

# Non-KV grants a policy needs: the minter creates tokens on the pr-safe token role, the opener on the two door roles. The opener renews and looks up itself through its own policy, because it is made without `default`. It revokes nothing: a window token revokes itself, which `default` lets it do, so `close` needs no opener.
EXTRA_GRANTS = {
    "pr-minter": [("auth/token/create/pr-safe", ["update"])],
    DOOR_OPENER: [
        ("auth/token/create/" + AGENT_TEST, ["update"]),
        ("auth/token/create/" + AGENT_PRODUCTION, ["update"]),
        ("auth/token/lookup-self", ["read"]),
        ("auth/token/renew-self", ["update"]),
    ],
}


def _role(policies: list[str], claims: dict, subject: str = "") -> dict:
    doc = {
        "role_type": "jwt",
        "bound_audiences": [ADDR],
        "user_claim": "sub",
        "bound_claims_type": "string",
        "bound_claims": {"repository": REPOSITORY, **claims},
        "token_policies": policies,
        "token_ttl": 900,
        "token_max_ttl": 900,
    }
    if subject:
        doc["bound_subject"] = subject
    return doc


MAIN_SUBJECT = "repo:%s:ref:%s" % (REPOSITORY, MAIN_REF)

# JWT roles on auth/gha. `environment` in bound_claims ties a role to a job's environment; `bound_subject` on the bare ref subject refuses every job that HAS an environment, since GitHub then puts the environment in `sub`.
ROLES = {
    "main": _role(["main"], {"ref": MAIN_REF}, MAIN_SUBJECT),
    "release": _role(["release"], {"ref": MAIN_REF, "environment": "release"}),
    "release-stable": _role(["release-stable"], {"ref": MAIN_REF, "environment": "release-stable"}),
    "enterprise": _role(
        ["enterprise"],
        {
            "environment": "release-stable",
            "workflow_ref": "%s/.github/workflows/cd-enterprise-release.yml@%s"
            % (REPOSITORY, MAIN_REF),
        },
    ),
    "pr-minter": _role(
        ["pr-minter"],
        {
            "ref": MAIN_REF,
            "workflow_ref": "%s/.github/workflows/ops-bao-pr-token.yml@%s" % (REPOSITORY, MAIN_REF),
        },
        MAIN_SUBJECT,
    ),
}

# auth/token/roles: the role BAO_PR_TOKEN is minted on (decision D1 on OB4: 2 h, orphan, non-renewable).
PR_MINT_ROLE = "pr-safe"


def _token_role(policy: str, max_ttl: int) -> dict:
    return {
        "allowed_policies": [policy],
        "orphan": True,
        "renewable": False,
        "token_explicit_max_ttl": max_ttl,
        "token_type": "service",
    }


TOKEN_ROLES = {
    PR_MINT_ROLE: _token_role(PR_POLICY, 7200),
    AGENT_TEST: _token_role(AGENT_TEST, 12 * 3600),
    AGENT_PRODUCTION: _token_role(AGENT_PRODUCTION, 3600),
}

# The local 0600 token files (`rediacc_ci.core.bao_env.TOKEN_FILES`) and the policy each one's token carries.
LOCAL_TOKENS = {
    "release": {"file": "bao-release-token", "policy": LOCAL_RELEASE},
    "admin": {"file": "bao-admin-token", "policy": LOCAL_ADMIN},
    "pr": {"file": "bao-pr-token", "policy": PR_POLICY},
}

WHY = [
    "Which OpenBao KV v2 path each secret NAME is read from (%s, field `value` of the latest version), and who may read it."
    % BAO_ORIGIN,
    ".github/actions/bao-secrets and rediacc_ci.core.bao_env translate NAME -> path through this file, so workflows name secrets, never paths.",
    "`classes` is the ONE hand-edited block: one plain sorted list per decided class (admin, archive, bin, local), plus `reasons`, a NAME -> one-line reason for every archive and bin name (the gate refuses one without; `PYTHONPATH=.ci python3 -m rediacc_ci.core.bao_env classes archive|bin|admin|all` lists them), and `openbao_only`, the names OpenBao alone holds, which every Bitwarden writer refuses, and `doors`: `test_profiles` and `test_names` decide what the test door reads, and `enforced` true stops the old release token file from being read. Move a name by moving its line, then run `PYTHONPATH=.ci python3 -m rediacc_ci.quality.bao_map --write`.",
    "Everything else is GENERATED, never hand-edited: derived from `classes`, .ci/config/bws-secret-map.json (the names), .ci/config/bws-pr-path.json (the pr-safe class), the bws-secrets and bao-secrets requests of every workflow (with each job's environment) and the consumer profiles of .ci/config/secret-supply.json; .ci/config/bao-policies/ is rendered from the blocks below.",
    "Split by reader (operator ruling ASKED:2026-12-10T10:31Z): ci/pr-safe/ (every role), ci/main/ (role `main` and the release roles), ci/deploy/ (release roles only), ci/local/ (the local release token only), admin/, admin/archive/ (kept for future use) and admin/bin/ (unused), all three the local admin token's, enterprise/_shared/ and enterprise/<id>/.",
    "`pending` lists the names nothing reads and no class list holds yet: no bao path, printed by the gate on every run until a list takes them.",
    "`scopes` maps each prefix to the policies that read, write and delete under it; `grants` adds exact-path reads; `roles` are the JWT roles on auth/gha, `token_roles` the token roles, `local_tokens` the policy each local token file carries.",
    "`mounts` lists the KV v2 mounts; a path's mount is the longest one that prefixes it.",
]


def _load(rel: str, root: Path | None = None) -> dict:
    path = (root or ROOT) / rel
    with path.open(encoding="utf-8") as fh:
        doc = json.load(fh)
    if not isinstance(doc, dict):
        msg = "%s is not a JSON object" % rel
        raise TypeError(msg)
    return doc


# ------------------------------------------------------------------ requests


def parse_requests(text: str, ref: str = ACTION_REF) -> list[dict]:
    """One dict per `uses: <ref>` step: `line`, `token` (the `token:` input text), `role`, and `names` [(line, name, env)]. A hand parser over the fixed step shape, like check:ci-bws-map's."""
    lines = text.split("\n")
    steps: list[dict] = []
    for i, line in enumerate(lines):
        m = re.match(r"^(\s*)(-\s+)?uses:\s*" + re.escape(ref) + r"\s*(#.*)?$", line)
        if not m:
            continue
        # The step's own keys sit at the indentation of `uses:` (after the dash, if any); walk back to the step's dash and forward to the next sibling.
        key_indent = len(m.group(1)) + len(m.group(2) or "")
        start = i
        if not m.group(2):
            while start > 0 and not re.match(r"^\s*-\s", lines[start]):
                start -= 1
        step: dict[str, Any] = {"line": i + 1, "token": "", "role": "", "names": []}
        j = start + 1 if start != i else i + 1
        while j < len(lines):
            raw = lines[j]
            if raw.strip() and (len(raw) - len(raw.lstrip(" "))) < key_indent:
                break
            tm = re.match(r"^\s*(token|role):\s*(.*?)\s*$", raw)
            if tm:
                step[tm.group(1)] = re.sub(r"\s+#.*$", "", tm.group(2))
            sm = re.match(r"^(\s*)secrets:\s*\|\s*$", raw)
            if sm:
                base = len(sm.group(1))
                k = j + 1
                while k < len(lines):
                    body = lines[k]
                    if body.strip() == "":
                        k += 1
                        continue
                    if len(body) - len(body.lstrip(" ")) <= base:
                        break
                    item = re.sub(r"#.*$", "", body).strip()
                    if item:
                        name, _, env = item.partition(">")
                        step["names"].append((k + 1, name.strip(), (env or name).strip()))
                    k += 1
                j = k
                continue
            j += 1
        steps.append(step)
    return steps


def _job_envs(doc: object) -> dict[str, str]:
    """job id -> its `environment:` name ("" for none); a mapping-form environment contributes its `name`."""
    jobs = doc.get("jobs") if isinstance(doc, dict) else None
    out: dict[str, str] = {}
    for job_id, body in (jobs or {}).items():
        env = body.get("environment") if isinstance(body, dict) else None
        if isinstance(env, dict):
            env = env.get("name")
        out[str(job_id)] = str(env or "")
    return out


def _parse_envs(rel: str, text: str) -> dict[str, str]:
    try:
        return _job_envs(workflows.parse(text))
    except ValueError as exc:  # UnsupportedYAMLError and WorkflowParseError are both ValueErrors
        msg = "%s does not parse (%s); its requests cannot be placed" % (rel, exc)
        raise ValueError(msg) from None


def file_requests(rel: str, text: str) -> list[dict]:
    """Every bws-secrets and bao-secrets step of one file, each with `file`, `ref`, `job` and `environment` added. Raises ValueError when the file does not parse, since a skipped file would move its names silently."""
    if BWS_REF not in text and ACTION_REF not in text:
        return []
    envs = _parse_envs(rel, text)
    index = workflows.job_index(text.split("\n"))
    out = []
    for ref in (BWS_REF, ACTION_REF):
        for step in parse_requests(text, ref):
            job = workflows.job_at(index, step["line"] - 1) or ""
            out.append(
                {**step, "file": rel, "ref": ref, "job": job, "environment": envs.get(job, "")}
            )
    return out


def collect_requests(root: Path | None = None) -> list[dict]:
    base = root or ROOT
    out: list[dict] = []
    for path in workflows.call_sites(base):
        out += file_requests(str(path.relative_to(base)), path.read_text(encoding="utf-8"))
    return out


def profile_names(consumers: dict) -> dict[str, list[str]]:
    """profile -> every STORE name it binds, required and optional."""
    out: dict[str, list[str]] = {}
    for pname, body in consumers.items():
        if not isinstance(body, dict):
            continue
        specs = list(body.get("required") or []) + list(body.get("optional") or [])
        out[pname] = [str(s).partition(">")[0].strip() for s in specs if str(s).strip()]
    return out


def token_kind(body: dict) -> str:
    return "admin" if str(body.get("token_file") or "") == bao_env.ADMIN_PROFILE_FILE else "release"


# ------------------------------------------------------------------ generator


def normalize_classes(raw: object) -> dict[str, list[str]]:
    """The class lists as given, each sorted and de-duplicated WITHIN itself (a name in two lists is kept in both, for rule 4 to name)."""
    raw = raw if isinstance(raw, dict) else {}
    return {c: sorted({str(n) for n in (raw.get(c) or []) if str(n)}) for c in CLASS_PREFIX}


def normalize_openbao_only(raw: object) -> list[str]:
    """`classes.openbao_only`: the names OpenBao alone holds, sorted. It places nothing: each name sits in a class list or is placed by the rules like any other. A missing or misshapen list counts as empty here; `openbao_only_shape` is what refuses it, in the gate and before a write."""
    return [] if openbao_only_shape(raw) else sorted(bao_env.openbao_only({"classes": raw}))


def openbao_only_shape(raw: object) -> list[str]:
    """Why `classes.openbao_only` is no list of names (missing, a bare string, ...), as the writers of Bitwarden would refuse it; empty when it is one."""
    try:
        bao_env.openbao_only({"classes": raw})
    except bao_env.RefusalError as exc:
        return [
            "%s; every Bitwarden writer refuses until it is. Restore it from git (an empty list is written as [])"
            % exc
        ]
    return []


def normalize_reasons(raw: object) -> dict[str, str]:
    """`classes.reasons`: NAME -> one-line reason, sorted by name; a non-string or blank reason is kept as an empty string so the gate can name it."""
    raw = raw.get("reasons") if isinstance(raw, dict) else None
    raw = raw if isinstance(raw, dict) else {}
    return {str(n): (r.strip() if isinstance(r, str) else "") for n, r in sorted(raw.items())}


def malformed_reasons(raw: object) -> list[str]:
    """What `normalize_reasons` will blank or drop from the committed `classes` block, one line each, so `--write` can say so before it rewrites the file."""
    if not isinstance(raw, dict) or "reasons" not in raw:
        return []
    reasons = raw["reasons"]
    if not isinstance(reasons, dict):
        return [
            "`classes.reasons` is not a NAME -> reason object; it is dropped and every reason is lost"
        ]
    return [
        "the reason for %s is not a string; it is written back as an empty string" % n
        for n, r in sorted(reasons.items())
        if not isinstance(r, str)
    ]


def normalize_doors(raw: object) -> dict[str, Any]:
    """`classes.doors` with both lists sorted. `enforced` is kept as written, for rule 8 to name when it is no yes or no; a missing one is false."""
    doors = raw.get("doors") if isinstance(raw, dict) else None
    doors = doors if isinstance(doors, dict) else {}
    out: dict[str, Any] = {"enforced": doors.get("enforced", False)}
    for key in ("test_names", "test_profiles"):
        listed = doors.get(key)
        out[key] = sorted({str(n) for n in listed}) if isinstance(listed, list) else []
    return out


def door_grants(doors: dict, consumers: dict, secrets: dict[str, str]) -> list[dict]:
    """One exact read per path of the test door. A profile that is not listed, or reads with the admin token, adds nothing, and an archive or bin path is never one."""
    bound = {
        n
        for pname, names in profile_names(consumers).items()
        if pname in doors["test_profiles"] and token_kind(consumers[pname]) == "release"
        for n in names
    }
    return [
        {
            "path": secrets[n],
            "read": [AGENT_TEST],
            "why": "the test door: %s"
            % ("bound by a test profile" if n in bound else "listed in classes.doors.test_names"),
        }
        for n in sorted(bound | set(doors["test_names"]))
        if n in secrets and not secrets[n].startswith(SEALED)
    ]


def committed_classes(root: Path | None = None) -> dict:
    """The committed `classes` block as written (lists and `reasons`), for the generator to normalize."""
    try:
        raw = _load(MAP_REL, root).get("classes")
    except (OSError, ValueError, TypeError):
        return {}
    return raw if isinstance(raw, dict) else {}


def place(name: str, listed: str, pr_class: str, envs: set[str], profiled: bool) -> str | None:
    """The prefix a name lives under, or None for pending."""
    if listed:
        return CLASS_PREFIX[listed]
    if name.startswith(ENTERPRISE_PREFIX):
        return SHARED
    if pr_class == "pr-safe":
        return PR_SAFE
    if "" in envs:
        return MAIN
    if envs:
        return DEPLOY
    if profiled:
        return LOCAL
    return None


def _mount_split(path: str) -> tuple[str, str]:
    mount = max((m for m in MOUNTS if path == m or path.startswith(m + "/")), key=len, default="")
    if not mount:
        msg = "%s is under no mount of %s" % (path, MOUNTS)
        raise ValueError(msg)
    return mount, path[len(mount) + 1 :]


def generate(
    bws_map: dict,
    pr_path: dict,
    requests: list[dict] | None = None,
    consumers: dict | None = None,
    classes: dict | None = None,
) -> dict:
    """The map document. `requests`, `consumers` and `classes` default to the tree under ROOT: the workflow requests, the secret-supply.json profiles and the committed map's hand-edited class lists."""
    if requests is None:
        requests = collect_requests()
    if consumers is None:
        consumers = _load(SUPPLY_REL).get("consumers") or {}
    raw_classes = classes if classes is not None else committed_classes()
    lists = normalize_classes(raw_classes)
    reasons = normalize_reasons(raw_classes)
    first_list: dict[str, str] = {}
    for cls in CLASS_PREFIX:
        for n in lists[cls]:
            first_list.setdefault(n, cls)
    pr_classes = pr_path.get("names") or {}
    envs: dict[str, set[str]] = {}
    for step in requests:
        for _line, name, _env in step["names"]:
            envs.setdefault(name, set()).add(step["environment"])
    profiled = {n for names in profile_names(consumers).values() for n in names}
    secrets: dict[str, str] = {}
    pending: list[str] = []
    for name in sorted(set(bws_map.get("secrets") or {}) | set(first_list)):
        pr_class = str((pr_classes.get(name) or {}).get("class") or "")
        prefix = place(
            name, first_list.get(name, ""), pr_class, envs.get(name, set()), name in profiled
        )
        if prefix is None:
            pending.append(name)
        else:
            secrets[name] = prefix + name
    scopes = {
        prefix: {
            "why": body["why"],
            "names": sum(1 for p in secrets.values() if p.rsplit("/", 1)[0] + "/" == prefix),
            "read": body["read"],
            "write": body["write"],
            "delete": body["delete"],
        }
        for prefix, body in SCOPES.items()
    }
    grants = [
        {
            "path": secrets[n],
            "read": RELEASE_HOLDERS,
            "why": "the ruling grants the local release token these admin duplicates while they sit in the admin list; release-token profiles bind them",
        }
        for n in RELEASE_READS_ADMIN
        if secrets.get(n) == ADMIN + n
    ]
    grants += [
        {"path": secrets[n], "read": RELEASE_HOLDERS, "why": why}
        for n, why in RELEASE_READS_OWN.items()
        if secrets.get(n) == ADMIN + n
    ]
    # The admin token reads, besides admin/ and enterprise/, exactly the paths its own profiles bind outside them (ci/local/ stays the release token's otherwise).
    stub = {"scopes": scopes, "grants": grants}
    admin_paths = sorted(
        {
            secrets[n]
            for pname, names in profile_names(consumers).items()
            if token_kind(consumers[pname]) == "admin"
            for n in names
            if n in secrets and LOCAL_ADMIN not in bao_env.policies_reading(stub, secrets[n])
        }
    )
    grants += [
        {
            "path": p,
            "read": [LOCAL_ADMIN],
            "why": "bound by a token_file admin profile in secret-supply.json",
        }
        for p in admin_paths
    ]
    doors = normalize_doors(raw_classes)
    grants += door_grants(doors, consumers, secrets)
    return {
        "$why": WHY,
        "addr": ADDR,
        "field": FIELD,
        "mounts": MOUNTS,
        "ruling": RULING,
        "classes": {
            **lists,
            "doors": doors,
            "openbao_only": normalize_openbao_only(raw_classes),
            "reasons": reasons,
        },
        "pending": pending,
        "scopes": scopes,
        "grants": grants,
        "roles": ROLES,
        "token_roles": TOKEN_ROLES,
        "local_tokens": LOCAL_TOKENS,
        "secrets": secrets,
    }


def render(doc: dict) -> str:
    return json.dumps(doc, indent=2) + "\n"


def _hcl(policy: str, doc: dict) -> str:
    caps: dict[str, set[str]] = {}
    for prefix, body in (doc.get("scopes") or {}).items():
        mount, rest = _mount_split(prefix.rstrip("/"))
        data = "%s/data/%s*" % (mount, rest + "/" if rest else "")
        meta = "%s/metadata/%s*" % (mount, rest + "/" if rest else "")
        if policy in body.get("read", []):
            caps.setdefault(data, set()).add("read")
        if policy in body.get("write", []):
            caps.setdefault(data, set()).update(("create", "read", "update"))
            caps.setdefault(meta, set()).update(("read", "list"))
        if policy in body.get("delete", []):
            caps.setdefault(data, set()).add("delete")
            caps.setdefault(meta, set()).update(("read", "list", "delete"))
    for grant in doc.get("grants") or []:
        if policy in grant.get("read", []):
            mount, rest = _mount_split(grant["path"])
            caps.setdefault("%s/data/%s" % (mount, rest), set()).add("read")
    for path, extra in EXTRA_GRANTS.get(policy, []):
        caps.setdefault(path, set()).update(extra)
    order = ["create", "read", "update", "delete", "list"]
    out = [
        "# GENERATED by `PYTHONPATH=.ci python3 -m rediacc_ci.quality.bao_map --write` from the scopes and grants of %s; never hand-edited."
        % MAP_REL,
        "# Policy `%s`. %s"
        % (
            policy,
            DOOR_RULING if policy in (AGENT_TEST, AGENT_PRODUCTION, DOOR_OPENER) else RULING,
        ),
        "",
    ]
    for path in sorted(caps):
        listed = ", ".join('"%s"' % c for c in order if c in caps[path])
        out += ['path "%s" {' % path, "  capabilities = [%s]" % listed, "}", ""]
    return "\n".join(out)


def render_policy_files(doc: dict) -> dict[str, str]:
    """POLICY_DIR_REL-relative path -> text, for every policy, JWT role and token role."""
    files: dict[str, str] = {}
    policies = sorted(
        {
            p
            for body in (doc.get("scopes") or {}).values()
            for key in ("read", "write", "delete")
            for p in body.get(key, [])
        }
        | {p for g in doc.get("grants") or [] for p in g.get("read", [])}
        | {p for r in (doc.get("roles") or {}).values() for p in r.get("token_policies", [])}
        | ({DOOR_OPENER} if AGENT_TEST in (doc.get("token_roles") or {}) else set())
    )
    for policy in policies:
        files["policies/%s.hcl" % policy] = _hcl(policy, doc)
    for name, body in sorted((doc.get("roles") or {}).items()):
        files["roles/%s.json" % name] = json.dumps(body, indent=2, sort_keys=True) + "\n"
    for name, body in sorted((doc.get("token_roles") or {}).items()):
        files["token-roles/%s.json" % name] = json.dumps(body, indent=2, sort_keys=True) + "\n"
    return files


def committed_policy_files(root: Path | None = None) -> dict[str, str]:
    base = (root or ROOT) / POLICY_DIR_REL
    if not base.is_dir():
        return {}
    return {
        str(p.relative_to(base)): p.read_text(encoding="utf-8")
        for p in sorted(base.rglob("*"))
        if p.is_file()
    }


def write_all(doc: dict, root: Path | None = None) -> int:
    base = root or ROOT
    (base / MAP_REL).write_text(render(doc), encoding="utf-8")
    pdir = base / POLICY_DIR_REL
    wanted = render_policy_files(doc)
    for rel in committed_policy_files(base):
        if rel not in wanted:
            (pdir / rel).unlink()
    for rel, text in wanted.items():
        (pdir / rel).parent.mkdir(parents=True, exist_ok=True)
        (pdir / rel).write_text(text, encoding="utf-8")
    return len(wanted)


# ------------------------------------------------------------------ rules


def _listed(doc: dict) -> dict[str, list[str]]:
    return normalize_classes(doc.get("classes"))


def _where_listed(doc: dict, name: str) -> str:
    return next((c for c, names in _listed(doc).items() if name in names), "")


def _role_env(role: dict) -> str:
    return str((role.get("bound_claims") or {}).get("environment") or "")


def _absent_hint(doc: dict, name: str) -> str:
    if name in (doc.get("pending") or []):
        return "it is pending decision: put it in a class list and run --write"
    return "add it to %s, then run --write" % BWS_MAP_REL


def _step_credential(
    step: dict, doc: dict, job: str, job_env: str, where: str
) -> tuple[list[str], str, list[str]]:
    """(policies, credential label, problems) for one bao-secrets step's `role` or `token`."""
    roles = doc.get("roles") or {}
    if step["token"] and step["role"]:
        return [], "", ["%s: a bao-secrets step passes both `role` and `token`" % where]
    if step["token"]:
        if PR_PATH_GITHUB_NAME not in step["token"]:
            return (
                [],
                "",
                [
                    "%s: `token: %s` is not admitted; the only token input is ${{ secrets.%s }} (token role %s)"
                    % (where, step["token"], PR_PATH_GITHUB_NAME, PR_MINT_ROLE)
                ],
            )
        pr = (doc.get("token_roles") or {}).get(PR_MINT_ROLE, {}).get("allowed_policies") or []
        return list(pr), PR_PATH_GITHUB_NAME, []
    if not step["role"]:
        return [], "", []
    role = roles.get(step["role"])
    if role is None:
        return (
            [],
            "",
            [
                "%s: role %r is not a JWT role of %s (declared: %s)"
                % (where, step["role"], MAP_REL, ", ".join(sorted(roles)))
            ],
        )
    problems = []
    if _role_env(role) != job_env:
        problems.append(
            "%s: role %s binds environment %r but job %s runs under %r; the OIDC login is refused"
            % (where, step["role"], _role_env(role) or "(none)", job or "?", job_env or "(none)")
        )
    return list(role.get("token_policies") or []), "role %s" % step["role"], problems


def request_problems(rel: str, text: str, doc: dict) -> tuple[list[str], int]:
    """Rules 1 and 2 over the bao-secrets steps of one file."""
    problems: list[str] = []
    count = 0
    secrets = doc.get("secrets") or {}
    try:
        envs = _parse_envs(rel, text)
    except ValueError as exc:
        return [str(exc)], 0
    index = workflows.job_index(text.split("\n"))
    for step in parse_requests(text):
        job = workflows.job_at(index, step["line"] - 1) or ""
        policies, credential, found = _step_credential(
            step, doc, job, envs.get(job, ""), "%s:%d" % (rel, step["line"])
        )
        problems += found
        if not step["names"]:
            problems.append("%s:%d: a bao-secrets step requests no secrets" % (rel, step["line"]))
        for line, name, env in step["names"]:
            count += 1
            path = secrets.get(name)
            if not path:
                problems.append(
                    "%s:%d: %s is not in %s (%s)"
                    % (rel, line, name, MAP_REL, _absent_hint(doc, name))
                )
                continue
            if not ENV_NAME_RE.match(env):
                problems.append("%s:%d: %r is not a legal env name" % (rel, line, env))
            readers = bao_env.policies_reading(doc, path)
            if credential and not set(policies) & readers:
                problems.append(
                    "%s:%d: %s is read with %s (policies %s), which cannot read %s; readers: %s"
                    % (
                        rel,
                        line,
                        name,
                        credential,
                        ", ".join(policies) or "none",
                        path,
                        ", ".join(sorted(readers)) or "none",
                    )
                )
    return problems, count


def consumer_problems(doc: dict, consumers: dict) -> list[str]:
    """Rule 3: each profile's local token kind reads every name the profile binds."""
    problems: list[str] = []
    secrets = doc.get("secrets") or {}
    tokens = doc.get("local_tokens") or {}
    for pname, names in sorted(profile_names(consumers).items()):
        kind = token_kind(consumers[pname])
        policy = str((tokens.get(kind) or {}).get("policy") or "")
        for name in names:
            path = secrets.get(name)
            if not path:
                problems.append(
                    "%s: profile %s binds %s, which has no OpenBao path (%s)"
                    % (SUPPLY_REL, pname, name, _absent_hint(doc, name))
                )
                continue
            readers = bao_env.policies_reading(doc, path)
            if policy not in readers:
                problems.append(
                    "%s: profile %s reads with the local %s token (policy %s), which cannot read %s at %s; readers: %s"
                    % (
                        SUPPLY_REL,
                        pname,
                        kind,
                        policy or "none",
                        name,
                        path,
                        ", ".join(sorted(readers)) or "none",
                    )
                )
    return problems


def coverage_problems(doc: dict, bws_map: dict) -> list[str]:
    """Rule 4. A `local` name that Bitwarden does not hold passes only when `classes.openbao_only` names it."""
    problems: list[str] = []
    lists = _listed(doc)
    alone = set(normalize_openbao_only(doc.get("classes")))
    bws = set(bws_map.get("secrets") or {})
    seen: dict[str, str] = {}
    for cls, names in lists.items():
        for n in names:
            if n in seen:
                problems.append(
                    "%s: %s is in both the %s and the %s class lists" % (MAP_REL, n, seen[n], cls)
                )
            seen.setdefault(n, cls)
            if n not in bws and cls not in OFF_MAP_CLASSES and n not in alone:
                problems.append(
                    "%s: %s is in the %s list but not in %s" % (MAP_REL, n, cls, BWS_MAP_REL)
                )
    secrets = set(doc.get("secrets") or {})
    pending = set(doc.get("pending") or [])
    problems.extend(
        "%s: %s is neither mapped, listed nor pending: run --write" % (MAP_REL, n)
        for n in sorted((bws | set(seen)) - secrets - pending)
    )
    problems.extend(
        "%s: %s is pending and also mapped or listed" % (MAP_REL, n)
        for n in sorted(pending & (secrets | set(seen)))
    )
    return problems


def placement_problems(doc: dict, pr_path: dict) -> list[str]:
    """Rule 5: each path is the one its class demands."""
    problems: list[str] = []
    pr_classes = pr_path.get("names") or {}
    for name, path in sorted((doc.get("secrets") or {}).items()):
        cls = _where_listed(doc, name)
        if cls:
            allowed: tuple[str, ...] = (CLASS_PREFIX[cls],)
        elif name.startswith(ENTERPRISE_PREFIX):
            allowed = (SHARED,)
        elif str((pr_classes.get(name) or {}).get("class") or "") == "pr-safe":
            allowed = (PR_SAFE,)
        else:
            allowed = (MAIN, DEPLOY, LOCAL)
        if not any(path == a + name for a in allowed):
            problems.append(
                "%s: %s must live at %s, not %r"
                % (MAP_REL, name, " or ".join(a + name for a in allowed), path)
            )
    return problems


def archive_problems(doc: dict) -> list[str]:
    """Rule 6: archive and bin paths are readable by the local admin policy and by nothing else."""
    problems: list[str] = []
    for name, path in sorted((doc.get("secrets") or {}).items()):
        if not path.startswith(SEALED):
            continue
        readers = bao_env.policies_reading(doc, path)
        if readers != {LOCAL_ADMIN}:
            problems.append(
                "%s: sealed %s at %s is readable by %s; an archive or bin path is readable with the local admin token only"
                % (MAP_REL, name, path, ", ".join(sorted(readers)) or "nothing")
            )
    return problems


def openbao_only_problems(doc: dict, bws_map: dict) -> list[str]:
    """Rule 10: `classes.openbao_only` is a list of names; a name held by OpenBao alone has a path there, not a retired one, and the Bitwarden map does not hold it."""
    held = bws_map.get("secrets") or {}
    problems = openbao_only_shape(doc.get("classes"))
    for name in normalize_openbao_only(doc.get("classes")):
        lead = "%s: %s is listed as held by OpenBao alone and" % (MAP_REL, name)
        path = str((doc.get("secrets") or {}).get(name) or "")
        if not path:
            problems.append("%s has no path; put it in a class list" % lead)
        elif path.startswith(BIN):
            problems.append("%s sits under %s, where retired names go" % (lead, BIN))
        if name in held:
            problems.append(
                "%s %s holds it too; a private key lives in OpenBao only (operator, 2026-12-24)"
                % (lead, BWS_MAP_REL)
            )
    return problems


def door_problems(doc: dict, consumers: dict) -> list[str]:
    """Rule 8."""
    lead = "%s: classes.doors" % MAP_REL
    classes = doc.get("classes")
    raw = classes.get("doors") if isinstance(classes, dict) else None
    problems = []
    if not isinstance(raw, dict) or not isinstance(raw.get("enforced"), bool):
        problems.append("%s.enforced is not true or false" % lead)
    problems += [
        "%s.%s is not a list" % (lead, key)
        for key in ("test_names", "test_profiles")
        if not isinstance(raw, dict) or not isinstance(raw.get(key), list)
    ]
    doors = normalize_doors(classes)
    for pname in doors["test_profiles"]:
        if not isinstance(consumers.get(pname), dict):
            problems.append(
                "%s.test_profiles names %s, which is no profile of %s" % (lead, pname, SUPPLY_REL)
            )
        elif token_kind(consumers[pname]) != "release":
            problems.append(
                "%s.test_profiles names %s, which reads with the admin token; the doors stand in for the release token only"
                % (lead, pname)
            )
    secrets = doc.get("secrets") or {}
    for name in doors["test_names"]:
        path = str(secrets.get(name) or "")
        if not path:
            problems.append("%s.test_names names %s, which has no path" % (lead, name))
        elif ROOT_MATERIAL_RE.fullmatch(name) or path.startswith(ADMIN):
            problems.append(
                "%s.test_names names %s (%s); root material and admin names do not enter the test door by hand"
                % (lead, name, path)
            )
    for prefix, body in (doc.get("scopes") or {}).items():
        for key in ("read", "write", "delete"):
            held = body.get(key) or []
            if AGENT_TEST in held:
                problems.append(
                    "%s: scope %s lets the test door %s the whole prefix; it reads exact paths only"
                    % (MAP_REL, prefix, key)
                )
            if (LOCAL_RELEASE in held) != (AGENT_PRODUCTION in held):
                problems.append(
                    "%s: scope %s: %s differs between %s and %s"
                    % (MAP_REL, prefix, key, LOCAL_RELEASE, AGENT_PRODUCTION)
                )
    problems.extend(
        "%s: the grant on %s differs between %s and %s"
        % (MAP_REL, g.get("path"), LOCAL_RELEASE, AGENT_PRODUCTION)
        for g in doc.get("grants") or []
        if (LOCAL_RELEASE in (g.get("read") or [])) != (AGENT_PRODUCTION in (g.get("read") or []))
    )
    return problems


def test_door_names(doc: dict) -> list[str]:
    return sorted(
        n
        for n, path in (doc.get("secrets") or {}).items()
        if AGENT_TEST in bao_env.policies_reading(doc, path)
    )


def shared_with_production(doc: dict, consumers: dict) -> list[str]:
    """The names of the test door that production uses too: placed outside ci/local/, or bound by a profile that is no test profile."""
    tests = normalize_doors(doc.get("classes"))["test_profiles"]
    elsewhere = {
        n for pname, names in profile_names(consumers).items() if pname not in tests for n in names
    }
    return [
        n for n in test_door_names(doc) if n in elsewhere or not doc["secrets"][n].startswith(LOCAL)
    ]


def reason_problems(doc: dict) -> list[str]:
    """Rule 9: every archive and bin name carries a one-line reason in `classes.reasons`, and no reason names a name outside those two lists."""
    listed = _listed(doc)
    sealed = sorted(set(listed["archive"]) | set(listed["bin"]))
    reasons = normalize_reasons(doc.get("classes"))
    problems = [
        "%s: %s is in the %s list with no reason in classes.reasons; say in one line why it is kept or retired"
        % (MAP_REL, name, "archive" if name in listed["archive"] else "bin")
        for name in sealed
        if not reasons.get(name)
    ]
    problems.extend(
        "%s: classes.reasons names %s, which is in neither the archive nor the bin list; delete the reason or list the name"
        % (MAP_REL, name)
        for name in sorted(set(reasons) - set(sealed))
    )
    return problems


def map_problems(doc: dict, fresh: dict) -> list[str]:
    """Rules 7 (map half) and 9 (map floor)."""
    secrets = doc.get("secrets")
    if not isinstance(secrets, dict) or len(secrets) < MIN_MAP_ENTRIES:
        n = len(secrets) if isinstance(secrets, dict) else 0
        return [
            "%s holds %d name(s), fewer than the floor of %d; refusing to pass vacuously"
            % (MAP_REL, n, MIN_MAP_ENTRIES)
        ]
    if doc == fresh:
        return []
    stale = sorted(set(fresh["secrets"]) ^ set(secrets))
    moved = sorted(
        n for n in set(fresh["secrets"]) & set(secrets) if fresh["secrets"][n] != secrets[n]
    )
    blocks = sorted(
        k for k in set(fresh) | set(doc) if k != "secrets" and fresh.get(k) != doc.get(k)
    )
    was, now = set(doc.get("pending") or []), set(fresh.get("pending") or [])
    pend = ["%s -> pending" % n for n in sorted(now - was)] + [
        "%s leaves pending" % n for n in sorted(was - now)
    ]
    detail = ", ".join(
        stale
        + ["%s -> %s" % (n, fresh["secrets"][n]) for n in moved]
        + pend
        + ["block " + b for b in blocks]
    )
    return [
        "%s is stale against its inputs (%s); run `PYTHONPATH=.ci python3 -m rediacc_ci.quality.bao_map --write`. A moved name moves in the live store too."
        % (MAP_REL, detail)
    ]


def policy_file_problems(doc: dict, committed: dict[str, str]) -> list[str]:
    """Rule 7 (policy half): the committed files equal the rendering of the committed map."""
    wanted = render_policy_files(doc)
    problems = [
        "%s/%s is missing; run --write" % (POLICY_DIR_REL, rel)
        for rel in sorted(set(wanted) - set(committed))
    ]
    problems.extend(
        "%s/%s is rendered from nothing in %s; delete it or run --write"
        % (POLICY_DIR_REL, rel, MAP_REL)
        for rel in sorted(set(committed) - set(wanted))
    )
    problems.extend(
        "%s/%s differs from its rendering; it is generated, run --write" % (POLICY_DIR_REL, rel)
        for rel in sorted(set(wanted) & set(committed))
        if wanted[rel] != committed[rel]
    )
    return problems


def floor_problems(requests: list[dict], consumers: dict) -> list[str]:
    problems = []
    requested = {n for s in requests for _l, n, _e in s["names"]}
    if len(requested) < MIN_REQUESTED_NAMES:
        problems.append(
            "the generator sees %d requested name(s) across the workflows, fewer than the floor of %d; it is not seeing the tree, and every name would fall to pending"
            % (len(requested), MIN_REQUESTED_NAMES)
        )
    if len(profile_names(consumers)) < MIN_PROFILES:
        problems.append(
            "%s holds %d consumer profile(s), fewer than the floor of %d"
            % (SUPPLY_REL, len(profile_names(consumers)), MIN_PROFILES)
        )
    return problems


# ------------------------------------------------------------------ selftest

SELFTEST_YAML = """\
jobs:
  a:
    environment:
      name: release
    steps:
      - uses: ./.github/actions/bao-secrets
        with:
          role: release
          secrets: |
            DEP_1 > OUT
            PR_1   # comment
      - run: true
  b:
    steps:
      - name: pr
        uses: ./.github/actions/bao-secrets
        with:
          token: ${{ secrets.BAO_PR_TOKEN }}
          secrets: |
            PR_1
  c:
    steps:
      - uses: ./.github/actions/bws-secrets
        with:
          access-token: ${{ secrets.BWS_ACCESS_TOKEN }}
          secrets: |
            MAIN_1
      - uses: ./.github/actions/bao-secrets
        with:
          role: main
          secrets: |
            MAIN_1
"""


def _selftest_inputs() -> tuple[dict, dict, list[dict], dict, dict]:
    rel = ["REL_%02d" % i for i in range(MIN_MAP_ENTRIES)]
    extra = (
        "PR_1",
        "DEP_1",
        "MAIN_1",
        "ENTERPRISE_X",
        "UNUSED_1",
        "UNUSED_2",
        "OLD_1",
        "KEEP_1",
        "CF_EMAIL",
    )  # UNUSED_1 is binned, UNUSED_2 pending
    bws: dict[str, Any] = {"secrets": {n: {} for n in (*rel, *extra)}}
    prp = {"names": {"PR_1": {"class": "pr-safe"}}}
    requests = file_requests("f.yml", SELFTEST_YAML)
    # Enough requested names for the floor: a no-environment bws step asking for ten REL names.
    requests.append(
        {
            "line": 1,
            "token": "",
            "role": "",
            "names": [(1, n, n) for n in rel[:MIN_REQUESTED_NAMES]],
            "file": "g.yml",
            "ref": BWS_REF,
            "job": "x",
            "environment": "",
        }
    )
    consumers = {
        "dev": {"why": "f", "required": [rel[20], "CF_EMAIL > CF"], "optional": [rel[21]]},
        "rot": {
            "why": "f",
            "token_file": bao_env.ADMIN_PROFILE_FILE,
            "required": ["CF_ROTATION_TOKEN", rel[22]],
            "optional": [],
        },
        "e2e": {"why": "f", "required": [], "optional": [*rel[10:20], *rel[23:]]},
    }
    classes = {
        "admin": ["CF_EMAIL", "CF_ROTATION_TOKEN"],
        "archive": ["OLD_1"],
        "bin": ["UNUSED_1"],
        "local": ["KEEP_1"],
        "doors": {"enforced": False, "test_names": ["KEEP_1"], "test_profiles": ["dev"]},
        "openbao_only": ["CF_ROTATION_TOKEN"],
        "reasons": {"OLD_1": "kept for a later reader", "UNUSED_1": "retired with its service"},
    }
    return bws, prp, requests, consumers, classes


def _copy(doc: object) -> dict:
    return json.loads(json.dumps(doc))


def _controls_placement(fx: tuple, good: dict) -> list[str]:
    """The generator's own answers on the fixture: parser, environments, placement, class moves, grants."""
    bws, prp, requests, consumers, classes = fx
    failures = []
    steps = parse_requests(SELFTEST_YAML)
    if [s["names"] for s in steps] != [
        [(10, "DEP_1", "OUT"), (11, "PR_1", "PR_1")],
        [(20, "PR_1", "PR_1")],
        [(32, "MAIN_1", "MAIN_1")],
    ]:
        failures.append("parser: read %s from the fixture" % [s["names"] for s in steps])
    seen_envs = [(r["ref"], r["environment"]) for r in file_requests("f.yml", SELFTEST_YAML)]
    if [e for _r, e in seen_envs] != ["", "release", "", ""]:
        failures.append("environments: read %s" % seen_envs)
    want = {
        "PR_1": PR_SAFE + "PR_1",
        "DEP_1": DEPLOY + "DEP_1",
        "MAIN_1": MAIN + "MAIN_1",
        "REL_20": LOCAL + "REL_20",
        "KEEP_1": LOCAL + "KEEP_1",
        "ENTERPRISE_X": SHARED + "ENTERPRISE_X",
        "CF_EMAIL": ADMIN + "CF_EMAIL",
        "CF_ROTATION_TOKEN": ADMIN + "CF_ROTATION_TOKEN",
        "OLD_1": ARCHIVE + "OLD_1",
        "UNUSED_1": BIN + "UNUSED_1",
    }
    got = {n: good["secrets"].get(n) for n in want}
    if got != want:
        failures.append("placement: %s, want %s" % (got, want))
    if good["pending"] != ["UNUSED_2"]:
        failures.append("classes: pending is %s, want only UNUSED_2" % good["pending"])
    if not any(g["path"] == LOCAL + "REL_22" and LOCAL_ADMIN in g["read"] for g in good["grants"]):
        failures.append("grants: the admin profile's ci/local name gave local-admin no exact read")
    if [g["path"] for g in good["grants"] if LOCAL_RELEASE in g["read"]] != [ADMIN + "CF_EMAIL"]:
        failures.append(
            "grants: the release token's admin reads are %s" % [g["path"] for g in good["grants"]]
        )
    door = ["CF_EMAIL", "KEEP_1", "REL_20", "REL_21"]
    if test_door_names(good) != door:
        failures.append("test door: reads %s, want %s" % (test_door_names(good), door))
    if shared_with_production(good, consumers) != ["CF_EMAIL"]:
        failures.append(
            "test door: shared with production %s" % shared_with_production(good, consumers)
        )
    opened = _copy(consumers)
    opened["fresh"] = {"why": "f", "required": ["REL_25"], "optional": []}
    if test_door_names(generate(bws, prp, requests, opened, classes)) != door:
        failures.append("test door: a new profile nobody listed changed what it reads")
    moved = _copy(classes)
    moved["archive"].remove("OLD_1")
    moved["local"].append("OLD_1")
    moved["bin"].remove("UNUSED_1")
    moved["archive"].append("UNUSED_1")
    after = generate(bws, prp, requests, consumers, moved)["secrets"]
    if (after.get("OLD_1"), after.get("UNUSED_1")) != (LOCAL + "OLD_1", ARCHIVE + "UNUSED_1"):
        failures.append(
            "classes: moving OLD_1 archive->local and UNUSED_1 bin->archive gave %s, %s"
            % (after.get("OLD_1"), after.get("UNUSED_1"))
        )
    return failures


def _door_plants() -> list[tuple[str, Any, str]]:
    """(label, edit of the map, needle): one planted defect per clause of rule 8."""

    def doors(**kw):
        return lambda d: d["classes"]["doors"].update(kw)

    return [
        ("door switch no yes or no", doors(enforced="no"), "enforced is not true or false"),
        ("door profiles as a string", doors(test_profiles="dev"), "test_profiles is not a list"),
        ("door ghost profile", doors(test_profiles=["ghost"]), "ghost, which is no profile"),
        ("door admin profile", doors(test_profiles=["rot"]), "rot, which reads with the admin"),
        ("door ghost name", doors(test_names=["GHOST_1"]), "GHOST_1, which has no path"),
        ("door admin name", doors(test_names=["CF_EMAIL"]), "CF_EMAIL (admin/CF_EMAIL)"),
        (
            "door root material",
            lambda d: (
                d["secrets"].update(ROOT_API_TOKEN_EU=LOCAL + "ROOT_API_TOKEN_EU"),
                d["classes"]["doors"].update(test_names=["ROOT_API_TOKEN_EU"]),
            ),
            "ROOT_API_TOKEN_EU (ci/local/",
        ),
        (
            "test door prefix",
            lambda d: d["scopes"][LOCAL].update(read=[*RELEASE_HOLDERS, AGENT_TEST]),
            "lets the test door read the whole prefix",
        ),
        (
            "production door wider",
            lambda d: d["scopes"][ADMIN]["read"].append(AGENT_PRODUCTION),
            "scope admin/: read differs",
        ),
        (
            "production door grant",
            lambda d: d["grants"].append({"path": ADMIN + "X", "read": [AGENT_PRODUCTION]}),
            "the grant on admin/X differs",
        ),
    ]


def _controls_rules(fx: tuple, good: dict) -> list[tuple[str, list[str], str | None]]:
    """(label, findings, needle) per control: the clean fixture (needle None) and one planted defect per rule clause."""
    bws, prp, requests, consumers, classes = fx

    def req(text: str) -> list[str]:
        return request_problems("f.yml", text, good)[0]

    def doc_with(edit) -> dict:
        planted = _copy(good)
        edit(planted)
        return planted

    def supply_with(edit) -> dict:
        planted = _copy(consumers)
        edit(planted)
        return planted

    files = render_policy_files(good)
    grown = _copy(bws)
    grown["secrets"]["NEW_1"] = {}
    deployed = [
        *requests,
        {**requests[-1], "names": [(1, "REL_20", "REL_20")], "environment": "release"},
    ]
    y = SELFTEST_YAML
    return [
        ("clean requests", req(y), None),
        ("clean consumers", consumer_problems(good, consumers), None),
        ("clean coverage", coverage_problems(good, bws), None),
        ("clean placement", placement_problems(good, prp), None),
        ("clean archive", archive_problems(good), None),
        ("clean reasons", reason_problems(good), None),
        ("clean openbao-only", openbao_only_problems(good, bws), None),
        (
            "openbao-only as a bare string",
            openbao_only_problems(
                doc_with(lambda d: d["classes"].update(openbao_only="CF_ROTATION_TOKEN")), bws
            ),
            "classes.openbao_only",
        ),
        (
            "openbao-only name Bitwarden holds too",
            openbao_only_problems(
                doc_with(lambda d: d["classes"]["openbao_only"].append("KEEP_1")), bws
            ),
            "KEEP_1",
        ),
        (
            "openbao-only name without a path",
            openbao_only_problems(
                doc_with(lambda d: d["classes"]["openbao_only"].append("GHOST_1")), bws
            ),
            "GHOST_1",
        ),
        (
            "archive name without a reason",
            reason_problems(doc_with(lambda d: d["classes"]["reasons"].pop("OLD_1"))),
            "OLD_1",
        ),
        (
            "bin name with a blank reason",
            reason_problems(doc_with(lambda d: d["classes"]["reasons"].update(UNUSED_1="  "))),
            "UNUSED_1",
        ),
        (
            "reason for a name in neither list",
            reason_problems(doc_with(lambda d: d["classes"]["reasons"].update(KEEP_1="x"))),
            "KEEP_1",
        ),
        ("clean doors", door_problems(good, consumers), None),
        *(
            (label, door_problems(doc_with(edit), consumers), needle)
            for label, edit, needle in _door_plants()
        ),
        ("clean map", map_problems(good, good), None),
        ("clean policy files", policy_file_problems(good, files), None),
        ("clean floors", floor_problems(requests, consumers), None),
        # Rule 1.
        ("unmapped", req(plant(y, "PR_1   #", "NOPE_9   #")), "NOPE_9"),
        (
            "bin unreadable by CI",
            req(plant(y, "PR_1   #", "UNUSED_1   #")),
            "UNUSED_1 is read with role release",
        ),
        ("pending", req(plant(y, "PR_1   #", "UNUSED_2   #")), "pending decision"),
        ("bad env", req(plant(y, "> OUT", "> 9BAD")), "9BAD"),
        # Rule 2.
        (
            "pr token",
            req(plant(y, "            PR_1\n  c:", "            MAIN_1\n  c:")),
            "MAIN_1 is read with BAO_PR_TOKEN",
        ),
        (
            "main role reads deploy",
            req(
                plant(
                    y,
                    "role: main\n          secrets: |\n            MAIN_1",
                    "role: main\n          secrets: |\n            DEP_1",
                )
            ),
            "DEP_1 is read with role main",
        ),
        (
            "archive unreadable by CI",
            req(plant(y, "            DEP_1 > OUT", "            OLD_1 > OUT")),
            "OLD_1 is read with role release",
        ),
        ("role environment", req(plant(y, "role: release", "role: main")), "binds environment"),
        ("undeclared role", req(plant(y, "role: release", "role: superuser")), "superuser"),
        (
            "foreign token",
            req(plant(y, "secrets.BAO_PR_TOKEN", "secrets.OTHER_TOKEN")),
            "not admitted",
        ),
        # Rule 3.
        (
            "profile token",
            consumer_problems(
                good, supply_with(lambda c: c["dev"]["required"].append("CF_ROTATION_TOKEN"))
            ),
            "CF_ROTATION_TOKEN at admin/",
        ),
        (
            "profile unmapped",
            consumer_problems(good, supply_with(lambda c: c["e2e"]["optional"].append("UNUSED_2"))),
            "UNUSED_2",
        ),
        (
            "profile reads bin",
            consumer_problems(good, supply_with(lambda c: c["e2e"]["optional"].append("UNUSED_1"))),
            "UNUSED_1 at admin/bin/",
        ),
        # Rule 4.
        (
            "two lists",
            coverage_problems(doc_with(lambda d: d["classes"]["local"].append("OLD_1")), bws),
            "OLD_1 is in both",
        ),
        (
            "off-map listed",
            coverage_problems(doc_with(lambda d: d["classes"]["local"].append("GHOST_1")), bws),
            "GHOST_1 is in the local list but not in",
        ),
        (
            "off-map listed beside another name of OpenBao alone",
            coverage_problems(
                doc_with(
                    lambda d: (
                        d["classes"]["local"].extend(["GHOST_1", "ALONE_1"]),
                        d["classes"]["openbao_only"].append("ALONE_1"),
                    )
                ),
                bws,
            ),
            "GHOST_1 is in the local list but not in",
        ),
        (
            "forgotten",
            coverage_problems(doc_with(lambda d: d.update(pending=[])), bws),
            "UNUSED_2 is neither mapped, listed nor pending",
        ),
        # Rule 5.
        (
            "class mismatch",
            placement_problems(
                doc_with(lambda d: d["secrets"].update(REL_03=PR_SAFE + "REL_03")), prp
            ),
            "REL_03",
        ),
        (
            "admin placement",
            placement_problems(
                doc_with(lambda d: d["secrets"].update(CF_EMAIL=MAIN + "CF_EMAIL")), prp
            ),
            "CF_EMAIL",
        ),
        (
            "enterprise placement",
            placement_problems(
                doc_with(lambda d: d["secrets"].update(ENTERPRISE_X=DEPLOY + "ENTERPRISE_X")), prp
            ),
            "ENTERPRISE_X",
        ),
        # Rule 6: a grant, or a scope reader, opening the archive.
        (
            "archive grant",
            archive_problems(
                doc_with(
                    lambda d: d["grants"].append(
                        {"path": ARCHIVE + "OLD_1", "read": [LOCAL_RELEASE], "why": "x"}
                    )
                )
            ),
            "OLD_1 at admin/archive/OLD_1 is readable by local-admin, local-release",
        ),
        (
            "archive scope",
            archive_problems(doc_with(lambda d: d["scopes"][ADMIN]["read"].append("release"))),
            "OLD_1",
        ),
        (
            "bin scope",
            archive_problems(doc_with(lambda d: d["scopes"][BIN]["read"].append("main"))),
            "UNUSED_1 at admin/bin/UNUSED_1 is readable by local-admin, main",
        ),
        # Rule 7.
        ("stale", map_problems(good, generate(grown, prp, requests, consumers, classes)), "NEW_1"),
        (
            "stale move",
            map_problems(good, generate(bws, prp, deployed, consumers, classes)),
            "REL_20 -> ci/deploy/REL_20",
        ),
        (
            "policy edited",
            policy_file_problems(
                good,
                {
                    **files,
                    "policies/main.hcl": files["policies/main.hcl"].replace(
                        "ci/data/main/*", "ci/data/*"
                    ),
                },
            ),
            "policies/main.hcl differs",
        ),
        (
            "policy extra",
            policy_file_problems(good, {**files, "policies/root.hcl": "x"}),
            "root.hcl is rendered from nothing",
        ),
        (
            "policy missing",
            policy_file_problems(good, {k: v for k, v in files.items() if k != "roles/main.json"}),
            "roles/main.json is missing",
        ),
        # Rule 9.
        ("vacuous map", map_problems({"secrets": {}}, good), "floor"),
        ("vacuous requests", floor_problems(requests[:1], consumers), "requested name(s)"),
        ("vacuous profiles", floor_problems(requests, {}), "consumer profile(s)"),
    ]


def selftest() -> int:
    fx = _selftest_inputs()
    good = generate(*fx)
    failures = _controls_placement(fx, good)
    controls = _controls_rules(fx, good)
    for label, problems, needle in controls:
        if needle is None and problems:
            failures.append("%s: the clean fixture produced findings: %s" % (label, problems))
        if needle is not None and not any(needle in p for p in problems):
            failures.append(
                "%s: the planted defect produced no finding naming %r (got %s)"
                % (label, needle, problems)
            )
    for f in failures:
        print("✗ selftest: %s" % f, file=sys.stderr)
    if not failures:
        planted = sum(1 for _l, _p, n in controls if n is not None)
        print(
            "✓ selftest: parser, placement, class moves and %d planted defects behave (each planted defect named, the clean fixture silent)"
            % planted
        )
    return 1 if failures else 0


# ------------------------------------------------------------------ main


def _verdict(
    doc: dict, fresh: dict, bws_map: dict, pr_path: dict, consumers: dict
) -> tuple[list[str], int, int]:
    problems = map_problems(doc, fresh)
    if not problems or "fewer than the floor" not in problems[0]:
        problems += coverage_problems(doc, bws_map)
        problems += placement_problems(doc, pr_path)
        problems += archive_problems(doc)
        problems += reason_problems(doc)
        problems += openbao_only_problems(doc, bws_map)
        problems += consumer_problems(doc, consumers)
        problems += door_problems(doc, consumers)
        problems += policy_file_problems(doc, committed_policy_files())
    requested = 0
    callers = 0
    for path in workflows.call_sites(ROOT):
        text = path.read_text(encoding="utf-8")
        if ACTION_REF not in text:
            continue
        found, n = request_problems(str(path.relative_to(ROOT)), text, doc)
        problems += found
        requested += n
        callers += 1 if n else 0
    return problems, requested, callers


def parse_args(argv: list[str]) -> argparse.Namespace:
    """The gate's arguments. An unknown one exits 2 naming it, so a typo for `--write` never runs the gate and reports its plain verdict. A prefix is unknown too (`allow_abbrev=False`): argparse would otherwise take `--writ` as `--write` and regenerate the map."""
    parser = argparse.ArgumentParser(
        prog="bao_map",
        description="The OpenBao secret map and its policies: the gate.",
        allow_abbrev=False,
    )
    parser.add_argument("--selftest", action="store_true", help="run the instrument controls alone")
    parser.add_argument(
        "--write", action="store_true", help="regenerate the map and the policy files"
    )
    return parser.parse_args(argv)


def main(argv: list[str]) -> int:
    args = parse_args(argv)
    if args.selftest:
        return selftest()
    try:
        bws_map = _load(BWS_MAP_REL)
        pr_path = _load(PR_PATH_REL)
        consumers = _load(SUPPLY_REL).get("consumers") or {}
        requests = collect_requests()
    except (OSError, ValueError, TypeError) as exc:
        print("✗ cannot read the records the map derives from: %s" % exc, file=sys.stderr)
        return 1
    floors = floor_problems(requests, consumers)
    if floors:
        for p in floors:
            print("✗ %s" % p, file=sys.stderr)
        return 1
    fresh = generate(bws_map, pr_path, requests, consumers)
    if args.write:
        misshapen = openbao_only_shape(committed_classes())
        if misshapen:
            # Written back it would be an empty list, and the names it held would be lost.
            print("✗ nothing was written: %s" % misshapen[0], file=sys.stderr)
            return 1
        for note in malformed_reasons(committed_classes()):
            print("! %s: %s" % (MAP_REL, note), file=sys.stderr)
        if len(fresh["secrets"]) < MIN_MAP_ENTRIES:
            print("✗ refusing a vacuous map: %d names" % len(fresh["secrets"]), file=sys.stderr)
            return 1
        n = write_all(fresh)
        print(
            "wrote %s (%d names mapped, %d pending decision) and %d file(s) under %s"
            % (MAP_REL, len(fresh["secrets"]), len(fresh["pending"]), n, POLICY_DIR_REL)
        )
        return 0
    if selftest() != 0:
        print(
            "✗ instrument control failed; every verdict below would be meaningless", file=sys.stderr
        )
        return 1
    try:
        doc = _load(MAP_REL)
    except (OSError, ValueError, TypeError) as exc:
        print(
            "✗ %s is unreadable (%s); refusing to pass vacuously" % (MAP_REL, exc), file=sys.stderr
        )
        return 1
    problems, requested, callers = _verdict(doc, fresh, bws_map, pr_path, consumers)
    for p in problems:
        print("✗ %s" % p, file=sys.stderr)
    if problems:
        return 1
    shape = ", ".join(
        "%s %d" % (prefix, body["names"]) for prefix, body in doc["scopes"].items() if body["names"]
    )
    print(
        "✓ %s: %d names mapped (%s), equal to the generator's output"
        % (MAP_REL, len(doc["secrets"]), shape)
    )
    print("✓ class lists: %s" % ", ".join("%s %d" % (c, len(n)) for c, n in _listed(doc).items()))
    print(
        "✓ placement drawn from %d bws/bao step(s) naming %d distinct name(s) and %d consumer profile(s); every profile's token reads its names"
        % (
            len(requests),
            len({n for s in requests for _l, n, _e in s["names"]}),
            len(profile_names(consumers)),
        )
    )
    print(
        "✓ %s: %d file(s), each equal to its rendering"
        % (POLICY_DIR_REL, len(render_policy_files(doc)))
    )
    print(
        "✓ %d bao-secrets name request(s) across %d file(s), each mapped and readable by its step's credential"
        % (requested, callers)
    )
    shared = shared_with_production(doc, consumers)
    print(
        "✓ doors: production reads what the local release token reads, test reads %d name(s) by exact path; the old release token file is %s"
        % (
            len(test_door_names(doc)),
            "switched off" if bao_env.doors_enforced(doc) else "still read while both are closed",
        )
    )
    print(
        "  THE TEST DOOR OPENS %d name(s) production uses too: %s" % (len(shared), " ".join(shared))
    )
    pending = doc.get("pending") or []
    if pending:
        print(
            "  PENDING DECISION, %d name(s) nothing reads and no class list holds (no bao path until a list takes them):"
            % len(pending)
        )
        for n in pending:
            print("    %s" % n)
    else:
        print("✓ pending decision: 0 names; every Bitwarden name has a class or a derived path")
    print(
        "  Blind spot: this proves NAMES resolve and POLICIES as written admit them. Liveness and the applied policies are proven at run time."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
