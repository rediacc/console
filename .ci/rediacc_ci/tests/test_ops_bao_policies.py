"""`rediacc_ci.ops.bao_policies`: the live OpenBao ACL policies against the ones `bao_map` renders, read (`check`) and brought to the committed text (`apply`).

The store is an in-memory fake behind `bao_client.request`, so nothing here reaches https://bao.rediacc.io: BAO_ADDR points at a closed loopback port and BAO_ENV_ROOT at a scratch map whose policies the real renderer produces.
"""

from __future__ import annotations

import json
import subprocess
from pathlib import Path
from typing import ClassVar

import pytest

from rediacc_ci.core import bao_env
from rediacc_ci.ops import bao_policies
from rediacc_ci.quality import bao_map

BRANCH = "0101-1"
ACTION_DIR = Path(__file__).resolve().parents[3] / ".github" / "actions" / "bao-secrets"

MAP = {
    "addr": "http://127.0.0.1:9",
    "secrets": {"A": "ci/deploy/A"},
    "scopes": {
        "ci/pr-safe/": {
            "read": ["pr-safe", "release", "local-release"],
            "write": ["local-release"],
        },
        "ci/deploy/": {"read": ["release", "local-release"], "write": ["local-release"]},
    },
    "grants": [],
    "local_tokens": {
        "release": {"file": "bao-release-token", "policy": "local-release"},
        "pr": {"file": "bao-pr-token", "policy": "pr-safe"},
    },
}


def _tok(label: str) -> str:
    return "hvs." + (label * 30)[:30]


TOKENS = {"admin": _tok("a"), "release": _tok("r"), "pr": _tok("p"), "root": _tok("o")}


class FakeBao:
    """ACL policies and token bindings; `request` mimics the sys/policies/acl and lookup-self calls."""

    def __init__(self, policies: dict[str, str], bindings: dict[str, list[str]]) -> None:
        self.policies = dict(policies)
        self.bindings = dict(bindings)
        self.writers: set[str] = {TOKENS["root"]}
        self.readers = set(TOKENS.values())
        self.calls: list[tuple[str, str]] = []

    def request(self, method, url, *, token="", body=None, **_kw):
        path = url.split("/v1/", 1)[1]
        self.calls.append((method, path))
        bc = bao_env.client()
        if path == "auth/token/lookup-self":
            if token not in self.bindings:
                raise bc.BaoError("denied", bc.CREDENTIAL)
            return {"data": {"policies": self.bindings[token]}}
        if token not in self.readers:
            raise bc.BaoError(
                "%s /v1/%s: HTTP 403 (permission denied)" % (method, path), bc.CREDENTIAL
            )
        if path == "sys/policies/acl" and method == "LIST":
            return {"data": {"keys": sorted(self.policies)}}
        if path.startswith("sys/policies/acl/"):
            name = path.rsplit("/", 1)[1]
            if method == "GET":
                if name not in self.policies:
                    raise bc.BaoError("absent", bc.ABSENT)
                return {"data": {"name": name, "policy": self.policies[name]}}
            if method == "PUT":
                if token not in self.writers:
                    raise bc.BaoError("permission denied", bc.CREDENTIAL)
                self.policies[name] = body["policy"]
                return {}
        raise AssertionError("unexpected call %s %s" % (method, path))


def _rendered() -> dict[str, str]:
    return {
        rel.split("/", 1)[1][: -len(".hcl")]: text
        for rel, text in bao_map.render_policy_files(MAP).items()
        if rel.startswith("policies/")
    }


@pytest.fixture
def rig(tmp_path, monkeypatch):
    cfg = tmp_path / "xdg" / "rediacc"
    cfg.mkdir(parents=True, mode=0o700)
    root = tmp_path / "root"
    (root / ".ci" / "config").mkdir(parents=True)
    (root / ".ci" / "config" / "bao-secret-map.json").write_text(json.dumps(MAP))
    for kind in ("admin", "release", "pr"):
        f = cfg / ("bao-%s-token" % kind)
        f.write_text(TOKENS[kind] + "\n")
        f.chmod(0o600)
    init = cfg / "bao-init.json"
    init.write_text(json.dumps({"root_token": TOKENS["root"], "keys": []}))
    init.chmod(0o600)
    monkeypatch.setenv("XDG_CONFIG_HOME", str(tmp_path / "xdg"))
    monkeypatch.setenv("BAO_ENV_ROOT", str(root))
    monkeypatch.setenv("BAO_ACTION_DIR", str(ACTION_DIR))
    monkeypatch.setenv("BAO_ADDR", "http://127.0.0.1:9")
    monkeypatch.setenv("BAO_RETRY_DELAYS", "0")
    in_sync = dict(_rendered())
    in_sync.update(
        {"root": "", "default": 'path "auth/token/lookup-self" {\n  capabilities = ["read"]\n}\n'}
    )
    fake = FakeBao(
        in_sync,
        {
            TOKENS["admin"]: ["default", "local-admin"],
            TOKENS["release"]: ["default", "local-release"],
            TOKENS["pr"]: ["default", "pr-safe"],
        },
    )
    monkeypatch.setattr(bao_env.client(), "request", fake.request)
    _plant(root, {})
    remote = tmp_path / "remote"
    remote.mkdir()
    _git(remote, "init", "-q", "--bare", "-b", BRANCH)
    _git(root, "init", "-q", "-b", BRANCH)
    _git(root, "config", "remote.origin.url", str(remote))
    _commit_and_push(root)
    return fake, cfg


def _main(*argv: str) -> int:
    """`main` told of an empty environment, so that the variables of the fakes do not refuse a write."""
    return bao_policies.main(list(argv), {})


def _no_token(text: str) -> None:
    for token in TOKENS.values():
        assert token not in text


def test_parse_reads_path_blocks_regardless_of_comments_and_layout():
    text = '# c\npath "ci/data/x/*" {\n  capabilities = ["read", "list"]\n}\npath "a" { capabilities = ["update"] }\n'
    assert bao_policies.parse_policy(text) == {
        "ci/data/x/*": (frozenset({"read", "list"}), ""),
        "a": (frozenset({"update"}), ""),
    }


def test_check_is_green_when_the_live_store_holds_the_rendered_policies(rig, capsys):
    fake, _ = rig
    assert bao_policies.main(["check"]) == 0
    out = capsys.readouterr()
    assert "in sync" in out.out
    assert not any(m == "PUT" for m, _ in fake.calls)


def test_check_names_the_drift_of_a_stale_policy_and_exits_1(rig, capsys):
    fake, _ = rig
    fake.policies["release"] = (
        'path "ci/data/release/*" {\n  capabilities = ["read"]\n}\n'
        'path "ci/data/pr-safe/*" {\n  capabilities = ["read"]\n}\n'
    )
    assert bao_policies.main(["check"]) == 1
    out = capsys.readouterr().out
    assert "policy release: differs" in out
    assert "- ci/data/release/* [read]" in out
    assert "+ ci/data/deploy/* [read]" in out
    _no_token(out)


def test_check_names_a_missing_policy_an_unrendered_one_and_a_token_bound_to_the_wrong_policy(
    rig, capsys
):
    fake, _ = rig
    del fake.policies["local-release"]
    fake.policies["admin"] = 'path "ci/*" {\n  capabilities = ["read"]\n}\n'
    fake.bindings[TOKENS["release"]] = ["default", "release"]
    assert bao_policies.main(["check"]) == 1
    out = capsys.readouterr().out
    assert "policy local-release: absent from the live store" in out
    assert "policy admin: live only" in out
    assert "token release: carries release, the map says local-release" in out
    _no_token(out)


def test_capabilities_order_and_comments_are_not_drift(rig):
    fake, _ = rig
    fake.policies["pr-safe"] = '# live copy\npath "ci/data/pr-safe/*" { capabilities = ["read"] }\n'
    assert bao_policies.main(["check"]) == 0


def test_apply_writes_only_the_differing_policies_with_the_root_token_and_reads_them_back(
    rig, capsys
):
    fake, _ = rig
    fake.policies["release"] = 'path "ci/data/release/*" {\n  capabilities = ["read"]\n}\n'
    del fake.policies["local-release"]
    fake.policies["admin"] = 'path "ci/*" {\n  capabilities = ["read"]\n}\n'
    assert _main("apply", "--as", "root", "--write") == 0
    out = capsys.readouterr().out
    puts = sorted(p for m, p in fake.calls if m == "PUT")
    assert puts == ["sys/policies/acl/local-release", "sys/policies/acl/release"]
    rendered = _rendered()
    assert fake.policies["release"] == rendered["release"]
    assert fake.policies["local-release"] == rendered["local-release"]
    # A live-only policy is reported, never rewritten or deleted.
    assert fake.policies["admin"] == 'path "ci/*" {\n  capabilities = ["read"]\n}\n'
    assert "wrote policy release" in out
    assert "wrote policy local-release" in out
    _no_token(out)


def test_apply_without_write_only_lists(rig, capsys):
    fake, _ = rig
    fake.policies["release"] = 'path "ci/data/release/*" {\n  capabilities = ["read"]\n}\n'
    assert bao_policies.main(["apply", "--as", "root"]) == 1
    assert not any(m == "PUT" for m, _ in fake.calls)
    assert "would write policy release" in capsys.readouterr().out


def test_a_refused_write_names_the_policy(rig, capsys):
    fake, _ = rig
    fake.policies["release"] = 'path "ci/data/release/*" {\n  capabilities = ["read"]\n}\n'
    fake.writers = set()
    assert _main("apply", "--as", "root", "--write") == 1
    cap = capsys.readouterr()
    assert "release" in cap.err
    assert "credential" in cap.err
    _no_token(cap.out + cap.err)


@pytest.mark.parametrize("verb", ["apply", "role-apply", "token-role-apply"])
@pytest.mark.parametrize("more", [[], ["--write"]])
def test_a_write_verb_with_the_admin_token_is_refused_before_any_call(rig, capsys, verb, more):
    """Writing `local-admin` as committed takes the admin token's right on sys/ away, so such a run would stop halfway."""
    fake, _ = rig
    fake.policies["release"] = ""
    fake.writers.add(TOKENS["admin"])
    assert bao_policies.main([verb, *more]) == 2
    err = capsys.readouterr().err
    assert "needs --as root" in err
    assert "sys/policies/acl" in err
    assert fake.calls == []


def _dirty_map(root: Path) -> None:
    path = root / bao_env.MAP_REL
    path.write_text(path.read_text() + "\n")


def _dirty_policy(root: Path) -> None:
    (root / bao_map.POLICY_DIR_REL / "policies" / "release.hcl").write_text('path "ci/*" {}\n')


def _another_state(root: Path) -> None:
    """Another role and its map in the working tree of `root`."""
    _plant(root, {**ROLES, "main": {**ROLE, "token_ttl": 60}})


def _track(root: Path) -> None:
    """The tracking ref names HEAD, as after a fetch of the branch in that state."""
    _git(root, "update-ref", "refs/remotes/origin/" + BRANCH, "HEAD")


def _unpushed(root: Path) -> None:
    _another_state(root)
    _commit(root)


def _stale_fetch(root: Path) -> None:
    """The remote branch moved on after the last fetch, so the tracking ref still holds HEAD."""
    _track(root)
    elsewhere = root.parent / "elsewhere"
    _git(root.parent, "clone", "-q", str(root.parent / "remote"), str(elsewhere))
    _another_state(elsewhere)
    _commit_and_push(elsewhere)


def _behind(root: Path) -> None:
    """The remote branch moved on and the tracking ref knows it."""
    _stale_fetch(root)
    _git(root, "fetch", "-q", "origin", "+refs/heads/*:refs/remotes/origin/*")


def _fetch_fails(root: Path) -> None:
    _track(root)
    _git(root, "config", "remote.origin.url", str(root.parent / "nowhere"))


def _no_remote_branch(root: Path) -> None:
    _track(root)
    _git(root.parent / "remote", "update-ref", "-d", "refs/heads/" + BRANCH)


def _feature_branch(root: Path) -> None:
    """A branch pushed under its own name, with the development branch beside it."""
    _git(root, "switch", "-q", "-c", "feature")
    _another_state(root)
    _commit(root)
    _git(root, "push", "-q", "origin", "HEAD:refs/heads/feature")
    _git(root, "update-ref", "refs/remotes/origin/feature", "HEAD")


def _second_live_branch(root: Path) -> None:
    _track(root)
    _git(root, "branch", "0102-1")


def _detached(root: Path) -> None:
    _git(root, "switch", "-q", "--detach")


DIFFERS = "HEAD differs from origin/%s, fetched just now, in " % BRANCH


@pytest.mark.parametrize("verb", ["apply", "role-apply"])
@pytest.mark.parametrize(
    ("change", "said"),
    [
        (_dirty_map, "bao-secret-map.json is not the committed one"),
        (_unpushed, DIFFERS),
        (_behind, DIFFERS),
        (_stale_fetch, DIFFERS),
        (_feature_branch, DIFFERS),
        (_fetch_fails, "fetching %s from origin failed" % BRANCH),
        (_no_remote_branch, "fetching %s from origin failed" % BRANCH),
        (_second_live_branch, "several live branches"),
        (_detached, "HEAD is detached"),
    ],
)
def test_a_write_of_an_unreviewed_state_is_refused_before_any_call(
    roles, capsys, verb, change, said
):
    store, root = roles
    store.inner.policies["release"] = ""
    store.roles["main"]["token_ttl"] = 3600
    change(root)
    assert _roles(verb, "--write") == 2
    assert said in capsys.readouterr().err
    assert store.inner.calls == []
    assert store.writes == []


def test_commits_of_other_files_do_not_hold_a_write_up(roles):
    store, root = roles
    store.roles["main"]["token_ttl"] = 3600
    (root / "more").write_text("x")
    _commit(root)
    assert _roles("role-apply", "--write") == 0
    assert [n for n, _b in store.writes] == ["main"]


def test_the_landing_branch_is_not_taken_for_the_development_branch(roles, monkeypatch):
    """The main checkout's store holds the branch of the open PR as well; the landing record says which one that is."""
    store, root = roles
    store.roles["main"]["token_ttl"] = 3600
    _git(root, "branch", "0102-1")
    policy = bao_policies.spike.load_commit_policy()
    record = {"path": str(root.parent / "landing"), "branch": "0102-1"}
    monkeypatch.setattr(policy, "landing_record", lambda _root: record)
    monkeypatch.setattr(bao_policies.spike, "load_commit_policy", lambda: policy)
    assert _roles("role-apply", "--write") == 0


def test_between_two_branches_the_reviewed_state_is_the_one_of_main(roles, capsys):
    store, root = roles
    store.roles["main"]["token_ttl"] = 3600
    _git(root, "branch", "-m", "main")
    _git(root, "push", "-q", "origin", "HEAD:refs/heads/main")
    _unpushed(root)
    assert _roles("role-apply", "--write") == 2
    assert "HEAD differs from origin/main" in capsys.readouterr().err
    assert store.writes == []
    _git(root, "push", "-q", "origin", "HEAD:refs/heads/main")
    assert _roles("role-apply", "--write") == 0


@pytest.mark.parametrize("verb", ["apply", "role-apply"])
@pytest.mark.parametrize("name", bao_policies.REDIRECTS)
def test_a_redirecting_variable_refuses_a_write_before_any_call(roles, capsys, verb, name):
    store, _root = roles
    store.inner.policies["release"] = ""
    store.roles["main"]["token_ttl"] = 3600
    assert bao_policies.main([verb, "--as", "root", "--write"], {name: "x"}) == 2
    assert "--write refuses while %s is set" % name in capsys.readouterr().err
    assert store.inner.calls == []
    assert store.writes == []


def test_the_redirect_refusal_reads_the_real_environment_by_default(rig, capsys):
    fake, _ = rig
    assert bao_policies.main(["apply", "--as", "root", "--write"]) == 2
    err = capsys.readouterr().err
    assert "BAO_ENV_ROOT and BAO_ADDR" in err
    assert fake.calls == []


def test_a_policy_that_is_not_the_committed_one_is_refused(rig, capsys):
    fake, cfg = rig
    root = cfg.parents[1] / "root"
    _dirty_policy(root)
    for more in ([], ["--write"]):
        assert _main("apply", "--as", "root", *more) == 2
        assert "policies release are not the committed ones" in capsys.readouterr().err
    assert fake.calls == []


def test_a_mount_without_roles_is_read_as_no_roles(roles, capsys):
    """OpenBao answers the LIST of an empty mount with a 404, as on the first run against a new server."""
    store, _root = roles
    store.roles.clear()
    assert _roles("role-check") == 1
    assert "role main: absent from the live store" in capsys.readouterr().out
    assert _roles("role-apply", "--write") == 0
    assert sorted(store.roles) == ["main", "other"]


def test_a_refused_read_says_whether_the_token_or_its_right_is_missing(rig, capsys):
    """On 2026-12-24 the live check ended with "reading the live policies failed (credential)", which names neither."""
    fake, cfg = rig
    fake.readers = {TOKENS["root"]}
    assert bao_policies.main(["check"]) == 2
    err = capsys.readouterr().err
    assert "sys/policies/acl" in err
    assert "is valid and carries local-admin" in err
    assert "--as root" in err
    del fake.bindings[TOKENS["admin"]]
    assert bao_policies.main(["check"]) == 2
    err = capsys.readouterr().err
    assert "has expired or was revoked" in err
    assert str(cfg / "bao-admin-token") in err
    # A renewed admin token would be refused as well.
    assert err.rstrip().endswith(": use --as root")
    assert "bao-rotate" not in err
    _no_token(err)


@pytest.mark.parametrize("kind", ["TRANSIENT", "WIRING"])
def test_a_store_that_does_not_answer_as_openbao_names_the_address(rig, monkeypatch, capsys, kind):
    bc = bao_env.client()

    def request(*_a, **_kw):
        raise bc.BaoError("GET /v1/sys: connection failed", getattr(bc, kind))

    monkeypatch.setattr(bc, "request", request)
    assert rig
    assert bao_policies.main(["check"]) == 2
    err = capsys.readouterr().err
    assert "http://127.0.0.1:9" in err
    assert "connection failed" in err


def test_apply_never_writes_root_or_default(rig):
    _fake, _ = rig
    assert "root" not in bao_policies.managed(bao_env.load_map())
    assert "default" not in bao_policies.managed(bao_env.load_map())


def test_a_wide_root_token_file_is_refused(rig, capsys):
    fake, cfg = rig
    fake.policies["release"] = ""
    (cfg / "bao-init.json").chmod(0o644)
    assert bao_policies.main(["apply", "--as", "root"]) == 2
    assert "mode" in capsys.readouterr().err
    assert not any(m == "PUT" for m, _ in fake.calls)


def test_a_token_on_argv_is_refused_before_any_call(rig, capsys):
    fake, _ = rig
    assert bao_policies.main(["check", TOKENS["admin"]]) == 2
    assert fake.calls == []
    _no_token(capsys.readouterr().err)


# ---------------------------------------------------------------- the login roles

ROLE = {
    "role_type": "jwt",
    "user_claim": "sub",
    "bound_audiences": ["https://bao.example"],
    "bound_claims_type": "string",
    "bound_claims": {"repository": "o/r", "ref": "refs/heads/main"},
    "bound_subject": "repo:o/r:ref:refs/heads/main",
    "token_policies": ["release"],
    "token_ttl": 900,
    "token_max_ttl": 900,
}
OTHER = {**ROLE, "token_policies": ["pr-safe"]}
ROLES = {"main": ROLE, "other": OTHER}

# The fields a live role answers beside the ones that were written, each at the value that grants nothing.
UNSET: dict[str, object] = {
    "allowed_redirect_uris": None,
    "claim_mappings": None,
    "clock_skew_leeway": 0,
    "groups_claim": "",
    "token_bound_cidrs": [],
    "token_no_default_policy": False,
    "token_period": 0,
    "token_type": "default",
    "verbose_oidc_logging": False,
}


class RoleStore:
    """`auth/gha/role` as OpenBao keeps it: a write replaces the fields it names and leaves every other one."""

    def __init__(self, inner: FakeBao) -> None:
        self.inner = inner
        self.roles = {n: {**UNSET, **json.loads(json.dumps(r))} for n, r in ROLES.items()}
        self.writes: list[tuple[str, dict]] = []
        self.deaf: set[str] = set()

    def request(self, method, url, *, token="", body=None, **kw):
        path = url.split("/v1/", 1)[1]
        if not path.startswith("auth/gha/role"):
            return self.inner.request(method, url, token=token, body=body, **kw)
        bc = bao_env.client()
        if token != TOKENS["root"]:
            raise bc.BaoError("permission denied", bc.CREDENTIAL)
        name = path.removeprefix("auth/gha/role").strip("/")
        if method == "LIST":
            if not self.roles:
                raise bc.BaoError("LIST /v1/auth/gha/role: HTTP 404", bc.ABSENT)
            return {"data": {"keys": sorted(self.roles)}}
        if method == "GET":
            if name not in self.roles:
                raise bc.BaoError("absent", bc.ABSENT)
            return {"data": self.roles[name]}
        assert method == "POST"
        self.writes.append((name, body))
        if name not in self.deaf:
            self.roles[name] = {**UNSET, **self.roles.get(name, {}), **body}
        return {}


def _git(root: Path, *argv: str) -> None:
    who = ("-c", "user.name=t", "-c", "user.email=t@example.com", "-c", "commit.gpgsign=false")
    subprocess.run(
        ["git", "-C", str(root), "-c", "core.hooksPath=/dev/null", *who, *argv],
        check=True,
        capture_output=True,
    )


def _commit(root: Path) -> None:
    _git(root, "add", "-A")
    _git(root, "commit", "-qm", "state")


def _commit_and_push(root: Path) -> None:
    """A commit the development branch holds on the scratch remote. The tracking ref is left as it is."""
    _commit(root)
    _git(root, "push", "-q", "origin", "HEAD:refs/heads/" + BRANCH)


def _plant(root: Path, roles: dict) -> None:
    """The map and the files rendered from it, in the working tree."""
    doc = {**MAP, "roles": roles}
    (root / ".ci" / "config" / "bao-secret-map.json").write_text(json.dumps(doc))
    for rel, text in bao_map.render_policy_files(doc).items():
        path = root / bao_map.POLICY_DIR_REL / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)


@pytest.fixture
def roles(rig, monkeypatch):
    fake, cfg = rig
    root = cfg.parents[1] / "root"
    _plant(root, ROLES)
    _commit_and_push(root)
    store = RoleStore(fake)
    monkeypatch.setattr(bao_env.client(), "request", store.request)
    return store, root


def _roles(*argv: str) -> int:
    return _main(*argv, "--as", "root")


def test_role_check_is_green_when_every_live_role_is_the_committed_one(roles, capsys):
    store, _root = roles
    # Order, and a single value where the file has a list, are not a difference.
    store.roles["main"]["bound_claims"] = {"ref": ["refs/heads/main"], "repository": "o/r"}
    assert _roles("role-check") == 0
    assert "in sync: 2 login roles" in capsys.readouterr().out
    assert store.writes == []


@pytest.mark.parametrize(
    ("change", "said"),
    [
        ({"token_policies": ["release", "root"]}, "token_policies"),
        ({"token_ttl": 3600}, "token_ttl"),
        ({"bound_claims": {"repository": "o/r"}}, "bound_claims"),
        ({"bound_subject": ""}, "bound_subject"),
        ({"bound_claims_type": "glob"}, "bound_claims_type"),
        ({"token_period": 86400}, "token_period"),
        ({"a_field_of_a_later_release": True}, "a_field_of_a_later_release"),
    ],
)
def test_a_difference_is_named_and_a_write_ends_it(roles, capsys, change, said):
    store, _root = roles
    store.roles["main"].update(change)
    assert _roles("role-check") == 1
    out = capsys.readouterr().out
    assert "role main: differs" in out
    assert said in out
    assert "role other" not in out
    # A dry run is the default: it lists and writes nothing.
    assert _roles("role-apply") == 1
    assert "would write role main" in capsys.readouterr().out
    assert store.writes == []
    assert _roles("role-apply", "--write") == 0
    out = capsys.readouterr().out
    assert "wrote role main" in out
    assert [n for n, _b in store.writes] == ["main"]
    assert _roles("role-check") == 0
    _no_token(out + capsys.readouterr().out)


def test_an_absent_role_is_written_and_a_live_only_role_stays_red(roles, capsys):
    store, _root = roles
    del store.roles["other"]
    store.roles["forgotten"] = {**UNSET, **ROLE}
    assert _roles("role-check") == 1
    out = capsys.readouterr().out
    assert "role other: absent from the live store" in out
    assert "role forgotten: live only" in out
    # Nothing here deletes a role, so the run is not green while one nobody committed can log in.
    assert _roles("role-apply", "--write") == 1
    assert [n for n, _b in store.writes] == ["other"]
    assert "forgotten" in store.roles


@pytest.mark.parametrize("both", [True, False], ids=["map and file", "file alone"])
def test_a_role_that_is_not_the_committed_one_is_refused_before_any_call(roles, capsys, both):
    """A wider role in the working tree is one nobody has reviewed, also when the map and the file agree on it."""
    store, root = roles
    wider = {**ROLES, "main": {**ROLE, "token_policies": ["release", "root"]}}
    if both:
        _plant(root, wider)
    else:
        path = root / bao_map.POLICY_DIR_REL / "roles" / "main.json"
        path.write_text(json.dumps(wider["main"]))
    for argv in (("role-check",), ("role-apply", "--write")):
        assert _roles(*argv) == 2
        err = capsys.readouterr().err
        assert "main" in err
        assert "committed" in err
    assert store.writes == []
    assert store.inner.calls == []


def test_a_role_file_nobody_committed_is_refused(roles, capsys):
    store, root = roles
    _plant(root, {**ROLES, "new": ROLE})
    assert _roles("role-apply", "--write") == 2
    assert "new" in capsys.readouterr().err
    assert store.writes == []


def test_a_role_that_does_not_read_back_as_written_is_red(roles, capsys):
    store, _root = roles
    store.roles["main"]["token_ttl"] = 3600
    store.deaf.add("main")
    assert _roles("role-apply", "--write") == 1
    assert "role main did not read back as written" in capsys.readouterr().err


def test_the_admin_token_reads_no_role_and_the_refusal_names_the_way(roles, capsys):
    store, _root = roles
    assert bao_policies.main(["role-check"]) == 2
    cap = capsys.readouterr()
    assert "--as root" in cap.err
    assert store.writes == []
    _no_token(cap.out + cap.err)


@pytest.mark.parametrize(
    "argv", [("check", "--write"), ("role-check", "--write"), ("apply", "--dry-run")]
)
def test_a_flag_of_another_verb_is_a_usage_error(roles, argv):
    store, _root = roles
    assert _roles(*argv) == 2
    assert store.writes == []


def test_the_committed_roles_of_this_repository_are_the_rendered_ones(monkeypatch):
    monkeypatch.delenv("BAO_ENV_ROOT", raising=False)
    names = {p.stem for p in (ACTION_DIR.parents[2] / bao_map.POLICY_DIR_REL / "roles").iterdir()}
    assert set(bao_policies.committed_roles(bao_env.load_map())) == names
    assert "release" in names


# ---------------------------------------------------------------- the token roles


class TokenRoleStore:
    """`auth/token/roles` as OpenBao keeps it: a read answers every field and the role's own name."""

    ALWAYS: ClassVar[dict[str, object]] = {
        "allowed_entity_aliases": None,
        "allowed_policies_glob": [],
        "disallowed_policies": [],
        "path_suffix": "",
        "token_no_default_policy": False,
        "token_period": 0,
    }

    def __init__(self, inner: FakeBao, roles: dict[str, dict]) -> None:
        self.inner = inner
        self.roles = {n: {**self.ALWAYS, "name": n, **r} for n, r in roles.items()}
        self.writes: list[str] = []

    def request(self, method, url, *, token="", body=None, **kw):
        path = url.split("/v1/", 1)[1]
        if not path.startswith("auth/token/roles"):
            return self.inner.request(method, url, token=token, body=body, **kw)
        bc = bao_env.client()
        assert token == TOKENS["root"]
        name = path.removeprefix("auth/token/roles").strip("/")
        if method == "LIST":
            return {"data": {"keys": sorted(self.roles)}}
        if method == "GET":
            if name not in self.roles:
                raise bc.BaoError("absent", bc.ABSENT)
            return {"data": self.roles[name]}
        assert method == "POST"
        self.writes.append(name)
        self.roles[name] = {**self.ALWAYS, "name": name, **self.roles.get(name, {}), **body}
        return {}


@pytest.fixture
def token_roles(rig, monkeypatch):
    fake, cfg = rig
    root = cfg.parents[1] / "root"
    wanted = json.loads(json.dumps(bao_map.TOKEN_ROLES))
    doc = {**MAP, "token_roles": wanted}
    (root / ".ci" / "config" / "bao-secret-map.json").write_text(json.dumps(doc))
    for rel, text in bao_map.render_policy_files(doc).items():
        path = root / bao_map.POLICY_DIR_REL / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text)
    _commit_and_push(root)
    store = TokenRoleStore(fake, wanted)
    monkeypatch.setattr(bao_env.client(), "request", store.request)
    return store, root


def test_token_roles_as_committed_are_in_sync(token_roles, capsys):
    store, _root = token_roles
    assert _roles("token-role-check") == 0
    assert "in sync: 3 token roles" in capsys.readouterr().out
    assert store.writes == []


def test_a_door_role_that_is_absent_or_wider_is_named_and_written(token_roles, capsys):
    store, _root = token_roles
    del store.roles["agent-production"]
    store.roles["agent-test"]["token_explicit_max_ttl"] = 0
    store.roles["pr-safe"]["renewable"] = True
    assert _roles("token-role-check") == 1
    out = capsys.readouterr().out
    assert "token role agent-production: absent" in out
    assert "+ token_explicit_max_ttl 43200" in out
    assert "- renewable true" in out
    assert _roles("token-role-apply") == 1
    assert store.writes == []
    assert _roles("token-role-apply", "--write") == 0
    assert sorted(store.writes) == ["agent-production", "agent-test", "pr-safe"]
    assert _roles("token-role-check") == 0


def test_a_token_role_that_is_not_the_pushed_one_is_not_written(token_roles, capsys):
    store, root = token_roles
    del store.roles["agent-test"]
    path = root / bao_map.POLICY_DIR_REL / "token-roles" / "pr-safe.json"
    path.write_text(path.read_text() + "\n")
    _commit(root)
    assert _roles("token-role-apply", "--write") == 2
    assert "pr-safe" in capsys.readouterr().err
    assert store.writes == []


# ---------------------------------------------------------------- the doors


def test_an_open_door_does_not_change_which_token_is_judged(rig, monkeypatch):
    monkeypatch.setattr(bao_env, "open_window", lambda _env=None: ("test", {"token": _tok("w")}))
    assert rig
    assert bao_env.read_token("release") == _tok("w")
    assert bao_policies.main(["check"]) == 0


def test_a_release_file_that_is_switched_off_is_not_judged(rig, capsys):
    _fake, cfg = rig
    (cfg / "bao-release-token").unlink()
    assert bao_policies.main(["check"]) == 1
    assert "token release: unreadable" in capsys.readouterr().out
    path = cfg.parents[1] / "root" / ".ci" / "config" / "bao-secret-map.json"
    path.write_text(json.dumps({**MAP, "classes": {"doors": {"enforced": True}}}))
    assert bao_policies.main(["check"]) == 0
