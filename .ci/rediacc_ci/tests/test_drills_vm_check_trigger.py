"""The drill push triggers against what `vm_check.py` imports (reggate debt 985f90735c13).

`.ci/config/proof-tiers.json` lists the drill modules whose edit re-triggers a VM proof (`tiers.vm.instrument`). A drill module `vm_check.py` imports but the table omits is code the VM proof runs and a push can change without a proof, which is the relationship no check read.
"""

from __future__ import annotations

import ast
import json

from rediacc_ci import paths

ROOT = paths.repo_root()
VM_CHECK = ROOT / ".ci/rediacc_ci/drills/vm_check.py"
TIERS = ROOT / ".ci/config/proof-tiers.json"
DRILLS = "rediacc_ci.drills"


def imported_drill_modules(source: str) -> set[str]:
    """Every `rediacc_ci.drills.<mod>` module a source file imports, from-import and plain forms."""
    found: set[str] = set()
    for node in ast.walk(ast.parse(source)):
        if isinstance(node, ast.ImportFrom) and node.module == DRILLS:
            found.update(alias.name for alias in node.names)
        elif isinstance(node, ast.ImportFrom) and (node.module or "").startswith(DRILLS + "."):
            found.add(str(node.module).split(".")[2])
        elif isinstance(node, ast.Import):
            found.update(
                alias.name.split(".")[2]
                for alias in node.names
                if alias.name.startswith(DRILLS + ".")
            )
    return found


def instrument_keys() -> set[str]:
    return set(json.loads(TIERS.read_text(encoding="utf-8"))["tiers"]["vm"]["instrument"])


def test_every_drill_module_vm_check_imports_is_a_push_trigger() -> None:
    mods = imported_drill_modules(VM_CHECK.read_text(encoding="utf-8"))
    assert mods, "the scan found no drill imports in vm_check.py, so the check below proves nothing"
    keys = instrument_keys()
    missing = sorted(m for m in mods if ".ci/rediacc_ci/drills/%s.py" % m not in keys)
    assert missing == [], (
        "drill modules vm_check.py imports but no push trigger covers: %s" % missing
    )


def test_the_trigger_entries_name_files_that_exist() -> None:
    gone = sorted(k for k in instrument_keys() if not (ROOT / k).is_file())
    assert gone == [], "trigger entries naming no file can never fire: %s" % gone


def test_control_an_unlisted_import_is_found() -> None:
    mods = imported_drill_modules("from rediacc_ci.drills import lib, planted_drill\n")
    assert mods == {"lib", "planted_drill"}
    assert ".ci/rediacc_ci/drills/planted_drill.py" not in instrument_keys()
