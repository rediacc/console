"""The live OpenBao ACL policies and login roles against the ones `rediacc_ci.quality.bao_map` renders from the committed map: read the drift, or bring the live store to the committed text.

    PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_policies check [--as admin|root]
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_policies apply --as root [--write]
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_policies role-check --as root
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_policies role-apply --as root [--write]

WHY. The `bao_map` gate compares committed files with each other and deliberately never asks the server, so a policy the map changed and nobody applied drifts unseen: on 2026-12-17 the local release token was refused on `ci/deploy/` while the committed policies granted it. `check` is the live half: it reads every policy the map renders (`sys/policies/acl/<name>`) and every local token's own binding (`auth/token/lookup-self` with that token's file), and exits 1 naming each difference.

WHAT IS COMPARED. A policy is parsed into its `path "..." { capabilities = [...] }` rules, so comments, layout and capability order are not drift; anything else inside a block is kept as text and compared as text. Reported, each red:
  policy <name>: differs           with `- <path> [caps]` live only and `+ <path> [caps]` committed only
  policy <name>: absent from the live store
  policy <name>: live only         a live ACL policy the map renders nothing for (`root` and `default` are built in and skipped)
  token <kind>: carries <live>, the map says <policy>   a `local_tokens` file bound to other policies; only a re-mint changes a token's policies

BOTH WRITES LIST FIRST. `apply` and `role-apply` print what they would write and exit 1; only `--write` writes. Both take their text from the commit, never from the working tree: a policy, a role or, before a write, a map that differs from HEAD is refused before any call.

WHAT `--write` ASKS FOR BESIDES. It fetches the development branch from `origin` and refuses unless the map, `policies/` and `roles/` at HEAD are exactly those at the fetched tip: a checkout behind it would put an older policy over a newer one, and a push to another branch is no review. The development branch is the one live `MMDD-N` branch of the main checkout as `commit_policy.live_branches` reads it (the landing record takes the landing branch out), or `main` between two branches. A fetch that fails refuses, and so does a detached HEAD, so a lease or the proof tree never writes. A variable of REDIRECTS refuses as well.

APPLY WRITES THE COMMITTED TEXT AND NOTHING ELSE. It PUTs the committed HCL for each managed policy whose live rules differ or are absent, reads each back and re-compares, and never deletes, never touches a live-only policy, `root` or `default`, and never creates, renews or revokes a token. `check` compares with the working tree.

THE LOGIN ROLES are the files under `.ci/config/bao-policies/roles/`, live at `auth/gha/role/<name>`: who may log in as what, and for how long. `role-check` compares every field and names each difference; a live field the file does not name is one too, unless it holds the value that grants nothing. `role-apply --write` writes, then reads each role back. A live role no file names is red in both verbs and is never deleted here. The token role (`token-roles/`) is not covered.

THE CREDENTIAL. `--as admin` (default) is `~/.config/rediacc/bao-admin-token`, `--as root` the `root_token` of `~/.config/rediacc/bao-init.json`, kept active as the recovery path until OB10 (ruling R9). The committed admin policy grants nothing on `sys/policies/acl` or `auth/gha/role`. An older live admin policy may, and an `apply` with it would lose that right the moment it writes `local-admin` and stop halfway, so `apply` and `role-apply` refuse any credential but root before any call. Both files must be 0600 in a 0700 directory. No token travels on argv, in the environment or in output.

Exit 0 in sync or applied and verified, 1 drift or a refused write, 2 a refusal before any call (argv, a credential other than root for a write verb, a token file, the map, an uncommitted change, or for `--write` one of the reasons above) or a live store that could not be read.

Seams (tests only): BAO_ENV_ROOT, BAO_ADDR, BAO_RETRY_DELAYS, BAO_ACTION_DIR and XDG_CONFIG_HOME, all read through `rediacc_ci.core.bao_env`. The second argument of `main` is the environment the REDIRECTS refusal reads, so a test can write to its fake.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import stat
import sys
from typing import TYPE_CHECKING

from rediacc_ci.core import bao_env
from rediacc_ci.dev import worktree_spike as spike
from rediacc_ci.quality import bao_map

if TYPE_CHECKING:
    from collections.abc import Mapping

TAG = "bao_policies: "
BUILT_IN = ("root", "default")
INIT_FILE = "bao-init.json"
WRITE_VERBS = ("apply", "role-apply")
# Each of these moves the tree that is read, the client that gets the root token, the file it is read from, or the server that is written.
REDIRECTS = ("BAO_ENV_ROOT", "BAO_ADDR", "BAO_ACTION_DIR", "REDIACC_CI_ROOT", "XDG_CONFIG_HOME")
_BLOCK_RE = re.compile(r'path\s+"([^"]+)"\s*\{(.*?)\}', re.DOTALL)
_CAPS_RE = re.compile(r"capabilities\s*=\s*\[([^\]]*)\]")
_COMMENT_RE = re.compile(r"^\s*#.*$", re.MULTILINE)

# What an unset role field answers: the empty value of its type, or OpenBao's own default.
ROLE_DEFAULTS = {"token_type": "default", "bound_claims_type": "string", "callback_mode": "client"}

Rules = dict[str, tuple[frozenset[str], str]]


def parse_policy(text: str) -> Rules:
    """path -> (capabilities, the rest of the block as whitespace-collapsed text)."""
    rules: Rules = {}
    for path, body in _BLOCK_RE.findall(_COMMENT_RE.sub("", text)):
        caps: set[str] = set()
        residue = body
        m = _CAPS_RE.search(body)
        if m:
            caps = {c.strip().strip('"') for c in m.group(1).split(",") if c.strip()}
            residue = body[: m.start()] + body[m.end() :]
        prev_caps, prev_rest = rules.get(path, (frozenset(), ""))
        rest = " ".join((prev_rest + " " + residue).split())
        rules[path] = (prev_caps | frozenset(caps), rest)
    return rules


def rendered(doc: dict) -> dict[str, str]:
    """policy name -> the HCL `bao_map` renders for it from `doc`."""
    out: dict[str, str] = {}
    for rel, text in bao_map.render_policy_files(doc).items():
        if rel.startswith("policies/") and rel.endswith(".hcl"):
            out[rel[len("policies/") : -len(".hcl")]] = text
    return out


def managed(doc: dict) -> list[str]:
    return sorted(n for n in rendered(doc) if n not in BUILT_IN)


def rule_diff(live: Rules, want: Rules) -> list[str]:
    def fmt(path: str, rule: tuple[frozenset[str], str]) -> str:
        caps = ", ".join(sorted(rule[0]))
        return "%s [%s]%s" % (path, caps, (" {%s}" % rule[1]) if rule[1] else "")

    lines = []
    for path in sorted(set(live) | set(want)):
        if live.get(path) == want.get(path):
            continue
        if path in live:
            lines.append("  - " + fmt(path, live[path]))
        if path in want:
            lines.append("  + " + fmt(path, want[path]))
    return lines


def _addr(doc: dict) -> str:
    return bao_env.addr(doc).rstrip("/") + "/v1/"


def _call(doc: dict, method: str, path: str, token: str, body: dict | None = None) -> dict:
    bc = bao_env.client()
    return bc.request(
        method, _addr(doc) + path, token=token, body=body, delays=bao_env._kw(doc)["delays"]
    )


def root_token() -> str:
    """`root_token` of bao-init.json. Raises RefusalError when the file is missing, wide, or holds none."""
    path = os.path.join(bao_env.token_dir(), INIT_FILE)
    try:
        st = os.stat(path)
        dst = os.stat(os.path.dirname(path))
    except OSError:
        raise bao_env.RefusalError("%s is missing" % path) from None
    for p, s in ((path, st), (os.path.dirname(path), dst)):
        if stat.S_IMODE(s.st_mode) & bao_env.MODE_MASK:
            raise bao_env.RefusalError(
                "refusing to read the root token: %s is mode %04o" % (p, stat.S_IMODE(s.st_mode))
            )
    try:
        with open(path, encoding="utf-8") as fh:
            token = json.load(fh).get("root_token")
    except (OSError, ValueError, AttributeError):
        raise bao_env.RefusalError("%s is not a JSON object" % path) from None
    if not isinstance(token, str) or not token:
        raise bao_env.RefusalError("%s holds no root_token" % path)
    return token


def credential(kind: str) -> str:
    return root_token() if kind == "root" else bao_env.read_token(kind)


def live_policy(doc: dict, token: str, name: str) -> str | None:
    bc = bao_env.client()
    try:
        data = _call(doc, "GET", "sys/policies/acl/" + name, token).get("data") or {}
    except bc.BaoError as exc:
        if exc.kind == bc.ABSENT:
            return None
        raise
    return str(data.get("policy") or "")


def live_names(doc: dict, token: str) -> list[str]:
    data = _call(doc, "LIST", "sys/policies/acl", token).get("data") or {}
    return sorted(str(k) for k in data.get("keys") or [])


def token_problems(doc: dict) -> list[str]:
    """One line per `local_tokens` kind whose own token carries other policies than the map names."""
    bc = bao_env.client()
    lines = []
    for kind, body in sorted((doc.get("local_tokens") or {}).items()):
        want = str((body or {}).get("policy") or "")
        if kind not in bao_env.TOKEN_FILES or not want:
            continue
        try:
            token = bao_env.read_token(kind)
        except bao_env.RefusalError as exc:
            lines.append("token %s: unreadable (%s)" % (kind, str(exc).splitlines()[0]))
            continue
        try:
            data = _call(doc, "GET", "auth/token/lookup-self", token).get("data") or {}
        except bc.BaoError as exc:
            lines.append("token %s: lookup-self failed (%s)" % (kind, exc.kind))
            continue
        carries = sorted(p for p in data.get("policies") or [] if p != "default")
        if carries != [want]:
            lines.append(
                "token %s: carries %s, the map says %s"
                % (kind, ", ".join(carries) or "nothing", want)
            )
    return lines


def drift(doc: dict, token: str) -> tuple[list[str], list[str]]:
    """(report lines, names of managed policies to write)."""
    want = rendered(doc)
    lines: list[str] = []
    stale: list[str] = []
    for name in managed(doc):
        live = live_policy(doc, token, name)
        if live is None:
            lines.append("policy %s: absent from the live store" % name)
            stale.append(name)
            continue
        diff = rule_diff(parse_policy(live), parse_policy(want[name]))
        if diff:
            lines.append("policy %s: differs" % name)
            lines.extend(diff)
            stale.append(name)
    lines.extend(
        "policy %s: live only, the map renders nothing for it" % name
        for name in live_names(doc, token)
        if name not in want and name not in BUILT_IN
    )
    return lines, stale


def check(doc: dict, token: str) -> int:
    lines, _ = drift(doc, token)
    lines += token_problems(doc)
    for line in lines:
        print(line)
    if lines:
        print(TAG + "the live store differs from %s" % bao_env.MAP_REL)
        return 1
    print(TAG + "in sync: %d policies and every local token" % len(managed(doc)))
    return 0


# ------------------------------------------------------------------ what the commit says


def _at_head(root: str, rel: str) -> str | None:
    """The text of `rel` in the commit the tree stands on, None when that commit has no such file."""
    done = spike.git(root, "show", "HEAD:%s" % rel)
    return done.stdout if done.returncode == 0 else None


def _on_disk(root: str, rel: str) -> str | None:
    try:
        with open(os.path.join(root, rel), encoding="utf-8") as fh:
            return fh.read()
    except OSError:
        return None


def committed_texts(doc: dict, folder: str, suffix: str) -> dict[str, str]:
    """name -> the committed text of each file of `folder`. Raises RefusalError when the map or a file of the working tree says anything else."""
    root = bao_env.root()
    home = os.path.join(root, bao_map.POLICY_DIR_REL, folder)
    want = {
        rel: text
        for rel, text in bao_map.render_policy_files(doc).items()
        if rel.startswith(folder + "/")
    }
    here = {"%s/%s" % (folder, f) for f in os.listdir(home)} if os.path.isdir(home) else set()
    out: dict[str, str] = {}
    changed = []
    for rel in sorted(here | set(want)):
        name = rel[len(folder) + 1 :].removesuffix(suffix)
        path = "%s/%s" % (bao_map.POLICY_DIR_REL, rel)
        committed = _at_head(root, path)
        if committed is None or not committed == _on_disk(root, path) == want.get(rel):
            changed.append(name)
            continue
        out[name] = committed
    if changed:
        raise bao_env.RefusalError(
            "%s %s are not the committed ones: the map, the file under %s/%s and HEAD must agree. Commit the change after its review, then run this again"
            % (folder, ", ".join(changed), bao_map.POLICY_DIR_REL, folder)
        )
    if not out:
        raise bao_env.RefusalError("%s renders no %s" % (bao_env.MAP_REL, folder))
    return out


def refuse_redirected(env: Mapping[str, str]) -> None:
    """Raises RefusalError when `env` holds a variable of REDIRECTS."""
    held = [name for name in REDIRECTS if env.get(name)]
    if held:
        raise bao_env.RefusalError(
            "--write refuses while %s is set, because it can move what is read or where it is written. Unset it, then run this again"
            % " and ".join(held)
        )


def development_branch(root: str) -> str:
    """The one live `MMDD-N` branch of the main checkout, `main` when there is none. Raises RefusalError when several are live or the main checkout cannot be placed."""
    policy = spike.load_commit_policy()
    main_tree = policy.main_checkout(root)
    if not main_tree:
        raise bao_env.RefusalError(
            "the main checkout of %s cannot be placed, so the development branch is unknown" % root
        )
    # The store also holds branches of other shapes, which other tools leave behind.
    live = [b for b in policy.live_branches(main_tree, gh=False) if policy.BRANCH_SHAPE.match(b)]
    if len(live) > 1:
        raise bao_env.RefusalError(
            "several live branches, so none is known to be the development branch: %s"
            % ", ".join(live)
        )
    return live[0] if live else "main"


def refuse_unreviewed() -> None:
    """Raises RefusalError unless the map is the committed one and HEAD holds the map, the policies and the roles of the development branch's tip on `origin`, fetched here."""
    root = bao_env.root()
    committed = _at_head(root, bao_env.MAP_REL)
    if committed is None or committed != _on_disk(root, bao_env.MAP_REL):
        raise bao_env.RefusalError(
            "%s is not the committed one. Commit the change after its review, then run this again"
            % bao_env.MAP_REL
        )
    if spike.git(root, "symbolic-ref", "--quiet", "HEAD").returncode != 0:
        raise bao_env.RefusalError(
            "HEAD is detached, as in a lease or the proof tree. Write from the checkout of the development branch"
        )
    branch = development_branch(root)
    tip = "refs/remotes/origin/" + branch
    fetched = spike.git(
        root,
        "fetch",
        "--quiet",
        "--no-tags",
        "--no-recurse-submodules",
        "origin",
        "+refs/heads/%s:%s" % (branch, tip),
    )
    if fetched.returncode != 0:
        raise bao_env.RefusalError(
            "fetching %s from origin failed, so nothing says what was reviewed: %s"
            % (branch, fetched.stderr.strip() or "exit %d" % fetched.returncode)
        )
    folders = ["%s/%s" % (bao_map.POLICY_DIR_REL, name) for name in ("policies", "roles")]
    diff = spike.git(
        root, "diff-tree", "-r", "--name-only", tip, "HEAD", "--", bao_env.MAP_REL, *folders
    )
    if diff.returncode != 0:
        raise bao_env.RefusalError(
            "HEAD cannot be compared with origin/%s: %s" % (branch, diff.stderr.strip())
        )
    if diff.stdout:
        raise bao_env.RefusalError(
            "HEAD differs from origin/%s, fetched just now, in %s. Pull when that branch is newer; push the change there for its review when it was made here. Then run this again"
            % (branch, ", ".join(diff.stdout.splitlines()))
        )


def apply(doc: dict, token: str, want: dict[str, str], *, write: bool) -> int:
    bc = bao_env.client()
    lines, stale = drift(doc, token)
    for line in lines:
        print(line)
    if not stale:
        print(TAG + "every managed policy already holds the committed text")
        return 0
    if not write:
        for name in stale:
            print("would write policy %s" % name)
        print(TAG + "nothing was written; --write writes")
        return 1
    rc = 0
    for name in stale:
        try:
            _call(doc, "PUT", "sys/policies/acl/" + name, token, {"policy": want[name]})
            back = live_policy(doc, token, name)
        except bc.BaoError as exc:
            print(TAG + "writing policy %s failed (%s)" % (name, exc.kind), file=sys.stderr)
            rc = 1
            continue
        if back is None or rule_diff(parse_policy(back), parse_policy(want[name])):
            print(TAG + "policy %s did not read back as written" % name, file=sys.stderr)
            rc = 1
            continue
        print("wrote policy %s" % name)
    return rc


# ------------------------------------------------------------------ the login roles


def committed_roles(doc: dict) -> dict[str, dict]:
    """role name -> its committed body. Raises RefusalError as `committed_texts` does."""
    return {n: json.loads(t) for n, t in committed_texts(doc, "roles", ".json").items()}


def _plain(value: object) -> object:
    """A role field in the one form both sides are compared in: a list has no order, and a claim's single value equals a list of one."""
    if isinstance(value, dict):
        return {k: _plain(v if isinstance(v, list) else [v]) for k, v in value.items()}
    if isinstance(value, list):
        return sorted(value, key=str)
    return value


def _unset(field: str, value: object) -> bool:
    return not value or ROLE_DEFAULTS.get(field) == value


def role_diff(live: dict, want: dict) -> list[str]:
    lines = []
    for field in sorted(set(live) | set(want)):
        a, b = live.get(field), want.get(field)
        if _plain(a) == _plain(b) or (_unset(field, a) and _unset(field, b)):
            continue
        if field in live:
            lines.append("  - %s %s" % (field, json.dumps(a, sort_keys=True)))
        if field in want:
            lines.append("  + %s %s" % (field, json.dumps(b, sort_keys=True)))
    return lines


def _role_path(name: str = "") -> str:
    return "auth/%s/role%s" % (bao_env.client().JWT_MOUNT, "/" + name if name else "")


def live_role(doc: dict, token: str, name: str) -> dict | None:
    bc = bao_env.client()
    try:
        data = _call(doc, "GET", _role_path(name), token).get("data")
    except bc.BaoError as exc:
        if exc.kind == bc.ABSENT:
            return None
        raise
    return data if isinstance(data, dict) else {}


def live_role_names(doc: dict, token: str) -> list[str]:
    """Every live login role. OpenBao answers the LIST of a mount without roles with a 404."""
    bc = bao_env.client()
    try:
        data = _call(doc, "LIST", _role_path(), token).get("data") or {}
    except bc.BaoError as exc:
        if exc.kind == bc.ABSENT:
            return []
        raise
    return sorted(str(k) for k in data.get("keys") or [])


def role_drift(
    doc: dict, token: str, want: dict[str, dict]
) -> tuple[list[str], dict[str, dict], list[str]]:
    """(report lines, the live body of each role to write, the live roles no file names)."""
    lines: list[str] = []
    stale: dict[str, dict] = {}
    for name, body in want.items():
        live = live_role(doc, token, name)
        if live is None:
            lines.append("role %s: absent from the live store" % name)
            stale[name] = {}
            continue
        diff = role_diff(live, body)
        if diff:
            lines += ["role %s: differs" % name, *diff]
            stale[name] = live
    extra = [name for name in live_role_names(doc, token) if name not in want]
    lines += ["role %s: live only, no committed file names it" % name for name in extra]
    return lines, stale, extra


def role_check(doc: dict, token: str, want: dict[str, dict]) -> int:
    lines, _stale, _extra = role_drift(doc, token, want)
    for line in lines:
        print(line)
    if lines:
        print(TAG + "the live roles differ from %s/roles" % bao_map.POLICY_DIR_REL)
        return 1
    print(TAG + "in sync: %d login roles" % len(want))
    return 0


def _role_body(live: dict, want: dict) -> dict:
    """What a write sends: the committed fields, and each other live field that grants something set back, because OpenBao keeps a field a write does not name."""
    back = {
        field: ROLE_DEFAULTS.get(field, type(value)())
        for field, value in live.items()
        if field not in want and not _unset(field, value)
    }
    return {**back, **want}


def role_apply(doc: dict, token: str, want: dict[str, dict], *, write: bool) -> int:
    bc = bao_env.client()
    lines, stale, extra = role_drift(doc, token, want)
    for line in lines:
        print(line)
    if not lines:
        print(TAG + "every live role is the committed one")
        return 0
    if not write:
        for name in stale:
            print("would write role %s" % name)
        print(TAG + "nothing was written; --write writes")
        return 1
    rc = 1 if extra else 0
    for name, live in stale.items():
        try:
            _call(doc, "POST", _role_path(name), token, _role_body(live, want[name]))
            back = live_role(doc, token, name)
        except bc.BaoError as exc:
            print(TAG + "writing role %s failed (%s)" % (name, exc.kind), file=sys.stderr)
            rc = 1
            continue
        diff = ["  absent"] if back is None else role_diff(back, want[name])
        if diff:
            print(TAG + "role %s did not read back as written:" % name, file=sys.stderr)
            print("\n".join(diff), file=sys.stderr)
            rc = 1
            continue
        print("wrote role %s" % name)
    return rc


def why_unread(doc: dict, kind: str, token: str, exc: Exception, exc_kind: str) -> str:
    """What to do about a live read that failed. A 403 alone does not say whether the token is dead or lacks the right, so the token is asked about itself, which every live token may do."""
    bc = bao_env.client()
    said = "%s (%s)" % (exc, exc_kind)
    if exc_kind != bc.CREDENTIAL:
        return "%s. Is %s the address of OpenBao, and is it up?" % (said, bao_env.addr(doc))
    path = (
        os.path.join(bao_env.token_dir(), INIT_FILE) if kind == "root" else bao_env.token_path(kind)
    )
    try:
        data = _call(doc, "GET", "auth/token/lookup-self", token).get("data") or {}
    except bc.BaoError as asked:
        if asked.kind != bc.CREDENTIAL:
            return "%s, and the token could not be looked up (%s)" % (said, asked.kind)
        # Renewing the admin token would not help: its committed policy reads neither the policies nor the roles.
        return "%s. The token in %s has expired or was revoked%s" % (
            said,
            path,
            "" if kind == "root" else ": use --as root",
        )
    carries = ", ".join(sorted(p for p in data.get("policies") or [] if p != "default"))
    return "%s. The token in %s is valid and carries %s, which has no right on that path%s" % (
        said,
        path,
        carries or "no policy",
        "" if kind == "root" else ": use --as root",
    )


def parse_args(argv: list[str]) -> argparse.Namespace:
    ap = argparse.ArgumentParser(
        prog="bao_policies", description=__doc__.split("\n\n", 1)[0], allow_abbrev=False
    )
    ap.add_argument("verb", choices=("check", "apply", "role-check", "role-apply"))
    ap.add_argument("--as", dest="kind", choices=("admin", "root"), default="admin")
    ap.add_argument(
        "--write", action="store_true", help="apply and role-apply: write, not only list"
    )
    args = ap.parse_args(argv)
    if args.write and args.verb not in WRITE_VERBS:
        ap.error("--write belongs to %s" % " and ".join(WRITE_VERBS))
    return args


def main(argv: list[str], env: Mapping[str, str] | None = None) -> int:
    refusal = bao_env.argv_refusal(argv, [])
    if refusal:
        print(TAG + "refused: " + refusal, file=sys.stderr)
        return 2
    try:
        args = parse_args(argv)
    except SystemExit as exc:
        return 0 if exc.code == 0 else 2
    if args.verb in WRITE_VERBS and args.kind != "root":
        print(
            TAG
            + "%s needs --as root: the committed local-admin policy grants nothing on sys/policies/acl or auth/gha/role, so a run with the admin token would lose its right once that policy is written and stop halfway"
            % args.verb,
            file=sys.stderr,
        )
        return 2
    try:
        if args.write:
            refuse_redirected(os.environ if env is None else env)
        doc = bao_env.load_map()
        about_roles = args.verb.startswith("role-")
        roles = committed_roles(doc) if about_roles else {}
        policies = committed_texts(doc, "policies", ".hcl") if args.verb == "apply" else {}
        if args.write:
            refuse_unreviewed()
        token = credential(args.kind)
    except bao_env.RefusalError as exc:
        print(TAG + str(exc), file=sys.stderr)
        return 2
    bc = bao_env.client()
    try:
        if args.verb == "role-check":
            return role_check(doc, token, roles)
        if args.verb == "role-apply":
            return role_apply(doc, token, roles, write=args.write)
        if args.verb == "check":
            return check(doc, token)
        return apply(doc, token, policies, write=args.write)
    except bc.BaoError as exc:
        print(
            TAG
            + "reading the live %s failed: %s"
            % (
                "roles" if about_roles else "policies",
                why_unread(doc, args.kind, token, exc, exc.kind),
            ),
            file=sys.stderr,
        )
        return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
