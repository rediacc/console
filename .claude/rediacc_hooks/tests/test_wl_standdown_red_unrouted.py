"""A red not routed to its writer still blocks while the session stands down (wl_standdown.CORE).

`red-unrouted` (wl_checks.red_unrouted_rows, operator ruling #c5ade565 (c)) names a repair brief whose writers got no SendMessage since it was written. wl_standdown's profiles are KEEP lists, so a key named in none of them stands down; under CONC_WAIT, the saturated wait, the red would then sit parked while the lead waits on writers, and only the lead's SendMessage reaches the writer that landed it. It stands beside `resume-dead-agent`, the same roster family.
"""

from __future__ import annotations

from rediacc_hooks.tests import wlfix

STD = wlfix.import_wl("wl_standdown")

KEY = "red-unrouted"
SIBLING = "resume-dead-agent"


def test_every_profile_keeps_an_unrouted_red_beside_a_dead_writer() -> None:
    assert len(STD.PROFILES) >= 3, "SETUP: wl_standdown lists only %d profile(s)" % len(
        STD.PROFILES
    )
    for profile in STD.PROFILES:
        assert STD.keeps(profile, SIBLING, False, False), (
            "SETUP: %s no longer keeps %s, the sibling this key stands beside"
            % (profile.name, SIBLING)
        )
        assert STD.keeps(profile, KEY, False, False), (
            "%s stands down %s: a red would be parked while its writer waits for no message"
            % (profile.name, KEY)
        )


def test_the_saturated_wait_still_raises_it() -> None:
    assert STD.keeps(STD.CONC_WAIT, KEY, False, False)
    assert KEY in STD.CORE
    assert KEY not in STD.PARKED_BY_DESIGN


def test_control_conc_wait_still_parks_a_key_it_does_not_keep() -> None:
    """keeps() must be able to say no, or the cases above prove nothing."""
    assert not STD.keeps(STD.CONC_WAIT, "no-such-check", False, False)
