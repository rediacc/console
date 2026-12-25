"""Differential: `rediacc_ci.deploy.set_account_worker_secrets` against its twin `.ci/scripts/deploy/set-account-worker-secrets.sh`.

A RECORDING FAKE `npx` ON A SCRATCH PATH. Nothing here reaches Cloudflare: the fake logs its exact argv AND the bytes on its stdin, and every case uses fixture values two characters long. the ledger (deleted in commit:936280cd35) records this path as blocked only for the "one real run" clause and says in as many words that the mocked parity ledger is a separate, achievable piece of work. This
is that piece.

THE DOCUMENT IS THE ONLY EVIDENCE ON THE HAPPY PATH, exactly as for the www sibling: the twin prints nothing of its own when it succeeds. On THIS script that matters more, because this one DECIDES rather than marshals. A port that picked the edge bucket on stable, kept the ASIA region's SES credential instead of borrowing EU's, or shipped an endpoint without its jurisdiction label
would exit 0 with byte-identical streams and break a region at runtime. Every case that reaches wrangler therefore asserts the recorded stdin.

THE GUARD NAME IS NOT ALWAYS THE VARIABLE TO BLANK, and `GUARD_SOURCE` below is where that is written down. Three of the fifteen guards report a Worker key (`AWS_SES_ACCESS_KEY_ID`) whose value came from a suffixed name (`AWS_SES_ACCESS_KEY_ID_EU`), so a test that blanked the reported name would drive nothing at all and pass while proving nothing.

THE BASH SIDE OF EVERY CASE IS ANSWERED FROM ITS FROZEN GOLDEN (`goldens/twins/deploy.set-account-worker-secrets.jsonl`), so the twin file is not needed to run this module.
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import typing

import pytest

from rediacc_ci import paths
from rediacc_ci.core import bws_env
from rediacc_ci.deploy import set_account_worker_secrets as port
from rediacc_ci.deploy import set_preview_worker_secrets as preview
from rediacc_ci.deploy import set_www_worker_secrets as www
from rediacc_ci.legal.entity import OPTIONAL_VAULT_NAMES, UNBOUND_VAULT_NAMES
from rediacc_ci.tests import differential as diff
from rediacc_ci.tests.ops_cf_harness import R2_ENDPOINT
from rediacc_ci.tests.twin_names import as_twin

if typing.TYPE_CHECKING:
    import pathlib

ROOT = paths.repo_root()
TWIN = ROOT / ".ci" / "scripts" / "deploy" / "set-account-worker-secrets.sh"
TWIN_REL = ".ci/scripts/deploy/set-account-worker-secrets.sh"
PORT = ROOT / ".ci" / "rediacc_ci" / "deploy" / "set_account_worker_secrets.py"
BASH = shutil.which("bash") or "/bin/bash"

# A complete stable EU deploy: the fifteen values the twin refuses to go without on that channel, plus the three control variables and the bucket.
FIXTURE_ENV = {
    "WORKER_NAME": "rediacc-account-eu",
    "TARGET": "stable",
    "SUFFIX": "EU",
    "ACCOUNT_ED25519_PUBLIC_KEY": "e2",
    "ACCOUNT_X25519_PRIVATE_KEY": "x1",
    "ACCOUNT_X25519_PUBLIC_KEY": "x2",
    "ACCOUNT_SERVER_API_KEY": "ak",
    "ACCOUNT_JWT_SECRET": "jw",
    "FREE_LICENSE_HMAC_KEY": "hm",
    "FREE_BUDGET_KEY": "fb",
    "ACCOUNT_AE_READ_TOKEN": "ae",
    "AI_GATEWAY_LOGS_TOKEN": "ai",
    "CLOUDFLARE_ACCOUNT_ID": "acct",
    "ROOT_EMAIL": "root@example.invalid",
    "AWS_SES_ACCESS_KEY_ID_EU": "sk-eu",
    "AWS_SES_SECRET_ACCESS_KEY_EU": "ss-eu",
    "AWS_SES_REGION": "eu-central-1",
    "CLOUDFLARE_TURNSTILE_SECRET_KEY": "ts",
    "OBS_OTLP_CREDENTIALS_EU": '{"user":"u-eu","pass":"p-eu"}',
    "ACCOUNT_BACKUP_S3_ENDPOINT": R2_ENDPOINT,
    "ACCOUNT_BACKUP_S3_ACCESS_KEY_ID": "bk",
    "ACCOUNT_BACKUP_S3_SECRET_ACCESS_KEY": "bs",
    "BACKUP_BUCKET_STABLE": "rediacc-backups-eu",
    "BACKUP_BUCKET_EDGE": "edge-rediacc-backups-eu",
    "R2_JURISDICTION": "eu",
    # Port-only: the twin ignores them, `_without_config_key` takes their lines out of the port's document.
    "CONTACT_FROM_EMAIL": "cf@example.invalid",
    "ALERTS_FROM_EMAIL": "af@example.invalid",
    "CONTACT_NOTIFY_EMAIL": "cn@example.invalid",
    "ALERTS_NOTIFY_EMAIL": "an@example.invalid",
}

# The variable to BLANK in order to make a given guard fire, under SUFFIX=EU.
# For three of them it is not the name the guard prints; see the module docstring.
GUARD_SOURCE = {
    "ACCOUNT_ED25519_PUBLIC_KEY": "ACCOUNT_ED25519_PUBLIC_KEY",
    "ACCOUNT_X25519_PRIVATE_KEY": "ACCOUNT_X25519_PRIVATE_KEY",
    "ACCOUNT_X25519_PUBLIC_KEY": "ACCOUNT_X25519_PUBLIC_KEY",
    "ACCOUNT_SERVER_API_KEY": "ACCOUNT_SERVER_API_KEY",
    "ACCOUNT_JWT_SECRET": "ACCOUNT_JWT_SECRET",
    "ROOT_EMAIL": "ROOT_EMAIL",
    "AWS_SES_ACCESS_KEY_ID": "AWS_SES_ACCESS_KEY_ID_EU",
    "AWS_SES_SECRET_ACCESS_KEY": "AWS_SES_SECRET_ACCESS_KEY_EU",
    "AWS_SES_REGION": "AWS_SES_REGION",
    "CLOUDFLARE_TURNSTILE_SECRET_KEY": "CLOUDFLARE_TURNSTILE_SECRET_KEY",
    "OBS_OTLP_CREDENTIALS": "OBS_OTLP_CREDENTIALS_EU",
    "ACCOUNT_BACKUP_S3_ENDPOINT": "ACCOUNT_BACKUP_S3_ENDPOINT",
    "ACCOUNT_BACKUP_S3_ACCESS_KEY_ID": "ACCOUNT_BACKUP_S3_ACCESS_KEY_ID",
    "ACCOUNT_BACKUP_S3_SECRET_ACCESS_KEY": "ACCOUNT_BACKUP_S3_SECRET_ACCESS_KEY",
}

FAKE_NPX = """#!/usr/bin/python3
import os
import sys

argv = sys.argv[1:]
payload = sys.stdin.read()
log = os.environ["FAKE_CALL_LOG"]
with open(log, "a") as fh:
    fh.write("npx\\t" + "\\t".join(argv) + "\\n")
    fh.write("STDIN<<<" + payload + ">>>\\n")

rc = int(os.environ.get("FAKE_NPX_RC", "0"))
if rc:
    sys.stderr.write("wrangler: failed to set secrets\\n")
    sys.exit(rc)
sys.stdout.write("Finished processing secrets JSON file.\\n")
"""

# `jq` is a real prerequisite of BOTH sides, and `uname` / `dirname` are what `common.sh` needs at source time. Nothing else is on the scratch PATH.
PATH_MINIMUM = ("jq", "uname", "dirname")


def _bin(tmp_path: pathlib.Path, name: str, *, drop: str = "") -> str:
    stub = tmp_path / name
    stub.mkdir(parents=True, exist_ok=True)
    for real_name in PATH_MINIMUM:
        if real_name == drop:
            continue
        real = shutil.which(real_name)
        assert real is not None, f"{real_name} is missing from this machine"
        link = stub / real_name
        if not link.exists():
            link.symlink_to(real)
    if drop != "npx":
        npx = stub / "npx"
        npx.write_text(FAKE_NPX, encoding="utf-8")
        npx.chmod(0o755)
    if drop:
        assert shutil.which(drop, path=str(stub)) is None, f"{drop} leaked into the stub PATH"
    return str(stub)


def _as_twin_result(result):
    """The port's answer in the twin's spelling (`as_twin`), the form the goldens hold: the re-record seam (`regolden --source port`)."""
    proc, *rest = result
    return (
        subprocess.CompletedProcess(
            proc.args, proc.returncode, as_twin(proc.stdout), as_twin(proc.stderr)
        ),
        *rest,
    )


def _run(
    subject: pathlib.Path,
    tmp_path: pathlib.Path,
    *,
    drop: str = "",
    drop_env: tuple[str, ...] = (),
    **extra: str,
):
    """The port runs live; the bash side is answered from its frozen golden."""
    if subject.suffix != ".sh":
        return _run_live(subject, tmp_path, drop=drop, drop_env=drop_env, **extra)
    parts = [
        "drop=%s" % drop,
        "drop_env=%s" % ",".join(drop_env),
        *("%s=%s" % kv for kv in sorted(extra.items())),
    ]
    return diff.twin_result(
        TWIN_REL,
        parts,
        lambda: _run_live(subject, tmp_path, drop=drop, drop_env=drop_env, **extra),
        port=lambda: _as_twin_result(
            _run_live(PORT, tmp_path, drop=drop, drop_env=drop_env, **extra)
        ),
        work=(tmp_path,),
    )


# THE ONE PLACE THE TWO SIDES ARE HANDED DIFFERENT ENVIRONMENTS, and it is a rename, not a value change. The twin read one unsuffixed backup key pair for every Worker; the port reads the run's own channel's pair (`ACCOUNT_BACKUP_S3_*_STABLE` on stable, `_EDGE` otherwise) and never reads the unsuffixed one (agent/plans/PLAN-backup-credential-isolation.md B2). So the port side receives the twin's values under its channel's names, after `drop_env`, and every golden key, which is built from the twin's arguments, is unchanged. The port-only cases below drive the raw names with `translate=False`.
CONFIG_KEY = "ck"
KEK_VALUE = "k" * 40
RETIRED_PAIR = ("ACCOUNT_BACKUP_S3_ACCESS_KEY_ID", "ACCOUNT_BACKUP_S3_SECRET_ACCESS_KEY")


def _as_port_env(env: dict[str, str]) -> dict[str, str]:
    own = port.BACKUP_PAIR_STABLE if env.get("TARGET") == port.STABLE else port.BACKUP_PAIR_EDGE
    out = dict(env)
    for retired, channel in zip(RETIRED_PAIR, own, strict=True):
        if retired in out:
            out[channel] = out.pop(retired)
    # The twin has no config server key. The port requires its own region's and channel's name, so the translated side is handed one; `_without_config_key` takes its line back out of the recorded document before the two sides are compared.
    if out.get("SUFFIX"):
        channel_name = "STABLE" if env.get("TARGET") == port.STABLE else "EDGE"
        out.setdefault(
            "%s_%s_%s" % (port.CONFIG_KEY_PREFIX, out["SUFFIX"], channel_name), CONFIG_KEY
        )
        out.setdefault(
            "%s_%s_%s" % (port.BACKUP_KEK_PREFIX, out["SUFFIX"], channel_name), KEK_VALUE
        )
        for report_name in port.REPORT_KEY_NAMES:
            out.setdefault("%s_%s" % (report_name, out["SUFFIX"]), "r" * 8)
    return out


PORT_ONLY_ADDRESSES = (
    "CONTACT_FROM_EMAIL",
    "ALERTS_FROM_EMAIL",
    "CONTACT_NOTIFY_EMAIL",
    "ALERTS_NOTIFY_EMAIL",
)

# The bank transfer details and the invoice foot line (operator decision 2026-12-17): optional SELLER_* keys the twin never had, and not part of the ten-field contracting entity.
PORT_ONLY_SELLER_BANK = (
    "SELLER_PAYEE_NAME",
    "SELLER_IBAN",
    "SELLER_BANK_NAME",
    "SELLER_BIC",
    "SELLER_INVOICE_FOOTER",
)


def _without_config_key(calls: str) -> str:
    """The recorded call with the document lines the twin never had removed: the free-licence HMAC key, the free-budget key, the AE read token, the AI gateway logs token, the Cloudflare account id, the backup store KEK, the config server key, the commercial register's name, the five bank and invoice-footer SELLER_* values and the sales-digest recipient, the four contact and alerts addresses, the ops-health ingest bearer and the three forensics store values and the eight social sign-in client values (the document's last keys, so their lines and the comma before them go)."""
    calls = calls.replace('  "SELLER_REGISTER_NAME": "",\n', "")
    calls = calls.replace('  "FREE_LICENSE_HMAC_KEY": "hm",\n', "")
    calls = calls.replace('  "FREE_BUDGET_KEY": "fb",\n', "")
    calls = calls.replace('  "ACCOUNT_AE_READ_TOKEN": "ae",\n', "")
    calls = calls.replace('  "AI_GATEWAY_LOGS_TOKEN": "ai",\n', "")
    calls = calls.replace('  "CLOUDFLARE_ACCOUNT_ID": "acct",\n', "")
    calls = calls.replace('  "ACCOUNT_BACKUP_STORE_KEK": "%s",\n' % KEK_VALUE, "")
    calls = calls.replace('  "ACCOUNT_CONFIG_SERVER_KEY": "%s",\n' % CONFIG_KEY, "")
    tail = "|".join(
        (
            *PORT_ONLY_SELLER_BANK,
            "SALES_NOTIFY_EMAIL",
            *PORT_ONLY_ADDRESSES,
            "OPS_HEALTH_INGEST_TOKEN",
            *port.FORENSICS_PREFIXES,
            *port.REPORT_KEY_NAMES,
            *port.OAUTH_KEYS,
        )
    )
    return re.sub(r'(,\n  "(?:%s)": "[^\n]*")+\n\}' % tail, "\n}", calls)


def _run_live(
    subject: pathlib.Path,
    tmp_path: pathlib.Path,
    *,
    drop: str = "",
    drop_env: tuple[str, ...] = (),
    **extra: str,
):
    return _run_env(subject, tmp_path, drop, drop_env, extra, translate=True)


def _run_env(
    subject: pathlib.Path,
    tmp_path: pathlib.Path,
    drop: str,
    drop_env: tuple[str, ...],
    extra: dict[str, str],
    *,
    translate: bool,
):
    side = "old" if subject.suffix == ".sh" else "new"
    call_log = tmp_path / f"{side}-calls.log"
    call_log.write_text("", encoding="utf-8")
    env = {
        "PATH": _bin(tmp_path, f"{side}-bin", drop=drop),
        "HOME": os.environ.get("HOME", "/tmp"),
        "LC_ALL": "C.UTF-8",
        "LANG": "C.UTF-8",
        "PYTHONPATH": str(ROOT / ".ci"),
        "PYTHONDONTWRITEBYTECODE": "1",
        "FAKE_CALL_LOG": str(call_log),
        **FIXTURE_ENV,
    }
    env.update(extra)
    for name in drop_env:
        env.pop(name, None)
    if side == "new" and translate:
        env = _as_port_env(env)
    runner = [BASH] if subject.suffix == ".sh" else [sys.executable]
    proc = subprocess.run(
        [*runner, str(subject)],
        cwd=tmp_path,
        capture_output=True,
        text=True,
        env=env,
        check=False,
        timeout=120,
        input="",
    )
    calls = call_log.read_text(encoding="utf-8")
    if side == "new" and translate:
        calls = _without_config_key(calls)
    return proc, calls


def run_both(tmp_path: pathlib.Path, **kw):
    old, old_calls = _run(TWIN, tmp_path, **kw)
    new, new_calls = _run(PORT, tmp_path, **kw)
    return old, new, old_calls, new_calls


def _assert_agree(old, new, label: str, old_calls=None, new_calls=None) -> None:
    assert new.returncode == old.returncode, (
        f"{label}: exit diverged: {old.returncode!r} vs {new.returncode!r}"
    )
    assert as_twin(new.stdout) == old.stdout, (
        f"{label}: stdout diverged:\nold: {old.stdout!r}\nnew: {as_twin(new.stdout)!r}"
    )
    assert as_twin(new.stderr) == old.stderr, (
        f"{label}: stderr diverged:\nold: {old.stderr!r}\nnew: {as_twin(new.stderr)!r}"
    )
    if old_calls is not None:
        assert new_calls == old_calls, (
            f"{label}: the wrangler call or its document diverged:\n"
            f"old: {old_calls!r}\nnew: {new_calls!r}"
        )


def document(calls: str) -> str:
    """The bytes the recorded call put on wrangler's stdin."""
    match = re.search(r"STDIN<<<(.*)>>>\n", calls, re.DOTALL)
    assert match is not None, f"no wrangler call was recorded in {calls!r}"
    return match.group(1)


PARTNER_PROGRAM_NAMES = (
    "INTERVIEW_VOICE_URL_EU",
    "INTERVIEW_VOICE_URL_US",
    "INTERVIEW_VOICE_KEY_EU",
    "INTERVIEW_VOICE_KEY_US",
    "INTERVIEW_VOICE_MODEL",
    "INTERVIEW_TRANSCRIBE_MODEL",
    "INTERVIEW_VOICE_NAME",
    "INTERVIEW_SORT_URL",
    "INTERVIEW_SORT_REGION",
    "INTERVIEW_SORT_KEY",
    "INTERVIEW_SORT_MODEL",
    "PARTNER_CHAT_URL",
    "PARTNER_CHAT_KEY",
    "PARTNER_CHAT_MODEL",
    "PARTNER_CHAT_REGION",
)


def test_the_interview_and_chat_settings_reach_the_worker_under_their_own_names(
    tmp_path: pathlib.Path,
) -> None:
    values = {name: "v-%d" % i for i, name in enumerate(PARTNER_PROGRAM_NAMES)}
    proc, calls = _run_env(PORT, tmp_path, "", (), values, translate=True)
    assert proc.returncode == 0, proc.stderr
    pushed = json.loads(document(calls))
    assert {name: pushed.get(name) for name in PARTNER_PROGRAM_NAMES} == values


@pytest.mark.parametrize("blank", ["", "   ", "\n"])
def test_a_missing_or_blank_interview_setting_is_left_out_and_never_refuses(
    tmp_path: pathlib.Path, blank: str
) -> None:
    """Left out, not pushed empty: a value the operator put on the Worker by hand survives the next deploy."""
    proc, calls = _run_live(
        PORT,
        tmp_path,
        INTERVIEW_VOICE_KEY_EU=blank,
        INTERVIEW_SORT_KEY=blank,
        PARTNER_CHAT_KEY="set",
    )
    assert proc.returncode == 0, proc.stderr
    pushed = json.loads(document(calls))
    assert set(PARTNER_PROGRAM_NAMES) & set(pushed) == {"PARTNER_CHAT_KEY"}


@pytest.mark.parametrize("blank", ["", "   ", "PLACEHOLDER-operator-fills"])
def test_the_shop_day_and_the_phone_of_the_seller_are_optional(
    tmp_path: pathlib.Path, blank: str
) -> None:
    """Pushed under their own names when set. An unset one is left out, so a deploy from a shell without it never takes the registration day off a Worker that has it."""
    proc, calls = _run_live(
        PORT, tmp_path, SELLER_OSS_FROM="2027-01-01", SELLER_PHONE="+000 000 0000"
    )
    assert proc.returncode == 0, proc.stderr
    pushed = json.loads(document(calls))
    assert (pushed["SELLER_OSS_FROM"], pushed["SELLER_PHONE"]) == ("2027-01-01", "+000 000 0000")
    (tmp_path / "blank").mkdir()
    proc, calls = _run_live(PORT, tmp_path / "blank", SELLER_OSS_FROM=blank, SELLER_PHONE=blank)
    assert proc.returncode == 0, proc.stderr
    assert not {"SELLER_OSS_FROM", "SELLER_PHONE"} & set(json.loads(document(calls)))


def test_the_bulk_call_and_its_document_are_pinned_in_full(tmp_path: pathlib.Path) -> None:
    """ONE CALL, PINNED AGAINST LITERAL BYTES. Twenty-nine keys in the twin's order, on the stable EU channel: the SES pair fanned in from the EU names, the endpoint carrying its `eu` jurisdiction label, and the STABLE bucket rather than the edge one."""
    old, new, old_calls, new_calls = run_both(tmp_path)
    assert old.returncode == 0
    assert old_calls.splitlines()[0] == (
        "npx\t--no-install\twrangler\tsecret\tbulk\t--name\trediacc-account-eu"
    )
    assert document(old_calls) == (
        "{\n"
        '  "ACCOUNT_ED25519_PUBLIC_KEY": "e2",\n'
        '  "ACCOUNT_X25519_PRIVATE_KEY": "x1",\n'
        '  "ACCOUNT_X25519_PUBLIC_KEY": "x2",\n'
        '  "ACCOUNT_SERVER_API_KEY": "ak",\n'
        '  "ACCOUNT_JWT_SECRET": "jw",\n'
        '  "ROOT_EMAIL": "root@example.invalid",\n'
        '  "AWS_SES_ACCESS_KEY_ID": "sk-eu",\n'
        '  "AWS_SES_SECRET_ACCESS_KEY": "ss-eu",\n'
        '  "AWS_SES_REGION": "eu-central-1",\n'
        '  "AWS_SES_FROM": "",\n'
        '  "AWS_SES_CONFIGURATION_SET": "",\n'
        '  "CLOUDFLARE_TURNSTILE_SECRET_KEY": "ts",\n'
        '  "OBS_OTLP_CREDENTIALS": "{\\"user\\":\\"u-eu\\",\\"pass\\":\\"p-eu\\"}",\n'
        '  "ACCOUNT_BACKUP_S3_ENDPOINT": "https://acct.eu.r2.cloudflarestorage.com",\n'
        '  "ACCOUNT_BACKUP_S3_BUCKET": "rediacc-backups-eu",\n'
        '  "ACCOUNT_BACKUP_S3_ACCESS_KEY_ID": "bk",\n'
        '  "ACCOUNT_BACKUP_S3_SECRET_ACCESS_KEY": "bs",\n'
        '  "SELLER_NAME": "",\n'
        '  "SELLER_VAT_NUMBER": "",\n'
        '  "SELLER_REGISTRATION_NUMBER": "",\n'
        '  "SELLER_ADDRESS_LINE1": "",\n'
        '  "SELLER_ADDRESS_LINE2": "",\n'
        '  "SELLER_CITY": "",\n'
        '  "SELLER_POSTAL_CODE": "",\n'
        '  "SELLER_COUNTRY": "",\n'
        '  "SELLER_EMAIL": ""\n'
        "}\n"
    )
    _assert_agree(old, new, "happy-path", old_calls, new_calls)


def test_a_successful_run_says_nothing_of_its_own(tmp_path: pathlib.Path) -> None:
    """THE PROPERTY THAT MAKES THE DOCUMENT LOAD BEARING, and the reason the preview sibling's hard-coded `Set 15 secrets` line has no third occurrence: this twin ends on the pipe and prints no closing line at all."""
    old, new, old_calls, new_calls = run_both(tmp_path)
    assert old.stdout == "Finished processing secrets JSON file.\n"
    assert old.stderr == ""
    assert port.SUCCESS_IS_SILENT
    _assert_agree(old, new, "silent-success", old_calls, new_calls)


def test_the_edge_channel_takes_the_edge_bucket(tmp_path: pathlib.Path) -> None:
    """DECISION 1. The channel picks the backup bucket: `edge` takes the edge bucket and never the stable one."""
    old, new, old_calls, new_calls = run_both(tmp_path, TARGET="edge")
    assert old.returncode == 0
    doc = document(old_calls)
    assert '"ACCOUNT_BACKUP_S3_BUCKET": "edge-rediacc-backups-eu"' in doc
    assert 'rediacc-backups-eu"' not in doc.replace("edge-rediacc-backups-eu", "")
    _assert_agree(old, new, "edge-bucket", old_calls, new_calls)


def test_any_target_that_is_not_stable_is_the_edge_channel(tmp_path: pathlib.Path) -> None:
    """THE `if` HAS TWO ARMS AND NO THIRD. A typo in TARGET does not refuse; it deploys the edge shape, which is worth knowing and is why the port compares against the literal `stable` rather than testing for `edge`."""
    old, new, old_calls, new_calls = run_both(tmp_path, TARGET="Stable")
    assert old.returncode == 0
    assert '"ACCOUNT_BACKUP_S3_BUCKET": "edge-rediacc-backups-eu"' in document(old_calls)
    _assert_agree(old, new, "target-typo-is-edge", old_calls, new_calls)


def test_asia_borrows_the_eu_ses_credential(tmp_path: pathlib.Path) -> None:
    """DECISION 3. The ASIA pair is read and then DISCARDED: with both pairs present, the document must carry EU's. `regions.json` gives asia `sesRegion: eu-central-1`, so the borrowed credential and the region agree."""
    asia = {
        "SUFFIX": "ASIA",
        "AWS_SES_ACCESS_KEY_ID_ASIA": "sk-asia",
        "AWS_SES_SECRET_ACCESS_KEY_ASIA": "ss-asia",
        "OBS_OTLP_CREDENTIALS_ASIA": '{"user":"u-asia","pass":"p-asia"}',
        "BACKUP_BUCKET_STABLE": "rediacc-backups-asia",
        "R2_JURISDICTION": "",
    }
    old, new, old_calls, new_calls = run_both(tmp_path, **asia)
    doc = document(old_calls)
    assert '"AWS_SES_ACCESS_KEY_ID": "sk-eu"' in doc, "asia did not borrow the EU key"
    assert '"AWS_SES_SECRET_ACCESS_KEY": "ss-eu"' in doc
    assert "sk-asia" not in doc, "the asia SES key reached the Worker"
    # Only SES is borrowed: OTLP stays regional.
    assert '"OBS_OTLP_CREDENTIALS": "{\\"user\\":\\"u-asia\\"' in doc
    _assert_agree(old, new, "asia-borrow", old_calls, new_calls)


def test_a_region_without_a_jurisdiction_keeps_the_default_host(tmp_path: pathlib.Path) -> None:
    """DECISION 4, the negative half. `regions.json` gives us and asia `r2Jurisdiction: null`, which the deploy matrix passes as the empty string."""
    # A `**dict` rather than keyword arguments: ruff's S106 reads a keyword whose NAME looks like a credential as a hardcoded password, and every fan-in name in this file looks exactly like one.
    us = {
        "SUFFIX": "US",
        "R2_JURISDICTION": "",
        "AWS_SES_ACCESS_KEY_ID_US": "sk-us",
        "AWS_SES_SECRET_ACCESS_KEY_US": "ss-us",
        "OBS_OTLP_CREDENTIALS_US": '{"user":"u-us","pass":"p-us"}',
    }
    old, new, old_calls, new_calls = run_both(tmp_path, **us)
    doc = document(old_calls)
    assert f'"ACCOUNT_BACKUP_S3_ENDPOINT": "{R2_ENDPOINT}"' in doc
    assert '"AWS_SES_ACCESS_KEY_ID": "sk-us"' in doc
    _assert_agree(old, new, "no-jurisdiction", old_calls, new_calls)


def test_an_endpoint_already_carrying_the_label_is_left_alone(tmp_path: pathlib.Path) -> None:
    """THE SPLICE IS IDEMPOTENT, which is the whole point of the negative clause in the twin's condition: a secret already stored in jurisdictional form must not become `acct.eu.eu.r2.cloudflarestorage.com`."""
    already = "https://acct.eu.r2.cloudflarestorage.com"
    old, new, old_calls, new_calls = run_both(tmp_path, ACCOUNT_BACKUP_S3_ENDPOINT=already)
    assert f'"ACCOUNT_BACKUP_S3_ENDPOINT": "{already}"' in document(old_calls)
    assert "eu.eu" not in document(old_calls)
    _assert_agree(old, new, "jurisdiction-idempotent", old_calls, new_calls)


def test_a_non_r2_endpoint_is_never_rewritten(tmp_path: pathlib.Path) -> None:
    """The host test is a substring match on the R2 host, so an endpoint pointing anywhere else passes through untouched even with a jurisdiction set."""
    other = "https://s3.eu-central-1.amazonaws.com"
    old, new, old_calls, new_calls = run_both(tmp_path, ACCOUNT_BACKUP_S3_ENDPOINT=other)
    assert f'"ACCOUNT_BACKUP_S3_ENDPOINT": "{other}"' in document(old_calls)
    _assert_agree(old, new, "non-r2-endpoint", old_calls, new_calls)


def test_an_empty_bucket_is_refused_on_both_channels(tmp_path: pathlib.Path) -> None:
    """THE BUCKET GUARD, four lines, and it fires BEFORE every `_require_nonempty` one. An empty bucket does not throw inside the Worker: it mints presigned URLs against bucket "" and every upload 404s at runtime."""
    for target, blank in (("stable", "BACKUP_BUCKET_STABLE"), ("edge", "BACKUP_BUCKET_EDGE")):
        case = tmp_path / f"bucket-{target}"
        case.mkdir()
        old, new, old_calls, new_calls = run_both(case, TARGET=target, **{blank: ""})
        assert old.returncode == 1
        assert old.stdout == ""
        assert old.stderr == (
            f"set-account-worker-secrets.sh: no backup bucket for TARGET={target}.\n"
            "  Expected BACKUP_BUCKET_STABLE / BACKUP_BUCKET_EDGE from the deploy\n"
            "  matrix (regions.json backupR2). Refusing to deploy a\n"
            "  Worker that would presign against an empty bucket name.\n"
        )
        assert old_calls == "", f"{target}: a refused run still called wrangler"
        _assert_agree(old, new, f"bucket-{target}", old_calls, new_calls)


def test_the_bucket_guard_precedes_every_value_guard(tmp_path: pathlib.Path) -> None:
    """ORDER IS OBSERVABLE. With the bucket AND the first secret both empty, the message a caller reads is the bucket's."""
    old, new, old_calls, new_calls = run_both(
        tmp_path, BACKUP_BUCKET_STABLE="", ACCOUNT_ED25519_PUBLIC_KEY=""
    )
    assert old.stderr.startswith("set-account-worker-secrets.sh: no backup bucket")
    assert "is EMPTY" not in old.stderr
    _assert_agree(old, new, "bucket-first", old_calls, new_calls)


# The guards the twin never had; neither has a golden, and each has a port-only test.
PORT_ONLY_GUARDS = (
    "ACCOUNT_CONFIG_SERVER_KEY",
    "ACCOUNT_BACKUP_STORE_KEK",
    "FREE_LICENSE_HMAC_KEY",
    "FREE_BUDGET_KEY",
    "ACCOUNT_AE_READ_TOKEN",
    "CLOUDFLARE_ACCOUNT_ID",
    *PORT_ONLY_ADDRESSES,
    *port.REPORT_KEY_NAMES,
)


def test_every_one_of_the_seventeen_guards_fires_with_its_own_name(
    tmp_path: pathlib.Path,
) -> None:
    """FOURTEEN CASES ON STABLE, ONE PER TWIN GUARD (the port-only guards in PORT_ONLY_GUARDS have their own tests; the function name keeps `seventeen` because the twin goldens are keyed on it), each driven EMPTY rather than absent, and each blanking the variable the value really comes from rather than the name the guard prints."""
    # The config server key is the port's own sixteenth guard; the twin has no golden for it, and `test_an_empty_config_server_key_is_refused_by_its_worker_key` drives it.
    demanded = tuple(name for name in port.REQUIRED_NONEMPTY if name not in PORT_ONLY_GUARDS)
    assert len(demanded) == 14
    for name in demanded:
        case = tmp_path / f"guard-{name}"
        case.mkdir()
        old, new, old_calls, new_calls = run_both(case, **{GUARD_SOURCE[name]: ""})
        assert old.returncode == 1, f"{name}: the twin accepted an empty value"
        assert old.stdout == ""
        assert old.stderr == (
            f"set-account-worker-secrets.sh: {name} is EMPTY for "
            "WORKER_NAME=rediacc-account-eu TARGET=stable SUFFIX=EU.\n"
            "  The Worker's schema accepts an empty value and silently disables the feature it\n"
            "  drives, so this refuses to deploy instead. Check the secret store for that name.\n"
        )
        assert old_calls == "", f"{name}: a refused run still called wrangler"
        _assert_agree(old, new, f"guard-{name}", old_calls, new_calls)


def test_the_first_empty_guard_wins_and_the_rest_never_run(tmp_path: pathlib.Path) -> None:
    blanks = dict.fromkeys(GUARD_SOURCE.values(), "")
    old, new, old_calls, new_calls = run_both(tmp_path, **blanks)
    assert old.stderr.startswith(
        "set-account-worker-secrets.sh: ACCOUNT_ED25519_PUBLIC_KEY is EMPTY"
    )
    assert old.stderr.count("is EMPTY") == 1
    _assert_agree(old, new, "first-guard-wins", old_calls, new_calls)


def test_missing_jq_refuses_before_anything_else(tmp_path: pathlib.Path) -> None:
    old, new, old_calls, new_calls = run_both(tmp_path, drop="jq")
    assert old.returncode == 1
    assert old.stderr == "✗ Required command 'jq' is not available\n"
    assert old_calls == ""
    _assert_agree(old, new, "no-jq", old_calls, new_calls)


def test_missing_npx_refuses_after_jq(tmp_path: pathlib.Path) -> None:
    old, new, old_calls, new_calls = run_both(tmp_path, drop="npx")
    assert old.returncode == 1
    assert old.stderr == "✗ Required command 'npx' is not available\n"
    _assert_agree(old, new, "no-npx", old_calls, new_calls)


def test_the_tool_checks_run_before_the_three_control_variables(tmp_path: pathlib.Path) -> None:
    old, new, old_calls, new_calls = run_both(
        tmp_path, drop="jq", drop_env=("WORKER_NAME", "TARGET", "SUFFIX")
    )
    assert old.stderr == "✗ Required command 'jq' is not available\n"
    _assert_agree(old, new, "tools-first", old_calls, new_calls)


def test_divergence_a_the_three_control_variables_are_bashs_own_refusals(
    tmp_path: pathlib.Path,
) -> None:
    """THE FIRST DIVERGENCE, ASSERTED IN BOTH DIRECTIONS SO IT CANNOT BE "FIXED" BY ACCIDENT. bash names its own FILE and LINE NUMBER and then the twin's message, which already begins with the script name, so the name is printed TWICE. The port prints the `VAR: message` half. Same stream, same status, no call from either side."""
    lines = {"WORKER_NAME": 106, "TARGET": 107, "SUFFIX": 108}
    for name, line in lines.items():
        case = tmp_path / f"missing-{name}"
        case.mkdir()
        old, new, old_calls, new_calls = run_both(case, drop_env=(name,))
        expected = f"{name}: set-account-worker-secrets.sh: {name} must be set"
        assert old.returncode == new.returncode == 1
        assert old.stderr.endswith(f"line {line}: {as_twin(expected)}\n"), old.stderr
        assert old.stderr.startswith(str(TWIN)), "bash stopped naming its own file"
        assert new.stderr == expected.replace("set-account-worker-secrets.sh", port.SELF) + "\n"
        assert old.stderr != new.stderr
        assert old.stdout == new.stdout == ""
        assert old_calls == new_calls == ""


def test_the_first_missing_control_variable_wins(tmp_path: pathlib.Path) -> None:
    """ORDER IS OBSERVABLE for the three `:?` refusals too: with all three gone, both sides name WORKER_NAME and stop. The expected line is a LITERAL rather than `port.MISSING_MESSAGES[0]`, because reading the order out of the port is how a reordered tuple passes its own test."""
    old, new, old_calls, new_calls = run_both(
        tmp_path, drop_env=("WORKER_NAME", "TARGET", "SUFFIX")
    )
    assert old.returncode == new.returncode == 1
    assert old.stderr.endswith("WORKER_NAME must be set\n")
    assert (
        new.stderr
        == "WORKER_NAME: rediacc_ci.deploy.set_account_worker_secrets: WORKER_NAME must be set\n"
    )
    assert old.stderr.count("must be set") == new.stderr.count("must be set") == 1
    assert old_calls == new_calls == ""


def test_an_empty_control_variable_refuses_exactly_as_an_absent_one(
    tmp_path: pathlib.Path,
) -> None:
    """`:?` IS AN UNSET-OR-EMPTY TEST. A port checking `"TARGET" in os.environ` would sail past this and deploy the edge shape to a stable Worker."""
    for name, message in port.MISSING_MESSAGES:
        case = tmp_path / f"empty-{name}"
        case.mkdir()
        old, new, old_calls, new_calls = run_both(case, **{name: ""})
        assert old.returncode == new.returncode == 1
        assert new.stderr == message + "\n"
        assert old.stderr.endswith(as_twin(message) + "\n")
        assert old_calls == new_calls == "", f"{name}: an empty value still reached wrangler"


def test_divergence_b_a_suffix_that_is_not_an_identifier(tmp_path: pathlib.Path) -> None:
    """THE SECOND DIVERGENCE. `${!var}` refuses a constructed name bash cannot
    parse, and the SES key is the first indirection reached. Both sides exit 1 with the same sentence; only bash's file-and-line prefix differs."""
    cases = (("edge", "AWS_SES_ACCESS_KEY_ID_EU-1", 124),)
    for target, name, line in cases:
        case = tmp_path / f"badsuffix-{target}"
        case.mkdir()
        old, new, old_calls, new_calls = run_both(case, TARGET=target, SUFFIX="EU-1")
        assert old.returncode == new.returncode == 1
        assert old.stderr == f"{TWIN}: line {line}: {name}: invalid variable name\n"
        assert new.stderr == f"{name}: invalid variable name\n"
        assert old.stdout == new.stdout == ""
        assert old_calls == new_calls == ""


def test_divergence_b_an_array_subscript_suffix_is_the_one_shape_not_reproduced(
    tmp_path: pathlib.Path,
) -> None:
    """THE COROLLARY, NAMED RATHER THAN HIDDEN AND MEASURED RATHER THAN REASONED
    ABOUT. bash accepts an ARRAY REFERENCE as the target of `${!var}`, and a
    SCALAR answers to subscript 0, so `SUFFIX=EU[0]` reads
    `AWS_SES_ACCESS_KEY_ID_EU[0]`, which is the EU credential itself: the twin DEPLOYS, exit 0, with a perfectly ordinary document. The port refuses.

    Unreachable in production, since SUFFIX is `regions.json`'s `secretSuffix`, one of EU / US / ASIA. Asserted so a later reader finds the divergence written down instead of discovering it, and so nobody "fixes" the identifier rule without reading this. It is also the safe direction: the port refuses where the twin would deploy."""
    old, new, old_calls, new_calls = run_both(tmp_path, TARGET="edge", SUFFIX="EU[0]")
    assert old.returncode == 0, "bash no longer resolves the subscript form"
    assert "invalid variable name" not in old.stderr
    assert '"AWS_SES_ACCESS_KEY_ID": "sk-eu"' in document(old_calls), (
        "the subscript resolved to something other than the scalar's own value"
    )
    assert new.returncode == 1
    assert new.stderr == "AWS_SES_ACCESS_KEY_ID_EU[0]: invalid variable name\n"
    assert new_calls == "", "the port must not call wrangler when it refuses"


def test_a_wrangler_failure_ends_the_run_with_its_status(tmp_path: pathlib.Path) -> None:
    """PIPEFAIL, the right-hand half, and the reason the twin's header says `-uo pipefail` were added: a jq failure used to be hidden because wrangler's status won."""
    old, new, old_calls, new_calls = run_both(tmp_path, FAKE_NPX_RC="7")
    assert old.returncode == 7
    assert old.stderr == "wrangler: failed to set secrets\n"
    assert old.stdout == ""
    _assert_agree(old, new, "wrangler-fails", old_calls, new_calls)


def test_a_value_with_quotes_and_newlines_survives_intact(tmp_path: pathlib.Path) -> None:
    awkward = {"SELLER_ADDRESS_LINE1": 'a"b\nc\\d', "SELLER_CITY": "wh\tsec"}
    old, new, old_calls, new_calls = run_both(tmp_path, **awkward)
    doc = document(old_calls)
    assert '"SELLER_ADDRESS_LINE1": "a\\"b\\nc\\\\d"' in doc
    assert '"SELLER_CITY": "wh\\tsec"' in doc
    _assert_agree(old, new, "escaping", old_calls, new_calls)


def test_a_non_ascii_secret_is_byte_identical_through_both(tmp_path: pathlib.Path) -> None:
    """WHY `jq` IS CALLED RATHER THAN REIMPLEMENTED: `json.dumps` would emit `\\uXXXX` here and jq emits raw UTF-8. A secret is opaque bytes chosen by someone else."""
    old, new, old_calls, new_calls = run_both(tmp_path, SELLER_CITY="Zürich \x7f")
    assert '"SELLER_CITY": "Zürich \\u007f"' in document(old_calls)
    _assert_agree(old, new, "non-ascii", old_calls, new_calls)


def test_the_keys_with_no_plain_source_name_are_the_twelve_the_comment_lists() -> None:
    """Review 464878df.1 and .2: nine computed values plus the three forensics values read under a constructed name have an empty third field, as the KEYS comment and the module docstring say."""
    empty = {key for key, _var, source in port.KEYS if not source}
    forensics = set(port.FORENSICS_PREFIXES)
    assert len(empty) == 12 + len(port.OAUTH_KEYS) + len(port.REPORT_KEY_NAMES)
    assert forensics <= empty
    assert set(port.OAUTH_KEYS) <= empty
    assert len(empty - forensics - set(port.OAUTH_KEYS) - set(port.REPORT_KEY_NAMES)) == 9


def test_the_three_sibling_scripts_are_not_the_same_script() -> None:
    """THE ASSUMPTION THAT WOULD PORT THIS ONE WRONG, refuted in one place. This is the only member of the family that decides anything, and every difference below is driven by a test above."""
    assert len(port.KEYS) == 43 + 8 + 2 + len(PORT_ONLY_SELLER_BANK)
    assert len(www.KEYS) == 21
    assert len(preview.KEYS) == 12
    assert len(port.REQUIRED_NONEMPTY) == 24 + 2
    assert not hasattr(port, "REQUIRED_NONEMPTY_STABLE")
    # 8c715164.2: the ten SELLER_* entries (the register name included) are optional here by design: the legal-entity profile and check_bws_map own their completeness, so none is in a non-empty guard list.
    assert not [n for n in port.REQUIRED_NONEMPTY if n.startswith("SELLER_")]
    assert "SELLER_REGISTER_NAME" in {key for key, _var, _src in port.KEYS}
    # Neither sibling has a conditional guard list, a channel, or a fan-in.
    assert not hasattr(www, "REQUIRED_NONEMPTY_STABLE")
    assert not hasattr(preview, "REQUIRED_NONEMPTY_STABLE")
    assert not hasattr(www, "SUFFIXED_PREFIXES")
    assert not hasattr(preview, "SUFFIXED_PREFIXES")
    # The explanation under a failed guard is www's, not the preview's.
    assert port.GUARD_EXPLANATION == www.GUARD_EXPLANATION
    assert port.GUARD_EXPLANATION != preview.GUARD_EXPLANATION
    # The four backup-plane keys are this script's alone.
    backup = [key for key, _var, _source in port.KEYS if key.startswith("ACCOUNT_BACKUP_S3_")]
    assert len(backup) == 4
    assert not [key for key, _var in www.KEYS if key.startswith("ACCOUNT_BACKUP_")]
    # OBS_OTLP_CREDENTIALS too: neither sibling carries telemetry credentials.
    assert "OBS_OTLP_CREDENTIALS" in [key for key, _var, _source in port.KEYS]
    assert "OBS_OTLP_CREDENTIALS" not in [key for key, _var in www.KEYS]


def test_the_guard_label_defect_has_no_third_occurrence(tmp_path: pathlib.Path) -> None:
    """`set-preview-worker-secrets.sh:53` prints `WORKER_NAME=` for a script whose
    variable is `WORKER`, inherited verbatim from the www twin. This twin really does have WORKER_NAME, and prints TARGET and SUFFIX beside it, so every label in its guard message names a variable it holds."""
    assert preview.GUARD_LABEL_SAYS_WORKER_NAME
    assert "WORKER_NAME" not in preview.__doc__.split("K=5 LEDGER")[0].split("1. THE GUARD")[0]
    old, new, old_calls, new_calls = run_both(tmp_path, ROOT_EMAIL="")
    for label in ("WORKER_NAME=rediacc-account-eu", "TARGET=stable", "SUFFIX=EU"):
        assert label in old.stderr, f"{label} is no longer in the guard message"
    _assert_agree(old, new, "guard-labels", old_calls, new_calls)


def test_pure_helpers() -> None:
    assert port.SELF == "rediacc_ci.deploy.set_account_worker_secrets"

    # apply_jurisdiction, all four arms.
    plain = R2_ENDPOINT
    assert port.apply_jurisdiction(plain, "") == plain
    assert port.apply_jurisdiction(plain, "eu") == "https://acct.eu.r2.cloudflarestorage.com"
    labelled = "https://acct.eu.r2.cloudflarestorage.com"
    assert port.apply_jurisdiction(labelled, "eu") == labelled
    assert port.apply_jurisdiction("https://s3.amazonaws.com", "eu") == "https://s3.amazonaws.com"

    # indirect, both outcomes.
    assert port.indirect({"OBS_OTLP_CREDENTIALS_US": "v"}, "OBS_OTLP_CREDENTIALS", "US") == "v"
    assert port.indirect({}, "OBS_OTLP_CREDENTIALS", "US") == ""
    with pytest.raises(port.ScriptRefusalError) as caught:
        port.indirect({}, "OBS_OTLP_CREDENTIALS", "U-S")
    assert caught.value.lines == ["OBS_OTLP_CREDENTIALS_U-S: invalid variable name"]
    assert caught.value.code == 1

    argv = port.jq_argv()
    assert argv[0] == "jq"
    assert len(argv) == 2, "the program only; the values travel on stdin"
    assert argv[-1].startswith("{ACCOUNT_ED25519_PUBLIC_KEY: .ed25519_pub")
    assert argv[-1].endswith("OAUTH_MICROSOFT_CLIENT_SECRET: .oauth_microsoft_secret}")
    document = json.loads(port.jq_input({"seller_city": "Delft"}))
    assert list(document) == [var for _key, var, _source in port.KEYS]
    assert document["seller_city"] == "Delft"
    assert document["ed25519_pub"] == "", "an absent value is the empty string"

    assert port.wrangler_argv("rediacc-account-us") == [
        "npx",
        "--no-install",
        "wrangler",
        "secret",
        "bulk",
        "--name",
        "rediacc-account-us",
    ]

    guard = port.GuardError("OBS_OTLP_CREDENTIALS", "w", "stable", "US")
    assert guard.lines[0] == (
        "rediacc_ci.deploy.set_account_worker_secrets: OBS_OTLP_CREDENTIALS is EMPTY for "
        "WORKER_NAME=w TARGET=stable SUFFIX=US."
    )
    assert len(guard.lines) == 3


def test_planted_defect_is_caught(tmp_path: pathlib.Path) -> None:
    """ANTI-VACUITY, planted on THE DECISION rather than on a key: the mutant picks the EDGE bucket on the stable channel. That is the exact defect the twin's header records as already having happened once in the other direction (one global bucket secret against six per-region bindings), and it is invisible everywhere a reader would look -- exit 0 on both sides, the same
    stdout, the same empty stderr. Only the document shows it. Driven red, then the source is confirmed byte-identical and green again."""
    original = PORT.read_text(encoding="utf-8")
    mutated = original.replace(
        "    bucket_var = BUCKET_VAR_STABLE if target == STABLE else BUCKET_VAR_EDGE\n",
        "    bucket_var = BUCKET_VAR_EDGE\n",
        1,
    )
    assert mutated != original, "the line this plant targets is no longer present verbatim"
    mutant = tmp_path / "mutant.py"
    mutant.write_text(mutated, encoding="utf-8")

    old, old_calls = _run(TWIN, tmp_path)
    bad, bad_calls = _run(mutant, tmp_path)
    assert bad.returncode == old.returncode == 0, (
        "the plant is invisible in the exit code, which is why the document is compared"
    )
    assert bad.stdout == old.stdout, "the plant is invisible on stdout"
    assert bad.stderr == old.stderr, (
        "the plant is invisible on stderr too: this script says nothing when it works"
    )
    assert '"ACCOUNT_BACKUP_S3_BUCKET": "rediacc-backups-eu"' in document(old_calls)
    assert '"ACCOUNT_BACKUP_S3_BUCKET": "edge-rediacc-backups-eu"' in document(bad_calls)
    assert (
        hashlib.sha256(document(bad_calls).encode()).hexdigest()
        != hashlib.sha256(document(old_calls).encode()).hexdigest()
    )

    _good, good_calls = _run(PORT, tmp_path)
    assert good_calls == old_calls, "restored port no longer agrees with the twin"
    assert PORT.read_text(encoding="utf-8") == original, (
        "port source must be restored byte-identical"
    )


# Shapes the Worker's JSON.parse at private/account/src/routes/telemetry.ts would turn into {otlp: null}. The first is the one that shipped: base64 `user:pass`, which the store held for all three regions until 2026-09-24.
BAD_OTLP_SHAPES = {
    "base64-user-pass": "dS1ldTpwLWV1",
    "plain-user-pass": "u-eu:p-eu",
    "json-missing-pass": '{"user":"u-eu"}',
    "json-number-user": '{"user":1,"pass":"p-eu"}',
    "json-array": '["u-eu","p-eu"]',
    "json-string": '"u-eu:p-eu"',
    "two-documents": '{"user":"u","pass":"p"} {"user":"u","pass":"p"}',
}


@pytest.mark.parametrize("label", sorted(BAD_OTLP_SHAPES))
def test_an_otlp_value_the_worker_cannot_parse_is_refused(
    tmp_path: pathlib.Path, label: str
) -> None:
    """NON-EMPTY AND WRONG is the case the seventeen guards cannot see. Refused on both sides with the same three lines, no wrangler call, and the value itself appears in neither stream: jq's parse error quotes its input, which is why both sides discard jq's stderr."""
    bad = BAD_OTLP_SHAPES[label]
    old, new, old_calls, new_calls = run_both(tmp_path, OBS_OTLP_CREDENTIALS_EU=bad)
    assert old.returncode == 1, f"{label}: the twin accepted a value the Worker cannot parse"
    assert old.stdout == ""
    assert old.stderr == (
        'set-account-worker-secrets.sh: OBS_OTLP_CREDENTIALS is not a JSON {"user","pass"} '
        "object for WORKER_NAME=rediacc-account-eu TARGET=stable SUFFIX=EU.\n"
        "  The Worker JSON.parses it and serves {otlp: null} for any other shape, so telemetry\n"
        "  goes dark silently. Re-mint it with ./run.sh rotation rotate otlp-<region>.\n"
    )
    assert bad not in old.stderr, f"{label}: the twin echoed the value"
    assert bad not in new.stderr, f"{label}: the port echoed the value"
    assert old_calls == "", f"{label}: a refused run still called wrangler"
    _assert_agree(old, new, f"otlp-shape-{label}", old_calls, new_calls)


def test_the_otlp_shape_guard_runs_after_the_empty_guards(tmp_path: pathlib.Path) -> None:
    """An EMPTY value still reports as EMPTY, not as the wrong shape: the shape guard is the last refusal before the document is built."""
    old, new, old_calls, new_calls = run_both(tmp_path, OBS_OTLP_CREDENTIALS_EU="")
    assert "OBS_OTLP_CREDENTIALS is EMPTY" in old.stderr
    assert "not a JSON" not in old.stderr
    _assert_agree(old, new, "otlp-empty-before-shape", old_calls, new_calls)


def test_the_otlp_shape_filter_is_the_argv_tail() -> None:
    """The jq program the port runs is the one `JSON_SHAPE_FILTER` names; the bad-shape cases above prove it agrees with the frozen twin."""
    assert port.json_shape_argv() == ["jq", "-e", "-R", "-s", port.JSON_SHAPE_FILTER]


def test_planted_otlp_shape_defect_is_caught(tmp_path: pathlib.Path) -> None:
    """ANTI-VACUITY for the shape guard: a mutant port with the `check_json_shape` call removed ships the base64 value that disabled telemetry in every region, exits 0 and calls wrangler with it, while the twin refuses. The source is then confirmed byte-identical and the restored port agrees with the twin again."""
    bad = BAD_OTLP_SHAPES["base64-user-pass"]
    original = PORT.read_text(encoding="utf-8")
    mutated = original.replace("        check_json_shape(values, env)\n", "", 1)
    assert mutated != original, "the line this plant targets is no longer present verbatim"
    mutant = tmp_path / "mutant.py"
    mutant.write_text(mutated, encoding="utf-8")

    old, old_calls = _run(TWIN, tmp_path, OBS_OTLP_CREDENTIALS_EU=bad)
    bad_run, bad_calls = _run(mutant, tmp_path, OBS_OTLP_CREDENTIALS_EU=bad)
    assert old.returncode == 1
    assert old_calls == ""
    assert bad_run.returncode == 0, "the mutant should have shipped the unparseable value"
    assert f'"OBS_OTLP_CREDENTIALS": "{bad}"' in document(bad_calls)

    good, good_calls = _run(PORT, tmp_path, OBS_OTLP_CREDENTIALS_EU=bad)
    _assert_agree(old, good, "otlp-shape-restored", old_calls, good_calls)
    assert PORT.read_text(encoding="utf-8") == original, (
        "port source must be restored byte-identical"
    )


# ---------------------------------------------------------------- the backup key pair follows the channel (port only)
#
# agent/plans/PLAN-backup-credential-isolation.md B2. The twin read ONE unsuffixed pair for every Worker, so it has nothing to say about these cases: each drives the port with the raw names (`translate=False`) and asserts the recorded document or the refusal directly.

STABLE_PAIR = {
    "ACCOUNT_BACKUP_S3_ACCESS_KEY_ID_STABLE": "bk-stable",
    "ACCOUNT_BACKUP_S3_SECRET_ACCESS_KEY_STABLE": "bs-stable",
}
EDGE_PAIR = {
    "ACCOUNT_BACKUP_S3_ACCESS_KEY_ID_EDGE": "bk-edge",
    "ACCOUNT_BACKUP_S3_SECRET_ACCESS_KEY_EDGE": "bs-edge",
}


def _port_raw(tmp_path: pathlib.Path, **extra: str):
    """The port with the fixture's retired pair removed, unless the case sets it itself. The run's own channel's config server key is supplied unless the case names one."""
    drop = tuple(name for name in RETIRED_PAIR if name not in extra)
    if not any(name.startswith(port.CONFIG_KEY_PREFIX + "_") for name in extra):
        channel = "STABLE" if extra.get("TARGET", FIXTURE_ENV["TARGET"]) == port.STABLE else "EDGE"
        extra = {"ACCOUNT_CONFIG_SERVER_KEY_EU_" + channel: CONFIG_KEY, **extra}
    if not any(name.startswith(port.BACKUP_KEK_PREFIX + "_") for name in extra):
        channel = "STABLE" if extra.get("TARGET", FIXTURE_ENV["TARGET"]) == port.STABLE else "EDGE"
        extra = {"ACCOUNT_BACKUP_STORE_KEK_EU_" + channel: KEK_VALUE, **extra}
    suffix = extra.get("SUFFIX", FIXTURE_ENV["SUFFIX"])
    for report_name in port.REPORT_KEY_NAMES:
        extra = {"%s_%s" % (report_name, suffix): "r" * 8, **extra}
    return _run_env(PORT, tmp_path, "", drop, extra, translate=False)


def test_stable_takes_the_stable_pair_and_edge_takes_the_edge_pair(tmp_path: pathlib.Path) -> None:
    for target, pair, want in (
        ("stable", STABLE_PAIR, ("bk-stable", "bs-stable")),
        ("edge", EDGE_PAIR, ("bk-edge", "bs-edge")),
        (
            "Stable",
            EDGE_PAIR,
            ("bk-edge", "bs-edge"),
        ),  # not `stable` is the edge channel, as for the bucket
    ):
        case = tmp_path / ("pair-" + target)
        case.mkdir()
        proc, calls = _port_raw(case, TARGET=target, **pair)
        assert proc.returncode == 0, proc.stderr
        doc = document(calls)
        assert '"ACCOUNT_BACKUP_S3_ACCESS_KEY_ID": "%s"' % want[0] in doc
        assert '"ACCOUNT_BACKUP_S3_SECRET_ACCESS_KEY": "%s"' % want[1] in doc


@pytest.mark.parametrize(
    ("target", "pair", "stray"),
    [
        ("stable", STABLE_PAIR, {"ACCOUNT_BACKUP_S3_ACCESS_KEY_ID_EDGE": "bk-edge"}),
        ("stable", STABLE_PAIR, {"ACCOUNT_BACKUP_S3_SECRET_ACCESS_KEY_EDGE": "bs-edge"}),
        ("edge", EDGE_PAIR, {"ACCOUNT_BACKUP_S3_ACCESS_KEY_ID_STABLE": "bk-stable"}),
        ("edge", EDGE_PAIR, {"ACCOUNT_BACKUP_S3_SECRET_ACCESS_KEY_STABLE": "bs-stable"}),
    ],
)
def test_the_other_channels_pair_is_refused(
    tmp_path: pathlib.Path, target: str, pair: dict[str, str], stray: dict[str, str]
) -> None:
    """A second credential in the environment is refused by NAME before anything is pushed, and no value is echoed."""
    proc, calls = _port_raw(tmp_path, TARGET=target, **pair, **stray)
    assert proc.returncode == 1
    assert calls == "", "a refused run still called wrangler"
    (name,) = stray
    first = proc.stderr.splitlines()[0]
    assert first.startswith("%s: TARGET=%s takes its backup key pair from" % (port.SELF, target))
    assert first.endswith("%s is also set." % name)
    for value in (*pair.values(), *stray.values()):
        assert value not in proc.stderr
        assert value not in proc.stdout


def test_the_unsuffixed_pair_is_never_read(tmp_path: pathlib.Path) -> None:
    """The fixture's unsuffixed pair, untranslated and with no channel pair: the port does not read it, so the run stops at the empty-key guard and pushes nothing."""
    proc, calls = _run_env(PORT, tmp_path, "", (), {}, translate=False)
    assert proc.returncode == 1
    assert calls == ""
    assert "ACCOUNT_BACKUP_S3_ACCESS_KEY_ID is EMPTY for" in proc.stderr


def test_an_empty_own_pair_is_the_ordinary_guard(tmp_path: pathlib.Path) -> None:
    """With only the OTHER channel's names absent and the own pair blank, the refusal is the Worker-key guard it always was."""
    proc, calls = _port_raw(tmp_path, TARGET="edge", **dict.fromkeys(EDGE_PAIR, ""))
    assert proc.returncode == 1
    assert calls == ""
    assert "ACCOUNT_BACKUP_S3_ACCESS_KEY_ID is EMPTY for" in proc.stderr


def _pair_for(target: str) -> dict[str, str]:
    return STABLE_PAIR if target == "stable" else EDGE_PAIR


CONFIG_STABLE = "ACCOUNT_CONFIG_SERVER_KEY_EU_STABLE"
CONFIG_EDGE = "ACCOUNT_CONFIG_SERVER_KEY_EU_EDGE"


def test_the_config_server_key_is_pushed_under_the_worker_name(tmp_path: pathlib.Path) -> None:
    """The vault name carries region and channel; the Worker secret is `ACCOUNT_CONFIG_SERVER_KEY` and nothing else, never `CONFIG_SERVER_KEY`."""
    for target, name, other in (
        ("stable", CONFIG_STABLE, CONFIG_EDGE),
        ("edge", CONFIG_EDGE, CONFIG_STABLE),
    ):
        case = tmp_path / target
        case.mkdir()
        proc, calls = _port_raw(case, TARGET=target, **_pair_for(target), **{name: "key-" + target})
        assert proc.returncode == 0, proc.stderr
        doc = json.loads(document(calls))
        assert doc["ACCOUNT_CONFIG_SERVER_KEY"] == "key-" + target
        assert "CONFIG_SERVER_KEY" not in doc
        assert other not in doc
        assert name not in doc


def test_the_config_server_key_follows_the_region(tmp_path: pathlib.Path) -> None:
    """Another region's name is not read: with SUFFIX=US the EU name is ignored and the US one is pushed."""
    proc, calls = _port_raw(
        tmp_path,
        SUFFIX="US",
        **STABLE_PAIR,
        AWS_SES_ACCESS_KEY_ID_US="sk-us",
        AWS_SES_SECRET_ACCESS_KEY_US="ss-us",
        OBS_OTLP_CREDENTIALS_US='{"user":"u","pass":"p"}',
        ACCOUNT_CONFIG_SERVER_KEY_US_STABLE="key-us",
        ACCOUNT_CONFIG_SERVER_KEY_EU_STABLE="key-eu",
        ACCOUNT_BACKUP_STORE_KEK_US_STABLE=KEK_VALUE,
    )
    assert proc.returncode == 0, proc.stderr
    assert json.loads(document(calls))["ACCOUNT_CONFIG_SERVER_KEY"] == "key-us"


@pytest.mark.parametrize(
    ("target", "own", "stray"),
    [("stable", CONFIG_STABLE, CONFIG_EDGE), ("edge", CONFIG_EDGE, CONFIG_STABLE)],
)
def test_the_other_channels_config_server_key_is_refused(
    tmp_path: pathlib.Path, target: str, own: str, stray: str
) -> None:
    """The other channel's name for the region is refused by NAME before anything is pushed, and no value is echoed."""
    proc, calls = _port_raw(
        tmp_path, TARGET=target, **_pair_for(target), **{own: "own-value", stray: "stray-value"}
    )
    assert proc.returncode == 1
    assert calls == "", "a refused run still called wrangler"
    first = proc.stderr.splitlines()[0]
    assert first.startswith(
        "%s: TARGET=%s takes its config server key from %s only" % (port.SELF, target, own)
    )
    assert first.endswith("%s is also set." % stray)
    for value in ("own-value", "stray-value"):
        assert value not in proc.stderr
        assert value not in proc.stdout


@pytest.mark.parametrize("target", ["stable", "edge"])
def test_an_empty_config_server_key_is_refused_by_its_worker_key(
    tmp_path: pathlib.Path, target: str
) -> None:
    """An empty own name is the ordinary guard, naming the Worker key; it is demanded on both channels."""
    name = CONFIG_STABLE if target == "stable" else CONFIG_EDGE
    proc, calls = _port_raw(tmp_path, TARGET=target, **_pair_for(target), **{name: ""})
    assert proc.returncode == 1
    assert calls == ""
    assert "ACCOUNT_CONFIG_SERVER_KEY is EMPTY for" in proc.stderr
    # The printed Worker key is not a store name, so the refusal names the store entry too.
    assert "Its store entry is %s." % name in proc.stderr
    assert "ACCOUNT_CONFIG_SERVER_KEY" in port.REQUIRED_NONEMPTY


KEK_STABLE = "ACCOUNT_BACKUP_STORE_KEK_EU_STABLE"
KEK_EDGE = "ACCOUNT_BACKUP_STORE_KEK_EU_EDGE"


def test_the_backup_store_kek_is_pushed_under_the_worker_name(tmp_path: pathlib.Path) -> None:
    """The vault name carries region and channel; the Worker secret is `ACCOUNT_BACKUP_STORE_KEK` and nothing else."""
    for target, name, other in (
        ("stable", KEK_STABLE, KEK_EDGE),
        ("edge", KEK_EDGE, KEK_STABLE),
    ):
        case = tmp_path / target
        case.mkdir()
        proc, calls = _port_raw(case, TARGET=target, **_pair_for(target), **{name: "kek-" + target})
        assert proc.returncode == 0, proc.stderr
        doc = json.loads(document(calls))
        assert doc["ACCOUNT_BACKUP_STORE_KEK"] == "kek-" + target
        assert other not in doc
        assert name not in doc


def test_the_backup_store_kek_follows_the_region(tmp_path: pathlib.Path) -> None:
    """With SUFFIX=US the EU name is ignored and the US one is pushed."""
    proc, calls = _port_raw(
        tmp_path,
        SUFFIX="US",
        **STABLE_PAIR,
        AWS_SES_ACCESS_KEY_ID_US="sk-us",
        AWS_SES_SECRET_ACCESS_KEY_US="ss-us",
        OBS_OTLP_CREDENTIALS_US='{"user":"u","pass":"p"}',
        ACCOUNT_CONFIG_SERVER_KEY_US_STABLE="key-us",
        ACCOUNT_BACKUP_STORE_KEK_US_STABLE="kek-us",
        ACCOUNT_BACKUP_STORE_KEK_EU_STABLE="kek-eu",
    )
    assert proc.returncode == 0, proc.stderr
    assert json.loads(document(calls))["ACCOUNT_BACKUP_STORE_KEK"] == "kek-us"


@pytest.mark.parametrize(
    ("target", "own", "stray"),
    [("stable", KEK_STABLE, KEK_EDGE), ("edge", KEK_EDGE, KEK_STABLE)],
)
def test_the_other_channels_backup_store_kek_is_refused(
    tmp_path: pathlib.Path, target: str, own: str, stray: str
) -> None:
    proc, calls = _port_raw(
        tmp_path, TARGET=target, **_pair_for(target), **{own: "own-value", stray: "stray-value"}
    )
    assert proc.returncode == 1
    assert calls == ""
    first = proc.stderr.splitlines()[0]
    assert first.startswith(
        "%s: TARGET=%s takes its backup store KEK from %s only" % (port.SELF, target, own)
    )
    assert first.endswith("%s is also set." % stray)
    for value in ("own-value", "stray-value"):
        assert value not in proc.stderr
        assert value not in proc.stdout


@pytest.mark.parametrize("target", ["stable", "edge"])
def test_an_empty_backup_store_kek_is_refused_by_its_worker_key(
    tmp_path: pathlib.Path, target: str
) -> None:
    name = KEK_STABLE if target == "stable" else KEK_EDGE
    proc, calls = _port_raw(tmp_path, TARGET=target, **_pair_for(target), **{name: ""})
    assert proc.returncode == 1
    assert calls == ""
    assert "ACCOUNT_BACKUP_STORE_KEK is EMPTY for" in proc.stderr
    assert "Its store entry is %s." % name in proc.stderr
    assert port.REQUIRED_NONEMPTY.count("ACCOUNT_BACKUP_STORE_KEK") == 1
    # The first empty entry ends the run, so the position is observable: the KEK follows the config server key and precedes the four addresses.
    order = port.REQUIRED_NONEMPTY
    assert (
        order.index("ACCOUNT_CONFIG_SERVER_KEY") + 1
        == order.index("ACCOUNT_BACKUP_STORE_KEK")
        == order.index("CONTACT_FROM_EMAIL") - 1
    )


def test_the_free_license_hmac_key_is_pushed_and_demanded(tmp_path: pathlib.Path) -> None:
    """Port-only: the Worker key is pushed under its own name, and an empty value is refused with no wrangler call and no value in either stream."""
    ok, calls = _port_raw(tmp_path, **_pair_for("stable"))
    assert ok.returncode == 0, ok.stderr
    assert json.loads(document(calls))["FREE_LICENSE_HMAC_KEY"] == "hm"
    refused = tmp_path / "refused"
    refused.mkdir()
    proc, calls = _port_raw(refused, **_pair_for("stable"), FREE_LICENSE_HMAC_KEY="")
    assert proc.returncode == 1
    assert calls == ""
    assert "FREE_LICENSE_HMAC_KEY is EMPTY for" in proc.stderr
    assert port.REQUIRED_NONEMPTY.count("FREE_LICENSE_HMAC_KEY") == 1


def test_the_free_budget_key_is_pushed_and_demanded(tmp_path: pathlib.Path) -> None:
    """Port-only (PLAN-sma-executor-cost EC11): the executor route's free-budget HMAC key is pushed under its own name, and an empty value is refused with no wrangler call, since the Worker would refuse every free-eligible org's route."""
    ok, calls = _port_raw(tmp_path, **_pair_for("stable"))
    assert ok.returncode == 0, ok.stderr
    assert json.loads(document(calls))["FREE_BUDGET_KEY"] == "fb"
    refused = tmp_path / "refused"
    refused.mkdir()
    proc, calls = _port_raw(refused, **_pair_for("stable"), FREE_BUDGET_KEY="")
    assert proc.returncode == 1
    assert calls == ""
    assert "FREE_BUDGET_KEY is EMPTY for" in proc.stderr
    assert port.REQUIRED_NONEMPTY.count("FREE_BUDGET_KEY") == 1


@pytest.mark.parametrize("name", ["ACCOUNT_AE_READ_TOKEN", "CLOUDFLARE_ACCOUNT_ID"])
def test_the_analytics_engine_guards_are_pushed_and_demanded(
    tmp_path: pathlib.Path, name: str
) -> None:
    """Port-only (review a3adea22.1): the value is pushed under its own name, and an empty one is refused with no wrangler call, the name on stderr and nothing on stdout."""
    ok, calls = _port_raw(tmp_path, **_pair_for("stable"))
    assert ok.returncode == 0, ok.stderr
    assert json.loads(document(calls))[name]
    refused = tmp_path / "refused"
    refused.mkdir()
    proc, calls = _port_raw(refused, **_pair_for("stable"), **{name: ""})
    assert proc.returncode == 1
    assert calls == ""
    assert "%s is EMPTY for" % name in proc.stderr
    assert proc.stdout == ""
    assert port.REQUIRED_NONEMPTY.count(name) == 1


def test_config_server_key_helper() -> None:
    assert port.config_server_key({CONFIG_STABLE: "k"}, "stable", "EU") == "k"
    assert port.config_server_key({CONFIG_EDGE: "k"}, "anything-else", "EU") == "k"
    assert port.config_server_key({}, "stable", "EU") == ""
    with pytest.raises(port.ScriptRefusalError):
        port.config_server_key({CONFIG_STABLE: "a", CONFIG_EDGE: "b"}, "edge", "EU")


def test_backup_pair_helper() -> None:
    assert port.backup_pair({**STABLE_PAIR, **dict.fromkeys(EDGE_PAIR, "")}, "stable") == (
        "bk-stable",
        "bs-stable",
    )
    assert port.backup_pair(EDGE_PAIR, "edge") == ("bk-edge", "bs-edge")
    with pytest.raises(port.ScriptRefusalError):
        port.backup_pair({**STABLE_PAIR, **EDGE_PAIR}, "stable")


# ---------------------------------------------------------------- no value on any child's argv (worklist #a2d19f74)


def test_no_secret_value_reaches_any_child_argv(monkeypatch: pytest.MonkeyPatch) -> None:
    """`argv` is visible in `ps` for the length of the call. The twin, and this port until #a2d19f74, passed all twenty-nine values to `jq --arg` and the OTLP value to the shape probe the same way. Every child this module starts is recorded here: jq runs for real, wrangler is answered by the recorder, and no sentinel value may appear in any argv while every one of them must reach wrangler's stdin."""
    sentinels = {
        name: "SENTINEL-%s-4b1d" % name.lower()
        for name in _as_port_env(FIXTURE_ENV)
        if name not in ("WORKER_NAME", "TARGET", "SUFFIX", "R2_JURISDICTION")
        and not name.startswith("BACKUP_BUCKET_")
    }
    sentinels["OBS_OTLP_CREDENTIALS_EU"] = (
        '{"user":"SENTINEL-otlp-user","pass":"SENTINEL-otlp-pass"}'
    )
    for name in (*RETIRED_PAIR, *port.BACKUP_PAIR_EDGE):
        monkeypatch.delenv(name, raising=False)
    for name, value in {**_as_port_env(FIXTURE_ENV), **sentinels}.items():
        monkeypatch.setenv(name, value)
    monkeypatch.setattr(port.common, "require_cmd", lambda *_a, **_k: "/bin/true")

    real_run = subprocess.run
    calls: list[tuple[list[str], object]] = []

    def recording_run(argv, **kw):
        calls.append((list(argv), kw.get("input")))
        if argv[0] == "npx":
            return subprocess.CompletedProcess(argv, 0)
        return real_run(argv, **kw)

    monkeypatch.setattr(port.subprocess, "run", recording_run)
    assert port.main([]) == 0
    assert [argv[0] for argv, _stdin in calls] == ["jq", "jq", "npx"], calls
    values = [*sentinels.values(), "SENTINEL-otlp-user", "SENTINEL-otlp-pass"]
    for argv, _stdin in calls:
        for value in values:
            assert not any(value in arg for arg in argv), "a secret value is on argv: %r" % argv[0]
    wrangler_stdin = str(calls[-1][1])
    for name, value in sentinels.items():
        if name != "OBS_OTLP_CREDENTIALS_EU":
            assert value in wrangler_stdin, "%s never reached wrangler's stdin" % name
    assert "SENTINEL-otlp-pass" in wrangler_stdin


def test_wrangler_starts_in_the_worker_directory(monkeypatch: pytest.MonkeyPatch) -> None:
    """Finding e69747ea: `npx --no-install wrangler` run from the caller's directory finds no pinned install ("npx canceled due to missing packages"); only workers/account carries it."""
    for name, value in _as_port_env(FIXTURE_ENV).items():
        monkeypatch.setenv(name, value)
    monkeypatch.setattr(port.common, "require_cmd", lambda *_a, **_k: "/bin/true")
    real_run = subprocess.run
    cwds: dict[str, object] = {}

    def recording_run(argv, **kw):
        cwds[argv[0]] = kw.get("cwd")
        if argv[0] == "npx":
            return subprocess.CompletedProcess(argv, 0)
        return real_run(argv, **kw)

    monkeypatch.setattr(port.subprocess, "run", recording_run)
    assert port.main([]) == 0
    assert cwds["npx"] == port.paths.repo_root() / "workers" / "account"
    assert (port.paths.repo_root() / "workers" / "account").is_dir()
    # THE CONTROL: jq, the left half of the pipe, still runs where the caller stands.
    assert cwds["jq"] is None


def test_the_seller_map_is_the_whole_legal_entity() -> None:
    """PLAN-terms-acceptance E2: the regional pusher sends every one of the ten separate SELLER_* entries the `legal-entity` profile requires, and each regional profile requires all ten, so an account Worker never renders a partial contracting party. A map or profile one name short is red here, by that name."""
    supply = json.loads((ROOT / ".ci" / "config" / "secret-supply.json").read_text("utf-8"))
    # An optional value of the record is optional in the profile and still belongs to the contracting party.
    # A name no vault entry carries yet cannot stand in a profile (legal/entity.py).
    bound = set(OPTIONAL_VAULT_NAMES) - set(UNBOUND_VAULT_NAMES)
    entity = set(supply["consumers"]["legal-entity"]["required"]) | bound
    assert bound <= set(supply["consumers"]["legal-entity"]["optional"])
    assert len(entity) == 10
    assert "SELLER_REGISTER_NAME" in entity
    # The bank and invoice-footer keys are SELLER_* by name but not the contracting party: optional, outside the entity.
    seller = {
        key
        for key, _var, _source in port.KEYS
        if key.startswith("SELLER_") and key not in PORT_ONLY_SELLER_BANK
    }
    assert not set(PORT_ONLY_SELLER_BANK) & entity
    assert port.SELLER_BANK_KEYS == PORT_ONLY_SELLER_BANK == bws_env.SELLER_BANK_FIELDS
    assert set(PORT_ONLY_SELLER_BANK) <= {key for key, _var, _source in port.KEYS}
    assert seller == entity, "missing: %s, extra: %s" % (
        sorted(entity - seller),
        sorted(seller - entity),
    )
    for key, _var, source in port.KEYS:
        if key.startswith("SELLER_"):
            assert source == key, "%s is read under its own name" % key
    for region in ("eu", "us", "asia"):
        required = set(supply["consumers"]["account-secrets-%s" % region]["required"])
        assert entity <= required, "account-secrets-%s lacks %s" % (
            region,
            sorted(entity - required),
        )


@pytest.mark.parametrize("name", PORT_ONLY_ADDRESSES)
def test_the_contact_and_alerts_addresses_are_pushed_and_demanded(
    tmp_path: pathlib.Path, name: str
) -> None:
    """Port-only (PLAN-email-sender-separation E1): each address reaches the Worker under its own name, and an empty one is refused with no wrangler call, the name on stderr and nothing on stdout. The cloud deploy never lets the on-prem fallback hide a missing address."""
    ok, calls = _port_raw(tmp_path, **_pair_for("stable"))
    assert ok.returncode == 0, ok.stderr
    assert json.loads(document(calls))[name] == FIXTURE_ENV[name]
    refused = tmp_path / "refused"
    refused.mkdir()
    proc, calls = _port_raw(refused, **_pair_for("stable"), **{name: ""})
    assert proc.returncode == 1
    assert calls == ""
    assert "%s is EMPTY for" % name in proc.stderr
    assert proc.stdout == ""
    assert port.REQUIRED_NONEMPTY.count(name) == 1


FORENSICS_EU = {
    "ACCOUNT_FORENSICS_S3_ENDPOINT_EU": "https://evidence.example.invalid",
    "ACCOUNT_FORENSICS_S3_ACCESS_KEY_ID_EU": "fkey-eu",
    "ACCOUNT_FORENSICS_S3_SECRET_ACCESS_KEY_EU": "fsecret-eu",
}


def test_the_forensics_triple_is_pushed_under_the_worker_names(tmp_path: pathlib.Path) -> None:
    """The region's three suffixed names reach the Worker as the unsuffixed binding names, and no suffixed name is pushed."""
    proc, calls = _port_raw(tmp_path, **STABLE_PAIR, **FORENSICS_EU)
    assert proc.returncode == 0, proc.stderr
    doc = json.loads(document(calls))
    assert doc["ACCOUNT_FORENSICS_S3_ENDPOINT"] == "https://evidence.example.invalid"
    assert doc["ACCOUNT_FORENSICS_S3_ACCESS_KEY_ID"] == "fkey-eu"
    assert doc["ACCOUNT_FORENSICS_S3_SECRET_ACCESS_KEY"] == "fsecret-eu"
    assert not [name for name in doc if name.endswith("_EU")]


def test_the_forensics_triple_follows_the_region(tmp_path: pathlib.Path) -> None:
    """With SUFFIX=US the EU triple is ignored and the US one is pushed."""
    proc, calls = _port_raw(
        tmp_path,
        SUFFIX="US",
        **STABLE_PAIR,
        AWS_SES_ACCESS_KEY_ID_US="sk-us",
        AWS_SES_SECRET_ACCESS_KEY_US="ss-us",
        OBS_OTLP_CREDENTIALS_US='{"user":"u","pass":"p"}',
        ACCOUNT_CONFIG_SERVER_KEY_US_STABLE=CONFIG_KEY,
        ACCOUNT_BACKUP_STORE_KEK_US_STABLE=KEK_VALUE,
        ACCOUNT_FORENSICS_S3_ENDPOINT_US="https://evidence-us.example.invalid",
        ACCOUNT_FORENSICS_S3_ACCESS_KEY_ID_US="fkey-us",
        ACCOUNT_FORENSICS_S3_SECRET_ACCESS_KEY_US="fsecret-us",
        **FORENSICS_EU,
    )
    assert proc.returncode == 0, proc.stderr
    doc = json.loads(document(calls))
    assert doc["ACCOUNT_FORENSICS_S3_ACCESS_KEY_ID"] == "fkey-us"
    assert doc["ACCOUNT_FORENSICS_S3_SECRET_ACCESS_KEY"] == "fsecret-us"


def test_a_region_without_forensics_names_pushes_them_empty(tmp_path: pathlib.Path) -> None:
    """No store entries yet is a valid push: the Worker answers 503 FORENSICS_NOT_CONFIGURED for empty values."""
    proc, calls = _port_raw(tmp_path, **STABLE_PAIR)
    assert proc.returncode == 0, proc.stderr
    doc = json.loads(document(calls))
    for name in port.FORENSICS_PREFIXES:
        assert doc[name] == ""


@pytest.mark.parametrize("missing", sorted(FORENSICS_EU))
def test_a_half_configured_forensics_triple_is_refused(
    tmp_path: pathlib.Path, missing: str
) -> None:
    """The Worker throws on a half-configured store, so the push is refused by NAME before wrangler runs, with no value echoed."""
    partial = {k: v for k, v in FORENSICS_EU.items() if k != missing}
    proc, calls = _port_raw(tmp_path, **STABLE_PAIR, **partial)
    assert proc.returncode == 1
    assert calls == "", "a refused run still called wrangler"
    first = proc.stderr.splitlines()[0]
    assert first.startswith("%s: the forensics store of SUFFIX=EU is half configured" % port.SELF)
    assert first.endswith("%s unset." % missing)
    for value in partial.values():
        assert value not in proc.stderr
        assert value not in proc.stdout


# Social sign-in clients (PLAN-identity-sso L8): one id and secret per provider, read per region by the constructed `<PREFIX>_<SUFFIX>` name and pushed under the plain Worker name. Microsoft is optional and no profile or guard names it.
OAUTH_PROVIDERS = ("GOOGLE", "GITHUB", "GITLAB")


def _oauth_names(suffix: str, providers: tuple[str, ...] = OAUTH_PROVIDERS) -> dict[str, str]:
    return {
        "OAUTH_%s_CLIENT_%s_%s" % (p, kind, suffix): "%s-%s-%s" % (p.lower(), kind.lower(), suffix)
        for p in providers
        for kind in ("ID", "SECRET")
    }


def _pushed_document(calls: str) -> dict[str, str]:
    return json.loads(calls.split("STDIN<<<", 1)[1].rsplit(">>>", 1)[0])


def test_the_oauth_fan_ins_are_the_three_providers_with_both_halves() -> None:
    expected = {"OAUTH_%s_CLIENT_%s" % (p, k) for p in OAUTH_PROVIDERS for k in ("ID", "SECRET")}
    assert expected <= set(port.SUFFIXED_PREFIXES)
    assert not any("MICROSOFT" in p for p in port.SUFFIXED_PREFIXES), "no vault entry exists yet"
    assert set(port.OAUTH_OPTIONAL_PREFIXES) == {
        "OAUTH_MICROSOFT_CLIENT_ID",
        "OAUTH_MICROSOFT_CLIENT_SECRET",
    }


@pytest.mark.parametrize("suffix", ["EU", "US", "ASIA"])
def test_each_region_pushes_its_own_oauth_clients(tmp_path: pathlib.Path, suffix: str) -> None:
    other = "US" if suffix != "US" else "EU"
    env = {**_oauth_names(suffix), **_oauth_names(other)}
    base = {
        "AWS_SES_ACCESS_KEY_ID_%s" % suffix: "sk",
        "AWS_SES_SECRET_ACCESS_KEY_%s" % suffix: "ss",
        "OBS_OTLP_CREDENTIALS_%s" % suffix: '{"user":"u","pass":"p"}',
        "ACCOUNT_CONFIG_SERVER_KEY_%s_STABLE" % suffix: CONFIG_KEY,
        "ACCOUNT_BACKUP_STORE_KEK_%s_STABLE" % suffix: KEK_VALUE,
    }
    proc, calls = _port_raw(tmp_path, SUFFIX=suffix, **STABLE_PAIR, **base, **env)
    assert proc.returncode == 0, proc.stderr
    doc = _pushed_document(calls)
    for p in OAUTH_PROVIDERS:
        for kind in ("ID", "SECRET"):
            assert doc["OAUTH_%s_CLIENT_%s" % (p, kind)] == "%s-%s-%s" % (
                p.lower(),
                kind.lower(),
                suffix,
            )


def test_an_unset_oauth_provider_is_pushed_empty_and_never_refused(tmp_path: pathlib.Path) -> None:
    proc, calls = _port_raw(tmp_path, **STABLE_PAIR)
    assert proc.returncode == 0, proc.stderr
    doc = _pushed_document(calls)
    for name in port.OAUTH_KEYS:
        assert doc[name] == ""


def test_microsoft_is_read_by_its_region_name_when_present(tmp_path: pathlib.Path) -> None:
    proc, calls = _port_raw(tmp_path, **STABLE_PAIR, **_oauth_names("EU", ("MICROSOFT",)))
    assert proc.returncode == 0, proc.stderr
    assert _pushed_document(calls)["OAUTH_MICROSOFT_CLIENT_ID"] == "microsoft-id-EU"
