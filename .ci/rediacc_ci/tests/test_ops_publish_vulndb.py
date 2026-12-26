"""`rediacc_ci.ops.publish_vulndb`: the reduced OSV rows, the per-release shards, their determinism, the signing steps and the upload order of a vulndb publish. No network, no bucket, no signing key: the runner, the downloader and the key-id reader are fakes."""

from __future__ import annotations

import datetime
import hashlib
import json
import pathlib
import random
import subprocess
import zipfile
from typing import TYPE_CHECKING, Self

import pytest

from rediacc_ci.ops import publish_vulndb as pv

if TYPE_CHECKING:
    from collections.abc import Mapping

SECRETS = {
    "VULNDB_MLDSA65_PRIVATE_KEY": "seed",
    "R2_PUBLIC_DATA_ACCESS_KEY_ID": "id",
    "R2_PUBLIC_DATA_SECRET_ACCESS_KEY": "secret",
}
KEY_ID = pv.EXPECTED_KEY_ID
NOW = datetime.datetime(2026, 12, 19, 5, 40, 0, tzinfo=datetime.UTC)


def affected(
    ecosystem: str, name: str, *events: dict[str, str], range_type: str = "ECOSYSTEM"
) -> dict:
    return {
        "package": {"name": name, "ecosystem": ecosystem, "purl": "pkg:x/%s" % name},
        "ranges": [{"type": range_type, "events": list(events)}],
        "versions": ["1", "2"],
    }


def record(rid: str, *entries: dict, **extra) -> dict:
    return {
        "schema_version": "1.9.0",
        "id": rid,
        "modified": "2026-12-01T00:00:00Z",
        "details": "x" * 40,
        "affected": list(entries),
        **extra,
    }


def osv_input() -> dict[str, list[dict]]:
    """A small corpus over the three distros: two Debian releases, a Pro ecosystem and an edge release that stay out."""
    return {
        "Debian": [
            record(
                "DEBIAN-CVE-2024-0001",
                affected(
                    "Debian:12", "openssl", {"introduced": "0"}, {"fixed": "3.0.11-1~deb12u2"}
                ),
                affected(
                    "Debian:11", "openssl", {"introduced": "0"}, {"fixed": "1.1.1w-0+deb11u1"}
                ),
                affected("Debian:12", "curl", {"introduced": "0"}),
                upstream=["CVE-2024-0001"],
            ),
            record(
                "DSA-5000-1",
                affected(
                    "Debian:12",
                    "zlib",
                    {"introduced": "0"},
                    {"fixed": "1:1.2.13-1"},
                    {"introduced": "2"},
                ),
                aliases=["CVE-2024-0002", "GHSA-xxxx-yyyy-zzzz"],
                related=["CVE-2024-0003"],
            ),
            record(
                "CVE-2024-9999",
                {
                    "ranges": [
                        {
                            "type": "GIT",
                            "repo": "https://example.invalid/r",
                            "events": [{"introduced": "0"}, {"fixed": "abc"}],
                        }
                    ]
                },
            ),
        ],
        "Ubuntu": [
            record(
                "UBUNTU-CVE-2024-0001",
                affected(
                    "Ubuntu:22.04:LTS",
                    "openssl",
                    {"introduced": "0"},
                    {"fixed": "3.0.2-0ubuntu1.18"},
                ),
                affected(
                    "Ubuntu:Pro:22.04:LTS",
                    "openssl",
                    {"introduced": "0"},
                    {"fixed": "3.0.2-0ubuntu1.18+esm1"},
                ),
                affected(
                    "Ubuntu:24.04:LTS",
                    "openssl",
                    {"introduced": "0"},
                    {"fixed": "3.0.13-0ubuntu3.4"},
                ),
                upstream=["CVE-2024-0001"],
            ),
        ],
        "Alpine": [
            record(
                "ALPINE-CVE-2024-0001",
                affected("Alpine:v3.19", "openssl", {"introduced": "0"}, {"fixed": "3.1.5-r0"}),
                affected("Alpine:edge", "openssl", {"introduced": "0"}, {"fixed": "3.3.0-r0"}),
                upstream=["CVE-2024-0001"],
            ),
        ],
        "AlmaLinux": [
            record(
                "ALSA-2024:0001",
                affected(
                    "AlmaLinux:9", "openssl-libs", {"introduced": "0"}, {"fixed": "1:3.0.7-27.el9"}
                ),
                upstream=["CVE-2024-0001"],
            ),
            record(
                "ALBA-2024:0002",
                affected("AlmaLinux:9", "tzdata", {"introduced": "0"}, {"fixed": "2024a-1.el9"}),
            ),
            record(
                "ALBA-2024:0003",
                affected("AlmaLinux:9", "glibc", {"introduced": "0"}, {"fixed": "2.34-100.el9"}),
                related=["CVE-2024-0003"],
            ),
        ],
        "Rocky Linux": [
            record(
                "RLSA-2024:0001",
                affected(
                    "Rocky Linux:9",
                    "openssl-libs",
                    {"introduced": "0"},
                    {"fixed": "1:3.0.7-27.el9"},
                ),
                upstream=["CVE-2024-0001"],
            ),
        ],
        "Red Hat": [
            record(
                "RHSA-2024:0001",
                *[
                    affected(eco, "openssl-libs", {"introduced": "0"}, {"fixed": "1:3.0.7-27.el9"})
                    for eco in (
                        "Red Hat:enterprise_linux:9::baseos",
                        "Red Hat:enterprise_linux:9::appstream",
                        "Red Hat:rhel_eus:9.2::baseos",
                        "Red Hat:enterprise_linux_ai:1.5::el9",
                        "Red Hat:openshift:4.15::el9",
                    )
                ],
                affected(
                    "Red Hat:enterprise_linux:10.1",
                    "openssl-libs",
                    {"introduced": "0"},
                    {"fixed": "1:3.2.2-16.el10"},
                ),
                upstream=["CVE-2024-0001"],
            ),
        ],
    }


KEV = {
    "catalogVersion": "2026.12.18",
    "dateReleased": "2026-12-18T19:46:51Z",
    "vulnerabilities": [
        {
            "cveID": "CVE-2024-0002",
            "vendorProject": "Zed",
            "product": "Zlib",
            "dateAdded": "2024-03-01",
            "dueDate": "2024-03-22",
            "knownRansomwareCampaignUse": "Known",
            "shortDescription": "long prose that stays out",
        },
        {
            "cveID": "CVE-2024-0001",
            "vendorProject": "OpenSSL",
            "product": "OpenSSL",
            "dateAdded": "2024-02-01",
            "dueDate": "2024-02-22",
            "knownRansomwareCampaignUse": "Unknown",
            "shortDescription": "more prose",
        },
    ],
}

EOL = {
    "generated_at": "2026-12-19T00:07:21+00:00",
    "result": [
        {
            "name": "postgresql",
            "identifiers": [
                {"type": "purl", "id": "pkg:generic/postgresql"},
                {"type": "purl", "id": "pkg:docker/library/postgres"},
            ],
            "releases": [
                {"name": "17", "eolFrom": "2029-11-08", "isEol": False, "latest": {"name": "17.2"}},
                {"name": "9.6", "eolFrom": "2021-11-11", "isEol": True, "latest": None},
            ],
        },
        {
            "name": "debian",
            "identifiers": [{"type": "cpe", "id": "cpe:/o:debian:debian_linux"}],
            "releases": [
                {"name": "12", "eolFrom": "2028-06-30", "isEol": False, "latest": {"name": "12.8"}},
                {"name": "8", "eolFrom": None, "isEol": True, "latest": None},
            ],
        },
        {
            "name": "adonisjs",
            "identifiers": [{"type": "purl", "id": "pkg:npm/%40adonisjs/core"}],
            "releases": [{"name": "7", "eolFrom": None, "isEol": False, "latest": None}],
        },
    ],
}


def feed(
    osv: Mapping[str, list[dict]] | None = None, kev: dict | None = None, eol: dict | None = None
) -> pv.Feed:
    return pv.build_feed(
        osv if osv is not None else osv_input(),
        kev if kev is not None else KEV,
        eol if eol is not None else EOL,
    )


def shard(built: pv.Feed, name: str) -> dict:
    (found,) = [s for s in built.shards if s.name == name]
    done = subprocess.run(
        ["zstd", "-d", "-q", "-c"], input=found.data, capture_output=True, check=True
    )
    return json.loads(done.stdout)


def hashes(built: pv.Feed) -> dict[str, str]:
    return {s.name: s.sha256 for s in built.shards}


def test_two_runs_over_one_input_give_one_set_of_shard_hashes() -> None:
    first = feed()
    shuffled = osv_input()
    for records in shuffled.values():
        random.Random(7).shuffle(records)
        for rec in records:
            random.Random(8).shuffle(rec["affected"])
    kev = dict(KEV, vulnerabilities=list(reversed(KEV["vulnerabilities"])))
    second = feed(shuffled, kev)
    assert hashes(first) == hashes(second)
    assert [s.data for s in first.shards] == [s.data for s in second.shards]


def test_a_machine_without_zstd_refuses_with_the_missing_program_named(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path
) -> None:
    monkeypatch.setenv("PATH", str(tmp_path))
    with pytest.raises(pv.PublishError, match="zstd is not on PATH"):
        pv.encode_shard({"kind": "kev"})


def test_a_failing_zstd_refuses_instead_of_storing_an_empty_shard(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path
) -> None:
    fake = tmp_path / "zstd"
    fake.write_text("#!/bin/sh\necho 'no space' >&2\nexit 3\n", encoding="utf-8")
    fake.chmod(0o755)
    monkeypatch.setenv("PATH", str(tmp_path))
    with pytest.raises(pv.PublishError, match="zstd exited 3: no space"):
        pv.encode_shard({"kind": "kev"})


def test_one_shard_per_os_release_and_the_two_catalogues() -> None:
    names = sorted(s.name for s in feed().shards)
    assert names == [
        "almalinux-9",
        "alpine-3.19",
        "debian-11",
        "debian-12",
        "eol",
        "kev",
        "rhel-10",
        "rhel-9",
        "rocky-9",
        "ubuntu-22.04",
        "ubuntu-24.04",
    ]


def test_red_hat_repositories_and_minor_releases_fold_into_one_major_release() -> None:
    built = feed()
    row = ["openssl-libs", "RHSA-2024:0001", "0", "1:3.0.7-27.el9", ["CVE-2024-0001"]]
    nine = shard(built, "rhel-9")
    assert (nine["distro"], nine["release"], nine["rows"]) == ("rhel", "9", [row])
    assert [r[3] for r in shard(built, "rhel-10")["rows"]] == ["1:3.2.2-16.el10"]


def test_a_bug_fix_advisory_counts_only_when_it_names_a_cve() -> None:
    ids = [row[1] for row in shard(feed(), "almalinux-9")["rows"]]
    assert sorted(ids) == ["ALBA-2024:0003", "ALSA-2024:0001"]


def test_pro_and_edge_ecosystems_and_package_less_entries_stay_out() -> None:
    built = feed()
    ids = {row[1] for s in built.shards if s.kind == "os" for row in shard(built, s.name)["rows"]}
    assert "CVE-2024-9999" not in ids
    assert not any("pro" in s.name or "edge" in s.name for s in built.shards)
    assert shard(built, "ubuntu-22.04")["rows"] == [
        ["openssl", "UBUNTU-CVE-2024-0001", "0", "3.0.2-0ubuntu1.18", ["CVE-2024-0001"]]
    ]


def test_rows_are_reduced_to_package_id_range_and_cves() -> None:
    doc = shard(feed(), "debian-12")
    assert doc["schema"] == pv.SCHEMA
    assert (doc["kind"], doc["distro"], doc["release"]) == ("os", "debian", "12")
    assert doc["columns"] == ["package", "id", "introduced", "fixed", "cve"]
    assert doc["rows"] == [
        ["curl", "DEBIAN-CVE-2024-0001", "0", None, ["CVE-2024-0001"]],
        ["openssl", "DEBIAN-CVE-2024-0001", "0", "3.0.11-1~deb12u2", ["CVE-2024-0001"]],
        ["zlib", "DSA-5000-1", "0", "1:1.2.13-1", ["CVE-2024-0002", "CVE-2024-0003"]],
        ["zlib", "DSA-5000-1", "2", None, ["CVE-2024-0002", "CVE-2024-0003"]],
    ]


def test_a_withdrawn_record_flags_nothing() -> None:
    osv = osv_input()
    osv["Alpine"].append(
        record(
            "ALPINE-CVE-2024-0002",
            affected("Alpine:v3.19", "busybox", {"introduced": "0"}),
            withdrawn="2026-01-01T00:00:00Z",
        )
    )
    assert all(row[0] != "busybox" for row in shard(feed(osv), "alpine-3.19")["rows"])


def test_an_event_the_rows_cannot_hold_refuses_the_publish() -> None:
    osv = osv_input()
    osv["Alpine"].append(
        record(
            "ALPINE-CVE-2024-0003",
            affected("Alpine:v3.19", "busybox", {"introduced": "0"}, {"last_affected": "1.36"}),
        )
    )
    with pytest.raises(pv.PublishError, match="last_affected"):
        feed(osv)


@pytest.mark.parametrize(
    ("missing", "named"),
    [
        ("Debian", "debian"),
        ("Ubuntu", "ubuntu"),
        ("Alpine", "alpine"),
        ("AlmaLinux", "almalinux"),
        ("Rocky Linux", "rocky"),
        ("Red Hat", "rhel"),
    ],
)
def test_a_distro_with_no_rows_refuses_the_publish(missing: str, named: str) -> None:
    osv = osv_input()
    osv[missing] = []
    with pytest.raises(pv.PublishError, match="no %s rows" % named):
        feed(osv)


def test_kev_rows_hold_the_exploitation_facts_only() -> None:
    doc = shard(feed(), "kev")
    assert doc["columns"] == ["cve", "vendor", "product", "date_added", "due_date", "ransomware"]
    assert doc["rows"] == [
        ["CVE-2024-0001", "OpenSSL", "OpenSSL", "2024-02-01", "2024-02-22", False],
        ["CVE-2024-0002", "Zed", "Zlib", "2024-03-01", "2024-03-22", True],
    ]


def test_an_empty_kev_catalogue_refuses_the_publish() -> None:
    with pytest.raises(pv.PublishError, match="kev"):
        feed(kev=dict(KEV, vulnerabilities=[]))


def test_the_end_of_life_catalogue_keeps_docker_products_and_the_os_bases() -> None:
    doc = shard(feed(), "eol")
    names = [p["name"] for p in doc["products"]]
    assert names == ["debian", "postgresql"]
    pg = doc["products"][1]
    assert pg["docker"] == ["library/postgres"]
    assert doc["release_columns"] == ["name", "eol_from", "is_eol", "latest"]
    assert pg["releases"] == [
        ["17", "2029-11-08", False, "17.2"],
        ["9.6", "2021-11-11", True, None],
    ]
    assert doc["products"][0]["docker"] == []


def test_an_empty_end_of_life_catalogue_refuses_the_publish() -> None:
    with pytest.raises(pv.PublishError, match="eol"):
        feed(eol={"result": []})


def test_the_manifest_lists_every_shard_and_names_the_signing_key() -> None:
    built = feed()
    manifest = json.loads(pv.build_manifest(built, version=42, created_at=NOW, key_id=KEY_ID))
    assert manifest["schema"] == pv.SCHEMA
    assert (manifest["version"], manifest["key_id"], manifest["created_at"]) == (
        42,
        KEY_ID,
        "2026-12-19T05:40:00Z",
    )
    assert [s["name"] for s in manifest["shards"]] == sorted(s.name for s in built.shards)
    first = manifest["shards"][0]
    assert first["sha256"] == hashes(built)[first["name"]]
    assert set(first) == {"name", "kind", "sha256", "size", "rows"}
    assert manifest["sources"]["kev"] == {
        "catalog_version": "2026.12.18",
        "date_released": "2026-12-18T19:46:51Z",
        "count": 2,
    }
    assert manifest["sources"]["osv"]["debian"] == {
        "records": 3,
        "newest_modified": "2026-12-01T00:00:00Z",
    }
    assert manifest["sources"]["eol"] == {
        "generated_at": "2026-12-19T00:07:21+00:00",
        "products": 2,
    }


def test_the_pointer_carries_the_models_pointer_fields_and_the_manifest_digest() -> None:
    manifest = pv.build_manifest(feed(), version=42, created_at=NOW, key_id=KEY_ID)
    pointer = json.loads(
        pv.build_pointer(
            "stable", seq=5, version=42, manifest=manifest, published_at=NOW, key_id=KEY_ID
        )
    )
    assert list(pointer) == [
        "channel",
        "seq",
        "version",
        "manifest_sha256",
        "rollout_percent",
        "rollback",
        "published_at",
        "key_id",
    ]
    assert pointer == {
        "channel": "stable",
        "seq": 5,
        "version": 42,
        "manifest_sha256": hashlib.sha256(manifest).hexdigest(),
        "rollout_percent": 100,
        "rollback": False,
        "published_at": "2026-12-19T05:40:00Z",
        "key_id": KEY_ID,
    }


def write_inputs(directory: pathlib.Path, osv: Mapping[str, list[dict]] | None = None) -> None:
    for distro, records in (osv if osv is not None else osv_input()).items():
        with zipfile.ZipFile(directory / ("%s.zip" % distro), "w", zipfile.ZIP_DEFLATED) as z:
            for i, rec in enumerate(records):
                z.writestr("%s-%d.json" % (rec["id"], i), json.dumps(rec))
    (directory / "kev.json").write_text(json.dumps(KEV))
    (directory / "eol.json").write_text(json.dumps(EOL))


def test_the_input_directory_reads_the_zips_and_the_two_catalogues(tmp_path: pathlib.Path) -> None:
    write_inputs(tmp_path)
    assert hashes(pv.load_feed(tmp_path)) == hashes(feed())


def test_an_input_directory_missing_a_file_refuses(tmp_path: pathlib.Path) -> None:
    write_inputs(tmp_path)
    (tmp_path / "Ubuntu.zip").unlink()
    with pytest.raises(pv.PublishError, match=r"Ubuntu\.zip"):
        pv.load_feed(tmp_path)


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


class FakeDownload:
    """Writes the inputs beside the first target, as if every URL had been fetched."""

    def __init__(self) -> None:
        self.urls: list[str] = []

    def __call__(self, url: str, target: pathlib.Path) -> None:
        self.urls.append(url)
        if not (target.parent / "kev.json").exists():
            write_inputs(target.parent)


BUCKET: dict[str, bytes] = {}


def parse(*extra: str):
    return pv.parse_args(list(extra))


def publish(
    args,
    runner: FakeRunner,
    source: Mapping[str, str] = SECRETS,
    download: FakeDownload | None = None,
    key_id: str = KEY_ID,
) -> int:
    return pv.run(
        args,
        source,
        runner=runner,
        download=download or FakeDownload(),
        read_bucket=BUCKET.get,
        key_id_of=lambda _env: key_id,
        now=lambda: NOW,
    )


@pytest.fixture
def inputs(tmp_path: pathlib.Path) -> pathlib.Path:
    BUCKET.clear()
    directory = tmp_path / "inputs"
    directory.mkdir()
    write_inputs(directory)
    return directory


def uploads(calls: list[list[str]]) -> list[list[str]]:
    return [c for c in calls if c[1:3] == ["s3", "cp"]]


def destination(call: list[str]) -> str:
    return call[4]


def uploaded_keys(runner: FakeRunner) -> list[str]:
    return [destination(c).split("/", 3)[3] for c in uploads(runner.calls)]


def test_a_publish_signs_the_manifest_and_the_pointer_then_uploads_in_a_safe_order(
    inputs: pathlib.Path,
) -> None:
    runner = FakeRunner()
    assert (
        publish(parse("--channel", "stable", "--version", "42", "--input-dir", str(inputs)), runner)
        == 0
    )
    sign = [c for c in runner.calls if "sign" in c]
    assert len(sign) == 1
    flags = sign[0]
    assert flags[:2] == ["go", "run"]
    assert flags[flags.index("-alg") : flags.index("-alg") + 4] == [
        "-alg",
        "ml-dsa-65",
        "-key-env",
        "VULNDB_MLDSA65_PRIVATE_KEY",
    ]
    assert [pathlib.Path(p).parent.name for p in flags[flags.index("sign") + 1 :]] == [
        "manifests",
        "channels",
    ]
    keys = uploaded_keys(runner)
    objects = [k for k in keys if k.startswith("vulndb/objects/")]
    assert len(objects) == len(feed().shards)
    assert keys[: len(objects)] == objects
    assert keys[len(objects) :] == [
        "vulndb/manifests/42.json.sig",
        "vulndb/manifests/42.json",
        "vulndb/channels/stable.json.sig",
        "vulndb/channels/stable.json",
    ]


def test_each_uploaded_object_is_named_by_its_digest_and_cached_by_kind(
    inputs: pathlib.Path,
) -> None:
    runner = FakeRunner()
    publish(parse("--channel", "edge", "--version", "7", "--input-dir", str(inputs)), runner)
    caches = {
        destination(c).split("/", 3)[3]: c[c.index("--cache-control") + 1]
        for c in uploads(runner.calls)
    }
    for key, cache in caches.items():
        immutable = key.startswith(("vulndb/objects/", "vulndb/manifests/"))
        assert cache == (pv.IMMUTABLE if immutable else pv.POINTER_CACHE), key
    digests = {key.rsplit("/", 1)[1] for key in caches if key.startswith("vulndb/objects/")}
    assert digests == {s.sha256 for s in feed().shards}
    for key, body in runner.bodies.items():
        if key.startswith("vulndb/objects/"):
            assert hashlib.sha256(body).hexdigest() == key.rsplit("/", 1)[1]


def test_signatures_and_objects_upload_as_opaque_bytes_and_json_as_json(
    inputs: pathlib.Path,
) -> None:
    runner = FakeRunner()
    publish(parse("--channel", "edge", "--version", "7", "--input-dir", str(inputs)), runner)
    types = {
        destination(c).rsplit("/", 1)[1]: c[c.index("--content-type") + 1]
        for c in uploads(runner.calls)
    }
    assert types["7.json"] == "application/json"
    assert types["edge.json"] == "application/json"
    assert types["7.json.sig"] == "application/octet-stream"
    assert types["edge.json.sig"] == "application/octet-stream"


def test_the_pointer_names_the_uploaded_manifest_and_the_next_sequence(
    inputs: pathlib.Path,
) -> None:
    runner = FakeRunner()
    BUCKET["vulndb/channels/stable.json"] = json.dumps({"seq": 7}).encode()
    publish(parse("--channel", "stable", "--version", "7", "--input-dir", str(inputs)), runner)
    pointer = json.loads(runner.bodies["vulndb/channels/stable.json"])
    manifest = runner.bodies["vulndb/manifests/7.json"]
    assert pointer["seq"] == 8
    assert pointer["manifest_sha256"] == hashlib.sha256(manifest).hexdigest()
    assert json.loads(manifest)["key_id"] == KEY_ID


@pytest.mark.parametrize(("extra", "want"), [([], 1), (["--seq", "9"], 9)])
def test_the_first_publish_to_a_channel_starts_at_sequence_one_and_seq_overrides(
    inputs: pathlib.Path, extra: list[str], want: int
) -> None:
    runner = FakeRunner()
    publish(
        parse("--channel", "edge", "--version", "7", "--input-dir", str(inputs), *extra), runner
    )
    assert json.loads(runner.bodies["vulndb/channels/edge.json"])["seq"] == want


def test_a_signing_key_that_is_not_the_pinned_one_refuses_before_anything_uploads(
    inputs: pathlib.Path,
) -> None:
    runner = FakeRunner()
    with pytest.raises(pv.PublishError, match="0123456789abcdef"):
        publish(
            parse("--channel", "stable", "--input-dir", str(inputs)),
            runner,
            key_id="0123456789abcdef",
        )
    assert runner.calls == []


def test_the_pinned_key_id_can_be_replaced_on_the_command_line(inputs: pathlib.Path) -> None:
    runner = FakeRunner()
    args = parse(
        "--channel", "stable", "--input-dir", str(inputs), "--expect-key-id", "0123456789abcdef"
    )
    assert publish(args, runner, key_id="0123456789abcdef") == 0


def test_a_signing_step_that_rewrites_the_manifest_refuses_before_anything_uploads(
    inputs: pathlib.Path,
) -> None:
    runner = FakeRunner(rewrite=True)
    with pytest.raises(pv.PublishError, match="manifest"):
        publish(parse("--channel", "stable", "--version", "42", "--input-dir", str(inputs)), runner)
    assert uploads(runner.calls) == []


def test_a_failed_signing_step_uploads_nothing(inputs: pathlib.Path) -> None:
    runner = FakeRunner(fail_on="sign")
    with pytest.raises(pv.PublishError, match="sign"):
        publish(parse("--channel", "stable", "--input-dir", str(inputs)), runner)
    assert uploads(runner.calls) == []


def test_a_failed_upload_stops_the_run_before_the_pointer(inputs: pathlib.Path) -> None:
    runner = FakeRunner(fail_on="s3")
    with pytest.raises(pv.PublishError, match="upload"):
        publish(parse("--channel", "stable", "--input-dir", str(inputs)), runner)
    assert not any(k.startswith("vulndb/channels/") for k in uploaded_keys(runner))


def test_missing_secrets_are_named_and_nothing_runs(inputs: pathlib.Path) -> None:
    runner = FakeRunner()
    for name in ("VULNDB_MLDSA65_PRIVATE_KEY", "R2_PUBLIC_DATA_SECRET_ACCESS_KEY"):
        with pytest.raises(pv.PublishError, match=name):
            publish(
                parse("--channel", "stable", "--input-dir", str(inputs)),
                runner,
                source={k: v for k, v in SECRETS.items() if k != name},
            )
    assert runner.calls == []


def test_the_bucket_credentials_reach_the_children_under_the_names_aws_reads(
    inputs: pathlib.Path,
) -> None:
    runner = FakeRunner()
    publish(parse("--channel", "stable", "--input-dir", str(inputs)), runner)
    assert all(
        env["AWS_ACCESS_KEY_ID"] == "id" and env["AWS_SECRET_ACCESS_KEY"] == "secret"
        for env in runner.envs
    )
    assert all(env["VULNDB_MLDSA65_PRIVATE_KEY"] == "seed" for env in runner.envs)


def test_without_an_input_directory_every_source_is_downloaded() -> None:
    BUCKET.clear()
    runner = FakeRunner()
    download = FakeDownload()
    publish(parse("--channel", "stable", "--version", "1"), runner, download=download)
    assert download.urls == [
        "https://osv-vulnerabilities.storage.googleapis.com/Debian/all.zip",
        "https://osv-vulnerabilities.storage.googleapis.com/Ubuntu/all.zip",
        "https://osv-vulnerabilities.storage.googleapis.com/Alpine/all.zip",
        "https://osv-vulnerabilities.storage.googleapis.com/AlmaLinux/all.zip",
        "https://osv-vulnerabilities.storage.googleapis.com/Rocky%20Linux/all.zip",
        "https://osv-vulnerabilities.storage.googleapis.com/Red%20Hat/all.zip",
        "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json",
        "https://endoflife.date/api/v1/products/full",
    ]
    assert uploads(runner.calls)


def test_a_dry_run_prints_the_steps_and_runs_nothing(capsys: pytest.CaptureFixture[str]) -> None:
    runner = FakeRunner()
    download = FakeDownload()
    assert publish(parse("--channel", "stable", "--dry-run"), runner, download=download) == 0
    assert runner.calls == []
    assert download.urls == []
    err = capsys.readouterr().err
    for label in (
        "DRY-RUN download",
        "DRY-RUN sign",
        "DRY-RUN upload objects",
        "DRY-RUN upload pointer",
    ):
        assert label in err


def test_a_dry_run_over_an_input_directory_reports_each_shard(
    inputs: pathlib.Path, capsys: pytest.CaptureFixture[str]
) -> None:
    runner = FakeRunner()
    assert (
        publish(parse("--channel", "stable", "--dry-run", "--input-dir", str(inputs)), runner) == 0
    )
    assert runner.calls == []
    err = capsys.readouterr().err
    for name in ("debian-12", "ubuntu-22.04", "alpine-3.19", "rocky-9", "rhel-9", "kev", "eol"):
        assert "shard %s " % name in err


def test_the_version_defaults_to_the_run_time(inputs: pathlib.Path) -> None:
    runner = FakeRunner()
    publish(parse("--channel", "stable", "--input-dir", str(inputs)), runner)
    assert "vulndb/manifests/%d.json" % int(NOW.timestamp()) in uploaded_keys(runner)


def test_a_reordered_release_list_gives_the_same_eol_shard() -> None:
    reordered = json.loads(json.dumps(EOL))
    for product in reordered["result"]:
        product["releases"].reverse()
    assert any(len(p["releases"]) > 1 for p in reordered["result"])
    assert hashes(feed(eol=reordered))["eol"] == hashes(feed())["eol"]


def test_a_null_fixed_and_an_empty_fixed_get_distinct_row_keys() -> None:
    null = ("pkg", "ID-1", "0", None, ("CVE-2024-0001",))
    empty = ("pkg", "ID-1", "0", "", ("CVE-2024-0001",))
    assert pv.row_key(null) != pv.row_key(empty)
    assert sorted([empty, null], key=pv.row_key) == [null, empty]
    assert sorted([null, empty], key=pv.row_key) == [null, empty]


class FakeReply:
    def __init__(self, body: bytes, length: str | None) -> None:
        self.body = body
        self.headers = {} if length is None else {"Content-Length": length}
        self.pos = 0

    def __enter__(self) -> Self:
        return self

    def __exit__(self, *exc: object) -> None:
        return None

    def read(self, size: int = -1) -> bytes:
        chunk = self.body[self.pos :] if size < 0 else self.body[self.pos : self.pos + size]
        self.pos += len(chunk)
        return chunk


@pytest.mark.parametrize(
    ("declared", "ok"), [("5", True), (None, True), ("9", False), ("3", False)]
)
def test_download_file_refuses_any_body_that_differs_from_its_content_length(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path, declared: str | None, ok: bool
) -> None:
    monkeypatch.setattr(pv.https, "urlopen", lambda *_a, **_k: FakeReply(b"hello", declared))
    target = tmp_path / "x.zip"
    if ok:
        pv.download_file("https://example.test/x", target)
        assert target.read_bytes() == b"hello"
    else:
        with pytest.raises(pv.PublishError, match="of %s bytes" % declared):
            pv.download_file("https://example.test/x", target)
        assert not target.exists()


def test_an_aws_step_runs_through_the_resolver_and_other_steps_do_not(
    monkeypatch: pytest.MonkeyPatch, tmp_path: pathlib.Path
) -> None:
    seen: list[tuple[list[str], object, object]] = []

    def fake_run(args: list[str], **kwargs: object) -> object:
        seen.append((args, kwargs["env"], kwargs["cwd"]))
        return type("Done", (), {"returncode": 3})()

    monkeypatch.setattr(pv.awscli, "run", fake_run)
    other: list[list[str]] = []

    def run_other(argv, *_rest):
        other.append(argv)
        return 0

    monkeypatch.setattr(pv.pm, "_run", run_other)
    code = pv.run_command([pv.awscli.AWS, "s3", "cp"], {"K": "v"}, tmp_path)
    assert code == 3
    assert seen == [([pv.awscli.AWS, "s3", "cp"], {"K": "v"}, tmp_path)]
    assert pv.run_command(["modelsign", "sign"], {}, None) == 0
    assert other == [["modelsign", "sign"]]


def test_run_defaults_its_runner_to_the_resolver_routing_one(
    monkeypatch: pytest.MonkeyPatch, inputs: pathlib.Path
) -> None:
    aws_calls: list[list[str]] = []

    def fake_aws(args: list[str], **_kwargs: object) -> object:
        aws_calls.append(args)
        return type("Done", (), {"returncode": 0})()

    monkeypatch.setattr(pv.awscli, "run", fake_aws)
    monkeypatch.setattr(pv.pm, "_run", lambda *_a: 0)
    args = parse("--channel", "stable", "--version", "1", "--input-dir", str(inputs))
    code = pv.run(
        args,
        SECRETS,
        read_bucket=BUCKET.get,
        key_id_of=lambda _env: KEY_ID,
        now=lambda: NOW,
    )
    assert code == 0
    assert uploads(aws_calls)
    defaults = pv.run.__kwdefaults__
    assert defaults is not None
    assert defaults["runner"] is pv.run_command


def test_an_empty_argv_is_a_value_error_naming_the_problem() -> None:
    with pytest.raises(ValueError, match="empty argv"):
        pv.run_command([], {}, None)
