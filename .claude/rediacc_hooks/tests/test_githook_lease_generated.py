"""Writers in a lease do not regenerate or commit generated outputs (operator ruling ASKED:2026-12-09T14:13Z, worklist #daf0f6d6).

The lease commit hook already admits a commit that leaves a generated output stale: `gen_docs_pre_commit` and `artifacts_pre_commit` in `.claude/rediacc_hooks/git/githooks.py` print a `landing-owned:` note through `_lease_tree` and refuse nothing on staleness, and `test_githook_lease_landing_owned.py` proves it with real git and the real hooks, the main checkout still refusing (its control). Measured again on 2026-12-09 in lease d778be9d-1241: a staged title change of `.ci/config/prose-style-rules.json` (a gen-docs provider input) ran the real `pre-commit` at rc 0 with the `doc-regions` note.

What still ordered the regeneration was the writer brief, then in `.claude/commands/r-writers.md` and since 2026-12-23 in `docs/agent-reference/writer-brief.md`: it told every lease writer to run `npx tsx scripts/gen/gen-docs.ts --write` or `npm run generate:cli-contract` and commit the outputs "because the hook refuses the commit without them", which had stopped being true. This file pins the brief to the hook: no generator is ordered in a lease, and the brief names the landing's generate step and the hook's own note.
"""

from __future__ import annotations

import importlib.util
import json
import pathlib
import re
import sys

REPO_ROOT = pathlib.Path(__file__).resolve().parents[3]
WRITER_BRIEF = REPO_ROOT / "docs" / "agent-reference" / "writer-brief.md"
ARTIFACTS = REPO_ROOT / ".claude" / "rediacc_hooks" / "git" / "artifacts.py"
REGISTRY = REPO_ROOT / ".ci" / "config" / "generated-artifacts.json"
# The generator commands the old brief ordered a writer to run in its lease.
ORDERS = (
    "gen-docs.ts --write",
    "generate:cli-contract -w",
    "i18n:generate-hashes",
)


def _brief() -> str:
    """The writer brief template of writer-brief.md: from its `Boundary:` line to the end of its `Rules:` paragraph."""
    text = WRITER_BRIEF.read_text(encoding="utf-8")
    start = text.index("Boundary:")
    rules = text.index("Rules:", start)
    end = text.index("This tree is a lease:", rules)
    return text[start:end]


def _artifacts():
    spec = importlib.util.spec_from_file_location("githook_artifacts_lease_generated", ARTIFACTS)
    assert spec is not None
    assert spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    # Its dataclasses resolve their module through sys.modules while the class body runs.
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


def test_the_writer_brief_orders_no_generator_in_a_lease():
    brief = _brief()
    ordered = [order for order in ORDERS if order in brief]
    # The ruling names gen-docs and generate:cli-contract as forbidden by name; a mention in a "no ... script, X included" clause is the prohibition, never an order.
    allowed = re.search(
        r"no regenerate or sync script, gen-docs and `generate:cli-contract` included", brief
    )
    assert allowed, "the Rules name the generators the writer does not run"
    assert not ordered, "the brief still orders %s in a lease" % ordered
    assert "commit its outputs" not in brief
    assert "refuses the commit without them" not in brief, (
        "the hook admits a stale output in a lease"
    )


def test_the_brief_names_the_landing_generate_step_and_the_hooks_note():
    brief = _brief()
    assert "generate step" in brief, "the brief says the landing writes the outputs"
    note = _artifacts().landing_owned_line("doc-regions", ("CLAUDE.md",))
    prefix = note.split(" ", 1)[0]
    assert prefix == "landing-owned:", note
    assert "`%s`" % prefix in brief, "the brief names the note the lease hook prints"


def test_the_outputs_the_old_brief_named_are_enrolled_so_the_lease_hook_owns_them():
    ids = {row["id"] for row in json.loads(REGISTRY.read_text(encoding="utf-8"))["artifacts"]}
    assert {"doc-regions", "cli-contract", "i18n-hashes"} <= ids, sorted(ids)
