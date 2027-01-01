"""guide_links against an injected fetch: no request leaves the process, and nobody waits."""

from __future__ import annotations

import datetime as dt
import json
import urllib.parse

import pytest

from rediacc_ci.ops import guide_links as gl

TODAY = dt.date(2027, 1, 4)


def country(root, slug, urls, checked="2026-12-23"):
    first, *rest = urls
    empty = {"confirmed": True, "text": ["x"], "links": []}
    points = dict.fromkeys(("where", "cost", "tax", "think"), empty)
    points["register"] = {**empty, "links": [{"name": "n", "url": u} for u in rest]}
    (root / f"{slug}.json").write_text(
        json.dumps(
            {
                "code": "XX",
                "checked": checked,
                "offices": [{"name": "o", "url": first}],
                "points": points,
            }
        ),
        encoding="utf-8",
    )


def answers(table, calls=None):
    def fetch(url):
        if calls is not None:
            calls.append(url)
        reply = table.get(url, gl.Reply(200, url))
        return reply.pop(0) if isinstance(reply, list) else reply

    return fetch


def run(root, table, calls=None, waits=None):
    return gl.report(
        root, TODAY, answers(table, calls), (waits if waits is not None else []).append
    )


def states(found):
    return {f.url or f.where: f.state for f in found}


def test_a_link_that_answers_is_no_finding(tmp_path):
    country(tmp_path, "austria", ["https://a.example/1", "https://a.example/2"])
    assert run(tmp_path, {}) == []


@pytest.mark.parametrize("status", [404, 410])
def test_a_page_that_is_gone_is_broken_and_names_its_countries(tmp_path, status):
    url = "https://a.example/1"
    country(tmp_path, "austria", [url])
    country(tmp_path, "belgium", [url])
    (found,) = run(tmp_path, {url: gl.Reply(status, url)})
    assert (found.state, found.where) == (gl.BROKEN, "austria, belgium")


def test_a_deep_link_that_ends_on_the_start_page_moved(tmp_path):
    url = "https://a.example/guide/1"
    country(tmp_path, "austria", [url, "https://b.example/"])
    found = run(tmp_path, {url: gl.Reply(200, "https://a.example/en/")})
    assert states(found) == {url: gl.MOVED}
    assert gl.exit_code(found) == 0


def test_a_page_that_is_named_in_the_query_did_not_move(tmp_path):
    url = "https://a.example/?trade"
    country(tmp_path, "austria", [url])
    assert run(tmp_path, {}) == []


def test_an_address_with_other_letters_is_encoded_once():
    assert gl.ascii_url("https://a.example/ΔΔ:x?q=ä") == (
        "https://a.example/%CE%94%CE%94:x?q=%C3%A4"
    )
    assert gl.ascii_url("https://a.example/%CE%94?a=1&b=") == "https://a.example/%CE%94?a=1&b="


def test_a_site_known_to_hang_up_on_programs_is_not_asked(tmp_path):
    host = next(iter(gl.BY_HAND))
    country(tmp_path, "austria", [f"https://{host}/1", "https://a.example/1"])
    calls: list = []
    found = run(tmp_path, {}, calls)
    assert calls == ["https://a.example/1"]
    assert [f.state for f in found] == [gl.REFUSED]


def test_a_site_by_hand_is_still_in_the_guide():
    links, _ = gl.load(gl.COUNTRIES)
    hosts = {urllib.parse.urlsplit(u).hostname for u in links}
    assert set(gl.BY_HAND) <= hosts


def test_a_site_that_refuses_robots_is_for_a_person_and_not_red(tmp_path):
    url = "https://a.example/1"
    country(tmp_path, "austria", [url])
    found = run(tmp_path, {url: gl.Reply(403, url)})
    assert states(found) == {url: gl.REFUSED}
    assert gl.exit_code(found) == 0


def other_sites(count):
    return [f"https://site{n}.example/1" for n in range(count)]


def test_no_answer_is_tried_twice_and_then_a_warning(tmp_path):
    down, slow = "https://a.example/1", "https://b.example/1"
    country(tmp_path, "austria", [down, slow, *other_sites(8)])
    calls: list = []
    none = gl.Reply(0, error="TimeoutError")
    found = run(tmp_path, {down: gl.Reply(503, down), slow: [none, gl.Reply(200, slow)]}, calls)
    assert states(found) == {down: gl.NO_ANSWER}
    assert (calls.count(down), calls.count(slow)) == (2, 2)
    assert gl.exit_code(found) == 0


def test_a_dead_link_beside_a_silent_site_is_still_red(tmp_path):
    down, gone = "https://a.example/1", "https://b.example/1"
    country(tmp_path, "austria", [down, gone, *other_sites(8)])
    found = run(tmp_path, {down: gl.Reply(0, error="TimeoutError"), gone: gl.Reply(404, gone)})
    assert [f.state for f in found] == [gl.BROKEN, gl.NO_ANSWER]
    assert gl.exit_code(found) == 1


@pytest.mark.parametrize(("down", "red"), [(2, False), (3, True)])
def test_more_than_a_tenth_of_the_sites_silent_is_our_network(tmp_path, down, red):
    urls = other_sites(20)
    country(tmp_path, "austria", urls)
    found = run(tmp_path, {u: gl.Reply(0, error="TimeoutError") for u in urls[:down]})
    named = [f for f in found if f.state == gl.NETWORK]
    assert len(named) == int(red)
    assert gl.exit_code(found) == int(red)
    if red:
        assert found[0] == named[0]
        assert "3 of 20 sites" in named[0].why
        assert "our own network" in named[0].why


def test_a_site_with_one_answer_is_not_silent(tmp_path):
    urls = ["https://a.example/1", "https://a.example/2"]
    country(tmp_path, "austria", urls)
    found = run(tmp_path, {urls[0]: gl.Reply(503, urls[0])})
    assert states(found) == {urls[0]: gl.NO_ANSWER}
    assert gl.exit_code(found) == 0


def test_a_silent_site_is_left_alone_after_two_addresses(tmp_path):
    urls = [f"https://a.example/{n}" for n in range(5)]
    country(tmp_path, "austria", [*urls, *other_sites(12)])
    calls: list = []
    found = run(tmp_path, {u: gl.Reply(0, error="TimeoutError") for u in urls}, calls)
    assert sorted(c for c in calls if c in urls) == [urls[0], urls[0], urls[1], urls[1]]
    assert [f.state for f in found] == [gl.NO_ANSWER] * 5
    assert gl.exit_code(found) == 0


def test_with_no_network_the_run_ends_early_and_says_so(tmp_path):
    urls = other_sites(100)
    country(tmp_path, "austria", urls)
    calls: list = []
    found = run(tmp_path, {u: gl.Reply(0, error="TimeoutError") for u in urls}, calls)
    assert found[0].state == gl.NETWORK
    # Eleven silent sites decide it; up to three more may have started beside the last one.
    assert 11 <= len(set(calls)) <= 11 + gl.SITES_AT_ONCE - 1


def test_each_address_is_asked_once_and_a_site_gets_a_pause(tmp_path):
    urls = ["https://a.example/1", "https://a.example/2", "https://a.example/2#part"]
    country(tmp_path, "austria", urls)
    country(tmp_path, "belgium", urls)
    calls: list = []
    waits: list = []
    run(tmp_path, {}, calls, waits)
    assert sorted(calls) == urls[:2]
    assert waits == [gl.PAUSE_S]


def test_a_site_that_says_too_many_requests_is_left_alone(tmp_path):
    urls = [f"https://a.example/{n}" for n in range(3)]
    country(tmp_path, "austria", urls)
    calls: list = []
    found = run(tmp_path, {urls[0]: gl.Reply(429, urls[0])}, calls)
    assert calls == urls[:1]
    assert set(states(found).values()) == {gl.REFUSED}
    assert len(found) == 3


def test_a_page_is_old_after_six_months(tmp_path):
    country(tmp_path, "austria", ["https://a.example/1"], checked="2026-07-04")
    country(tmp_path, "belgium", ["https://a.example/1"], checked="2026-07-05")
    found = run(tmp_path, {})
    assert states(found) == {"austria": gl.OLD}
    assert gl.exit_code(found) == 1


def test_it_reports_and_never_changes_a_page(tmp_path):
    url = "https://a.example/1"
    country(tmp_path, "austria", [url], checked="2020-01-01")
    before = (tmp_path / "austria.json").read_bytes()
    run(tmp_path, {url: gl.Reply(404, url)})
    assert [p.name for p in tmp_path.iterdir()] == ["austria.json"]
    assert (tmp_path / "austria.json").read_bytes() == before


def test_an_empty_folder_is_a_moved_path_and_never_green(tmp_path):
    with pytest.raises(SystemExit):
        run(tmp_path, {})


def test_the_real_folder_holds_countries():
    links, checked = gl.load(gl.COUNTRIES)
    assert links
    assert checked
