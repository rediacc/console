"""`bws_env store-from-env` writes a value without ever putting it on a spawned argv.

THE DEFECT PINNED HERE. The verb used to run `bws secret edit --value <VALUE> <ID>`: bws 2.1.0 takes a value on argv only, and argv is world-readable through /proc/<pid>/cmdline for the life of the call. `./run.sh account reset` pushed the freshly minted DEV private keys that way. The write now goes through `private/account/scripts/rotation/bws-write.ts` with the request on STDIN.

METHOD. Both programs the verb can reach are faked on a scrubbed PATH, and each fake appends the argv it was started with (and, for the writer, its cwd and stdin) to one log. The store is a JSON file the fake `bws` lists and the fake writer edits, so the verb's own read-back is exercised for real. The assertion is that no logged argv carries the value, verbatim or inside any base64 run, and a positive control proves that check fires on the old argv shape.

The writer's REST protocol and its round trip against a fake Secrets Manager are tested where the writer lives: `private/account/tests/integration/rotation-bws-write.test.ts`.
"""

import base64
import binascii
import json
import re
import shlex
import stat
import time

import pytest

from rediacc_ci import paths
from rediacc_ci.core import bao_env, bws_env
from rediacc_ci.tests import differential as diff

REPO = paths.repo_root()
VALUE = "SENTINEL-STORE-FROM-ENV-9d2b7e"
ENTRY_ID = "c0ffee00-0000-4000-8000-000000000001"
PROJECT = "c0ffee00-0000-4000-8000-0000000000aa"

FAKE_BWS = r"""#!/usr/bin/env python3
import json, os, sys
root = os.environ["FIXTURE_ROOT"]
with open(os.path.join(root, "spawn.log"), "a") as log:
    log.write(json.dumps({"prog": "bws", "argv": sys.argv}) + "\n")
if "--color" not in sys.argv:
    sys.exit(3)
if sys.argv[1:3] != ["secret", "list"]:
    print("fake bws: only `secret list` is served", file=sys.stderr)
    sys.exit(4)
print(open(os.path.join(root, "store.json")).read())
"""

FAKE_NPX = r"""#!/usr/bin/env python3
import json, os, sys
root = os.environ["FIXTURE_ROOT"]
stdin = sys.stdin.read()
with open(os.path.join(root, "spawn.log"), "a") as log:
    log.write(json.dumps({"prog": "npx", "argv": sys.argv, "cwd": os.getcwd(), "stdin": stdin}) + "\n")
if os.environ.get("FAKE_WRITER_FAIL"):
    print("bws-api: edit x failed (HTTP 500): fake", file=sys.stderr)
    sys.exit(1)
req = json.loads(stdin)
path = os.path.join(root, "store.json")
rows = json.load(open(path))
if req["op"] == "create":
    req["id"] = "c0ffee00-0000-4000-8000-0000000000%02d" % (len(rows) + 1)
    rows.append({"id": req["id"], "key": req["key"], "value": req["value"], "note": req["note"], "projectId": req["projectIds"][0]})
for row in rows:
    if row["id"] == req["id"]:
        row.update(key=req["key"], value=req["value"], note=req["note"], projectId=req["projectIds"][0])
json.dump(rows, open(path, "w"))
print(req["id"])
"""


def _exe(path, body: str) -> None:
    path.write_text(body, encoding="utf-8")
    path.chmod(path.stat().st_mode | stat.S_IEXEC | stat.S_IXGRP | stat.S_IXOTH)


def _fixture(root, *, with_writer: bool = True):
    (root / "bin").mkdir(parents=True)
    _exe(root / "bin" / "bws", FAKE_BWS)
    _exe(root / "bin" / "npx", FAKE_NPX)
    rows = [
        {
            "id": ENTRY_ID,
            "key": "DEMO_KEY_DEV",
            "value": "old-value",
            "note": "kept note",
            "projectId": PROJECT,
            "organizationId": "org",
        },
        {"id": "other", "key": "UNTOUCHED", "value": "u", "note": "", "projectId": PROJECT},
    ]
    (root / "store.json").write_text(json.dumps(rows), encoding="utf-8")
    if with_writer:
        script = root / "private" / "account" / bws_env.WRITER_SCRIPT_REL
        script.parent.mkdir(parents=True)
        script.write_text("// stand-in; the fake npx on PATH answers\n", encoding="utf-8")
    return root


def _run(
    root,
    *,
    extra: dict | None = None,
    argv: str = "store-from-env 'DEMO_KEY_DEV > DEMO_KEY'",
) -> tuple[int, str, str]:
    env = diff.env_for(
        PATH="%s:/usr/local/bin:/usr/bin:/bin" % (root / "bin"),
        BWS_ENV_ROOT=str(root),
        XDG_CONFIG_HOME=str(root / "xdg"),
        BWS_ACCESS_TOKEN="fixture-token-not-a-credential",
        FIXTURE_ROOT=str(root),
        DEMO_KEY=VALUE,
        **(extra or {}),
    )
    return diff.bash_streams(
        "PYTHONPATH=.ci python3 -m rediacc_ci.core.bws_env %s" % argv,
        env=env,
    )


def _spawns(root) -> list[dict]:
    log = root / "spawn.log"
    if not log.exists():
        return []
    return [json.loads(line) for line in log.read_text(encoding="utf-8").splitlines()]


def carries_secret(text: str, secret: str) -> bool:
    """The secret verbatim, or inside any base64 run at any of the four alignments."""
    if secret in text:
        return True
    needle = secret.encode("utf-8")
    for run in re.findall(r"[A-Za-z0-9+/_-]{8,}", text):
        for offset in range(4):
            chunk = run[offset:]
            # Pad a tail of 2 or 3 symbols back into a quantum; a lone trailing symbol carries no byte.
            chunk = chunk[:-1] if len(chunk) % 4 == 1 else chunk + "=" * (-len(chunk) % 4)
            for decode in (base64.b64decode, base64.urlsafe_b64decode):
                try:
                    if needle in decode(chunk):
                        return True
                except (binascii.Error, ValueError):
                    continue
    return False


def test_the_check_fires_on_the_old_argv_shape() -> None:
    """Positive control: the shape this file exists to forbid is caught, plain and base64'd."""
    old = ["bws", "secret", "edit", "--value", VALUE, "--output", "none", ENTRY_ID]
    assert carries_secret(" ".join(old), VALUE)
    for pad in ("", "a", "ab"):
        wrapped = base64.b64encode((pad + VALUE).encode()).decode()
        assert carries_secret("echo %s | base64 -d" % wrapped, VALUE)
    assert not carries_secret(" ".join(bws_env.WRITER_ARGV), VALUE)


def test_store_from_env_writes_through_stdin_and_reads_back(tmp_path) -> None:
    root = _fixture(tmp_path / "ok")
    code, out, err = _run(root)
    assert (code, out) == (0, "DEMO_KEY_DEV MATCH\n"), err
    spawns = _spawns(root)
    assert [s["prog"] for s in spawns] == ["bws", "npx", "bws"], "list, write, read back"
    for s in spawns:
        assert not carries_secret(" ".join(s["argv"]), VALUE), s["argv"]
    writer = spawns[1]
    assert writer["argv"][1:] == list(bws_env.WRITER_ARGV[1:])
    assert writer["cwd"] == str(root / "private" / "account")
    request = json.loads(writer["stdin"])
    assert request == {
        "op": "edit",
        "id": ENTRY_ID,
        "key": "DEMO_KEY_DEV",
        "value": VALUE,
        "note": "kept note",
        "projectIds": [PROJECT],
    }, "the REST edit replaces key, note and project, so the listed ones are sent back"
    for stream in (out, err):
        assert not carries_secret(stream, VALUE)
    rows = {r["key"]: r for r in json.loads((root / "store.json").read_text(encoding="utf-8"))}
    assert rows["UNTOUCHED"]["value"] == "u"


def test_a_failed_write_is_refused_without_the_value(tmp_path) -> None:
    root = _fixture(tmp_path / "fail")
    code, out, err = _run(root, extra={"FAKE_WRITER_FAIL": "1"})
    assert code == 1
    assert out == ""
    assert "editing DEMO_KEY_DEV failed (rc=1: the writer failed; its stderr is withheld" in err
    assert "HTTP 500" not in err
    assert not carries_secret(err, VALUE)
    assert [s["prog"] for s in _spawns(root)] == ["bws", "npx", "bws"], (
        "the read-back says it did not land"
    )


def test_a_missing_writer_is_refused_before_any_write(tmp_path) -> None:
    root = _fixture(tmp_path / "nowriter", with_writer=False)
    code, _out, err = _run(root)
    assert code == 1
    assert "the private/account submodule is needed to write" in err
    assert [s["prog"] for s in _spawns(root)] == ["bws"]


def test_write_secret_refuses_an_answer_that_is_not_the_id(tmp_path) -> None:
    root = _fixture(tmp_path / "id")
    (root / "bin" / "npx").write_text(
        "#!/bin/sh\ncat >/dev/null\necho something-else\n", encoding="utf-8"
    )
    env = diff.env_for(PATH="%s:/usr/bin:/bin" % (root / "bin"))
    failure = bws_env.write_secret(str(root), {"op": "edit", "id": ENTRY_ID, "value": VALUE}, env)
    assert failure == "the writer answered an unexpected id"


def _write_with_fake_npx(tmp_path, name: str, script: str, request: dict) -> str | None:
    root = _fixture(tmp_path / name)
    (root / "bin" / "npx").write_text(script, encoding="utf-8")
    env = diff.env_for(PATH="%s:/usr/bin:/bin" % (root / "bin"))
    return bws_env.write_secret(str(root), request, env)


def test_write_secret_never_relays_the_writers_stderr(tmp_path) -> None:
    for name, value, echo in (
        ("whole", VALUE, VALUE),
        ("multiline", "first-line-secret\nsecond-line-secret", "second-line-secret"),
        ("short", "zq7\n", "zq7"),
        ("prefix", "a-long-secret-value-here", "a-long-se"),
    ):
        failure = _write_with_fake_npx(
            tmp_path,
            name,
            '#!/bin/sh\ncat >/dev/null\necho "bad: %s" >&2\nexit 1\n' % echo,
            {"op": "edit", "id": ENTRY_ID, "value": value},
        )
        assert failure is not None
        assert failure.startswith("rc=1: ")
        assert echo not in failure
        assert "withheld" in failure
        hint = "run `cd %s && npx --no tsx scripts/rotation/bws-write.ts`"
        assert hint % shlex.quote(str(tmp_path / name)) in failure


def test_write_secret_hint_quotes_a_directory_with_spaces(tmp_path) -> None:
    failure = _write_with_fake_npx(
        tmp_path,
        "dir with space",
        "#!/bin/sh\ncat >/dev/null\nexit 1\n",
        {"op": "edit", "id": ENTRY_ID, "value": VALUE},
    )
    assert failure is not None
    assert "cd '%s' && " % (tmp_path / "dir with space") in failure


def test_write_secret_survives_non_utf8_output(tmp_path) -> None:
    failure = _write_with_fake_npx(
        tmp_path,
        "binary",
        "#!/bin/sh\ncat >/dev/null\nprintf '\\377\\376' >&2\nexit 1\n",
        {"op": "edit", "id": ENTRY_ID, "value": VALUE},
    )
    assert failure is not None
    assert failure.startswith("rc=1")


def test_write_secret_refuses_a_request_without_an_id(tmp_path) -> None:
    failure = _write_with_fake_npx(
        tmp_path,
        "noid",
        "#!/bin/sh\ncat >/dev/null\necho anything\n",
        {"op": "edit", "value": VALUE},
    )
    assert failure == "the writer answered an unexpected id"


NEW_ID = "0b5e1a7d-0000-4000-8000-0000000000c7"


def test_write_secret_create_accepts_the_new_entrys_id(tmp_path) -> None:
    # #c938b4ab: a create carries no id, so the new id the writer answers was compared to None and the successful create reported "the writer answered an unexpected id".
    failure = _write_with_fake_npx(
        tmp_path,
        "create",
        "#!/bin/sh\ncat >/dev/null\necho %s\n" % NEW_ID,
        {"op": "create", "key": "DEMO_NEW_KEY", "value": VALUE},
    )
    assert failure is None


def test_write_secret_create_refuses_an_answer_that_is_not_an_id(tmp_path) -> None:
    for name, script in (
        ("empty", "#!/bin/sh\ncat >/dev/null\n"),
        ("not-an-id", "#!/bin/sh\ncat >/dev/null\necho created\n"),
        ("echoed-value", "#!/bin/sh\ncat >/dev/null\necho %s\n" % VALUE),
        ("id-and-more", "#!/bin/sh\ncat >/dev/null\necho %s\necho %s\n" % (NEW_ID, VALUE)),
    ):
        failure = _write_with_fake_npx(
            tmp_path,
            "create-" + name,
            script,
            {"op": "create", "key": "DEMO_NEW_KEY", "value": VALUE},
        )
        assert failure == "the writer answered an unexpected id", name
        assert VALUE not in failure


def test_write_secret_timeout_kills_the_writer_group(tmp_path, monkeypatch) -> None:
    marker = tmp_path / "late-write"
    monkeypatch.setattr(bws_env, "WRITER_TIMEOUT_S", 1)
    failure = _write_with_fake_npx(
        tmp_path,
        "slow",
        "#!/bin/sh\ncat >/dev/null\n(sleep 3; echo late > %s) &\nwait\n" % marker,
        {"op": "edit", "id": ENTRY_ID, "value": VALUE},
    )
    assert failure == "cannot run npx: TimeoutExpired"
    time.sleep(3.5)
    assert not marker.exists(), "the grandchild outlived the timeout and wrote late"


def _run_spec(root, spec: str, *, create: bool) -> tuple[int, str, str]:
    env = diff.env_for(
        PATH="%s:/usr/local/bin:/usr/bin:/bin" % (root / "bin"),
        BWS_ENV_ROOT=str(root),
        XDG_CONFIG_HOME=str(root / "xdg"),
        BWS_ACCESS_TOKEN="fixture-token-not-a-credential",
        FIXTURE_ROOT=str(root),
        DEMO_KEY=VALUE,
    )
    flag = "--create " if create else ""
    return diff.bash_streams(
        "PYTHONPATH=.ci python3 -m rediacc_ci.core.bws_env store-from-env %s%s"
        % (flag, shlex.quote(spec)),
        env=env,
    )


# ---- what a write that is not read back as written means for the value


@pytest.fixture
def one(tmp_path, monkeypatch):
    """`put` and `store-from-env` over one row. `row` is what Bitwarden lists after the write, `behind` the names OpenBao did not take, `places` the ones its map holds."""
    before = {"key": "A", "id": ENTRY_ID, "projectId": PROJECT, "value": "old"}
    state: dict = {
        "row": {**before, "value": VALUE},
        "behind": [],
        "places": ["A"],
        "failure": None,
    }
    script = tmp_path / "private" / "account" / bws_env.WRITER_SCRIPT_REL
    script.parent.mkdir(parents=True)
    script.write_text("", encoding="utf-8")
    value = tmp_path / "value"
    value.write_text(VALUE, encoding="utf-8")
    value.chmod(0o600)
    wrote: list[str] = []

    def write(_account, request, _env):
        wrote.append(request["key"])
        return state["failure"]

    def listing(_bws, _env):
        if wrote and state["row"] is None:
            raise bws_env.RefusalError(["the store could not be read"])
        return [dict(state["row"] if wrote else before)]

    monkeypatch.setenv("LOCAL", VALUE)
    monkeypatch.setattr(bws_env, "root", lambda _env=None: str(tmp_path))
    monkeypatch.setattr(bws_env, "with_token", lambda _env=None: {})
    monkeypatch.setattr(bws_env, "binary", lambda _env=None: "bws")
    monkeypatch.setattr(bws_env, "listing", listing)
    monkeypatch.setattr(bws_env, "write_secret", write)
    monkeypatch.setattr(bws_env, "refresh_map", lambda _bws, _env: 0)
    monkeypatch.setattr(bao_env, "bitwarden_refusal", lambda _names: "")
    monkeypatch.setattr(bao_env, "second_store", lambda _values: list(state["behind"]))
    monkeypatch.setattr(
        bao_env, "load_map", lambda: {"secrets": {n: "ci/main/" + n for n in state["places"]}}
    )
    state["argv"] = {
        "store-from-env": ["store-from-env", "A > LOCAL"],
        "put": ["put", "A", "--from-file", str(value), "--update"],
    }
    return state


VERBS = pytest.mark.parametrize("verb", ["store-from-env", "put"])


@pytest.mark.parametrize(("took", "rc"), [(["A", "B"], 7), (["A"], 1), ([], 1)])
def test_one_value_in_neither_store_makes_the_batch_a_lost_one(monkeypatch, capsys, took, rc):
    monkeypatch.setattr(bao_env, "placed", lambda _names: list(took))
    assert bws_env._mismatch("put", ["A", "B"], []) == rc
    assert ("neither store does for B" in capsys.readouterr().err) is (took == ["A"])


def test_an_unknown_write_still_says_which_store_lacks_an_earlier_name() -> None:
    said = bws_env._failed_write("C", [], ["A"], [], unknown=True)
    assert said.startswith("Bitwarden alone holds the new value of A. Of C ")


@VERBS
def test_a_mismatch_whose_value_openbao_holds_is_no_lost_value(one, capsys, verb) -> None:
    """Review 8ce75760.1: exit 1 says that no store has the value, and its callers then make another one."""
    one["row"]["value"] = "somebody else's"
    rc = bws_env.main(one["argv"][verb])
    assert rc == bws_env.MISMATCH_RC == 7
    note = bws_env.stored_note(rc)
    assert note
    assert "OpenBao holds the new value" in note
    assert "do not make another one" in note
    err = capsys.readouterr().err
    assert "OpenBao does for A" in err
    assert VALUE not in err


def test_the_commands_a_mismatch_names_are_the_ones_the_tools_take(tmp_path, monkeypatch) -> None:
    note = bws_env.stored_note(bws_env.MISMATCH_RC) or ""
    got = re.search(r"rediacc_ci\.core\.bao_env (get [^`]*)`", note)
    put = re.search(r"rediacc_ci\.core\.bws_env put ([^`]*)`", note)
    assert got
    assert put
    path = str(tmp_path / "value")
    monkeypatch.setattr(bao_env, "load_map", lambda: {"secrets": {"A": "ci/deploy/A"}})
    monkeypatch.setattr(bao_env, "default_kind", lambda *_a: "release")
    monkeypatch.setattr(bao_env, "read_token", lambda *_a: "")
    monkeypatch.setattr(bao_env, "read_value", lambda *_a, **_kw: VALUE)

    def words(text: str) -> list[str]:
        return [{"NAME": "A", "PATH": path}.get(w, w) for w in text.split()]

    assert bao_env.main(words(got[1])) == 0
    assert bws_env._put_args(words(put[1])) == ("A", path, "", True)
    assert bws_env._read_value_file(path) == (VALUE, "")


@VERBS
@pytest.mark.parametrize("why", ["OpenBao refused it", "OpenBao has no place for it"])
def test_a_mismatch_whose_value_no_store_holds_is_a_lost_value(one, capsys, verb, why) -> None:
    one["row"]["value"] = "old"
    one["behind" if why == "OpenBao refused it" else "places"] = (
        ["A"] if why == "OpenBao refused it" else []
    )
    rc = bws_env.main(one["argv"][verb])
    assert rc == 1
    assert bws_env.stored_note(rc) is None
    assert "OpenBao does for" not in capsys.readouterr().err


@VERBS
def test_an_entry_listed_without_a_value_is_not_read_back(one, capsys, verb) -> None:
    """Review 8ce75760.4: `put` took a listing without a value for a confirmation and answered 0."""
    one["row"]["value"] = None
    assert bws_env.main(one["argv"][verb]) == bws_env.UNREAD_RC
    err = capsys.readouterr().err
    assert "lists A without a value" in err
    assert "Do not make another value" in err


@VERBS
def test_an_unknown_write_does_not_say_that_nothing_was_stored(one, capsys, verb) -> None:
    """Review 8ce75760.3: the same message then said that the write may have landed."""
    one["failure"], one["row"] = "rc=1: the writer failed", None
    assert bws_env.main(one["argv"][verb]) == bws_env.UNKNOWN_RC
    err = capsys.readouterr().err
    assert "no new value was stored" not in err
    assert "Of A Bitwarden holds the earlier value or" in err


def _with_map(root, project: str | None) -> None:
    cfg = root / ".ci" / "config"
    cfg.mkdir(parents=True, exist_ok=True)
    body: dict = {"secrets": {}}
    if project is not None:
        body["projects"] = {"release": project}
    (cfg / "bws-secret-map.json").write_text(json.dumps(body), encoding="utf-8")


def test_control_an_absent_name_is_refused_without_create(tmp_path) -> None:
    root = _fixture(tmp_path / "nocreate")
    _with_map(root, PROJECT)
    code, out, err = _run_spec(root, "NEW_TOKEN > DEMO_KEY", create=False)
    assert (code, out) == (1, "")
    assert "refusing to create (pass --create): NEW_TOKEN" in err
    assert [s["prog"] for s in _spawns(root)] == ["bws"], "no write"


def test_create_makes_the_absent_name_in_the_maps_project_through_stdin(tmp_path) -> None:
    root = _fixture(tmp_path / "create")
    _with_map(root, PROJECT)
    code, out, err = _run_spec(root, "NEW_TOKEN > DEMO_KEY", create=True)
    assert (code, out) == (0, "NEW_TOKEN MATCH\n"), err
    spawns = _spawns(root)
    assert [s["prog"] for s in spawns] == ["bws", "npx", "bws"], "list, create, read back"
    for s in spawns:
        assert not carries_secret(" ".join(s["argv"]), VALUE), s["argv"]
    request = json.loads(spawns[1]["stdin"])
    assert request == {
        "op": "create",
        "key": "NEW_TOKEN",
        "value": VALUE,
        "note": "created by bws_env store-from-env --create",
        "projectIds": [PROJECT],
    }
    for stream in (out, err):
        assert not carries_secret(stream, VALUE)


def test_create_without_a_map_project_is_refused_before_any_write(tmp_path) -> None:
    root = _fixture(tmp_path / "noproject")
    _with_map(root, None)
    code, _out, err = _run_spec(root, "NEW_TOKEN > DEMO_KEY", create=True)
    assert code == 1
    assert "no `projects` table" in err
    assert [s["prog"] for s in _spawns(root)] == ["bws"]


def test_create_refuses_one_absent_name_given_twice_before_any_write(tmp_path) -> None:
    root = _fixture(tmp_path / "dupcreate")
    _with_map(root, PROJECT)
    env = diff.env_for(
        PATH="%s:/usr/local/bin:/usr/bin:/bin" % (root / "bin"),
        BWS_ENV_ROOT=str(root),
        XDG_CONFIG_HOME=str(root / "xdg"),
        BWS_ACCESS_TOKEN="fixture-token-not-a-credential",
        FIXTURE_ROOT=str(root),
        DEMO_KEY=VALUE,
        OTHER_KEY=VALUE,
    )
    code, _out, err = diff.bash_streams(
        "PYTHONPATH=.ci python3 -m rediacc_ci.core.bws_env store-from-env --create "
        "'NEW_TOKEN > DEMO_KEY' 'NEW_TOKEN > OTHER_KEY'",
        env=env,
    )
    assert code == 1
    assert "named more than once: NEW_TOKEN" in err
    assert [s["prog"] for s in _spawns(root)] == ["bws"], "no write"


def test_create_with_an_unreadable_map_names_that_cause_not_a_missing_project(tmp_path) -> None:
    root = _fixture(tmp_path / "badmap")
    cfg = root / ".ci" / "config"
    cfg.mkdir(parents=True, exist_ok=True)
    (cfg / "bws-secret-map.json").write_text("[1, 2]", encoding="utf-8")
    code, _out, err = _run_spec(root, "NEW_TOKEN > DEMO_KEY", create=True)
    assert code == 1
    assert "no `projects` table" in err
    (cfg / "bws-secret-map.json").write_text("{not json", encoding="utf-8")
    code, _out, err = _run_spec(root, "NEW_TOKEN > DEMO_KEY", create=True)
    assert code == 1
    assert "cannot read" in err
    assert "no `projects` table" not in err
