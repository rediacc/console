"""The test tables of `block_gate_contract_shell_write`, kept out of the guard so a hook call imports no test data (PLAN-tooling-code-reduction CR5); the guard forwards each name here through `guards.tables`. The full control set is `test-block_gate_contract_shell_write.py` beside the guard; these rows are its cases in the guard differential (test_guards_differential.py)."""

from rediacc_hooks.tests.fixtures.guards.loader import load_table

EDGE_CASES = load_table("block_gate_contract_shell_write", "EDGE_CASES")
