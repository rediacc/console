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


def bare(text: str) -> list[str]:
    """The flagged tokens of `text`, in order of first appearance."""
    return [token for token, _line in P.found_labels(text)]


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
    got = bare(BAD)
    assert got == ["D3", "lease 378", "Writer B", "#e23a6e81", "round a8b659c6", "G4"], got
    text = P.violation(BAD)
    assert NEEDLE in text
    for token in got:
        assert token in text, (token, text)
    # The rewritten example quotes a line of the message with the first token given a plain-words name.
    assert "<what it does> (D3) landed" in text, text


def test_the_refusals_own_after_line_names_every_label() -> None:
    """The example rewrite gives EVERY flagged label of its line a placeholder name, so the after line itself passes the check (coordinator finding on the first version, which rewrote only the first label)."""
    after = P.rewrite_line(BAD.strip())
    assert bare(after) == [], after
    for name in (
        "<what it does> (D3)",
        "<what it does> (lease 378)",
        "<who> (Writer B)",
        "<the finding> (#e23a6e81)",
        "<which round> (round a8b659c6)",
        "<what it does> (G4)",
    ):
        assert name in after, (name, after)
    text = P.violation(BAD)
    shown = text.split("after:", 1)[1].strip()
    assert shown == after, text
    # CONTROL: the before line, unchanged, still fires on every label.
    assert len(bare(text.split("before:", 1)[1].split("after:", 1)[0])) == 6


def test_silent_parenthesized_labels_after_words() -> None:
    assert bare(GOOD) == []
    assert P.violation(GOOD) == ""


def test_silent_commands_in_backticks_and_code_blocks() -> None:
    assert bare(COMMANDS) == []


def test_silent_quoted_tool_output_and_product_names() -> None:
    assert bare(QUOTED) == []
    assert bare(PRODUCTS) == []


def test_fire_a_parenthesis_that_follows_no_words() -> None:
    """CONTROL for the parenthesis rule: a code in parentheses opening a line still has no plain-words name before it."""
    assert bare("(D3) landed.\n") == ["D3"]
    assert bare("Landed: (D3).\n") == ["D3"]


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


def test_fire_a_label_after_a_bare_angle_bracket() -> None:
    """Only a whole `<name>` placeholder ends a word; `x>(D3)` still names a bare label (review 4d280f24.1)."""
    assert "D3" in bare("The step x>(D3) shipped.")
    assert not bare("The step <what it does> (D3) shipped.")


def test_refusal_quotes_the_operators_own_line_not_the_masked_one() -> None:
    """The before line keeps the backticks and quotes of the message, and the after line rewrites that same line (review 45cee034.1)."""
    msg = 'D3 landed via `npm run x` and "quoted A1".\n'
    text = P.violation(msg)
    assert 'before: D3 landed via `npm run x` and "quoted A1".' in text, text
    assert 'after:  <what it does> (D3) landed via `npm run x` and "quoted A1".' in text, text
    assert "CODE" not in text, text
    assert "QUOTE" not in text, text


def test_rewrite_line_masks_code_spans_itself() -> None:
    """A direct caller passing raw text gets the labels inside backticks left alone (review 4d280f24.4)."""
    assert P.rewrite_line("D3 ran `A1 x`") == "<what it does> (D3) ran `A1 x`"


def test_quarters_with_a_year_and_rfc_numbers_are_not_labels() -> None:
    """Ordinary prose such as a quarter with its year or an RFC number is no label (review 45cee034.2); a bare quarter-shaped code alone still is."""
    assert bare("The Q3 2026 plan follows RFC822 headers.\n") == []
    assert bare("Q3 landed.\n") == ["Q3"]


def test_slash_joined_labels_are_not_a_path() -> None:
    """`D3/D4` is two bare labels, not a path (review 45cee034.3); a real path or URL still hides its segments."""
    assert bare("D3/D4 landed.\n") == ["D3", "D4"]
    assert bare("Read agent/plans/A1.md and https://example.com/D3 first.\n") == []


def test_an_unclosed_fence_does_not_hide_the_rest() -> None:
    """Only a closed fence is a code block (review 45cee034.4)."""
    assert bare("Output:\n```\nA1 ok\nD3 landed.\n") == ["A1", "D3"]
    assert bare("```\nA1 ok\n```\nDone.\n") == []


def test_writer_letters_in_lowercase_fire_but_pronoun_and_article_do_not() -> None:
    """A lowercase writer letter is still a label (review 45cee034.5); the first-person pronoun and the article a after writer are prose (operator ruling 2026-12-04)."""
    assert bare("writer b reported.\n") == ["writer b"]
    assert bare("Every writer I started reported, and the writer a brief went to is done.\n") == []
    assert bare("Writer B reported.\n") == ["Writer B"]


def test_only_a_placeholder_name_of_the_rewrite_ends_a_word() -> None:
    """An arbitrary angle-bracketed span before a parenthesis is no plain-words name (review bf5adf84.1, .2)."""
    assert bare("The step <x>(D3) shipped.\n") == ["D3"]
    assert bare("The step a <b c>(D4) shipped.\n") == ["D4"]
    for name in set(P.PLACEHOLDERS.values()):
        assert bare("The step %s (D3) shipped.\n" % name) == [], name


def test_a_capitalised_writer_i_is_a_label_but_the_pronoun_behind_prose_is_not() -> None:
    """`Writer I` names the ninth writer (review fbdec3d4.1); `every writer I started` stays prose, and so does a lowercase `writer a`."""
    assert bare("Writer I reported.\n") == ["Writer I"]
    assert bare("Every writer I started reported.\n") == []
    assert bare("The writer a brief went to is done.\n") == []


def test_a_paren_label_after_a_masked_line_is_not_silenced() -> None:
    """A `(D3)` opening a line behind a quote or a link target follows no word (review fbdec3d4.2); the same line behind prose stays allowed."""
    assert bare("> tool output\n(D3) landed.\n") == ["D3"]
    assert bare("See [the docs](agent/x.md)\n(D3) landed.\n") == ["D3"]
    assert bare("The docs heading check\n(D3) landed.\n") == []
    assert bare("The gate printed:\n> tool output\nand the docs check (D3) landed.\n") == []


def test_the_after_line_rewrites_the_window_the_before_line_shows() -> None:
    """A label past column 160 appears in both the before and the after line (review fbdec3d4.3); a short line is quoted whole."""
    long = "x" * 200 + " D3 landed."
    text = P.violation(long + "\n")
    before = next(ln for ln in text.splitlines() if ln.strip().startswith("before:"))
    after = next(ln for ln in text.splitlines() if ln.strip().startswith("after:"))
    assert "D3" in before, text
    assert "(D3)" in after, text
    short = P.violation("D3 landed.\n")
    assert "before: D3 landed." in short
    assert "after:  <what it does> (D3) landed." in short
