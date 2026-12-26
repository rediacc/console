"""The test tables of `block_wrapped_bench_wipe`, kept out of the guard so a hook call imports no test data (PLAN-tooling-code-reduction CR5); the guard forwards each name here through `guards.tables`."""

from rediacc_hooks.tests.fixtures.guards.loader import load_table

EDGE_CASES = load_table("block_wrapped_bench_wipe", "EDGE_CASES")
