"""Reduce, shard, sign and publish the detection data feed to the public-data bucket (PLAN-fu-detection DT3, F2, F25, F32).

    PYTHONPATH=.ci python3 -m rediacc_ci.core.bao_env exec --profile public-data --profile vulndb-signing -- \\
        env PYTHONPATH=.ci python3 -m rediacc_ci.ops.publish_vulndb --channel edge [--version N] [--seq N] [--input-dir DIR]
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.publish_vulndb --dry-run --channel edge [--input-dir DIR]

INPUTS. OSV `all.zip` for Debian, Ubuntu, Alpine, AlmaLinux, Rocky Linux and Red Hat from the OSV bucket, the CISA Known Exploited Vulnerabilities catalogue, and the endoflife.date full dump (MIT). Without `--input-dir` the sources are downloaded into the run's scratch directory. With it, the directory holds the zip of each distro under its OSV name (`Debian.zip`, `Red Hat.zip`), `kev.json` and `eol.json`, which is how a run is repeated over one input and how a dry run reports the shards without a download.

SHARDS. One shard per OS release (`debian-12`, `ubuntu-22.04`, `alpine-3.19`, `almalinux-9`, `rocky-9`, `rhel-9`), plus `kev` and `eol`. An OS shard is the canonical JSON `{schema, kind, distro, release, columns, rows}` compressed with zstd, its rows `[package, id, introduced, fixed, cve]` sorted, with `fixed` null for a vulnerability without a fix and `cve` the CVE ids of the record. Only ECOSYSTEM ranges of Debian numeric releases, Ubuntu releases (the Pro and FIPS ecosystems stay out), Alpine `vX.Y` releases and the major releases of the RHEL family count, and a withdrawn record flags nothing. The RHEL family names binary packages where the others name source packages. Its data also holds plain bug-fix and enhancement advisories, which count only when they name a CVE. Every repository and minor release of Red Hat Enterprise Linux folds into its major release, and the products beside it (EUS, OpenShift) stay out. A range event other than `introduced` and `fixed` refuses the publish rather than dropping a row. A shard holds no clock reading and no input order (the rows and the end-of-life releases are sorted), so one input gives one set of shard hashes on every run.

LAYOUT. The pkg/models layout under `vulndb/`: `objects/<sha256>` for each shard as stored, `manifests/<version>.json` and `channels/<channel>.json`, each manifest and pointer with a detached `.sig`. The manifest lists the shards (name, kind, sha256, size, rows) and the source dates, and names the signing key. The pointer has the fields of the models pointer (channel, seq, version, manifest_sha256, rollout_percent, rollback, published_at, key_id), `published_at` being the signed date a reader holds against its staleness limit.

SIGNING. `private/renet/cmd/modelsign` (never shipped) signs the manifest and the pointer with the vulndb key, ML-DSA-65 read from `$VULNDB_MLDSA65_PRIVATE_KEY` (OpenBao `admin/VULNDB_MLDSA65_PRIVATE_KEY`, the base64 32-byte seed). The key id rides inside both signed payloads and must equal `--expect-key-id`, which defaults to the pinned id of the vulndb key, so a seed of another key stops the run before anything is built. `modelsign sign` rewrites only a file that decodes as a models manifest, so the digest of the signed manifest is checked against the bytes written first.

UPLOAD. Objects first, then the manifest's signature and the manifest, then the pointer's signature and the pointer, so a machine that reads the new pointer finds everything it names. Objects and manifests carry `public, max-age=31536000, immutable` and a pointer `public, max-age=60`.

SEQUENCE. `--seq` is the pointer sequence; without it the run reads the channel's current pointer from the bucket and takes the next number (a missing pointer counts as 0).

REFUSALS. A distro, the KEV catalogue or the end-of-life catalogue with no rows stops the run: a truncated download must never replace a good feed.

`--dry-run` prints every step and touches neither the network nor the bucket. The signing seed (`VULNDB_MLDSA65_PRIVATE_KEY`) and the bucket credentials (`R2_PUBLIC_DATA_ACCESS_KEY_ID`, `R2_PUBLIC_DATA_SECRET_ACCESS_KEY`) only ever sit in a child environment.
"""

from __future__ import annotations

import argparse
import collections
import datetime as dt
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.error
import urllib.parse
import zipfile
from pathlib import Path
from typing import TYPE_CHECKING, Any, NamedTuple

from rediacc_ci import log
from rediacc_ci.core import awscli, https
from rediacc_ci.ops import publish_models as pm
from rediacc_ci.well_known import PUBLIC_DATA_BUCKET

if TYPE_CHECKING:
    from collections.abc import Callable, Iterable, Iterator, Mapping, Sequence

SELF = "publish_vulndb"
CHANNELS = pm.CHANNELS
PREFIX = "vulndb"
SCHEMA = 1
IMMUTABLE = pm.IMMUTABLE
POINTER_CACHE = pm.POINTER_CACHE
# The store name of the vulndb ML-DSA-65 seed (OpenBao `admin/VULNDB_MLDSA65_PRIVATE_KEY`), which `modelsign -alg ml-dsa-65` reads through `-key-env`.
KEY_ENV_NAME = "VULNDB_MLDSA65_PRIVATE_KEY"
# The id of the vulndb signing key: the first 16 hex characters of SHA-256("ML-DSA-65" || raw public key), as `modelsign key-id` prints it.
EXPECTED_KEY_ID = "97918140e3f78232"
ZSTD_LEVEL = 19
FETCH_TIMEOUT_S = 60
CHUNK = 1 << 20

OSV_BASE = "https://osv-vulnerabilities.storage.googleapis.com"
KEV_URL = "https://www.cisa.gov/sites/default/files/feeds/known_exploited_vulnerabilities.json"
EOL_URL = "https://endoflife.date/api/v1/products/full"
# The OSV bucket directory of each distro and the distro's name in the feed, which is the ID of its os-release, in the order the shards are built and the downloads run.
OSV_DISTROS = {
    "Debian": "debian",
    "Ubuntu": "ubuntu",
    "Alpine": "alpine",
    "AlmaLinux": "almalinux",
    "Rocky Linux": "rocky",
    "Red Hat": "rhel",
}
KEV_FILE = "kev.json"
EOL_FILE = "eol.json"

# The ecosystem name of one OS release in OSV, one pattern per distro; the group is the release. Pro, FIPS and edge ecosystems match none.
ECOSYSTEM = {
    "debian": re.compile(r"^Debian:(\d+(?:\.\d+)?)$"),
    "ubuntu": re.compile(r"^Ubuntu:(\d+\.\d+)(?::LTS)?$"),
    "alpine": re.compile(r"^Alpine:v(\d+\.\d+)$"),
    "almalinux": re.compile(r"^AlmaLinux:(\d+)$"),
    "rocky": re.compile(r"^Rocky Linux:(\d+)$"),
    "rhel": re.compile(r"^Red Hat:enterprise_linux:(\d+)(?:\.\d+)?(?:::\w+)?$"),
}
# A bug-fix or enhancement advisory of the RHEL family (`ALBA-2022:2005`, `RHEA-...`).
NOT_SECURITY = re.compile(r"^(?:AL|RL|RH)[BE]A-")
CVE_ID = re.compile(r"^CVE-\d{4}-\d{4,}$")
OS_COLUMNS = ["package", "id", "introduced", "fixed", "cve"]
KEV_COLUMNS = ["cve", "vendor", "product", "date_added", "due_date", "ransomware"]
EOL_RELEASE_COLUMNS = ["name", "eol_from", "is_eol", "latest"]
# The endoflife.date products kept beside those that name a Docker image: the base OS releases an image is built on.
OS_PRODUCTS = frozenset({"almalinux", "alpine-linux", "debian", "rhel", "rocky-linux", "ubuntu"})
DOCKER_PURL = "pkg:docker/"

type Runner = pm.Runner
type Downloader = Callable[[str, Path], None]

PublishError = pm.PublishError


class Shard(NamedTuple):
    """One stored object of the feed: `data` is the zstd-compressed canonical JSON, named by its digest."""

    name: str
    kind: str
    data: bytes
    rows: int

    @property
    def sha256(self) -> str:
        return hashlib.sha256(self.data).hexdigest()


class Feed(NamedTuple):
    """Every shard, sorted by name, and the facts about the sources the manifest records."""

    shards: list[Shard]
    sources: dict[str, Any]


def os_release(distro: str, ecosystem: str) -> str | None:
    """The OS release `ecosystem` names for `distro` (`Debian:12` gives `12`), or None for an ecosystem the feed does not cover."""
    found = ECOSYSTEM[distro].match(ecosystem)
    return found.group(1) if found else None


def cve_ids(rec: Mapping[str, Any]) -> tuple[str, ...]:
    """The CVE ids a record names, in its id, `upstream`, `aliases` and `related`, sorted and without repeats."""
    names = [str(rec["id"])]
    for key in ("upstream", "aliases", "related"):
        names.extend(str(n) for n in rec.get(key) or [])
    return tuple(sorted({n for n in names if CVE_ID.match(n)}))


def range_pairs(events: Sequence[Mapping[str, Any]], rid: str) -> list[tuple[str, str | None]]:
    """The `(introduced, fixed)` pairs of one OSV range, `fixed` None for an open one."""
    pairs: list[tuple[str, str | None]] = []
    start: str | None = None
    for event in events:
        keys = set(event)
        if keys == {"introduced"}:
            if start is not None:
                pairs.append((start, None))
            start = str(event["introduced"])
        elif keys == {"fixed"}:
            pairs.append((start if start is not None else "0", str(event["fixed"])))
            start = None
        else:
            raise PublishError(
                "%s: unsupported OSV range event %s" % (rid, ", ".join(sorted(keys)))
            )
    if start is not None:
        pairs.append((start, None))
    return pairs


class OsvRows(NamedTuple):
    """The reduced rows of one distro by release, how many records were read and the newest `modified` among them."""

    releases: dict[str, list[list[Any]]]
    records: int
    newest_modified: str


def reduce_osv(distro: str, records: Iterable[Mapping[str, Any]]) -> OsvRows:
    """The sorted `[package, id, introduced, fixed, cve]` rows of each release of `distro` found in `records`."""
    rows: dict[str, set[tuple[Any, ...]]] = collections.defaultdict(set)
    count = 0
    newest = ""
    for rec in records:
        if "id" not in rec:
            raise PublishError("an OSV record of %s has no id" % distro)
        count += 1
        newest = max(newest, str(rec.get("modified") or ""))
        if rec.get("withdrawn"):
            continue
        cves = cve_ids(rec)
        if not cves and NOT_SECURITY.match(str(rec["id"])):
            continue
        for entry in rec.get("affected") or []:
            package = entry.get("package") or {}
            release = os_release(distro, str(package.get("ecosystem") or ""))
            if release is None or not package.get("name"):
                continue
            for span in entry.get("ranges") or []:
                if span.get("type") != "ECOSYSTEM":
                    continue
                for introduced, fixed in range_pairs(span.get("events") or [], str(rec["id"])):
                    rows[release].add(
                        (str(package["name"]), str(rec["id"]), introduced, fixed, cves)
                    )
    ordered = {
        release: [
            [p, i, intro, fixed, list(c)] for p, i, intro, fixed, c in sorted(found, key=row_key)
        ]
        for release, found in rows.items()
    }
    return OsvRows(ordered, count, newest)


def row_key(row: tuple[Any, ...]) -> tuple[Any, ...]:
    """The sort key of an OS row: a null `fixed` sorts before any version, an empty one included."""
    package, rid, introduced, fixed, cves = row
    return (package, rid, introduced, fixed is not None, fixed or "", cves)


def reduce_kev(doc: Mapping[str, Any]) -> tuple[list[list[Any]], dict[str, Any]]:
    """The sorted KEV rows and the catalogue facts for the manifest."""
    rows: set[tuple[Any, ...]] = set()
    for vuln in doc.get("vulnerabilities") or []:
        if "cveID" not in vuln:
            raise PublishError("a KEV entry has no cveID")
        rows.add(
            (
                str(vuln["cveID"]),
                str(vuln.get("vendorProject") or ""),
                str(vuln.get("product") or ""),
                str(vuln.get("dateAdded") or ""),
                str(vuln.get("dueDate") or ""),
                vuln.get("knownRansomwareCampaignUse") == "Known",
            )
        )
    if not rows:
        raise PublishError("the kev catalogue has no entries")
    out = [list(r) for r in sorted(rows)]
    return out, {
        "catalog_version": doc.get("catalogVersion"),
        "date_released": doc.get("dateReleased"),
        "count": len(out),
    }


def docker_images(product: Mapping[str, Any]) -> list[str]:
    """The Docker image names (`library/postgres`) of a product's `pkg:docker/` purls, without qualifiers."""
    found: set[str] = set()
    for ident in product.get("identifiers") or []:
        purl = str(ident.get("id") or "")
        if ident.get("type") == "purl" and purl.startswith(DOCKER_PURL):
            found.add(urllib.parse.unquote(purl[len(DOCKER_PURL) :].split("?", maxsplit=1)[0]))
    return sorted(found)


def reduce_eol(doc: Mapping[str, Any]) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """The end-of-life products worth shipping, sorted by name, and the catalogue facts for the manifest."""
    products: list[dict[str, Any]] = []
    for product in doc.get("result") or []:
        name = str(product["name"])
        images = docker_images(product)
        if not images and name not in OS_PRODUCTS:
            continue
        releases = []
        for rel in product.get("releases") or []:
            eol_from = rel.get("eolFrom")
            latest = rel.get("latest")
            releases.append(
                [
                    str(rel["name"]),
                    eol_from if isinstance(eol_from, str) else None,
                    bool(rel.get("isEol")),
                    str(latest["name"])
                    if isinstance(latest, dict) and latest.get("name")
                    else None,
                ]
            )
        releases.sort(key=lambda r: str(r[0]))
        products.append({"name": name, "docker": images, "releases": releases})
    if not products:
        raise PublishError("the eol catalogue holds no product")
    products.sort(key=lambda p: p["name"])
    return products, {"generated_at": doc.get("generated_at"), "products": len(products)}


def encode_shard(doc: Mapping[str, Any]) -> bytes:
    """Canonical JSON (sorted keys, no spaces) compressed with zstd: the same document gives the same bytes.

    The `zstd` program, a declared host tool, does the compression: the stdlib module `compression.zstd` exists only from Python 3.14, and the repository's Python is 3.12. `--single-thread` keeps the bytes independent of the machine's core count, and `--stream-size` puts the content size in the frame header, as a file argument would.
    """
    raw = json.dumps(doc, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()
    argv = [
        "zstd",
        "-%d" % ZSTD_LEVEL,
        "--single-thread",
        "--stream-size=%d" % len(raw),
        "-q",
        "-c",
    ]
    try:
        done = subprocess.run(argv, input=raw, capture_output=True, check=False)
    except FileNotFoundError as exc:
        raise PublishError("zstd is not on PATH; `./run.sh setup` installs it") from exc
    if done.returncode != 0:
        raise PublishError(
            "zstd exited %d: %s" % (done.returncode, done.stderr.decode(errors="replace").strip())
        )
    return done.stdout


def build_feed(
    osv: Mapping[str, Iterable[Mapping[str, Any]]], kev: Mapping[str, Any], eol: Mapping[str, Any]
) -> Feed:
    """Every shard of the feed from the OSV records of each distro (by `OSV_DISTROS` name), the KEV catalogue and the end-of-life dump."""
    shards: list[Shard] = []
    sources: dict[str, Any] = {"osv": {}}
    for directory, distro in OSV_DISTROS.items():
        reduced = reduce_osv(distro, osv.get(directory, []))
        if not reduced.releases:
            raise PublishError("no %s rows in the OSV input" % distro)
        sources["osv"][distro] = {
            "records": reduced.records,
            "newest_modified": reduced.newest_modified,
        }
        for release, rows in reduced.releases.items():
            doc = {
                "schema": SCHEMA,
                "kind": "os",
                "distro": distro,
                "release": release,
                "columns": OS_COLUMNS,
                "rows": rows,
            }
            shards.append(Shard("%s-%s" % (distro, release), "os", encode_shard(doc), len(rows)))
    kev_rows, sources["kev"] = reduce_kev(kev)
    shards.append(
        Shard(
            "kev",
            "kev",
            encode_shard(
                {"schema": SCHEMA, "kind": "kev", "columns": KEV_COLUMNS, "rows": kev_rows}
            ),
            len(kev_rows),
        )
    )
    products, sources["eol"] = reduce_eol(eol)
    eol_doc = {
        "schema": SCHEMA,
        "kind": "eol",
        "release_columns": EOL_RELEASE_COLUMNS,
        "products": products,
    }
    shards.append(Shard("eol", "eol", encode_shard(eol_doc), len(products)))
    shards.sort(key=lambda s: s.name)
    return Feed(shards, sources)


def iter_osv_zip(path: Path) -> Iterator[dict[str, Any]]:
    """The records of an OSV `all.zip`, one at a time."""
    with zipfile.ZipFile(path) as archive:
        for info in archive.infolist():
            if info.filename.endswith(".json"):
                yield json.loads(archive.read(info))


def input_files(directory: Path) -> dict[str, Path]:
    return {
        **{d: directory / ("%s.zip" % d) for d in OSV_DISTROS},
        "kev": directory / KEV_FILE,
        "eol": directory / EOL_FILE,
    }


def load_feed(directory: Path) -> Feed:
    """`build_feed` over the five files of an input directory."""
    files = input_files(directory)
    missing = [p.name for p in files.values() if not p.is_file()]
    if missing:
        raise PublishError("the input directory %s lacks %s" % (directory, ", ".join(missing)))
    osv = {d: iter_osv_zip(files[d]) for d in OSV_DISTROS}
    return build_feed(
        osv, json.loads(files["kev"].read_text()), json.loads(files["eol"].read_text())
    )


def source_urls() -> list[tuple[str, str]]:
    """Each source's URL and its file name in an input directory, in download order."""
    return [
        ("%s/%s/all.zip" % (OSV_BASE, urllib.parse.quote(d)), "%s.zip" % d) for d in OSV_DISTROS
    ] + [
        (KEV_URL, KEV_FILE),
        (EOL_URL, EOL_FILE),
    ]


def download_file(url: str, target: Path) -> None:
    """Stream `url` to `target` through a partial file, refusing a body whose size differs from its Content-Length."""
    partial = target.with_name(target.name + ".part")
    try:
        with https.urlopen(url, timeout=FETCH_TIMEOUT_S) as reply, partial.open("wb") as out:
            shutil.copyfileobj(reply, out, CHUNK)
            declared = reply.headers.get("Content-Length")
        if declared is not None and partial.stat().st_size != int(declared):
            raise PublishError(
                "GET %s returned %d of %s bytes" % (url, partial.stat().st_size, declared)
            )
    except (urllib.error.URLError, OSError) as exc:
        raise PublishError("GET %s failed: %s" % (url, exc)) from exc
    partial.replace(target)


def fetch_inputs(directory: Path, download: Downloader) -> Path:
    directory.mkdir(parents=True, exist_ok=True)
    for url, name in source_urls():
        log.info("download: %s" % url)
        download(url, directory / name)
    return directory


def utc_now() -> dt.datetime:
    return dt.datetime.now(dt.UTC)


def stamp(moment: dt.datetime) -> str:
    return moment.astimezone(dt.UTC).strftime("%Y-%m-%dT%H:%M:%SZ")


def build_manifest(feed: Feed, *, version: int, created_at: dt.datetime, key_id: str) -> bytes:
    """The manifest naming every shard by digest; the key id rides inside it, so the signature covers it."""
    doc = {
        "schema": SCHEMA,
        "version": version,
        "created_at": stamp(created_at),
        "key_id": key_id,
        "sources": feed.sources,
        "shards": [
            {
                "name": s.name,
                "kind": s.kind,
                "sha256": s.sha256,
                "size": len(s.data),
                "rows": s.rows,
            }
            for s in feed.shards
        ],
    }
    return (json.dumps(doc, indent=2, ensure_ascii=False) + "\n").encode()


def build_pointer(
    channel: str, *, seq: int, version: int, manifest: bytes, published_at: dt.datetime, key_id: str
) -> bytes:
    """A channel pointer in the models pointer's field order, at 100 percent: the feed has no staged rollout."""
    doc = {
        "channel": channel,
        "seq": seq,
        "version": version,
        "manifest_sha256": hashlib.sha256(manifest).hexdigest(),
        "rollout_percent": 100,
        "rollback": False,
        "published_at": stamp(published_at),
        "key_id": key_id,
    }
    return (json.dumps(doc, indent=2) + "\n").encode()


def pointer_key(channel: str) -> str:
    return "%s/channels/%s.json" % (PREFIX, channel)


def current_seq(channel: str, read: pm.Fetcher) -> int:
    """The channel pointer's `seq` as the bucket holds it, 0 when there is no pointer."""
    body = read(pointer_key(channel))
    if body is None:
        return 0
    try:
        return int(json.loads(body)["seq"])
    except (ValueError, KeyError, TypeError) as exc:
        raise PublishError(
            "the %s pointer in the bucket is not a pointer: %s" % (channel, exc)
        ) from exc


def upload_argv(local: Path, key: str, cache: str, endpoint: str) -> list[str]:
    """`aws s3 cp` of one file to `vulndb/<key>`: signatures and objects are opaque bytes, the manifest and pointer JSON."""
    opaque = key.endswith(".sig") or key.startswith("objects/")
    return [
        awscli.AWS,
        "s3",
        "cp",
        str(local),
        "s3://%s/%s/%s" % (PUBLIC_DATA_BUCKET, PREFIX, key),
        "--endpoint-url",
        endpoint,
        "--cache-control",
        cache,
        "--content-type",
        "application/octet-stream" if opaque else "application/json",
        "--no-progress",
    ]


def sign_argv(*files: str) -> list[str]:
    return pm.modelsign_argv("sign", *files, alg=pm.ALG_MLDSA65, key_env=KEY_ENV_NAME)


def publish_steps(work: Path, channel: str, version: int | str) -> list[pm.Step]:
    """The ordered sign and upload steps of one run."""
    manifest = work / "manifests" / ("%s.json" % version)
    pointer = work / "channels" / ("%s.json" % channel)
    return [
        pm.Step("sign", sign_argv(str(manifest), str(pointer)), pm.renet_dir()),
        pm.Step("upload objects", [], upload="objects", cache=IMMUTABLE),
        pm.Step("upload manifest", [], upload="manifests/%s.json" % version, cache=IMMUTABLE),
        pm.Step("upload pointer", [], upload="channels/%s.json" % channel, cache=POINTER_CACHE),
    ]


def expand_upload(step: pm.Step, work: Path, endpoint: str) -> list[list[str]]:
    """One `aws s3 cp` per file under the step's path; a single named file goes after its `.sig`, so the signature is always there first."""
    target = work / step.upload
    if target.is_dir():
        files = sorted(p for p in target.rglob("*") if p.is_file())
    else:
        files = [target.with_name(target.name + ".sig"), target]
    return [upload_argv(p, p.relative_to(work).as_posix(), step.cache, endpoint) for p in files]


def write_bundle(
    work: Path, feed: Feed, manifest: bytes, pointer: bytes, channel: str, version: int
) -> None:
    """The files an upload reads, in the bucket's layout under `work`."""
    for sub in ("objects", "manifests", "channels"):
        (work / sub).mkdir(exist_ok=True)
    for shard in feed.shards:
        (work / "objects" / shard.sha256).write_bytes(shard.data)
    (work / "manifests" / ("%d.json" % version)).write_bytes(manifest)
    (work / "channels" / ("%s.json" % channel)).write_bytes(pointer)


def require_secrets(source: Mapping[str, str]) -> None:
    missing = [name for name in (KEY_ENV_NAME, *pm.BUCKET_SECRET_NAMES) if not source.get(name)]
    if missing:
        raise PublishError(
            "missing %s: run under `bao_env exec --profile public-data --profile vulndb-signing`"
            % ", ".join(missing)
        )


def signing_key_id(env: Mapping[str, str]) -> str:
    """The id of the key `$VULNDB_MLDSA65_PRIVATE_KEY` holds, as `modelsign key-id` prints it."""
    argv = pm.modelsign_argv("key-id", alg=pm.ALG_MLDSA65, key_env=KEY_ENV_NAME)
    done = subprocess.run(
        argv, env=dict(env), cwd=pm.renet_dir(), capture_output=True, text=True, check=False
    )
    if done.returncode != 0:
        raise PublishError(
            "modelsign key-id exited %d: %s" % (done.returncode, done.stderr.strip())
        )
    return done.stdout.strip()


def check_key_id(found: str, expected: str) -> None:
    if found != expected:
        raise PublishError(
            "the signing key has id %s, not the pinned vulndb key %s: refusing to sign"
            % (found, expected)
        )


def report_shards(feed: Feed) -> None:
    for shard in feed.shards:
        log.info(
            "shard %s kind=%s rows=%d size=%d sha256=%s"
            % (shard.name, shard.kind, shard.rows, len(shard.data), shard.sha256)
        )


def dry_run(args: argparse.Namespace, version: int) -> None:
    work = Path("<work>")
    if args.input_dir:
        report_shards(load_feed(Path(args.input_dir)))
    else:
        for url, name in source_urls():
            log.info("DRY-RUN download: %s -> %s" % (url, work / "inputs" / name))
    for step in publish_steps(work, args.channel, version):
        what = (
            " ".join(step.argv)
            if step.argv
            else "aws s3 cp %s/%s -> s3://%s/%s/ (%s)"
            % (work, step.upload, PUBLIC_DATA_BUCKET, PREFIX, step.cache)
        )
        log.info("DRY-RUN %s: %s" % (step.label, what))


def parse_args(argv: Sequence[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog=SELF, description="Reduce, shard, sign and publish the detection data feed."
    )
    parser.add_argument("--channel", choices=CHANNELS, required=True)
    parser.add_argument(
        "--version",
        type=int,
        default=0,
        help="feed version (default: the current UTC time in seconds)",
    )
    parser.add_argument(
        "--seq",
        type=int,
        default=0,
        help="pointer sequence (default: the bucket's current one plus 1)",
    )
    parser.add_argument(
        "--input-dir",
        default="",
        help="directory holding the zip of each distro (Debian.zip, Red Hat.zip, ...), kev.json and eol.json (default: download them)",
    )
    parser.add_argument(
        "--expect-key-id",
        default=EXPECTED_KEY_ID,
        help="id the signing key must have (default: the pinned vulndb key)",
    )
    parser.add_argument("--endpoint", default="")
    parser.add_argument("--dry-run", action="store_true")
    return parser.parse_args(list(argv))


def run_command(argv: list[str], env: Mapping[str, str], cwd: Path | None) -> int:
    """Run one step's argv: an `aws` call through the resolver (`awscli.run`), anything else as it stands."""
    if not argv:
        raise ValueError("run_command was given an empty argv")
    if argv[0] == awscli.AWS:
        return awscli.run(argv, env=dict(env), cwd=cwd).returncode
    return pm._run(argv, env, cwd)


def run(
    args: argparse.Namespace,
    source: Mapping[str, str],
    *,
    runner: Runner = run_command,
    download: Downloader = download_file,
    read_bucket: pm.Fetcher | None = None,
    key_id_of: Callable[[Mapping[str, str]], str] = signing_key_id,
    now: Callable[[], dt.datetime] = utc_now,
) -> int:
    endpoint = args.endpoint or pm.default_endpoint()
    created = now()
    version = args.version or int(created.timestamp())
    if args.dry_run:
        dry_run(args, version)
        return 0
    require_secrets(source)
    env = pm.child_env(source)
    key_id = key_id_of(env)
    check_key_id(key_id, args.expect_key_id)
    read = read_bucket or pm.bucket_reader(env, endpoint)
    with tempfile.TemporaryDirectory(prefix="publish-vulndb-") as tmp:
        work = Path(tmp)
        inputs = Path(args.input_dir) if args.input_dir else fetch_inputs(work / "inputs", download)
        feed = load_feed(inputs)
        report_shards(feed)
        seq = args.seq or current_seq(args.channel, read) + 1
        manifest = build_manifest(feed, version=version, created_at=created, key_id=key_id)
        pointer = build_pointer(
            args.channel,
            seq=seq,
            version=version,
            manifest=manifest,
            published_at=created,
            key_id=key_id,
        )
        write_bundle(work, feed, manifest, pointer, args.channel, version)
        for step in publish_steps(work, args.channel, version):
            commands = [step.argv] if step.argv else expand_upload(step, work, endpoint)
            for argv in commands:
                log.info("%s: %s" % (step.label, " ".join(argv[:4])))
                code = runner(argv, env, step.cwd)
                if code != 0:
                    raise PublishError("step %r exited %d" % (step.label, code))
            if step.label == "sign":
                signed = (work / "manifests" / ("%d.json" % version)).read_bytes()
                if signed != manifest:
                    raise PublishError(
                        "signing changed the manifest: the pointer would name bytes that were never signed"
                    )
    return 0


def main(argv: Sequence[str] | None = None) -> int:
    args = parse_args(sys.argv[1:] if argv is None else argv)
    try:
        return run(args, os.environ)
    except PublishError as exc:
        log.error("%s: %s" % (SELF, exc))
        return 1


if __name__ == "__main__":
    sys.exit(main())
