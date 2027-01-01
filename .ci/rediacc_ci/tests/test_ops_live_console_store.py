"""rediacc_ci.ops.live_console_store with a fake account and a fake store script: only the two test organizations are opened, no protected repository is offered, a run is dry unless told otherwise, and a planted key reaches no command line and no output line."""

import base64
import json
import sys

import pytest

from rediacc_ci import paths
from rediacc_ci.ops import live_console_store as lcs
from rediacc_ci.ops import login_bench
from rediacc_ci.ops.login_bench import LoginError

LABEL = "OPENSSH PRIVATE KEY"
KEY_LINES = [
    "cGxhbnRlZC1rZXktbGluZS1vbmUtMDEyMzQ1Njc4OQ",
    "cGxhbnRlZC1rZXktbGluZS10d28tOTg3NjU0MzIxMA==",
]
KEY = "-----BEGIN %s-----\n%s\n-----END %s-----\n" % (LABEL, "\n".join(KEY_LINES), LABEL)
CODE = "RC1-0123ABCD-4567EFGH-89JKMNPQ-RSTVWXYZ"
CREDENTIAL = "planted-fork-credential-0123456789"
ACCOUNT_PW = "planted-account-password"
SEED = base64.b32encode(b"planted-seed-0123456789").decode().rstrip("=")
ORG_A = "08103c52-0000-4000-8000-00000000000a"
OPERATOR_ORG = "35eb74dc-0000-4000-8000-00000000000f"
STORE_A = "8ac49aba-0000-4000-8000-00000000000a"
MAIL_GUID = "99999999-9999-4999-8999-999999999999"
MAIL_FORK = "88888888-8888-4888-8888-888888888888"
GRAND = "22222222-2222-4222-8222-222222222222"
FORK = "11111111-1111-4111-8111-111111111111"
NOW = 1_800_000_010.0


def env_of(**extra):
    env = {
        "LIVE_CONSOLE_RECOVERY_CODE": CODE,
        "LIVE_CONSOLE_MACHINE": "hostinger",
        "LIVE_CONSOLE_PROBE_SSH_KEY": KEY,
        "LIVE_CONSOLE_FORK_CREDENTIAL": CREDENTIAL,
        "PATH": "/usr/bin",
    }
    for org in "AB":
        env["LIVE_CONSOLE_ORG_%s_EMAIL" % org] = "member-%s@example.invalid" % org.lower()
        env["LIVE_CONSOLE_ORG_%s_PASSWORD" % org] = ACCOUNT_PW
        env["LIVE_CONSOLE_ORG_%s_TOTP_SECRET" % org] = SEED
    env.update(extra)
    return env


def local_config(**families):
    repositories = {
        "demo-heartbeat": {
            "placement": {"machine": "hostinger"},
            "grand": "latest",
            "tags": {
                "latest": {"repositoryGuid": GRAND},
                "console-drill": {"repositoryGuid": FORK, "grandGuid": GRAND, "parentGuid": GRAND},
            },
        },
        "mail": {
            "placement": {"machine": "hostinger"},
            "grand": "latest",
            "tags": {
                "latest": {"repositoryGuid": MAIL_GUID},
                "drill": {"repositoryGuid": MAIL_FORK, "grandGuid": MAIL_GUID},
            },
        },
    }
    repositories.update(families)
    return {
        "resources": {
            "machines": {
                "hostinger": {
                    "ip": "192.0.2.10",
                    "user": "drill",
                    "port": 22,
                    "knownHosts": "ssh-ed25519 AAAAHOST",
                    "backupStrategies": ["nightly"],
                }
            },
            "repositories": repositories,
        },
        "state": {"repos": {"demo-heartbeat": {"console-drill": {"networkId": 50624}}}},
    }


class FakeAccount:
    def __init__(self, orgs=(ORG_A,), store=STORE_A, mailed=False):
        self.orgs, self.store, self.mailed = list(orgs), store, mailed
        self.org_id = None
        self.cookies = {"session": "planted-cookie"}
        self.posts: list[tuple[str, dict]] = []

    def post(self, route, body=None):
        self.posts.append((route, body or {}))
        if route == "login" and self.mailed:
            return 403, {"emailProofRequired": True}
        if route in ("login", "magic-link/code"):
            return 200, {"requiresTwoFactor": True, "challengeToken": "c"}
        if route.endswith("bootstrap-session"):
            return 200, {"token": "planted-config-token", "wrappedCek": "w"}
        return 200, {}

    def get(self, route):
        if route.endswith("org/list"):
            return 200, {"organizations": [{"id": o} for o in self.orgs]}
        if "store-info" in route:
            return 200, {"configured": True, "storeId": self.store}
        return 200, {"satisfied": True}


class Script:
    """The store script: records every start and answers one line."""

    def __init__(self, machines=("prod-1", "prod-2"), rc=0, err="", **answer):
        self.calls: list[tuple[list[str], dict, dict]] = []
        self.rc, self.err = rc, err
        self.answer = {
            "config": "b58c2f1a",
            "version": 1,
            "machines": list(machines),
            "repositories": ["shop:latest"],
            "sshKey": "placeholder",
            "changes": [],
            "written": False,
            **answer,
        }

    def __call__(self, argv, env, payload):
        self.calls.append((list(argv), dict(env), json.loads(payload)))
        return self.rc, "noise\n" + json.dumps(self.answer) + "\n", self.err


@pytest.fixture(autouse=True)
def _lock_in_tmp(tmp_path_factory, monkeypatch):
    cache = tmp_path_factory.mktemp("lock")
    monkeypatch.setattr(login_bench, "lock_dir", lambda: str(cache))


def deps(account=None, script=None, config=None, **extra):
    accounts = account if account is not None else FakeAccount()
    return lcs.Deps(
        account=lambda _server: accounts,
        script=script or Script(),
        config=lambda _env: config or local_config(),
        now=lambda: NOW,
        sleep=lambda _s: None,
        **extra,
    )


def seed(*argv, env=None, **kw):
    args = lcs.parse_args(["seed", "--org", "a", *argv])
    return lcs.seed(args, env or env_of(), deps(**kw))


# ── arguments ────────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    "argv",
    [
        [],
        ["seed"],
        ["seed", "--org", "c"],
        ["seed", "--org", "35eb74dc"],
        ["status", "--write"],
        ["seed", "--org", "a", KEY_LINES[0]],
    ],
)
def test_other_arguments_are_refused_and_never_quoted(argv):
    with pytest.raises(LoginError) as caught:
        lcs.parse_args(argv)
    assert caught.value.rc == 2
    assert KEY_LINES[0] not in str(caught.value)


# ── the organizations ────────────────────────────────────────────────────


def test_an_account_without_the_test_organization_is_refused():
    account, script = FakeAccount(orgs=[OPERATOR_ORG]), Script()
    with pytest.raises(LoginError, match="08103c52"):
        seed("--write", account=account, script=script)
    assert script.calls == []
    assert not [r for r, _ in account.posts if r.endswith("bootstrap-session")]


def test_a_store_that_is_not_the_recorded_one_is_refused():
    account = FakeAccount(store="c7b1e776-0000-4000-8000-000000000001")
    script = Script()
    with pytest.raises(LoginError, match="c7b1e776"):
        seed("--write", account=account, script=script)
    assert script.calls == []
    assert not [r for r, _ in account.posts if r.endswith("bootstrap-session")]


# ── the fork source ──────────────────────────────────────────────────────


@pytest.mark.parametrize("name", ["mail", "mail:drill", "cloud", "nextcloud:latest"])
def test_a_protected_repository_is_refused_before_the_sign_in(name):
    account, script = FakeAccount(), Script()
    with pytest.raises(LoginError, match="do-not-touch"):
        seed("--write", "--fork-source", name, account=account, script=script)
    assert account.posts == []
    assert script.calls == []


def test_the_whole_protected_list_of_the_tree_is_refused():
    rule = json.loads(paths.from_root(".ci", "config", "proof-tiers.json").read_text())
    repos = rule["tiers"]["live"]["targets"]["hostinger"]["protected"]["repos"]
    assert repos
    for repo in repos:
        with pytest.raises(LoginError, match="do-not-touch"):
            lcs.wanted(local_config(), "hostinger", repo + ":drill")


def test_a_copy_of_a_protected_repository_under_another_name_is_refused():
    copy = {
        "placement": {"machine": "hostinger"},
        "grand": "latest",
        "tags": {"latest": {"repositoryGuid": FORK, "grandGuid": MAIL_GUID}},
    }
    with pytest.raises(LoginError, match="copy of a protected"):
        lcs.wanted(local_config(postbox=copy), "hostinger", "postbox:latest")


def test_a_fork_of_a_restored_copy_is_refused_by_its_name():
    # A restore test keeps no link to the repository it came from, so only its name tells.
    copy = {
        "placement": {"machine": "hostinger"},
        "grand": "latest",
        "tags": {"t1": {"repositoryGuid": FORK, "grandGuid": GRAND}},
    }
    with pytest.raises(LoginError, match="copy of a protected"):
        lcs.wanted(local_config(**{"mail-rt": copy}), "hostinger", "mail-rt:t1")


def test_a_fork_of_an_unknown_repository_is_refused():
    # Its origin is in no entry of the config, so nothing tells whether it is a protected one.
    lost = {
        "placement": {"machine": "hostinger"},
        "grand": "latest",
        "tags": {
            "latest": {
                "repositoryGuid": FORK,
                "grandGuid": "77777777-7777-4777-8777-777777777777",
            }
        },
    }
    with pytest.raises(LoginError, match="origin"):
        lcs.wanted(local_config(restored=lost), "hostinger", "restored:latest")


def test_an_unreadable_protected_list_refuses(tmp_path):
    with pytest.raises(LoginError):
        lcs.wanted(local_config(), "hostinger", lcs.DEFAULT_FORK_SOURCE, root=tmp_path)


def test_a_production_line_is_refused_as_a_source():
    with pytest.raises(LoginError, match="not a fork"):
        lcs.wanted(local_config(), "hostinger", "demo-heartbeat:latest")


def test_a_missing_source_names_the_command_that_makes_it():
    with pytest.raises(LoginError, match="repo fork demo-heartbeat@hostinger --tag other"):
        lcs.wanted(local_config(), "hostinger", "demo-heartbeat:other")


def test_the_wanted_entries_hold_the_plain_facts_alone():
    assert lcs.wanted(local_config(), "hostinger", lcs.DEFAULT_FORK_SOURCE) == {
        "machineName": "hostinger",
        "machine": {
            "ip": "192.0.2.10",
            "user": "drill",
            "port": 22,
            "knownHosts": "ssh-ed25519 AAAAHOST",
        },
        "fork": {
            "family": "demo-heartbeat",
            "tag": "console-drill",
            "record": {"repositoryGuid": FORK, "grandGuid": GRAND, "parentGuid": GRAND},
            "networkId": 50624,
        },
    }


# ── dry, write, status ───────────────────────────────────────────────────


def test_seed_is_dry_unless_write_is_given(capsys):
    script = Script(changes=["machine hostinger", "probe key"])
    assert seed(script=script) == 0
    assert [c[2]["mode"] for c in script.calls] == ["plan"]
    out = "".join(capsys.readouterr())
    assert "would add machine hostinger" in out
    assert "nothing was written" in out


def test_write_reports_what_was_added_and_a_second_run_that_nothing_changed(capsys):
    script = Script(changes=["machine hostinger"], written=True)
    assert seed("--write", script=script) == 0
    assert [c[2]["mode"] for c in script.calls] == ["write"]
    assert "added machine hostinger" in "".join(capsys.readouterr())
    assert seed("--write", script=Script()) == 0
    assert "nothing to add" in "".join(capsys.readouterr())


def test_status_reads_both_organizations_and_never_hands_the_key_on(capsys):
    script = Script()
    members: dict[str, FakeAccount] = {}

    def account(_server):
        name = "a" if not members else "b"
        members[name] = FakeAccount(
            orgs=[lcs.ORGS[name].org + "-0000-4000-8000-000000000001"],
            store=lcs.ORGS[name].store + "-0000-4000-8000-000000000001",
        )
        return members[name]

    d = deps(script=script)._replace(account=account)
    assert lcs.status(env_of(), d) == 1
    out = "".join(capsys.readouterr())
    assert "organization A" in out
    assert "organization B" in out
    assert "prod-1, prod-2" in out
    assert "shop:latest" in out
    for _, env, payload in script.calls:
        assert payload["mode"] == "status"
        assert "want" not in payload
        assert lcs.KEY_ENV not in env
        assert lcs.CREDENTIAL_ENV not in env


def test_status_is_green_when_both_hold_the_machine():
    both = {lcs.ORGS[n].org: lcs.ORGS[n].store for n in "ab"}
    turn = iter(both.items())

    def account(_server):
        org, store = next(turn)
        return FakeAccount(orgs=[org + "-1"], store=store + "-1")

    d = deps(script=Script(machines=("hostinger",)))._replace(account=account)
    assert lcs.status(env_of(), d) == 0


# ── no secret on a line ──────────────────────────────────────────────────

SECRETS = [*KEY_LINES, CODE, CREDENTIAL, ACCOUNT_PW, SEED, "planted-config-token"]


def assert_clean(text):
    for secret in SECRETS:
        assert secret not in text


def test_no_secret_stands_on_the_command_line():
    script = Script()
    seed("--write", script=script)
    argv, env, _ = script.calls[0]
    assert_clean(" ".join(argv))
    assert env[lcs.KEY_ENV] == KEY
    # The child needs none of the sign-in values.
    assert ACCOUNT_PW not in env.values()
    assert SEED not in env.values()


@pytest.mark.parametrize("rc", [0, 1])
def test_a_script_that_prints_the_key_does_not_leak_it(capsys, rc):
    leak = "boom %s %s %s\n%s" % (json.dumps(KEY), CODE, CREDENTIAL, KEY)
    script = Script(rc=rc, err=leak, machines=["prod-1", KEY_LINES[1]])
    try:
        seed("--write", script=script)
    except LoginError as exc:
        assert rc == 1
        assert_clean(str(exc))
    out = "".join(capsys.readouterr())
    assert "boom" in out
    assert_clean(out)


def test_an_unexpected_error_is_named_by_its_class(monkeypatch, capsys):
    monkeypatch.setenv("REDIACC_BWS_PROFILES", lcs.SEED_PROFILE)

    def broken(*_args):
        raise ValueError("bad value " + KEY)

    monkeypatch.setattr(lcs, "seed", broken)
    assert lcs.main(["seed", "--org", "a"]) == 1
    out = "".join(capsys.readouterr())
    assert "ValueError" in out
    assert_clean(out)


# ── profiles ─────────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    ("argv", "profile"),
    [(["status"], "live-console"), (["seed", "--org", "b"], "live-console-seed")],
)
def test_each_verb_enters_its_own_profile(monkeypatch, argv, profile):
    monkeypatch.delenv("REDIACC_BWS_PROFILES", raising=False)
    seen = []

    def run(cmd, _env):
        seen.append(list(cmd))
        return 7

    assert lcs.main(argv, run=run) == 7
    assert seen[0][:6] == [
        sys.executable,
        "-m",
        "rediacc_ci.core.bws_env",
        "exec",
        "--profile",
        profile,
    ]


def test_the_seed_profile_is_the_only_one_that_binds_the_key():
    supply = json.loads(paths.from_root(".ci", "config", "secret-supply.json").read_text())
    binding = [
        name
        for name, row in supply["consumers"].items()
        if any(
            spec.split(">")[0].strip() == lcs.KEY_ENV
            for spec in [*row.get("required", []), *row.get("optional", [])]
        )
    ]
    assert binding == [lcs.SEED_PROFILE]
    required = supply["consumers"][lcs.SEED_PROFILE]["required"]
    assert set(lcs.names_for("a")) | set(lcs.names_for("b")) == set(required)


# ── the mailed sign-in code ──────────────────────────────────────────────


def test_a_sign_in_that_asks_for_the_mailed_code_reads_it_from_the_bench():
    account = FakeAccount(mailed=True)
    seen = []

    def capture(argv, env):
        seen.append((list(argv), dict(env)))
        return 0, "123456\n"

    seed(account=account, capture=capture)
    assert ("magic-link/code", {"email": "member-a@example.invalid", "code": "123456"}) in (
        account.posts
    )
    argv, env = seen[0]
    assert "deploy-bench-eu" in argv
    assert_clean(" ".join(argv))
    assert not {lcs.KEY_ENV, lcs.CREDENTIAL_ENV, lcs.CODE_ENV} & set(env)


def test_no_mailed_code_is_a_named_failure():
    with pytest.raises(LoginError, match="sign-in code"):
        seed(account=FakeAccount(mailed=True), capture=lambda _a, _e: (1, ""))
