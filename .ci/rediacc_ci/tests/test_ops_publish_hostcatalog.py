"""`rediacc_ci.ops.publish_hostcatalog`: the host catalogue and class table reduced, signed and uploaded (PLAN-fu-rehearsal RH7)."""

from __future__ import annotations

import copy
import datetime
import hashlib
import json
import pathlib
import subprocess
from typing import TYPE_CHECKING, Any

import pytest

from rediacc_ci.ops import publish_hostcatalog as ph
from rediacc_ci.well_known import PRODUCT_DOMAIN

if TYPE_CHECKING:
    from collections.abc import Mapping

SECRETS = {
    "HOSTCATALOG_MLDSA65_PRIVATE_KEY": "seed",
    "R2_PUBLIC_DATA_ACCESS_KEY_ID": "id",
    "R2_PUBLIC_DATA_SECRET_ACCESS_KEY": "secret",
}
KEY_ID = "0123456789abcdef"
NOW = datetime.datetime(2026, 12, 19, 9, 30, 0, tzinfo=datetime.UTC)

HOSTS = {
    "schema": 1,
    "kind": "hosts",
    "hosts": [
        {"host": "pypi.org", "class": 2},
        {"host": "github.com", "class": 2, "flags": ["dual_use"]},
        {"host": "hooks.slack.com", "class": 8},
        {"host": PRODUCT_DOMAIN, "class": 4, "flags": ["sub"]},
        {"host": "docker.io", "class": 1},
    ],
}
APPS = {
    "schema": 1,
    "kind": "apps",
    "apps": [
        {
            "app": "wiki",
            "tools": [
                {
                    "tool": "pip",
                    "hosts": [{"host": "pypi.org", "needed": True}],
                    "offline_switch": "PIP_NO_INDEX=1",
                },
                {"tool": "git", "hosts": [{"host": "github.com"}]},
            ],
        },
        {"app": "blog", "tools": []},
    ],
}


def docs() -> tuple[dict, dict]:
    return copy.deepcopy(HOSTS), copy.deepcopy(APPS)


def feed(hosts: dict | None = None, apps: dict | None = None) -> ph.pv.Feed:
    h, a = docs()
    return ph.build_feed(hosts if hosts is not None else h, apps if apps is not None else a)


def shard(built: ph.pv.Feed, name: str) -> dict:
    (found,) = [s for s in built.shards if s.name == name]
    return json.loads(found.data)


def test_two_runs_over_one_source_give_one_pair_of_shard_hashes() -> None:
    first = feed()
    h, a = docs()
    h["hosts"].reverse()
    a["apps"].reverse()
    assert [s.sha256 for s in first.shards] == [s.sha256 for s in feed(h, a).shards]


def test_the_catalogue_is_two_whole_shards_named_after_their_kind() -> None:
    built = feed()
    assert [(s.name, s.kind) for s in built.shards] == [("apps", "apps"), ("hosts", "hosts")]
    assert [s.rows for s in built.shards] == [2, 5]
    assert built.sources == {"catalogue": {"hosts": 5, "apps": 2}}


def test_hosts_are_sorted_with_their_flags_and_every_row_has_the_same_fields() -> None:
    rows = shard(feed(), "hosts")["hosts"]
    assert [r["host"] for r in rows] == sorted(r["host"] for r in rows)
    assert all(set(r) == {"host", "class", "flags"} for r in rows)
    assert {r["host"]: r["flags"] for r in rows}["github.com"] == ["dual_use"]
    assert {r["host"]: r["flags"] for r in rows}["pypi.org"] == []


def test_apps_tools_and_hosts_are_sorted_and_carry_every_field() -> None:
    apps = shard(feed(), "apps")["apps"]
    assert [a["app"] for a in apps] == ["blog", "wiki"]
    assert [t["tool"] for t in apps[1]["tools"]] == ["git", "pip"]
    assert apps[1]["tools"][0] == {
        "tool": "git",
        "hosts": [{"host": "github.com", "needed": False}],
        "offline_switch": "",
    }
    assert apps[1]["tools"][1]["hosts"] == [{"host": "pypi.org", "needed": True}]


def test_needed_is_a_json_boolean_and_a_named_error_when_it_is_not() -> None:
    h, a = docs()
    a["apps"][0]["tools"][0]["hosts"].append({"host": "github.com", "needed": False})
    hosts = shard(feed(h, a), "apps")["apps"][1]["tools"][1]["hosts"]
    assert hosts == [{"host": "github.com", "needed": False}, {"host": "pypi.org", "needed": True}]
    h, a = docs()
    a["apps"][0]["tools"][0]["hosts"].append({"host": "github.com", "needed": "false"})
    with pytest.raises(ph.PublishError, match="needed 'false', not a JSON boolean"):
        ph.build_feed(h, a)


def test_a_shard_is_canonical_json_without_compression() -> None:
    for s in feed().shards:
        assert (
            s.data
            == json.dumps(
                json.loads(s.data), sort_keys=True, separators=(",", ":"), ensure_ascii=False
            ).encode()
        )
        assert s.data.startswith(b'{"')


def add_host(**entry):
    return ("hosts", lambda d: d["hosts"].append({"host": "x.example.com", "class": 2, **entry}))


BAD_SOURCES = {
    "a host twice": ("hosts", lambda d: d["hosts"].append({"host": "pypi.org", "class": 1})),
    "class zero": ("hosts", lambda d: d["hosts"].append({"host": "x.example.com", "class": 0})),
    "class ten": ("hosts", lambda d: d["hosts"].append({"host": "x.example.com", "class": 10})),
    "class true": ("hosts", lambda d: d["hosts"].append({"host": "x.example.com", "class": True})),
    "class a string": (
        "hosts",
        lambda d: d["hosts"].append({"host": "x.example.com", "class": "2"}),
    ),
    "class a float": (
        "hosts",
        lambda d: d["hosts"].append({"host": "x.example.com", "class": 2.0}),
    ),
    "a host with a trailing newline": (
        "hosts",
        lambda d: d["hosts"].append({"host": "x.example.com\n", "class": 2}),
    ),
    "upper case host": (
        "hosts",
        lambda d: d["hosts"].append({"host": "X.example.com", "class": 2}),
    ),
    "trailing dot": ("hosts", lambda d: d["hosts"].append({"host": "x.example.com.", "class": 2})),
    "one label": ("hosts", lambda d: d["hosts"].append({"host": "localhost", "class": 2})),
    "an address": ("hosts", lambda d: d["hosts"].append({"host": "192.0.2.1", "class": 2})),
    "an underscore": (
        "hosts",
        lambda d: d["hosts"].append({"host": "x_y.example.com", "class": 2}),
    ),
    "a path": ("hosts", lambda d: d["hosts"].append({"host": "x.example.com/p", "class": 2})),
    "unknown flag": add_host(flags=["trusted"]),
    "repeated flag": add_host(flags=["sub", "sub"]),
    "unknown row field": add_host(note="n"),
    "hosts extra field": ("hosts", lambda d: d.update(extra=1)),
    "hosts schema": ("hosts", lambda d: d.update(schema=2)),
    "hosts kind": ("hosts", lambda d: d.update(kind="apps")),
    "no hosts": ("hosts", lambda d: d.update(hosts=[])),
    "tool host not in the table": (
        "apps",
        lambda d: d["apps"][0]["tools"][0]["hosts"].append({"host": "nowhere.example.com"}),
    ),
    "needed the string false": (
        "apps",
        lambda d: d["apps"][0]["tools"][0]["hosts"].append(
            {"host": "github.com", "needed": "false"}
        ),
    ),
    "needed the number one": (
        "apps",
        lambda d: d["apps"][0]["tools"][0]["hosts"].append({"host": "github.com", "needed": 1}),
    ),
    "needed null": (
        "apps",
        lambda d: d["apps"][0]["tools"][0]["hosts"].append({"host": "github.com", "needed": None}),
    ),
    "tool host twice": (
        "apps",
        lambda d: d["apps"][0]["tools"][0]["hosts"].append({"host": "pypi.org"}),
    ),
    "app twice": ("apps", lambda d: d["apps"].append({"app": "wiki", "tools": []})),
    "tool twice": ("apps", lambda d: d["apps"][0]["tools"].append({"tool": "pip", "hosts": []})),
    "nameless app": ("apps", lambda d: d["apps"].append({"app": "", "tools": []})),
    "long offline switch": (
        "apps",
        lambda d: d["apps"][0]["tools"][0].update(offline_switch="x" * 201),
    ),
    "apps extra field": ("apps", lambda d: d["apps"][0].update(extra=1)),
    "apps schema": ("apps", lambda d: d.update(schema=2)),
    "apps kind": ("apps", lambda d: d.update(kind="hosts")),
}


@pytest.mark.parametrize("name", sorted(BAD_SOURCES))
def test_a_source_the_reader_would_refuse_never_reaches_the_bucket(name: str) -> None:
    target, change = BAD_SOURCES[name]
    h, a = docs()
    change(h if target == "hosts" else a)
    with pytest.raises(ph.PublishError):
        ph.build_feed(h, a)


def test_the_committed_source_publishes_and_is_kept_sorted() -> None:
    directory = ph.source_dir()
    built = ph.load_feed(directory)
    hosts = json.loads((directory / ph.HOSTS_FILE).read_text())["hosts"]
    assert [h["host"] for h in hosts] == sorted(h["host"] for h in hosts)
    assert shard(built, "hosts")["hosts"][0]["host"] == hosts[0]["host"]
    assert {h["class"] for h in hosts} == set(ph.CLASSES)


def test_a_source_directory_missing_a_file_refuses(tmp_path: pathlib.Path) -> None:
    (tmp_path / ph.HOSTS_FILE).write_text(json.dumps(HOSTS))
    with pytest.raises(ph.PublishError, match=r"apps\.json"):
        ph.load_feed(tmp_path)


def test_a_source_that_is_not_json_refuses(tmp_path: pathlib.Path) -> None:
    (tmp_path / ph.HOSTS_FILE).write_text("{")
    (tmp_path / ph.APPS_FILE).write_text(json.dumps(APPS))
    with pytest.raises(ph.PublishError, match="not a catalogue"):
        ph.load_feed(tmp_path)


def test_the_manifest_lists_both_shards_and_names_the_signing_key() -> None:
    built = feed()
    manifest = json.loads(ph.pv.build_manifest(built, version=42, created_at=NOW, key_id=KEY_ID))
    assert list(manifest) == ["schema", "version", "created_at", "key_id", "sources", "shards"]
    assert (manifest["version"], manifest["key_id"], manifest["created_at"]) == (
        42,
        KEY_ID,
        "2026-12-19T09:30:00Z",
    )
    assert [s["name"] for s in manifest["shards"]] == ["apps", "hosts"]
    assert manifest["shards"][1]["sha256"] == built.shards[1].sha256
    assert manifest["sources"] == {"catalogue": {"hosts": 5, "apps": 2}}


class FakeRunner:
    """Records each command, keeps the body of every file an `aws s3 cp` would upload, and writes the `.sig` files the real sign step would; `rewrite` makes it alter the signed manifest the way a key-id stamp would."""

    def __init__(self, fail_on: str = "", rewrite: bool = False) -> None:
        self.calls: list[list[str]] = []
        self.envs: list[dict[str, str]] = []
        self.bodies: dict[str, bytes] = {}
        self.fail_on = fail_on
        self.rewrite = rewrite

    def __call__(self, argv: list[str], env: Mapping[str, str], _cwd: pathlib.Path | None) -> int:
        self.calls.append(list(argv))
        self.envs.append(dict(env))
        if self.fail_on and self.fail_on in argv:
            return 3
        if argv[1:3] == ["s3", "cp"]:
            self.bodies[destination(argv).split("/", 3)[3]] = pathlib.Path(argv[3]).read_bytes()
        if "sign" in argv:
            for name in argv[argv.index("sign") + 1 :]:
                path = pathlib.Path(name)
                path.with_name(path.name + ".sig").write_bytes(b"sig\n")
                if self.rewrite and path.parent.name == "manifests":
                    path.write_bytes(path.read_bytes() + b" ")
        return 0


BUCKET: dict[str, bytes] = {}


def parse(*extra: str):
    return ph.parse_args(list(extra))


def publish(
    args, runner: FakeRunner, source: Mapping[str, str] = SECRETS, key_id: str = KEY_ID
) -> int:
    return ph.run(
        args,
        source,
        runner=runner,
        read_bucket=BUCKET.get,
        key_id_of=lambda _env: key_id,
        now=lambda: NOW,
    )


@pytest.fixture
def source(tmp_path: pathlib.Path) -> pathlib.Path:
    BUCKET.clear()
    directory = tmp_path / "source"
    directory.mkdir()
    (directory / ph.HOSTS_FILE).write_text(json.dumps(HOSTS))
    (directory / ph.APPS_FILE).write_text(json.dumps(APPS))
    return directory


def args_for(source: pathlib.Path, *extra: str):
    return parse(
        "--channel", "stable", "--source-dir", str(source), "--expect-key-id", KEY_ID, *extra
    )


def uploads(calls: list[list[str]]) -> list[list[str]]:
    return [c for c in calls if c[1:3] == ["s3", "cp"]]


def destination(call: list[str]) -> str:
    return call[4]


def uploaded_keys(runner: FakeRunner) -> list[str]:
    return [destination(c).split("/", 3)[3] for c in uploads(runner.calls)]


def test_a_publish_signs_the_manifest_and_the_pointer_then_uploads_in_a_safe_order(
    source: pathlib.Path,
) -> None:
    runner = FakeRunner()
    assert publish(args_for(source, "--version", "42"), runner) == 0
    sign = [c for c in runner.calls if "sign" in c]
    assert len(sign) == 1
    flags = sign[0]
    assert flags[:2] == ["go", "run"]
    assert flags[flags.index("-alg") : flags.index("-alg") + 4] == [
        "-alg",
        "ml-dsa-65",
        "-key-env",
        "HOSTCATALOG_MLDSA65_PRIVATE_KEY",
    ]
    assert [pathlib.Path(p).parent.name for p in flags[flags.index("sign") + 1 :]] == [
        "manifests",
        "channels",
    ]
    keys = uploaded_keys(runner)
    objects = [k for k in keys if k.startswith("hostcatalog/objects/")]
    assert len(objects) == 2
    assert keys[:2] == objects
    assert keys[2:] == [
        "hostcatalog/manifests/42.json.sig",
        "hostcatalog/manifests/42.json",
        "hostcatalog/channels/stable.json.sig",
        "hostcatalog/channels/stable.json",
    ]


def test_each_uploaded_object_is_named_by_its_digest_and_cached_by_kind(
    source: pathlib.Path,
) -> None:
    runner = FakeRunner()
    publish(args_for(source, "--version", "7"), runner)
    caches = {
        destination(c).split("/", 3)[3]: c[c.index("--cache-control") + 1]
        for c in uploads(runner.calls)
    }
    for key, cache in caches.items():
        immutable = key.startswith(("hostcatalog/objects/", "hostcatalog/manifests/"))
        assert cache == (ph.IMMUTABLE if immutable else ph.POINTER_CACHE), key
    digests = {key.rsplit("/", 1)[1] for key in caches if key.startswith("hostcatalog/objects/")}
    assert digests == {s.sha256 for s in feed().shards}
    for key, body in runner.bodies.items():
        if key.startswith("hostcatalog/objects/"):
            assert hashlib.sha256(body).hexdigest() == key.rsplit("/", 1)[1]


def test_signatures_and_objects_upload_as_opaque_bytes_and_json_as_json(
    source: pathlib.Path,
) -> None:
    runner = FakeRunner()
    publish(args_for(source, "--version", "7"), runner)
    types = {
        destination(c).rsplit("/", 1)[1]: c[c.index("--content-type") + 1]
        for c in uploads(runner.calls)
    }
    assert types["7.json"] == "application/json"
    assert types["stable.json"] == "application/json"
    assert types["7.json.sig"] == "application/octet-stream"
    assert types["stable.json.sig"] == "application/octet-stream"


def test_the_pointer_names_the_uploaded_manifest_and_the_next_sequence(
    source: pathlib.Path,
) -> None:
    runner = FakeRunner()
    BUCKET["hostcatalog/channels/stable.json"] = json.dumps({"seq": 7}).encode()
    publish(args_for(source, "--version", "7"), runner)
    pointer = json.loads(runner.bodies["hostcatalog/channels/stable.json"])
    manifest = runner.bodies["hostcatalog/manifests/7.json"]
    assert pointer["seq"] == 8
    assert pointer["manifest_sha256"] == hashlib.sha256(manifest).hexdigest()
    assert pointer["published_at"] == "2026-12-19T09:30:00Z"
    assert pointer["key_id"] == json.loads(manifest)["key_id"] == KEY_ID


@pytest.mark.parametrize(("extra", "want"), [([], 1), (["--seq", "9"], 9)])
def test_the_first_publish_to_a_channel_starts_at_sequence_one_and_seq_overrides(
    source: pathlib.Path, extra: list[str], want: int
) -> None:
    runner = FakeRunner()
    publish(args_for(source, "--version", "7", *extra), runner)
    assert json.loads(runner.bodies["hostcatalog/channels/stable.json"])["seq"] == want


def test_a_signing_key_that_is_not_the_expected_one_refuses_before_anything_uploads(
    source: pathlib.Path,
) -> None:
    runner = FakeRunner()
    with pytest.raises(ph.PublishError, match="fedcba9876543210"):
        publish(args_for(source), runner, key_id="fedcba9876543210")
    assert runner.calls == []


def test_a_real_run_names_the_expected_key_id_and_a_dry_run_need_not() -> None:
    with pytest.raises(SystemExit):
        parse("--channel", "stable")
    assert parse("--channel", "stable", "--dry-run").expect_key_id == ""


def test_a_signing_step_that_rewrites_the_manifest_refuses_before_anything_uploads(
    source: pathlib.Path,
) -> None:
    runner = FakeRunner(rewrite=True)
    with pytest.raises(ph.PublishError, match="manifest"):
        publish(args_for(source, "--version", "42"), runner)
    assert uploads(runner.calls) == []


def test_a_failed_signing_step_uploads_nothing(source: pathlib.Path) -> None:
    runner = FakeRunner(fail_on="sign")
    with pytest.raises(ph.PublishError, match="sign"):
        publish(args_for(source), runner)
    assert uploads(runner.calls) == []


def test_a_failed_upload_stops_the_run_before_the_pointer(source: pathlib.Path) -> None:
    runner = FakeRunner(fail_on="s3")
    with pytest.raises(ph.PublishError, match="upload"):
        publish(args_for(source), runner)
    assert not any(k.startswith("hostcatalog/channels/") for k in uploaded_keys(runner))


def test_a_refused_source_uploads_and_signs_nothing(source: pathlib.Path) -> None:
    bad: dict[str, Any] = copy.deepcopy(HOSTS)
    bad["hosts"][0]["class"] = 10
    (source / ph.HOSTS_FILE).write_text(json.dumps(bad))
    runner = FakeRunner()
    with pytest.raises(ph.PublishError, match="class"):
        publish(args_for(source), runner)
    assert runner.calls == []


def test_missing_secrets_are_named_and_nothing_runs(source: pathlib.Path) -> None:
    runner = FakeRunner()
    for name in ("HOSTCATALOG_MLDSA65_PRIVATE_KEY", "R2_PUBLIC_DATA_SECRET_ACCESS_KEY"):
        with pytest.raises(ph.PublishError, match=name):
            publish(
                args_for(source), runner, source={k: v for k, v in SECRETS.items() if k != name}
            )
    assert runner.calls == []


def test_the_vulndb_and_model_keys_are_not_the_catalogue_key(source: pathlib.Path) -> None:
    runner = FakeRunner()
    for name in ("VULNDB_MLDSA65_PRIVATE_KEY", "MODEL_MLDSA65_SEED_BENCH"):
        other = {k: v for k, v in SECRETS.items() if k != "HOSTCATALOG_MLDSA65_PRIVATE_KEY"}
        other[name] = "seed"
        with pytest.raises(ph.PublishError, match="HOSTCATALOG_MLDSA65_PRIVATE_KEY"):
            publish(args_for(source), runner, source=other)
    assert runner.calls == []


def test_the_bucket_credentials_reach_the_children_under_the_names_aws_reads(
    source: pathlib.Path,
) -> None:
    runner = FakeRunner()
    publish(args_for(source), runner)
    assert all(
        env["AWS_ACCESS_KEY_ID"] == "id" and env["AWS_SECRET_ACCESS_KEY"] == "secret"
        for env in runner.envs
    )
    assert all(env["HOSTCATALOG_MLDSA65_PRIVATE_KEY"] == "seed" for env in runner.envs)


def test_without_a_source_directory_the_committed_source_is_published() -> None:
    BUCKET.clear()
    runner = FakeRunner()
    args = parse("--channel", "stable", "--version", "1", "--expect-key-id", KEY_ID)
    publish(args, runner)
    objects = [k for k in uploaded_keys(runner) if k.startswith("hostcatalog/objects/")]
    assert len(objects) == 2


def test_a_dry_run_prints_the_steps_and_runs_nothing(
    source: pathlib.Path, capsys: pytest.CaptureFixture[str]
) -> None:
    runner = FakeRunner()
    assert (
        publish(parse("--channel", "stable", "--dry-run", "--source-dir", str(source)), runner) == 0
    )
    assert runner.calls == []
    err = capsys.readouterr().err
    for label in (
        "shard hosts ",
        "shard apps ",
        "DRY-RUN sign",
        "DRY-RUN upload objects",
        "DRY-RUN upload pointer",
    ):
        assert label in err


def test_the_version_defaults_to_the_run_time(source: pathlib.Path) -> None:
    runner = FakeRunner()
    publish(args_for(source), runner)
    assert "hostcatalog/manifests/%d.json" % int(NOW.timestamp()) in uploaded_keys(runner)


def test_the_default_runner_sends_an_aws_step_through_the_resolver_and_nothing_else(
    monkeypatch: pytest.MonkeyPatch,
) -> None:

    seen: list[tuple[str, list[str]]] = []

    class Done:
        returncode = 0

    def fake_awscli_run(argv: list[str], **_: object) -> Done:
        seen.append(("awscli", list(argv)))
        return Done()

    def fake_subprocess_run(argv: list[str], **_: object) -> Done:
        seen.append(("subprocess", list(argv)))
        return Done()

    monkeypatch.setattr(ph.awscli, "run", fake_awscli_run)
    monkeypatch.setattr(subprocess, "run", fake_subprocess_run)
    upload = ph.upload_argv(
        pathlib.Path("/tmp/x.json"), "manifests/1.json", "no-cache", "https://r2"
    )
    assert ph.run_step(upload, {}, None) == 0
    assert ph.run_step(["modelsign", "sign"], {}, None) == 0
    assert seen == [("awscli", upload), ("subprocess", ["modelsign", "sign"])]
    defaults = ph.run.__kwdefaults__
    assert defaults is not None
    assert defaults["runner"] is ph.run_step
