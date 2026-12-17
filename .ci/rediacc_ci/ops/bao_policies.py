"""The live OpenBao ACL policies against the ones `rediacc_ci.quality.bao_map` renders from the committed map: read the drift, or bring the live store to the committed text.

    PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_policies check [--as admin|root]
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_policies apply [--as admin|root] [--dry-run]

WHY. The `bao_map` gate compares committed files with each other and deliberately never asks the server, so a policy the map changed and nobody applied drifts unseen: on 2026-12-17 the local release token was refused on `ci/deploy/` while the committed policies granted it. `check` is the live half: it reads every policy the map renders (`sys/policies/acl/<name>`) and every local token's own binding (`auth/token/lookup-self` with that token's file), and exits 1 naming each difference.

WHAT IS COMPARED. A policy is parsed into its `path "..." { capabilities = [...] }` rules, so comments, layout and capability order are not drift; anything else inside a block is kept as text and compared as text. Reported, each red:
  policy <name>: differs           with `- <path> [caps]` live only and `+ <path> [caps]` committed only
  policy <name>: absent from the live store
  policy <name>: live only         a live ACL policy the map renders nothing for (`root` and `default` are built in and skipped)
  token <kind>: carries <live>, the map says <policy>   a `local_tokens` file bound to other policies; only a re-mint changes a token's policies

APPLY WRITES THE COMMITTED TEXT AND NOTHING ELSE. It PUTs the rendered HCL for each managed policy whose live rules differ or are absent, reads each back and re-compares, and never deletes, never touches a live-only policy, `root` or `default`, and never creates, renews or revokes a token. A policy is only ever written as the map renders it, so apply cannot grant more than the committed map states. `--dry-run` prints `would apply <name>` and exits 1 when anything would change.

THE CREDENTIAL. `--as admin` (default) is `~/.config/rediacc/bao-admin-token`; the live admin policy reads `sys/policies/acl` but cannot write it, so `apply` needs `--as root`: the `root_token` of `~/.config/rediacc/bao-init.json`, kept active as the recovery path until OB10 (ruling R9). Both files must be 0600 in a 0700 directory. No token travels on argv, in the environment or in output.

Exit 0 in sync or applied and verified, 1 drift or a refused write, 2 a refusal before any call (argv, a token file, the map).

Seams (tests only): BAO_ENV_ROOT, BAO_ADDR, BAO_RETRY_DELAYS, BAO_ACTION_DIR and XDG_CONFIG_HOME, all read through `rediacc_ci.core.bao_env`.
"""

from __future__ import annotations

import argparse
import json
import os
import re
import stat
import sys

from rediacc_ci.core import bao_env
from rediacc_ci.quality import bao_map

TAG = "bao_policies: "
BUILT_IN = ("root", "default")
INIT_FILE = "bao-init.json"
_BLOCK_RE = re.compile(r'path\s+"([^"]+)"\s*\{(.*?)\}', re.DOTALL)
_CAPS_RE = re.compile(r"capabilities\s*=\s*\[([^\]]*)\]")
_COMMENT_RE = re.compile(r"^\s*#.*$", re.MULTILINE)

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


def apply(doc: dict, token: str, *, dry_run: bool) -> int:
    bc = bao_env.client()
    lines, stale = drift(doc, token)
    for line in lines:
        print(line)
    if not stale:
        print(TAG + "every managed policy already holds the committed text")
        return 0
    want = rendered(doc)
    if dry_run:
        for name in stale:
            print("would apply %s" % name)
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
        print("applied %s" % name)
    return rc


def parse_args(argv: list[str]) -> argparse.Namespace:
    ap = argparse.ArgumentParser(
        prog="bao_policies", description=__doc__.split("\n\n", 1)[0], allow_abbrev=False
    )
    ap.add_argument("verb", choices=("check", "apply"))
    ap.add_argument("--as", dest="kind", choices=("admin", "root"), default="admin")
    ap.add_argument("--dry-run", action="store_true")
    return ap.parse_args(argv)


def main(argv: list[str]) -> int:
    refusal = bao_env.argv_refusal(argv, [])
    if refusal:
        print(TAG + "refused: " + refusal, file=sys.stderr)
        return 2
    try:
        args = parse_args(argv)
    except SystemExit as exc:
        return 0 if exc.code == 0 else 2
    try:
        doc = bao_env.load_map()
        token = credential(args.kind)
    except bao_env.RefusalError as exc:
        print(TAG + str(exc), file=sys.stderr)
        return 2
    bc = bao_env.client()
    try:
        if args.verb == "check":
            return check(doc, token)
        return apply(doc, token, dry_run=args.dry_run)
    except bc.BaoError as exc:
        print(TAG + "reading the live policies failed (%s)" % exc.kind, file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
