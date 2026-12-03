"""A diagnostic prefix names the module that prints it (reggate debt fd6661bc6ec8).

The port goldens were built from the retired twin's name, so they agreed with the defect: a module printed `rediacc_ci.quality.old_twin_name:` while living at `rediacc_ci.quality.claude_attribution`. This scans every string literal under `.ci/rediacc_ci` that opens with a `rediacc_ci.<pkg>.<mod>:` prefix and requires the prefix to be the file's own dotted path.
"""

from __future__ import annotations

import ast
import re

from rediacc_ci import paths

PKG = paths.repo_root() / ".ci" / "rediacc_ci"
PREFIX = re.compile(r"^(rediacc_ci(?:\.[a-z_][a-z0-9_]*)+):(?:\s|$)")


def own_path(path, base=PKG.parent) -> str:
    rel = path.relative_to(base).with_suffix("")
    parts = list(rel.parts)
    if parts[-1] == "__init__":
        parts.pop()
    return ".".join(parts)


def prefixes_in(source: str) -> list[str]:
    found = []
    for node in ast.walk(ast.parse(source)):
        if isinstance(node, ast.Constant) and isinstance(node.value, str):
            match = PREFIX.match(node.value)
            if match:
                found.append(match.group(1))
    return found


def mismatches(files, base=PKG.parent) -> list[str]:
    return [
        "%s prints %r, its own path is %s" % (path, prefix, own_path(path, base))
        for path in files
        for prefix in prefixes_in(path.read_text(encoding="utf-8"))
        if prefix != own_path(path, base)
    ]


def sources():
    return [p for p in sorted(PKG.rglob("*.py")) if "tests" not in p.relative_to(PKG).parts]


def test_every_printed_prefix_is_the_modules_own_path() -> None:
    files = sources()
    assert files
    assert mismatches(files) == []


def test_the_scan_sees_prefixes_at_all() -> None:
    assert any(prefixes_in(p.read_text(encoding="utf-8")) for p in sources()), (
        "no module prints a rediacc_ci.<pkg>.<mod>: prefix, so the check above proves nothing"
    )


def test_control_a_planted_twin_name_prefix_is_reported(tmp_path) -> None:
    planted = tmp_path / "rediacc_ci" / "quality"
    planted.mkdir(parents=True)
    src = planted / "claude_attribution.py"
    src.write_text('print("rediacc_ci.quality.check_claude_attribution: refused")\n')
    assert len(mismatches([src], tmp_path)) == 1
    src.write_text('print("rediacc_ci.quality.claude_attribution: ok")\n')
    assert mismatches([src], tmp_path) == []
