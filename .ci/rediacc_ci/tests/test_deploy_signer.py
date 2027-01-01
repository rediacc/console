"""deploy_signer: targets from regions.json and the account configs, a routeless rendered config, the key only on stdin, and the secret list verified. Every wrangler call goes to a recording fake; nothing reaches Cloudflare or bws."""

from __future__ import annotations

import functools
import io
import json
import pathlib
import shutil

import pytest

from rediacc_ci import paths
from rediacc_ci.deploy import deploy_signer as ds
from rediacc_ci.enterprise import proof, registry
from rediacc_ci.ops import bench_preflight
from rediacc_ci.tests.retired_hosts import RETIRED_BENCH_HOST
from rediacc_ci.well_known import ACCOUNT_DEFAULT_ORIGIN, BENCH_ORIGIN

ACCOUNT_HOST = ACCOUNT_DEFAULT_ORIGIN.removeprefix("https://")
BENCH_HOST = BENCH_ORIGIN.removeprefix("https://")

REPO = pathlib.Path(paths.repo_root())
PRIVATE = "MC4CAQAwBQYDK2VwBCIEIPRIVATEKEYVALUEFORTHETESTONLY0000000000"
PUBLIC = "MCowBQYDK2VwAyEAPUBLICKEYVALUEFORTHETESTONLY000000000000000000"
VERSION = "0b6c8f2e-1111-4222-8333-944445555666"
PREVIOUS = "7d1e2f3a-aaaa-4bbb-8ccc-ddddeeeeffff"
CONTROL_ID = "11111111-2222-4333-8444-555555555555"
ENV = {
    "CLOUDFLARE_API_TOKEN": "cf-token",
    ds.PRIVATE_KEY: PRIVATE,
    ds.PUBLIC_KEY: PUBLIC,
    "PATH": "",
}


@pytest.fixture
def repo(tmp_path: pathlib.Path) -> pathlib.Path:
    """A copy of the files the module reads, so the rendered config lands in tmp, plus a fake local wrangler."""
    (tmp_path / "workers" / "signer").mkdir(parents=True)
    shutil.copy(REPO / "regions.json", tmp_path / "regions.json")
    shutil.copy(
        REPO / "workers/signer/wrangler.template.toml",
        tmp_path / "workers/signer/wrangler.template.toml",
    )
    shutil.copytree(
        REPO / "workers/account",
        tmp_path / "workers/account",
        ignore=shutil.ignore_patterns("node_modules", "src", "*dist*"),
    )
    bin_dir = tmp_path / "workers/signer/node_modules/.bin"
    bin_dir.mkdir(parents=True)
    (bin_dir / "wrangler").write_text("#!/bin/sh\nexit 99\n")
    return tmp_path


class FakeWrangler:
    """Records (argv, cwd, stdin) and answers each wrangler verb from a table. `echo_stdin` makes `secret bulk` print what it read, as a leaky wrangler might."""

    def __init__(
        self,
        *,
        control: bool = True,
        secrets: list[str] | None = None,
        echo_stdin: bool = False,
        deploy_rc: int = 0,
        lists: list[list[str]] | None = None,
    ) -> None:
        self.calls: list[tuple[list[str], pathlib.Path, str | None]] = []
        self.control = control
        self.secrets = list(ds.SECRET_NAMES) if secrets is None else secrets
        # Successive `secret list` answers; the last one repeats, and `secrets` answers when unset.
        self.lists = list(lists or [])
        self.echo_stdin = echo_stdin
        self.deploy_rc = deploy_rc
        self.bundle = "the bundle"

    def __call__(self, argv: list[str], cwd: pathlib.Path, stdin: str | None) -> ds.Result:
        self.calls.append((argv, cwd, stdin))
        verb = argv[3:5]
        if verb == ["d1", "list"]:
            rows = [{"name": "account-bench", "uuid": "x"}]
            if self.control:
                rows += [
                    {"name": "control-bench-eu", "uuid": CONTROL_ID},
                    {"name": "control-eu", "uuid": CONTROL_ID},
                ]
            return ds.Result(0, json.dumps(rows), "")
        if verb == ["deployments", "list"]:
            return ds.Result(
                0,
                json.dumps(
                    [
                        {
                            "created_on": "2026-11-01T00:00:00Z",
                            "versions": [{"version_id": PREVIOUS, "percentage": 100}],
                        }
                    ]
                ),
                "",
            )
        if "--dry-run" in argv:
            out = pathlib.Path(argv[argv.index("--outdir") + 1])
            out.mkdir(parents=True, exist_ok=True)
            (out / "index.js").write_text(self.bundle)
            return ds.Result(0, "", "")
        if argv[3] == "deploy":
            if self.deploy_rc:
                return ds.Result(self.deploy_rc, "", "boom")
            return ds.Result(0, "Uploaded signer\nCurrent Version ID: %s\n" % VERSION, "")
        if verb == ["secret", "bulk"]:
            return ds.Result(
                0, "read: %s\n" % stdin if self.echo_stdin else "Finished processing secrets\n", ""
            )
        if verb == ["secret", "list"]:
            names = self.lists.pop(0) if len(self.lists) > 1 else (self.lists or [self.secrets])[0]
            return ds.Result(0, json.dumps([{"name": n, "type": "secret_text"} for n in names]), "")
        raise AssertionError("unexpected wrangler call %s" % argv)


def run(repo: pathlib.Path, fake: FakeWrangler, target: str = "bench-eu", **kw):
    out = io.StringIO()
    kw.setdefault("sleep", lambda _s: None)
    result = ds.deploy(repo, target, env=kw.pop("env", ENV), run=fake, out=out, **kw)
    return result, out.getvalue()


def rendered(repo: pathlib.Path, target: str) -> str:
    return (repo / ("workers/signer/.generated/wrangler.%s.toml" % target)).read_text()


# ---- targets ----------------------------------------------------------------


def test_targets_are_one_per_region_plus_one_per_bench_region():
    t = ds.repo_targets(REPO)
    assert sorted(t) == ["asia", "bench-asia", "bench-eu", "bench-us", "eu", "us"]
    assert t["eu"].worker == "signer-eu"
    assert t["eu"].control_db == "control-eu"
    assert t["bench-us"].worker == "signer-bench-us"
    assert t["bench-us"].region == "us"
    assert t["bench-us"].control_db == "control-bench-us"
    assert t["bench-us"].account_config == "wrangler.bench-us.toml"
    assert t["bench-asia"].account_config == "wrangler.bench-asia.toml"
    assert t["bench-asia"].control_db == "control-bench-asia"
    assert t["bench-eu"].account_config == "wrangler.bench-eu.toml"


def test_the_declared_control_databases_equal_the_names_control_db_creates():
    expected = {r: registry.control_database(r) for r in registry.region_ids()}
    expected.update(
        {"bench-%s" % r: registry.control_database(r, True) for r in ds.bench_region_ids(REPO)}
    )
    assert expected == ds.CONTROL_DATABASES


def test_a_target_without_a_declared_control_database_is_refused_not_derived():
    with pytest.raises(ds.RefusedError, match="no control database is declared for target 'mars'"):
        ds.targets(["mars"])


def test_a_repointed_control_name_reaches_the_target(monkeypatch):
    monkeypatch.setitem(ds.CONTROL_DATABASES, "bench-us", "control-bench-us-j")
    assert ds.targets(["eu"], ["us"])["bench-us"].control_db == "control-bench-us-j"


@pytest.mark.parametrize("target", ["eu", "us", "asia", "bench-eu", "bench-us", "bench-asia"])
def test_every_target_renders_a_config_with_no_refusal(target):
    spec = ds.repo_targets(REPO)[target]
    account = (REPO / "workers/account" / spec.account_config).read_text()
    db, db_id, hosts = ds.shared_binding(account, spec.account_config)
    assert db_id
    assert hosts
    text = ds.render(
        (REPO / "workers/signer/wrangler.template.toml").read_text(),
        {
            "WORKER": spec.worker,
            "REGION": spec.region,
            "SHARED_HOSTS": ",".join(hosts),
            "CONTROL_DB": spec.control_db,
            "CONTROL_DB_ID": CONTROL_ID,
            "SHARED_DB": db,
            "SHARED_DB_ID": db_id,
        },
    )
    assert ds.config_refusals(text, spec) == []
    assert db == ("account-bench" if target == "bench-eu" else "account-%s" % target)


def test_shared_hosts_come_from_the_account_config():
    _, _, hosts = ds.shared_binding((REPO / "workers/account/wrangler.eu.toml").read_text(), "eu")
    assert hosts == [ACCOUNT_HOST]


def test_unknown_target_is_refused_before_any_call(repo):
    fake = FakeWrangler()
    with pytest.raises(ds.RefusedError, match="not a signer target"):
        run(repo, fake, target="mars")
    assert fake.calls == []


# ---- config refusals ----------------------------------------------------------


def _good_text(spec: ds.Target) -> str:
    return ds.render(
        (REPO / "workers/signer/wrangler.template.toml").read_text(),
        {
            "WORKER": spec.worker,
            "REGION": spec.region,
            "SHARED_HOSTS": ACCOUNT_HOST,
            "CONTROL_DB": spec.control_db,
            "CONTROL_DB_ID": CONTROL_ID,
            "SHARED_DB": "account-eu",
            "SHARED_DB_ID": "id",
        },
    )


@pytest.mark.parametrize(
    ("mutate", "reason"),
    [
        (
            lambda t: t.replace(
                'main = "../src/index.ts"',
                'main = "../src/index.ts"\nroutes = [{ pattern = "signer.rediacc.cloud", custom_domain = true }]',
            ),
            "a signer has no route",
        ),
        (
            lambda t: t.replace(
                'main = "../src/index.ts"', 'main = "../src/index.ts"\nroute = "x.rediacc.cloud/*"'
            ),
            "a signer has no route",
        ),
        (
            lambda t: t.replace("workers_dev = false", "workers_dev = true"),
            "workers_dev is not false",
        ),
        (lambda t: t.replace("preview_urls = false", ""), "preview_urls is not false"),
        (lambda t: t.replace('name = "signer-eu"', 'name = "signer-us"'), "name is"),
        (lambda t: t.replace('REGION = "eu"', 'REGION = "us"'), "vars.REGION"),
        (
            lambda t: t.replace('database_name = "control-eu"', 'database_name = "control-us"'),
            "CONTROL binds",
        ),
        (
            lambda t: t + '\n[vars.extra]\n# ACCOUNT_ED25519_PRIVATE_KEY = "x"\n',
            "the key is a secret only",
        ),
        (lambda t: t + "\n[env.staging]\nname = 'x'\n", "[env.*]"),
        (lambda t: t + '\nexample = "@LEFT_OVER@"\n', "unrendered token"),
        (
            lambda t: (
                t
                + '\n[[d1_databases]]\nbinding = "DB"\ndatabase_name = "account-eu"\ndatabase_id = "z"\n'
            ),
            "not CONTROL and SHARED",
        ),
    ],
)
def test_each_config_refusal_fires_and_the_control_passes(mutate, reason):
    spec = ds.targets(["eu"])["eu"]
    good = _good_text(spec)
    assert ds.config_refusals(good, spec) == []
    reasons = ds.config_refusals(mutate(good), spec)
    assert any(reason in r for r in reasons), reasons


def test_the_template_itself_has_no_route_and_no_key_name():
    text = (REPO / "workers/signer/wrangler.template.toml").read_text()
    assert ds.PRIVATE_KEY not in text
    assert "routes" not in text.replace("NO ROUTE", "").split("\nname =", 1)[1]


# ---- the deploy ---------------------------------------------------------------


def test_deploy_order_record_and_rollback(repo, tmp_path):
    fake = FakeWrangler()
    record = tmp_path / "record.json"
    result, out = run(repo, fake, record=record)
    verbs = [c[0][3:5] for c in fake.calls]
    assert verbs == [
        ["d1", "list"],
        ["deployments", "list"],
        ["deploy", "--config"],
        ["secret", "bulk"],
        ["secret", "list"],
        # the note of a bench signer: the version that is live now, and the bundle
        ["deployments", "list"],
        ["deploy", "--config"],
    ]
    assert "--dry-run" in fake.calls[-1][0]
    assert all(c[1] == repo / "workers/signer" for c in fake.calls)
    assert all(c[0][:3] == ["npx", "--no-install", "wrangler"] for c in fake.calls)
    assert result["version_id"] == VERSION
    assert result["previous_version_id"] == PREVIOUS
    assert (
        result["rollback"]
        == "npx --no-install wrangler rollback %s --config workers/signer/.generated/wrangler.bench-eu.toml --yes"
        % PREVIOUS
    )
    assert json.loads(record.read_text()) == result
    assert "control-bench-eu" in rendered(repo, "bench-eu")
    assert CONTROL_ID in rendered(repo, "bench-eu")
    # The eu bench's toml names bench-eu alone: a renewal naming the retired eu bench host is refused (M4).
    assert 'SHARED_HOSTS = "%s"' % BENCH_HOST in rendered(repo, "bench-eu")
    assert RETIRED_BENCH_HOST not in rendered(repo, "bench-eu")
    assert "Deployed signer-bench-eu version %s" % VERSION in out


def _another_version(_repo, _fake, monkeypatch):
    monkeypatch.setattr(ds, "newest_version", lambda *_a: "another")


def _unreadable(_repo, _fake, monkeypatch):
    def refuse(*_a):
        raise ds.DeploymentsUnreadableError

    monkeypatch.setattr(ds, "newest_version", refuse)


def _another_bundle(_repo, fake, _monkeypatch):
    fake.bundle = "another bundle"


def _another_config(repo, _fake, _monkeypatch):
    template = repo / "workers/signer" / ds.TEMPLATE
    template.write_text(template.read_text() + "\n# changed\n")


def _no_note(repo, _fake, _monkeypatch):
    ds.note_path(repo, ds.repo_targets(repo)["bench-eu"]).unlink()


def _broken_note(repo, _fake, _monkeypatch):
    ds.note_path(repo, ds.repo_targets(repo)["bench-eu"]).write_text("[]")


@pytest.mark.parametrize(
    ("change", "why"),
    [
        (None, ""),
        (_another_version, "another version"),
        (_unreadable, "could not be read"),
        (_another_bundle, "has changed"),
        (_another_config, "has changed"),
        (_no_note, "no full deploy"),
        (_broken_note, "no full deploy"),
    ],
)
def test_a_signer_counts_as_unchanged_only_when_version_config_and_bundle_are_the_noted_ones(
    repo, monkeypatch, change, why
):
    fake = FakeWrangler()
    run(repo, fake)
    if change:
        change(repo, fake, monkeypatch)
    fake.calls.clear()
    said = ds.unchanged(repo, "bench-eu", run=fake)
    assert (why in said) if why else said == ""
    # It asks and deploys nothing, and needs no key.
    assert all("--dry-run" in c[0] or c[0][4] == "list" for c in fake.calls)


def test_a_signer_of_a_region_is_never_noted_nor_counted_as_unchanged(repo):
    fake = FakeWrangler()
    run(repo, fake, target="eu")
    assert not (repo / ".ci" / "cache" / "signer-deploys").exists()
    assert ds.unchanged(repo, "eu", run=fake) == "eu is no bench signer"


def test_the_key_reaches_wrangler_only_on_stdin(repo, tmp_path):
    fake = FakeWrangler(echo_stdin=True)
    record = tmp_path / "record.json"
    result, out = run(repo, fake, record=record)
    bulk = [c for c in fake.calls if c[0][3:5] == ["secret", "bulk"]]
    assert len(bulk) == 1
    document = bulk[0][2]
    assert document is not None
    assert json.loads(document) == {ds.PRIVATE_KEY: PRIVATE, ds.PUBLIC_KEY: PUBLIC}
    for argv, _, stdin in fake.calls:
        assert not any(PRIVATE in a or PUBLIC in a for a in argv)
        if argv[3:5] != ["secret", "bulk"]:
            assert stdin is None
    # A wrangler that echoes its stdin still prints no value.
    assert PRIVATE not in out
    assert PUBLIC not in out
    assert ds.REDACTED in out
    assert PRIVATE not in record.read_text()
    assert PRIVATE not in json.dumps(result)
    assert PRIVATE not in rendered(repo, "bench-eu")


def test_no_failure_message_carries_the_key(repo):
    for fake in (
        FakeWrangler(deploy_rc=1),
        FakeWrangler(secrets=[ds.PUBLIC_KEY]),
        FakeWrangler(control=False),
    ):
        with pytest.raises(ds.RefusedError) as exc:
            run(repo, fake)
        text = " ".join(exc.value.lines) + str(exc.value)
        assert PRIVATE not in text
        assert PUBLIC not in text


def test_missing_control_database_is_named_and_nothing_deploys(repo):
    fake = FakeWrangler(control=False)
    with pytest.raises(ds.RefusedError, match="control-bench-eu does not exist"):
        run(repo, fake)
    assert [c[0][3:5] for c in fake.calls] == [["d1", "list"]]


def test_missing_key_is_refused_by_name_before_any_call(repo):
    fake = FakeWrangler()
    env = {k: v for k, v in ENV.items() if k != ds.PRIVATE_KEY}
    with pytest.raises(ds.RefusedError) as exc:
        run(repo, fake, env=env)
    assert ds.PRIVATE_KEY in exc.value.lines[0]
    assert PUBLIC not in exc.value.lines[0]
    assert ds.PROFILE in exc.value.lines[0]
    assert fake.calls == []


def test_missing_cloudflare_token_is_refused(repo):
    fake = FakeWrangler()
    env = {k: v for k, v in ENV.items() if k != "CLOUDFLARE_API_TOKEN"}
    with pytest.raises(ds.RefusedError, match="CLOUDFLARE_API_TOKEN"):
        run(repo, fake, env=env)
    assert fake.calls == []


@pytest.mark.parametrize(
    "secrets", [[ds.PUBLIC_KEY], [*ds.SECRET_NAMES, "FREE_LICENSE_HMAC_KEY"], []]
)
def test_secret_list_must_name_exactly_the_two_keys(repo, secrets):
    with pytest.raises(ds.RefusedError, match="not exactly"):
        run(repo, FakeWrangler(secrets=secrets))


def _verbs(fake: FakeWrangler) -> list[list[str]]:
    return [c[0][3:5] for c in fake.calls if c[0][3] == "secret"]


def test_a_list_missing_the_keys_after_the_push_is_pushed_again_then_verified(repo):
    """2026-11-13: the region-loss restore of signer-bench-eu read [] after a bulk push that exited 0 and refused on that one read, leaving bench signing down."""
    slept: list[float] = []
    fake = FakeWrangler(lists=[[], [ds.PUBLIC_KEY], list(ds.SECRET_NAMES)])
    result, out = run(repo, fake, sleep=slept.append)
    assert _verbs(fake) == [["secret", "bulk"], ["secret", "list"]] * 3
    bulks = [c[2] for c in fake.calls if c[0][3:5] == ["secret", "bulk"]]
    assert all(
        json.loads(b or "{}") == {ds.PRIVATE_KEY: PRIVATE, ds.PUBLIC_KEY: PUBLIC} for b in bulks
    )
    assert slept == [ds.SECRET_SETTLE_S, ds.SECRET_SETTLE_S]
    assert result["secret_names"] == sorted(ds.SECRET_NAMES)
    assert "pushing again" in out
    assert PRIVATE not in out


def test_a_full_list_on_the_first_read_pushes_once_and_never_waits(repo):
    slept: list[float] = []
    fake = FakeWrangler()
    run(repo, fake, sleep=slept.append)
    assert _verbs(fake) == [["secret", "bulk"], ["secret", "list"]]
    assert slept == []


def test_an_extra_secret_is_refused_at_once_without_another_push(repo):
    slept: list[float] = []
    fake = FakeWrangler(secrets=[*ds.SECRET_NAMES, "FREE_LICENSE_HMAC_KEY"])
    with pytest.raises(ds.RefusedError, match=r"not exactly .* \(after 1 push"):
        run(repo, fake, sleep=slept.append)
    assert _verbs(fake) == [["secret", "bulk"], ["secret", "list"]]
    assert slept == []


def test_a_list_that_never_shows_the_keys_is_refused_after_the_last_push(repo):
    fake = FakeWrangler(secrets=[])
    with pytest.raises(
        ds.RefusedError,
        match=r"holds secrets \[\], not exactly .* \(after %d push" % ds.SECRET_PUSHES,
    ):
        run(repo, fake)
    assert _verbs(fake).count(["secret", "bulk"]) == ds.SECRET_PUSHES


def test_a_failed_start_carries_what_wrangler_said_without_the_key(monkeypatch, repo):
    monkeypatch.setattr(ds, "_root", lambda: repo)
    fake = FakeWrangler(secrets=[], echo_stdin=True)
    monkeypatch.setattr(ds, "deploy", functools.partial(ds.deploy, sleep=lambda _s: None))
    with pytest.raises(proof.LabError) as exc:
        ds.start_signer("signer-bench-eu", run=fake, env=ENV)
    text = str(exc.value)
    assert "wrangler said:" in text
    assert "pushing again" in text
    assert PRIVATE not in text
    assert PUBLIC not in text


def test_failed_deploy_pushes_no_key(repo):
    fake = FakeWrangler(deploy_rc=2)
    with pytest.raises(ds.RefusedError, match="wrangler deploy failed"):
        run(repo, fake)
    assert not any(c[0][3:5] == ["secret", "bulk"] for c in fake.calls)


def test_first_deploy_has_no_rollback(repo):
    class First(FakeWrangler):
        def __call__(self, argv, cwd, stdin):
            if argv[3:5] == ["deployments", "list"]:
                self.calls.append((argv, cwd, stdin))
                return ds.Result(1, "", "This Worker does not exist on your account. [code: 10007]")
            return super().__call__(argv, cwd, stdin)

    result, out = run(repo, First())
    assert result["previous_version_id"] is None
    assert result["rollback"] is None
    assert "none (first deploy)" in out


@pytest.mark.parametrize(
    "answer",
    [
        ds.Result(1, "", "network down"),
        ds.Result(0, "not json", ""),
        ds.Result(0, '{"a": 1}', ""),
        ds.Result(0, "[1]", ""),
        ds.Result(0, '[{"created_on": "x", "versions": [1]}]', ""),
        ds.Result(0, '[{"created_on": "x", "versions": "no"}]', ""),
        ds.Result(1, "", "wrangler.toml not found in the working directory"),
        ds.Result(1, "", "the account does not exist"),
    ],
)
def test_an_unreadable_deployments_list_is_not_claimed_as_a_first_deploy(repo, answer):
    class Unreadable(FakeWrangler):
        def __call__(self, argv, cwd, stdin):
            if argv[3:5] == ["deployments", "list"]:
                self.calls.append((argv, cwd, stdin))
                return answer
            return super().__call__(argv, cwd, stdin)

    result, out = run(repo, Unreadable())
    assert result["previous_known"] is False
    assert result["rollback"] is None
    assert "first deploy" not in out
    assert "Rollback: unknown" in out


def test_an_empty_deployments_list_is_a_first_deploy(repo):
    class Empty(FakeWrangler):
        def __call__(self, argv, cwd, stdin):
            if argv[3:5] == ["deployments", "list"]:
                self.calls.append((argv, cwd, stdin))
                return ds.Result(0, "[]", "")
            return super().__call__(argv, cwd, stdin)

    result, out = run(repo, Empty())
    assert result["previous_known"] is True
    assert "none (first deploy)" in out


def test_the_record_and_rollback_exist_before_the_key_is_pushed(repo, tmp_path):
    class BulkFails(FakeWrangler):
        def __call__(self, argv, cwd, stdin):
            if argv[3:5] == ["secret", "bulk"]:
                self.calls.append((argv, cwd, stdin))
                return ds.Result(1, "", "boom")
            return super().__call__(argv, cwd, stdin)

    record = tmp_path / "record.json"
    out = io.StringIO()
    with pytest.raises(ds.RefusedError, match="secret bulk failed"):
        ds.deploy(repo, "bench-eu", env=ENV, run=BulkFails(), out=out, record=record)
    written = json.loads(record.read_text())
    assert written["version_id"] == VERSION
    assert written["previous_version_id"] == PREVIOUS
    assert written["rollback"]
    assert "Rollback: npx --no-install wrangler rollback %s" % PREVIOUS in out.getvalue()


def test_a_duplicate_d1_binding_is_refused():
    spec = ds.targets(["eu"])["eu"]
    good = _good_text(spec)
    dup = (
        good
        + '\n[[d1_databases]]\nbinding = "SHARED"\ndatabase_name = "account-us"\ndatabase_id = "z"\n'
    )
    reasons = ds.config_refusals(dup, spec)
    assert any("SHARED is declared 2 times" in r for r in reasons), reasons


def test_dry_run_needs_no_credential_and_reads_no_control(repo):
    fake = FakeWrangler()
    result, _ = run(repo, fake, env={}, dry_run=True)
    assert result["dry_run"] is True
    assert len(fake.calls) == 1
    assert fake.calls[0][0][3:6] == [
        "deploy",
        "--config",
        str(repo / "workers/signer/.generated/wrangler.bench-eu.toml"),
    ]
    assert "--dry-run" in fake.calls[0][0]
    assert ds.DRY_RUN_DB_ID in rendered(repo, "bench-eu")


def test_main_prints_refusal_and_exits_1(capsys):
    assert ds.main(["--target", "mars"], run=FakeWrangler()) == 1
    assert "not a signer target" in capsys.readouterr().err


def test_the_regional_bench_accounts_bind_a_shared_signer_of_their_own_region():
    """PLAN-multi-region-bench.md W2: expected_props names the region of every regions.json `bench` account Worker; a Worker no bench object names is still refused (control)."""
    assert ds.expected_props("account-bench-us") == {"tier": "shared", "region": "us"}
    assert ds.expected_props("account-bench-asia") == {"tier": "shared", "region": "asia"}
    assert ds.expected_props("account-bench") == {"tier": "shared", "region": "eu"}
    with pytest.raises(proof.LabError):
        ds.expected_props("account-bench-zz", companies=lambda _bench: [])


# ---- per-region bench signers (agent/plans/PLAN-multi-region-bench.md box W4) ----------------------


class RegionFake(FakeWrangler):
    """A wrangler whose d1 list also names the control databases of the us and asia benches."""

    def __call__(self, argv, cwd, stdin):
        if argv[3:5] == ["d1", "list"]:
            self.calls.append((argv, cwd, stdin))
            names = ("control-bench-us", "control-bench-asia")
            return ds.Result(0, json.dumps([{"name": n, "uuid": CONTROL_ID} for n in names]), "")
        return super().__call__(argv, cwd, stdin)


def _make_deployable(repo: pathlib.Path, region: str) -> None:
    """Mark a bench deployable in the copied regions.json and give its account config a real database id."""
    path = repo / "regions.json"
    doc = json.loads(path.read_text())
    for row in doc["regions"]:
        if row["id"] == region:
            row["bench"]["deployable"] = True
    path.write_text(json.dumps(doc))
    toml = repo / ("workers/account/wrangler.bench-%s.toml" % region)
    toml.write_text(toml.read_text().replace("TO-BE-CREATED-L1", CONTROL_ID))


def _make_undeployable(repo: pathlib.Path, *regions: str) -> None:
    """Mark benches not deployable in the copied regions.json: every committed bench is deployable once the last region lands, so the refusal cases plant the state they test."""
    path = repo / "regions.json"
    doc = json.loads(path.read_text())
    for row in doc["regions"]:
        if row["id"] in regions:
            row["bench"]["deployable"] = False
    path.write_text(json.dumps(doc))


def test_a_bench_region_not_marked_deployable_is_refused_by_name_before_any_call(repo):
    _make_undeployable(repo, "us")
    fake = RegionFake()
    with pytest.raises(ds.RefusedError, match=r"bench-us.*deployable: false"):
        run(repo, fake, target="bench-us")
    assert fake.calls == []
    # control: a dry run still renders it, and the home bench is not refused
    run(repo, RegionFake(), target="bench-us", dry_run=True)
    run(repo, FakeWrangler(), target="bench-eu")


def _bench_host(region: str) -> str:
    """The bench host regions.json names for `region`, through the registry reader every bench tool shares (`bench_preflight.bench_object`), so no test file carries its own copy of the parse."""
    return str(bench_preflight.bench_object(region)["host"])


@pytest.mark.parametrize(
    ("region", "host"), [("us", _bench_host("us")), ("asia", _bench_host("asia"))]
)
def test_a_deployable_bench_region_renders_its_own_database_host_and_control(repo, region, host):
    _make_deployable(repo, region)
    fake = RegionFake()
    result, out = run(repo, fake, target="bench-%s" % region)
    text = rendered(repo, "bench-%s" % region)
    assert 'name = "signer-bench-%s"' % region in text
    assert 'REGION = "%s"' % region in text
    assert 'SHARED_HOSTS = "%s"' % host in text
    assert 'database_name = "account-bench-%s"' % region in text
    assert 'database_name = "control-bench-%s"' % region in text
    assert 'database_name = "account-bench"' not in text
    assert "Deployed signer-bench-%s version %s" % (region, VERSION) in out
    assert result["version_id"] == VERSION


def test_bench_region_ids_follow_regions_json_and_deployable_filters(repo):
    _make_undeployable(repo, "us", "asia")
    assert ds.bench_region_ids(repo) == ["eu", "us", "asia"]
    assert ds.bench_region_ids(repo, deployable_only=True) == ["eu"]
    _make_deployable(repo, "us")
    assert ds.bench_region_ids(repo, deployable_only=True) == ["eu", "us"]


# ---- the executor-certificate root -------------------------------------------

ROOT_VALUE = "MC4CAQAwBQYDK2VwBCIEIRootValueThatNeverPrints0000000000000"


@pytest.fixture(autouse=True)
def _no_bound_root(monkeypatch):
    for name in ("EU", "US", "ASIA", "BENCH_EU", "BENCH_US", "BENCH_ASIA"):
        monkeypatch.delenv("EXECUTOR_CERT_ROOT_" + name, raising=False)


def test_a_bound_certificate_root_rides_stdin_and_must_be_listed(repo, tmp_path, monkeypatch):
    monkeypatch.setenv("EXECUTOR_CERT_ROOT_BENCH_EU", ROOT_VALUE)
    env = ENV
    fake = FakeWrangler(echo_stdin=True, secrets=[*ds.SECRET_NAMES, ds.CERT_ROOT_VAR])
    record = tmp_path / "record.json"
    result, out = run(repo, fake, env=env, record=record)
    bulk = [c for c in fake.calls if c[0][3:5] == ["secret", "bulk"]]
    assert json.loads(bulk[0][2] or "{}")[ds.CERT_ROOT_VAR] == ROOT_VALUE
    assert result["secret_names"] == sorted([*ds.SECRET_NAMES, ds.CERT_ROOT_VAR])
    for argv, _, _stdin in fake.calls:
        assert not any(ROOT_VALUE in a for a in argv)
    assert ROOT_VALUE not in out
    assert ROOT_VALUE not in record.read_text()
    # A pushed root that the list then lacks is refused, not settled on the key pair alone.
    with pytest.raises(ds.RefusedError, match="not exactly"):
        run(repo, FakeWrangler(), env=env)


def test_an_unbound_root_pushes_none_and_keeps_an_earlier_one(repo):
    fake = FakeWrangler(echo_stdin=True, secrets=[*ds.SECRET_NAMES, ds.CERT_ROOT_VAR])
    result, out = run(repo, fake)
    bulk = [c for c in fake.calls if c[0][3:5] == ["secret", "bulk"]]
    assert ds.CERT_ROOT_VAR not in json.loads(bulk[0][2] or "{}")
    assert "EXECUTOR_CERT_ROOT_BENCH_EU is unbound" in out
    assert result["secret_names"] == sorted([*ds.SECRET_NAMES, ds.CERT_ROOT_VAR])
    # Control: the key pair alone also settles, and any other extra name is still refused.
    assert run(repo, FakeWrangler())[0]["secret_names"] == sorted(ds.SECRET_NAMES)
    with pytest.raises(ds.RefusedError, match="not exactly"):
        run(repo, FakeWrangler(secrets=[*ds.SECRET_NAMES, ds.CERT_ROOT_VAR, "X"]))


def test_the_root_name_follows_the_target(monkeypatch):
    assert ds.cert_root_name("eu") == "EXECUTOR_CERT_ROOT_EU"
    name = ds.cert_root_name("bench-asia")
    assert name == "EXECUTOR_CERT_ROOT_BENCH_ASIA"
    assert ds.cert_root_value(name) == ""
    monkeypatch.setenv(name, " v \n")
    assert ds.cert_root_value(name) == "v"
    monkeypatch.setenv("EXECUTOR_CERT_ROOT_EU", "w")
    assert ds.cert_root_value("EXECUTOR_CERT_ROOT_EU") == "w"
    with pytest.raises(ds.RefusedError):
        ds.cert_root_value("EXECUTOR_CERT_ROOT_MARS")


# ---- the ML-DSA-65 signing seed (agent/plans/PLAN-post-quantum.md cutover step 2) ----

# The base64 of 32 bytes; the tests check it never prints.
SEED_VALUE = "TUxEU0Etc2VlZC10aGF0LW5ldmVyLXByaW50cy0wMDA="


@pytest.fixture(autouse=True)
def _no_bound_seed(monkeypatch):
    for name in ("EU", "US", "ASIA", "BENCH_EU", "BENCH_US", "BENCH_ASIA"):
        monkeypatch.delenv("SIGNER_MLDSA65_SEED_" + name, raising=False)


def test_a_bound_mldsa_seed_rides_stdin_and_must_be_listed(repo, tmp_path, monkeypatch):
    monkeypatch.setenv("SIGNER_MLDSA65_SEED_BENCH_EU", SEED_VALUE)
    fake = FakeWrangler(echo_stdin=True, secrets=[*ds.SECRET_NAMES, ds.MLDSA_SEED_VAR])
    record = tmp_path / "record.json"
    result, out = run(repo, fake, env=ENV, record=record)
    bulk = [c for c in fake.calls if c[0][3:5] == ["secret", "bulk"]]
    assert json.loads(bulk[0][2] or "{}")[ds.MLDSA_SEED_VAR] == SEED_VALUE
    assert result["secret_names"] == sorted([*ds.SECRET_NAMES, ds.MLDSA_SEED_VAR])
    for argv, _, _stdin in fake.calls:
        assert not any(SEED_VALUE in a for a in argv)
    assert SEED_VALUE not in out
    assert SEED_VALUE not in record.read_text()
    # A pushed seed that the list then lacks is refused, not settled on the Ed25519 pair alone.
    with pytest.raises(ds.RefusedError, match="not exactly"):
        run(repo, FakeWrangler(), env=ENV)


def test_an_unbound_seed_pushes_none_and_keeps_an_earlier_one(repo):
    fake = FakeWrangler(echo_stdin=True, secrets=[*ds.SECRET_NAMES, ds.MLDSA_SEED_VAR])
    result, out = run(repo, fake)
    bulk = [c for c in fake.calls if c[0][3:5] == ["secret", "bulk"]]
    assert ds.MLDSA_SEED_VAR not in json.loads(bulk[0][2] or "{}")
    assert "SIGNER_MLDSA65_SEED_BENCH_EU is unbound" in out
    assert result["secret_names"] == sorted([*ds.SECRET_NAMES, ds.MLDSA_SEED_VAR])


def test_the_seed_name_follows_the_target_and_a_bad_seed_is_refused_by_name(monkeypatch):
    assert ds.mldsa_seed_name("eu") == "SIGNER_MLDSA65_SEED_EU"
    name = ds.mldsa_seed_name("bench-asia")
    assert name == "SIGNER_MLDSA65_SEED_BENCH_ASIA"
    assert ds.mldsa_seed_value(name) == ""
    monkeypatch.setenv(name, " %s \n" % SEED_VALUE)
    assert ds.mldsa_seed_value(name) == SEED_VALUE
    monkeypatch.setenv(name, "c2hvcnQ=")
    with pytest.raises(ds.RefusedError) as caught:
        ds.mldsa_seed_value(name)
    assert "c2hvcnQ=" not in str(caught.value)
    with pytest.raises(ds.RefusedError):
        ds.mldsa_seed_value("SIGNER_MLDSA65_SEED_MARS")


def test_secrets_settled_with_both_optional_secrets():
    pair = list(ds.SECRET_NAMES)
    both = sorted([*pair, ds.CERT_ROOT_VAR, ds.MLDSA_SEED_VAR])
    assert ds.secrets_settled(both, with_root=True, with_mldsa=True)
    assert ds.secrets_settled(both, with_root=False, with_mldsa=False)
    assert ds.secrets_settled(sorted(pair), with_root=False, with_mldsa=False)
    assert not ds.secrets_settled(
        sorted([*pair, ds.CERT_ROOT_VAR]), with_root=True, with_mldsa=True
    )
    assert not ds.secrets_settled(sorted([*pair, "X"]), with_root=False, with_mldsa=False)
    assert not ds.secrets_settled([pair[0]], with_root=False, with_mldsa=False)


def test_a_config_naming_the_seed_is_refused(repo):
    target = ds.repo_targets(repo)["bench-eu"]
    text = 'name = "%s"\nworkers_dev = false\n# ACCOUNT_MLDSA65_SEED\n' % target.worker
    assert any(ds.MLDSA_SEED_VAR in r for r in ds.config_refusals(text, target))


# ---- the executor-certificate root ML-DSA-65 seed (agent/plans/PLAN-post-quantum.md, EXECUTOR_CERT_ROOT_MLDSA65_SEED) ----


@pytest.fixture(autouse=True)
def _no_bound_root_seed(monkeypatch):
    for name in ("EU", "US", "ASIA", "BENCH_EU", "BENCH_US", "BENCH_ASIA"):
        monkeypatch.delenv("SIGNER_EXECUTOR_ROOT_MLDSA65_SEED_" + name, raising=False)


def test_a_bound_root_seed_rides_stdin_and_must_be_listed(repo, tmp_path, monkeypatch):
    monkeypatch.setenv("SIGNER_EXECUTOR_ROOT_MLDSA65_SEED_BENCH_EU", SEED_VALUE)
    fake = FakeWrangler(echo_stdin=True, secrets=[*ds.SECRET_NAMES, ds.ROOT_MLDSA_SEED_VAR])
    record = tmp_path / "record.json"
    result, out = run(repo, fake, env=ENV, record=record)
    bulk = [c for c in fake.calls if c[0][3:5] == ["secret", "bulk"]]
    assert json.loads(bulk[0][2] or "{}")[ds.ROOT_MLDSA_SEED_VAR] == SEED_VALUE
    assert result["secret_names"] == sorted([*ds.SECRET_NAMES, ds.ROOT_MLDSA_SEED_VAR])
    for argv, _, _stdin in fake.calls:
        assert not any(SEED_VALUE in a for a in argv)
    assert SEED_VALUE not in out
    assert SEED_VALUE not in record.read_text()
    # A pushed root seed that the list then lacks is refused.
    with pytest.raises(ds.RefusedError, match="not exactly"):
        run(repo, FakeWrangler(), env=ENV)
    # Control: the same listing is accepted once the seed is unbound, so the refusal above is the pushed root seed's.
    monkeypatch.delenv("SIGNER_EXECUTOR_ROOT_MLDSA65_SEED_BENCH_EU")
    run(repo, FakeWrangler(), env=ENV)


def test_an_unbound_root_seed_pushes_none_and_keeps_an_earlier_one(repo):
    fake = FakeWrangler(echo_stdin=True, secrets=[*ds.SECRET_NAMES, ds.ROOT_MLDSA_SEED_VAR])
    result, out = run(repo, fake)
    bulk = [c for c in fake.calls if c[0][3:5] == ["secret", "bulk"]]
    assert ds.ROOT_MLDSA_SEED_VAR not in json.loads(bulk[0][2] or "{}")
    assert "SIGNER_EXECUTOR_ROOT_MLDSA65_SEED_BENCH_EU is unbound" in out
    assert result["secret_names"] == sorted([*ds.SECRET_NAMES, ds.ROOT_MLDSA_SEED_VAR])


def test_the_root_seed_name_follows_the_target_and_a_bad_seed_is_refused_by_name(monkeypatch):
    assert ds.root_mldsa_seed_name("eu") == "SIGNER_EXECUTOR_ROOT_MLDSA65_SEED_EU"
    name = ds.root_mldsa_seed_name("bench-asia")
    assert name == "SIGNER_EXECUTOR_ROOT_MLDSA65_SEED_BENCH_ASIA"
    assert ds.root_mldsa_seed_value(name) == ""
    monkeypatch.setenv(name, " %s \n" % SEED_VALUE)
    assert ds.root_mldsa_seed_value(name) == SEED_VALUE
    monkeypatch.setenv(name, "c2hvcnQ=")
    with pytest.raises(ds.RefusedError) as caught:
        ds.root_mldsa_seed_value(name)
    assert "c2hvcnQ=" not in str(caught.value)
    with pytest.raises(ds.RefusedError):
        ds.root_mldsa_seed_value("SIGNER_EXECUTOR_ROOT_MLDSA65_SEED_MARS")


def test_secrets_settled_with_the_root_seed():
    pair = list(ds.SECRET_NAMES)
    full = sorted([*pair, ds.ROOT_MLDSA_SEED_VAR])
    assert ds.secrets_settled(full, with_root=False, with_root_mldsa=True)
    assert ds.secrets_settled(full, with_root=False)
    assert not ds.secrets_settled(sorted(pair), with_root=False, with_root_mldsa=True)


def test_a_config_naming_the_root_seed_is_refused(repo):
    target = ds.repo_targets(repo)["bench-eu"]
    text = 'name = "%s"\nworkers_dev = false\n# EXECUTOR_CERT_ROOT_MLDSA65_SEED\n' % target.worker
    assert any(ds.ROOT_MLDSA_SEED_VAR in r for r in ds.config_refusals(text, target))
