"""Reduce, sign and publish the host catalogue and class table to the public-data bucket (PLAN-fu-rehearsal RH7, F24'', F26).

    PYTHONPATH=.ci python3 -m rediacc_ci.core.bao_env exec --profile public-data --profile hostcatalog-signing -- \\
        env PYTHONPATH=.ci python3 -m rediacc_ci.ops.publish_hostcatalog --channel edge --expect-key-id ID [--version N] [--seq N] [--source-dir DIR]
    PYTHONPATH=.ci python3 -m rediacc_ci.ops.publish_hostcatalog --dry-run --channel edge [--source-dir DIR]

SOURCE. The reviewed source is `private/renet/pkg/hostcatalog/data/`: `hosts.json` (the class table: one row per host with its class 1 to 9 and the flags `sub`, `dual_use` and `threat`) and `apps.json` (per app and tool: the hosts it reaches, whether each is needed, the tool's offline switch). Renet compiles the same two files in as the floor, so the signed feed and the release floor never come from two sources. `--source-dir` reads another directory with the same two files, which is how a test or a trial run publishes something else.

SHARDS. Two, `hosts` and `apps`, each the canonical JSON of its document (sorted keys, no spaces, rows sorted by host, app and tool) with no compression: the whole set is a few hundred kilobytes and a machine downloads both, never the pieces its apps use, so the request pattern tells the bucket nothing about what a customer runs. A shard holds no clock reading and no file order, so one source gives one pair of hashes on every run. The run refuses what the reader refuses (a class outside 1 to 9, a host twice, an unknown flag, an app naming a host that is not in the table), so a catalogue that renet would reject never reaches the bucket, and an empty table, which would be a truncated source.

LAYOUT. The pkg/models layout under `hostcatalog/`: `objects/<sha256>`, `manifests/<version>.json` and `channels/<channel>.json`, each manifest and pointer with a detached `.sig`. The manifest and pointer are the ones `publish_vulndb` writes (its builders are reused: both feeds are read by the same code, pkg/vulndb/feed), `published_at` being the signed date a reader holds against its staleness limit.

SIGNING. `private/renet/cmd/modelsign` (never shipped) signs the manifest and the pointer with the catalogue key, ML-DSA-65 read from `$HOSTCATALOG_MLDSA65_PRIVATE_KEY` (the base64 32-byte seed). The catalogue key is a key of its own, separate from the model and vulndb keys: a catalogue that a model or vulndb key signed would not verify. No catalogue key is minted yet, so there is no pinned id: `--expect-key-id` is required, and a seed of another key stops the run before anything is built. The id rides inside both signed payloads.

UPLOAD. Objects first, then the manifest's signature and the manifest, then the pointer's signature and the pointer, so a machine that reads the new pointer finds everything it names. Objects and manifests carry `public, max-age=31536000, immutable` and a pointer `public, max-age=60`.

SEQUENCE. `--seq` is the pointer sequence; without it the run reads the channel's current pointer from the bucket and takes the next number (a missing pointer counts as 0).

`--dry-run` prints every step and touches neither the network nor the bucket. The signing seed and the bucket credentials (`R2_PUBLIC_DATA_ACCESS_KEY_ID`, `R2_PUBLIC_DATA_SECRET_ACCESS_KEY`) only ever sit in a child environment.
"""

from __future__ import annotations

import argparse
import ipaddress
import json
import os
import re
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import TYPE_CHECKING, Any

from rediacc_ci import log, paths
from rediacc_ci.core import awscli
from rediacc_ci.ops import publish_models as pm
from rediacc_ci.ops import publish_vulndb as pv
from rediacc_ci.well_known import PUBLIC_DATA_BUCKET

if TYPE_CHECKING:
    import datetime as dt
    from collections.abc import Callable, Mapping, Sequence

SELF = "publish_hostcatalog"
CHANNELS = pm.CHANNELS
PREFIX = "hostcatalog"
SCHEMA = pv.SCHEMA
IMMUTABLE = pm.IMMUTABLE
POINTER_CACHE = pm.POINTER_CACHE
# The store name of the catalogue ML-DSA-65 seed, which `modelsign -alg ml-dsa-65` reads through `-key-env`.
KEY_ENV_NAME = "HOSTCATALOG_MLDSA65_PRIVATE_KEY"
HOSTS_FILE = "hosts.json"
APPS_FILE = "apps.json"
KIND_HOSTS = "hosts"
KIND_APPS = "apps"

# The destination classes of the rehearsal design (section 5.4): 1 to 9 are table classes, 10 is a host in no table.
CLASSES = range(1, 10)
FLAGS = frozenset({"sub", "dual_use", "threat"})
LABEL = re.compile(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?")
MAX_HOST = 253
MAX_SWITCH = 200

type Runner = pm.Runner

PublishError = pm.PublishError


def source_dir() -> Path:
    return paths.repo_root() / "private" / "renet" / "pkg" / "hostcatalog" / "data"


def valid_host(name: object) -> bool:
    """Whether `name` is a host name a table may hold: lower case, no trailing dot, two labels or more, no address literal."""
    if not isinstance(name, str) or not name or len(name) > MAX_HOST or "." not in name:
        return False
    try:
        ipaddress.ip_address(name)
    except ValueError:
        pass
    else:
        return False
    return all(LABEL.fullmatch(label) for label in name.split("."))


def reduce_hosts(doc: Mapping[str, Any]) -> list[dict[str, Any]]:
    """The table rows, validated as the reader validates them and sorted by host."""
    if (
        doc.get("schema") != SCHEMA
        or doc.get("kind") != KIND_HOSTS
        or set(doc) != {"schema", "kind", "hosts"}
    ):
        raise PublishError("the hosts document is not a schema %d hosts document" % SCHEMA)
    rows: dict[str, dict[str, Any]] = {}
    for entry in doc["hosts"]:
        name = entry.get("host")
        if not valid_host(name):
            raise PublishError("%r is not a host name a table may hold" % (name,))
        if name in rows:
            raise PublishError("host %s is in the table twice" % name)
        if set(entry) - {"host", "class", "flags"}:
            raise PublishError("host %s has a field the reader does not know" % name)
        cls = entry.get("class")
        if not isinstance(cls, int) or isinstance(cls, bool) or cls not in CLASSES:
            raise PublishError("host %s has class %r, not one of 1 to 9" % (name, cls))
        flags = entry.get("flags") or []
        if len(set(flags)) != len(flags) or not set(flags) <= FLAGS:
            raise PublishError(
                "host %s has flags %r, not a set of %s" % (name, flags, sorted(FLAGS))
            )
        rows[name] = {"host": name, "class": cls, "flags": sorted(flags)}
    if not rows:
        raise PublishError("the host table has no entries")
    return [rows[name] for name in sorted(rows)]


def reduce_apps(doc: Mapping[str, Any], hosts: Sequence[Mapping[str, Any]]) -> list[dict[str, Any]]:
    """The per-app catalogue, validated as the reader validates it and sorted by app, tool and host."""
    if (
        doc.get("schema") != SCHEMA
        or doc.get("kind") != KIND_APPS
        or set(doc) != {"schema", "kind", "apps"}
    ):
        raise PublishError("the apps document is not a schema %d apps document" % SCHEMA)
    known = {row["host"] for row in hosts}
    apps: dict[str, dict[str, Any]] = {}
    for app in doc["apps"]:
        name = app.get("app")
        if not name or name in apps or set(app) - {"app", "tools"}:
            raise PublishError("app %r is nameless, repeated or has an unknown field" % (name,))
        tools: dict[str, dict[str, Any]] = {}
        for tool in app.get("tools") or []:
            tool_name = tool.get("tool")
            if (
                not tool_name
                or tool_name in tools
                or set(tool) - {"tool", "hosts", "offline_switch"}
            ):
                raise PublishError(
                    "tool %r of %s is nameless, repeated or has an unknown field"
                    % (tool_name, name)
                )
            switch = tool.get("offline_switch") or ""
            if not isinstance(switch, str) or len(switch) > MAX_SWITCH:
                raise PublishError(
                    "the offline switch of %s %s is not a short string" % (name, tool_name)
                )
            reached: dict[str, bool] = {}
            for ref in tool.get("hosts") or []:
                host = ref.get("host")
                if host not in known:
                    raise PublishError(
                        "%s %s names %r, which is not in the host table" % (name, tool_name, host)
                    )
                if host in reached or set(ref) - {"host", "needed"}:
                    raise PublishError(
                        "%s %s names %s twice or with an unknown field" % (name, tool_name, host)
                    )
                needed = ref.get("needed", False)
                if not isinstance(needed, bool):
                    raise PublishError(
                        "%s %s names %s with needed %r, not a JSON boolean"
                        % (name, tool_name, host, needed)
                    )
                reached[host] = needed
            tools[tool_name] = {
                "tool": tool_name,
                "hosts": [{"host": h, "needed": reached[h]} for h in sorted(reached)],
                "offline_switch": switch,
            }
        apps[name] = {"app": name, "tools": [tools[t] for t in sorted(tools)]}
    return [apps[name] for name in sorted(apps)]


def build_feed(hosts_doc: Mapping[str, Any], apps_doc: Mapping[str, Any]) -> pv.Feed:
    """The two shards of the catalogue from the source documents."""
    hosts = reduce_hosts(hosts_doc)
    apps = reduce_apps(apps_doc, hosts)
    shards = [
        pv.Shard(
            KIND_APPS,
            KIND_APPS,
            encode_shard({"schema": SCHEMA, "kind": KIND_APPS, "apps": apps}),
            len(apps),
        ),
        pv.Shard(
            KIND_HOSTS,
            KIND_HOSTS,
            encode_shard({"schema": SCHEMA, "kind": KIND_HOSTS, "hosts": hosts}),
            len(hosts),
        ),
    ]
    return pv.Feed(shards, {"catalogue": {"hosts": len(hosts), "apps": len(apps)}})


def encode_shard(doc: Mapping[str, Any]) -> bytes:
    """Canonical JSON (sorted keys, no spaces): the same document gives the same bytes."""
    return json.dumps(doc, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode()


def load_feed(directory: Path) -> pv.Feed:
    """`build_feed` over the two files of a source directory."""
    files = [directory / HOSTS_FILE, directory / APPS_FILE]
    missing = [p.name for p in files if not p.is_file()]
    if missing:
        raise PublishError("the source directory %s lacks %s" % (directory, ", ".join(missing)))
    try:
        return build_feed(json.loads(files[0].read_text()), json.loads(files[1].read_text()))
    except (ValueError, AttributeError, TypeError) as exc:
        raise PublishError("the source in %s is not a catalogue: %s" % (directory, exc)) from exc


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
    """`aws s3 cp` of one file to `hostcatalog/<key>`: signatures and objects are opaque bytes, the manifest and pointer JSON."""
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


def require_secrets(source: Mapping[str, str]) -> None:
    missing = [name for name in (KEY_ENV_NAME, *pm.BUCKET_SECRET_NAMES) if not source.get(name)]
    if missing:
        raise PublishError(
            "missing %s: run under `bao_env exec --profile public-data --profile hostcatalog-signing`"
            % ", ".join(missing)
        )


def signing_key_id(env: Mapping[str, str]) -> str:
    """The id of the key `$HOSTCATALOG_MLDSA65_PRIVATE_KEY` holds, as `modelsign key-id` prints it."""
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
            "the signing key has id %s, not the expected catalogue key %s: refusing to sign"
            % (found, expected)
        )


def report_shards(feed: pv.Feed) -> None:
    for shard in feed.shards:
        log.info(
            "shard %s kind=%s rows=%d size=%d sha256=%s"
            % (shard.name, shard.kind, shard.rows, len(shard.data), shard.sha256)
        )


def dry_run(args: argparse.Namespace, version: int) -> None:
    work = Path("<work>")
    report_shards(load_feed(Path(args.source_dir) if args.source_dir else source_dir()))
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
        prog=SELF, description="Reduce, sign and publish the host catalogue and class table."
    )
    parser.add_argument("--channel", choices=CHANNELS, required=True)
    parser.add_argument(
        "--version",
        type=int,
        default=0,
        help="catalogue version (default: the current UTC time in seconds)",
    )
    parser.add_argument(
        "--seq",
        type=int,
        default=0,
        help="pointer sequence (default: the bucket's current one plus 1)",
    )
    parser.add_argument(
        "--source-dir",
        default="",
        help="directory holding hosts.json and apps.json (default: private/renet/pkg/hostcatalog/data)",
    )
    parser.add_argument(
        "--expect-key-id",
        default="",
        help="id the signing key must have; required for a real run, as no catalogue key id is pinned yet",
    )
    parser.add_argument("--endpoint", default="")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args(list(argv))
    if not args.dry_run and not args.expect_key_id:
        parser.error("--expect-key-id is required: no catalogue key id is pinned")
    return args


def run_step(argv: list[str], env: Mapping[str, str], cwd: Path | None) -> int:
    """One step: an `aws` argv through the pinned, resolved CLI with the R2 settings, anything else as it is."""
    if argv and argv[0] == awscli.AWS:
        return awscli.run(argv, env=dict(env), cwd=cwd).returncode
    return subprocess.run(argv, env=dict(env), cwd=cwd, check=False).returncode


def run(
    args: argparse.Namespace,
    source: Mapping[str, str],
    *,
    runner: Runner = run_step,
    read_bucket: pm.Fetcher | None = None,
    key_id_of: Callable[[Mapping[str, str]], str] = signing_key_id,
    now: Callable[[], dt.datetime] = pv.utc_now,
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
    feed = load_feed(Path(args.source_dir) if args.source_dir else source_dir())
    report_shards(feed)
    with tempfile.TemporaryDirectory(prefix="publish-hostcatalog-") as tmp:
        work = Path(tmp)
        seq = args.seq or current_seq(args.channel, read) + 1
        manifest = pv.build_manifest(feed, version=version, created_at=created, key_id=key_id)
        pointer = pv.build_pointer(
            args.channel,
            seq=seq,
            version=version,
            manifest=manifest,
            published_at=created,
            key_id=key_id,
        )
        pv.write_bundle(work, feed, manifest, pointer, args.channel, version)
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
