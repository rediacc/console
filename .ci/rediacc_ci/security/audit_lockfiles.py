"""Which lockfiles `rediacc_ci.security.audit` asks about, and whether npm really answered.

THE GATE READ ONE LOCKFILE UNTIL 2026-12-31. The repository holds thirteen: the root, seven Workers, packages/mobile, private/account with its web and e2e folders, and private/ai-lab. On that day a critical cross-spawn, a critical vite and five high ws advisories stood in the other twelve while the gate was green. The list comes from `git ls-files`, never from a constant, so a new folder is asked on the day it is committed.

TWO WAYS A CHECK OF A LOCKFILE CAN BE EMPTY, both measured on npm 12.2.3 and both refused here:

  * a registry that does not answer: `npm audit --json` prints the VALID document
    `{"message": "request to ... failed", "error": {...}}` and no `vulnerabilities`;
  * a lockfile that says nothing: `{}` as package-lock.json gives a clean report over zero packages.
"""

from __future__ import annotations

import json
import subprocess
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    import pathlib

ROOT_LOCKFILE = "package-lock.json"
# What `npm audit` can read, and what it cannot. A lockfile of another package manager would be asked by nobody, so it is a finding and not a silence.
NPM_LOCKFILES = ("package-lock.json", "npm-shrinkwrap.json")
FOREIGN_LOCKFILES = ("yarn.lock", "pnpm-lock.yaml", "bun.lock", "bun.lockb")

# A submodule whose files are absent on some runners, with the reason. Every run without it prints it as NOT ASKED; every other absent submodule is red.
MAY_BE_ABSENT = {
    "private/ai-lab": "workflow_submodule_deps.py admits it in the lane quality-ai-lab only, so the lane of this check has no token for it; a run on a full checkout asks it",
}


class LockfileError(Exception):
    """The list of lockfiles could not be read, so nothing can be said about any of them."""


def _git(root: pathlib.Path, *args: str) -> list[str]:
    try:
        proc = subprocess.run(
            ["git", "-C", str(root), *args], check=False, capture_output=True, text=True
        )
    except OSError as exc:
        raise LockfileError("git could not be started: %s" % exc) from exc
    if proc.returncode != 0:
        raise LockfileError(
            "git %s failed (exit %d): %s" % (args[0], proc.returncode, proc.stderr.strip())
        )
    return [entry for entry in proc.stdout.split("\0") if entry]


def tracked_lockfiles(root: pathlib.Path) -> list[str]:
    """Every tracked lockfile, submodules included, the root's first."""
    names = NPM_LOCKFILES + FOREIGN_LOCKFILES
    found = {
        path
        for path in _git(root, "ls-files", "-z", "--recurse-submodules")
        if path.rsplit("/", 1)[-1] in names
    }
    return sorted(found, key=lambda path: (path != ROOT_LOCKFILE, path))


def absent_submodules(root: pathlib.Path) -> list[str]:
    """Submodules of the index with no files here. `ls-files --recurse-submodules` passes over them without a word."""
    links = [
        entry.split("\t", 1)[1]
        for entry in _git(root, "ls-files", "-z", "--stage")
        if entry.startswith("160000 ")
    ]
    return [path for path in links if not (root / path / ".git").exists()]


def lockfile_fault(root: pathlib.Path, rel: str) -> str:
    """Why npm cannot be asked about this lockfile, or the empty string."""
    path = root / rel
    if path.name in FOREIGN_LOCKFILES:
        return "npm cannot read a %s, so nobody asks for its advisories" % path.name
    try:
        document = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError) as exc:
        return "cannot be read: %s" % exc
    packages = document.get("packages") if isinstance(document, dict) else None
    if not isinstance(packages, dict) or not packages:
        return "names no packages, so a report on it would be about nothing"
    if not path.with_name("package.json").is_file():
        return "has no package.json beside it"
    return ""


def package_count(root: pathlib.Path, rel: str) -> int:
    """The packages of one readable lockfile, without the entry of the project itself."""
    packages = json.loads((root / rel).read_text(encoding="utf-8"))["packages"]
    return sum(1 for key in packages if key)


def report_fault(text: str) -> str:
    """Why a text of `npm audit --json` is no answer, or the empty string.

    An answer is ONE document with a `vulnerabilities` object and a numeric total. A total or an entry without a single advisory id is refused as well: the gate judges ids, so it would count such a report as allowed.
    """
    if not text.strip():
        return "npm wrote nothing"
    try:
        document = json.loads(text)
    except ValueError as exc:
        return "npm wrote no valid JSON: %s" % exc
    if not isinstance(document, dict):
        return "npm wrote no report"
    vulnerabilities = document.get("vulnerabilities")
    metadata = document.get("metadata")
    counts = metadata.get("vulnerabilities") if isinstance(metadata, dict) else None
    total = counts.get("total") if isinstance(counts, dict) else None
    if not isinstance(vulnerabilities, dict) or type(total) is not int:
        reason = document.get("message")
        error = document.get("error")
        if not reason and isinstance(error, dict):
            reason = error.get("summary")
        return str(reason or "the report has no vulnerabilities and no total")
    ids = [
        via.get("source")
        for entry in vulnerabilities.values()
        if isinstance(entry, dict) and isinstance(entry.get("via"), list)
        for via in entry["via"]
        if isinstance(via, dict) and via.get("source")
    ]
    if (vulnerabilities or total) and not ids:
        return "the report counts vulnerabilities and names no advisory"
    return ""
