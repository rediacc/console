"""The plain-words check (operator ruling ASKED:2026-12-04T14:1xZ): a final message to the operator names each piece of work by what it does, and an internal label (a plan box code, a lease number, a writer letter, an item id, a round id) only follows that name in parentheses.

Three layers: the detector over planted messages (a bad one fires and names its tokens, a good one with parenthesized codes is silent, commands in backticks and code blocks are silent), the registration (effort.json row, ladder tier, stand-down keep), and the real hook on a fixture stop, with a mutation that drops the call and must go silent.
"""

from __future__ import annotations

from rediacc_hooks.tests import wlfix
from rediacc_hooks.tests.test_wl_cap_wait import mutated_hook

P = wlfix.import_wl("wl_plainwords")
K = wlfix.import_wl("wl_checks")
E = wlfix.import_wl("wl_effort")
STD = wlfix.import_wl("wl_standdown")

KEY = "plain-words"
NEEDLE = "PLAIN WORDS"

BAD = (
    "D3 landed and lease 378 is done. Writer B reported #e23a6e81 in round a8b659c6; "
    "G4 starts next.\n"
)
GOOD = (
    "The docs heading check (D3) landed, and the team isolation recovery code "
    "(lease 378) is done. The review writer reported the stale-lock finding "
    "(#e23a6e81) in the hourly writers round (round a8b659c6).\n"
)
COMMANDS = (
    "The tick ran as `worklist.py --tick d778be9d #e23a6e81 commit:abc` and the lease "
    "path is `.claude/worktrees/d778be9d-381`.\n\n"
    "```\nA1 B2 lease 378 writer B #e23a6e81\n```\n"
)
QUOTED = "The gate printed its own line:\n\n> D3 FAIL: lease 378 holds #e23a6e81\n"
PRODUCTS = "The R2 bucket and the D1 database moved, SHA256 sums match, and the I18n pass ran.\n"


def test_fire_a_bare_label_message_names_every_token() -> None:
    got = P.bare_labels(BAD)
    assert got == ["D3", "lease 378", "Writer B", "#e23a6e81", "round a8b659c6", "G4"], got
    text = P.violation(BAD)
    assert NEEDLE in text
    for token in got:
        assert token in text, (token, text)
    # The rewritten example quotes a line of the message with the first token given a plain-words name.
    assert "<what it does> (D3) landed" in text, text


def test_silent_parenthesized_labels_after_words() -> None:
    assert P.bare_labels(GOOD) == []
    assert P.violation(GOOD) == ""


def test_silent_commands_in_backticks_and_code_blocks() -> None:
    assert P.bare_labels(COMMANDS) == []


def test_silent_quoted_tool_output_and_product_names() -> None:
    assert P.bare_labels(QUOTED) == []
    assert P.bare_labels(PRODUCTS) == []


def test_fire_a_parenthesis_that_follows_no_words() -> None:
    """CONTROL for the parenthesis rule: a code in parentheses opening a line still has no plain-words name before it."""
    assert P.bare_labels("(D3) landed.\n") == ["D3"]
    assert P.bare_labels("Landed: (D3).\n") == ["D3"]


def test_registration_effort_ladder_and_standdown() -> None:
    table, problems = E.load()
    assert not problems, problems
    row = table["checks"].get(KEY)
    assert isinstance(row, dict), row
    assert row.get("block") in table["levels"], row
    assert K.check_tier(KEY) == K.T_INTEGRITY
    for profile in STD.PROFILES:
        assert K.stand_down_keeps(profile, KEY, False, False), profile.name


def _fixture_stop(wl, message: str) -> wlfix.Result:
    wl.newturn()
    wl.say(message)
    return wl.run()


def test_hook_fire_a_bad_message_blocks_the_stop(wl) -> None:
    wl.check("block", NEEDLE, "bare labels", result=_fixture_stop(wl, BAD))


def test_hook_silent_a_good_message_and_commands(wl) -> None:
    wl.check_quiet(NEEDLE, "parenthesized labels", result=_fixture_stop(wl, GOOD))
    wl.check_quiet(NEEDLE, "commands in backticks", result=_fixture_stop(wl, COMMANDS))


def test_hook_mutant_without_the_call_goes_silent(wl) -> None:
    """MUTATION: the hook copy with the check's call removed lets the bad message through, so the fire case above is driven by the registration and nothing else."""
    mutated_hook(wl, "wl_checks.py", "_pw = wl_plainwords.violation(last_msg)", '_pw = ""')
    wl.check_quiet(NEEDLE, "mutant", result=_fixture_stop(wl, BAD))
