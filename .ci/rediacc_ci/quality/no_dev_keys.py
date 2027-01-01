"""The no-dev-keys gate (PLAN-first-release-checks K6, G1): one production keypair, and no store name, alias or switch that brings a second one back.

    PYTHONPATH=.ci python3 -m rediacc_ci.quality.no_dev_keys

It refuses:
  a. a store name ending in the DEV suffix in the Bitwarden map, the unrequested list, the `secret` shard of the environment registry, or the store side of a secret-supply spec;
  b. a suffixed account key name in a tracked file under .ci/ (not .ci/shadow or .ci/cache), scripts/, .github/, private/renet/build.sh, private/account/{src,scripts,CLAUDE.md} or docs/;
  c. a parked `__` store name bound by a consumer profile;
  d. the retired keyless renet switch outside .github/workflows, tests and prose (the registry's `tombstone` shard declares it retired);
  e. a `CACHE_STORE_NAMES` entry that pairs a name with anything but itself.

Every input is read from the tree alone, so no token is needed. A missing input is an error, never a pass.
"""

from __future__ import annotations

import ast
import json
import re
import sys
from pathlib import Path
from typing import Any, NamedTuple

from rediacc_ci.dev import git_bounded

ROOT = Path(__file__).resolve().parents[3]
BWS_MAP_REL = ".ci/config/bws-secret-map.json"
UNREQUESTED_REL = ".ci/config/bws-unrequested.json"
MANIFEST_REL = ".ci/config/env-manifest.json"
SUPPLY_REL = ".ci/config/secret-supply.json"
BWS_ENV_REL = ".ci/rediacc_ci/core/bws_env.py"
SUBMODULES = ("private/renet", "private/account")

SUFFIX = "_DEV"
PARKED_PREFIX = "__"
KEY_NAME = re.compile(r"(?<![A-Z0-9_])ACCOUNT_[A-Z0-9_]+_DEV(?![A-Z0-9_])")
KEYLESS = "RENET_" + "KEYLESS"
NAME_SCOPE = (
    ".ci/",
    "scripts/",
    ".github/",
    "private/renet/build.sh",
    "private/account/src/",
    "private/account/scripts/",
    "private/account/CLAUDE.md",
    "docs/",
)
# Under agent/ a record may name the retired switch; a script there may not.
SCRIPTS = (".py", ".sh", ".ts", ".js", ".mjs")
NAME_SKIP = (".ci/shadow/", ".ci/cache/")
TEST_DIRS = frozenset({"tests", "__tests__", "test"})
TEST_FILE = re.compile(r"^test_.*\.py$|_test\.go$|\.test\.tsx?$")


class GateError(RuntimeError):
    """An input the gate judges is missing or unreadable."""


class Finding(NamedTuple):
    rule: str
    path: str
    what: str


def _read(root: Path, rel: str) -> str:
    try:
        return (root / rel).read_text(encoding="utf-8")
    except OSError as exc:
        raise GateError("cannot read %s (%s)" % (rel, exc)) from None


def _json(root: Path, rel: str) -> dict[str, Any]:
    try:
        return json.loads(_read(root, rel))
    except ValueError as exc:
        raise GateError("%s is not JSON (%s)" % (rel, exc)) from None


def _ls_files(directory: Path) -> list[str]:
    proc = git_bounded.run(
        ["git", "-C", str(directory), "ls-files", "-z"], capture_output=True, text=True
    )
    if proc.returncode != 0:
        raise GateError(
            "git ls-files failed in %s: %s" % (directory, proc.stderr.strip() or proc.returncode)
        )
    return [name for name in proc.stdout.split("\0") if name]


def tracked_files(root: Path) -> list[str]:
    """Every tracked path, the two submodules the rules read included."""
    files = _ls_files(root)
    for sub in SUBMODULES:
        if (root / sub / ".git").exists():
            files.extend("%s/%s" % (sub, name) for name in _ls_files(root / sub))
        elif (root / sub).is_dir() and not any(name.startswith(sub + "/") for name in files):
            raise GateError("the submodule %s is not checked out, so its files are unread" % sub)
    if not files:
        raise GateError("no tracked file under %s" % root)
    return files


def _supply_stores(root: Path) -> list[str]:
    consumers = _json(root, SUPPLY_REL).get("consumers")
    if not consumers:
        raise GateError("%s declares no consumer profile" % SUPPLY_REL)
    return [
        spec.split(">")[0].strip()
        for profile in consumers.values()
        for half in ("required", "optional")
        for spec in profile.get(half, [])
    ]


def _store_names(root: Path) -> dict[str, list[str]]:
    mapped = _json(root, BWS_MAP_REL).get("secrets")
    if not mapped:
        raise GateError("%s maps no secret" % BWS_MAP_REL)
    unrequested = _json(root, UNREQUESTED_REL).get("exemptions")
    if unrequested is None:
        raise GateError("%s holds no exemptions" % UNREQUESTED_REL)
    secret = _json(root, MANIFEST_REL).get("shards", {}).get("secret")
    if not secret:
        raise GateError("%s holds no secret shard" % MANIFEST_REL)
    return {
        BWS_MAP_REL: list(mapped),
        UNREQUESTED_REL: list(unrequested),
        MANIFEST_REL: list(secret),
        SUPPLY_REL: _supply_stores(root),
    }


def _cache_aliases(root: Path) -> list[Finding]:
    for node in ast.walk(ast.parse(_read(root, BWS_ENV_REL))):
        if not isinstance(node, ast.Assign):
            continue
        if any(isinstance(t, ast.Name) and t.id == "CACHE_STORE_NAMES" for t in node.targets):
            pairs = ast.literal_eval(node.value)
            return [
                Finding("e", BWS_ENV_REL, "CACHE_STORE_NAMES pairs %s with %s" % (k, v))
                for k, v in pairs.items()
                if tuple(v) != (k,)
            ]
    raise GateError("%s declares no CACHE_STORE_NAMES" % BWS_ENV_REL)


def _is_test(rel: str) -> bool:
    *dirs, name = rel.split("/")
    return bool(TEST_DIRS.intersection(dirs)) or bool(TEST_FILE.search(name))


def _text_of(root: Path, rel: str) -> str:
    path = root / rel
    if path.is_symlink() or not path.is_file():
        return ""
    data = path.read_bytes()
    return "" if b"\0" in data else data.decode("utf-8", errors="replace")


def _file_findings(root: Path) -> list[Finding]:
    out: list[Finding] = []
    for rel in tracked_files(root):
        named = rel.startswith(NAME_SCOPE) and not rel.startswith(NAME_SKIP)
        record = rel.startswith("agent/") and not rel.endswith(SCRIPTS)
        switch = not (
            record or rel.startswith(".github/workflows/") or rel.endswith(".md") or _is_test(rel)
        )
        if not (named or switch):
            continue
        text = _text_of(root, rel)
        if named:
            out.extend(Finding("b", rel, name) for name in sorted(set(KEY_NAME.findall(text))))
        if switch and KEYLESS in text:
            if rel == MANIFEST_REL:
                registry = _json(root, rel)
                registry.get("shards", {}).pop("tombstone", None)
                if KEYLESS not in json.dumps(registry):
                    continue
            out.append(Finding("d", rel, KEYLESS))
    return out


def findings(root: Path = ROOT) -> list[Finding]:
    out: list[Finding] = []
    for rel, names in _store_names(root).items():
        out.extend(Finding("a", rel, n) for n in sorted(set(names)) if n.endswith(SUFFIX))
    out.extend(
        Finding("c", SUPPLY_REL, n)
        for n in sorted(set(_supply_stores(root)))
        if n.startswith(PARKED_PREFIX)
    )
    out.extend(_cache_aliases(root))
    out.extend(_file_findings(root))
    return out


def main() -> int:
    try:
        found = findings()
    except GateError as exc:
        print("check_no_dev_keys: cannot judge: %s" % exc, file=sys.stderr)
        return 2
    for f in found:
        print("check_no_dev_keys: rule %s: %s: %s" % (f.rule, f.path, f.what), file=sys.stderr)
    if found:
        print(
            "check_no_dev_keys: %d finding(s). There is one production keypair; use the unsuffixed name."
            % len(found),
            file=sys.stderr,
        )
        return 1
    print("check_no_dev_keys: ok")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
