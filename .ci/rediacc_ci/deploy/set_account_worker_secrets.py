#!/usr/bin/env python3
"""Port of `.ci/scripts/deploy/set-account-worker-secrets.sh`.

Pushes forty-two runtime secrets into ONE regional account Worker in a single `wrangler secret bulk` call. The twin's header carries the reason the call is bulk and not forty `secret put`s: each `put` mints a new Worker version, and on an assets-bound Worker a new version disassociates the static assets the deploy just uploaded.

THIS IS THE THIRD AND LARGEST MEMBER OF A FAMILY, and the differences from the other two are the whole content of the port. `set-preview-worker-secrets.sh` (15 keys) and `set-www-worker-secrets.sh` (24 keys) MARSHAL: they read a name, they write that name. This one DECIDES, three times over, and every decision is a place a port can be quietly wrong:

  1. CHANNEL. `TARGET=stable` selects the stable half of the backup plane's bucket, key pair, config server key and store KEK; anything else is the edge channel and takes the edge half.
  2. REGION FAN-IN. Six values are read through a CONSTRUCTED name:
     `AWS_SES_ACCESS_KEY_ID_<SUFFIX>`, `AWS_SES_SECRET_ACCESS_KEY_<SUFFIX>` and
     `OBS_OTLP_CREDENTIALS_<SUFFIX>`, plus the forensics triple
     `ACCOUNT_FORENSICS_S3_{ENDPOINT,ACCESS_KEY_ID,SECRET_ACCESS_KEY}_<SUFFIX>`
     (`FORENSICS_PREFIXES`, `forensics_triple`), and
     the suffix is DROPPED on the way into the Worker, which has no concept of
     the other region's credential. The twin resolves them with bash
     indirection (`${!var}`), so a find-and-replace cannot see these names and
     neither can a reader skimming for the string.
  3. THE ASIA BORROW. With `SUFFIX=ASIA` the two SES values are overwritten with
     the literal `AWS_SES_ACCESS_KEY_ID_EU` / `AWS_SES_SECRET_ACCESS_KEY_EU`
     pair, AFTER the suffixed pair has already been read. The suffixed ASIA read
     therefore happens and is discarded; reproduced here rather than optimised
     away, because the read order is what a `set -u` failure would key on.
  4. THE BACKUP PLANE. The bucket follows the CHANNEL
     (`BACKUP_BUCKET_STABLE` / `BACKUP_BUCKET_EDGE`) and is refused when empty,
     with its own four-line message; the endpoint follows the region's R2
     JURISDICTION, and an EU bucket is reachable only at
     `<account>.eu.r2.cloudflarestorage.com`, so the jurisdiction label is
     spliced into the host when it is not already there. The KEY PAIR follows
     the channel too (`ACCOUNT_BACKUP_S3_{ACCESS_KEY_ID,SECRET_ACCESS_KEY}_STABLE`
     / `..._EDGE`), each a token scoped to object read and write on that
     channel's three buckets, and a run refuses when the other channel's pair
     is also set; the unsuffixed pair is never read (a divergence from the twin,
     which read one unsuffixed pair for every Worker:
     agent/plans/PLAN-backup-credential-isolation.md B2).
  5. THE CONFIG SERVER KEY. `ACCOUNT_CONFIG_SERVER_KEY` encrypts layer 3 of the
     config store. Its vault name is built from the region AND the channel,
     `ACCOUNT_CONFIG_SERVER_KEY_<SUFFIX>_<STABLE|EDGE>`, so no two Workers share
     one key, and a run refuses when the other channel's name for its region is
     also set (agent/plans/PLAN-config-server-key.md K2). The Worker secret
     itself is never spelled `CONFIG_SERVER_KEY`.

SECRETS ARRIVE AS ENVIRONMENT VARIABLES AND NEVER TRAVEL AS ARGUMENTS. `argv` is visible in `ps` and in some log surfaces. A value travels env -> a `json.dumps` object on jq's STDIN -> jq's document on wrangler's STDIN, and the OTLP shape probe reads its value on jq's stdin too. No child's argv carries a value (a divergence from the twin, which passed all twenty-nine as `jq --arg` pairs; worklist #a2d19f74), and `test_no_secret_value_reaches_any_child_argv` pins it.

NOTHING HERE REACHES CLOUDFLARE IN A TEST. `npx` is the only external tool that carries a credential, so the differential (`.ci/rediacc_ci/tests/test_deploy_set_account_worker_secrets.py`) puts a RECORDING FAKE `npx` on a scratch PATH that logs its exact argv AND the bytes on its stdin. As with the www sibling the document IS the evidence on the happy path: this twin prints nothing
of its own when it succeeds, so a port that sent the wrong bucket, the wrong region's SES key, or an un-jurisdictioned endpoint would produce byte-identical streams and exit 0.

`jq` STILL WRITES THE DOCUMENT, for the reason `set_preview_worker_secrets.py` states at length: the bytes on wrangler's stdin ARE the contract, and `json.dumps` output differs from jq's on inputs a secret can really contain (raw UTF-8 versus `\\uXXXX`, and U+007F). A secret is opaque bytes chosen by someone else. jq now reads the values as one ASCII `json.dumps` object on its stdin instead of `--arg`, and re-encodes each string exactly as it encoded the argument; the one difference is invalid UTF-8: any byte sequence that is not valid UTF-8, anywhere in a value, reaches jq through a surrogate escape and may come out as different replacement characters than the old `--arg` bytes (review 9b69d3d6.1); valid UTF-8, the only form a stored secret takes, is byte-identical.

PIPEFAIL IS REPRODUCED, NOT APPROXIMATED. The twin's header (:94-98) records that the workflow block it came from ran under plain `bash -e` and that `-uo pipefail` were added because "a jq failure previously went unnoticed because wrangler's status won". So the run's status is the RIGHTMOST non-zero one, and `main` runs both halves even when jq fails. The concurrency caveat is the
siblings': a wrangler exiting 0 without draining stdin would SIGPIPE jq in bash and cannot here.

TWO DIVERGENCES, BOTH IN TEXT NOBODY PARSES, BOTH ASSERTED IN THE DIFFERENTIAL
SO NEITHER CAN BE "FIXED" INTO AGREEMENT BY ACCIDENT.

  A. THE THREE `:?` REFUSALS (:106-108). Each is bash's own, and bash prints the
     FILE and a LINE NUMBER, then the twin's message, which already begins with
     the script name, so the name appears TWICE:

         .ci/scripts/deploy/set-account-worker-secrets.sh: line 106: WORKER_NAME: set-account-worker-secrets.sh: WORKER_NAME must be set

     `MISSING_MESSAGES` carries the `VAR: message` half, on the same stream, with
     the same exit status 1. Same ruling as the two siblings and as
     `deploy/wait_for_preview_worker.py`. `:?` IS AN UNSET-OR-EMPTY TEST, so
     `TARGET=` refuses exactly as an absent one does, and all three are driven
     empty in the differential.

  B. A SUFFIX THAT IS NOT AN IDENTIFIER. `${!var}` refuses a constructed name
     bash cannot parse: `SUFFIX=EU-1` ends the run at
     `AWS_SES_ACCESS_KEY_ID_EU-1: invalid variable name`, exit 1, and WHICH name
     it happens to be depends on the order of the indirections: the first one
     reached is the SES key. Reproduced, prefix and all, minus bash's file and
     line.

     THE ONE SHAPE THIS PORT DOES NOT REPRODUCE, said out loud rather than left
     to be discovered: bash also accepts `${!var}` where the constructed name is
     an ARRAY REFERENCE, and a scalar answers to subscript 0. So `SUFFIX=EU[0]`
     reads `AWS_SES_ACCESS_KEY_ID_EU[0]`, which IS the EU credential, and the
     twin deploys successfully where this refuses. Measured against bash 5.3.9 on
     2026-09-13, not reasoned about. It is unreachable in production (SUFFIX is
     `regions.json`'s `secretSuffix`, one of EU / US / ASIA) and modelling bash's
     subscript grammar would be a second parser written for a case that cannot
     occur, so the divergence is named, pinned by
     `test_divergence_b_an_array_subscript_suffix_is_the_one_shape_not_reproduced`,
     and left. It is also the SAFE direction: the port refuses where the twin
     would deploy, rather than deploying something the twin refused.

WHAT THE SIBLINGS' KNOWN DEFECTS DO HERE, checked one by one because this file is the copy-paste target of both:

  * THE GUARD LABEL IS CORRECT HERE. `set-preview-worker-secrets.sh:53` prints
    `WORKER_NAME=` for a script whose variable is `WORKER`; this twin really does
    have `WORKER_NAME`, and prints `TARGET` and `SUFFIX` beside it. No third
    occurrence.
  * THERE IS NO HARD-CODED COUNT, because there is no closing line at all: the
    twin ends on the pipe into wrangler (:278). `SUCCESS_IS_SILENT` names that.
  * THE DOUBLED SCRIPT NAME IS HERE, three times over. Divergence A.

K=5 LEDGER: the ledger (deleted in commit:936280cd35).
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys
from typing import TYPE_CHECKING

from rediacc_ci import paths
from rediacc_ci.core import common, wrangler

if TYPE_CHECKING:
    import pathlib
    from collections.abc import Iterable, Mapping

# This module's own dotted name, the prefix of every diagnostic it prints (the same name `python3 -m` runs it by). A literal, because `__name__` is `__main__` under `-m`.
SELF = "rediacc_ci.deploy.set_account_worker_secrets"

# The stable channel. Every other value of TARGET is the edge
# channel: the twin tests `[[ "$TARGET" == "stable" ]]` and has no third arm.
STABLE = "stable"

# The three `${VAR:?...}` stand-ins, IN THE TWIN'S ORDER (:106-108), which is
# observable: a run missing all three names WORKER_NAME. Each message repeats the script name because the twin's own text begins with it (divergence A).
MISSING_MESSAGES: tuple[tuple[str, str], ...] = (
    ("WORKER_NAME", "WORKER_NAME: %s: WORKER_NAME must be set" % SELF),
    ("TARGET", "TARGET: %s: TARGET must be set" % SELF),
    ("SUFFIX", "SUFFIX: %s: SUFFIX must be set" % SELF),
)

# The PREFIXES read through a constructed `<PREFIX>_<SUFFIX>` name: the twin's three first (the SES pair and the OTLP credentials), then the report signing pair and the sign-in clients. `REPORT_KEY_NAMES` and `OAUTH_KEYS` slice this tuple by position.
SUFFIXED_PREFIXES: tuple[str, ...] = (
    "AWS_SES_ACCESS_KEY_ID",
    "AWS_SES_SECRET_ACCESS_KEY",
    "OBS_OTLP_CREDENTIALS",
    # The report signing pair (FR12), one Ed25519 keypair per region: the Worker signs its server reports with the private half and publishes the public one. Both channels of a region share it.
    "REPORT_ED25519_PRIVATE_KEY",
    "REPORT_ED25519_PUBLIC_KEY",
    # Social sign-in clients (PLAN-identity-sso L8), one id and secret per provider and region. Optional: an unset provider is "" on the Worker, which hides its button and answers its start route 404, so no guard below names them.
    "OAUTH_GOOGLE_CLIENT_ID",
    "OAUTH_GOOGLE_CLIENT_SECRET",
    "OAUTH_GITHUB_CLIENT_ID",
    "OAUTH_GITHUB_CLIENT_SECRET",
    "OAUTH_GITLAB_CLIENT_ID",
    "OAUTH_GITLAB_CLIENT_SECRET",
)

# The two report signing names, in the order of `SUFFIXED_PREFIXES`.
REPORT_KEY_NAMES: tuple[str, ...] = SUFFIXED_PREFIXES[3:5]

# Microsoft's sign-in client, read the same way (`<PREFIX>_<SUFFIX>`) but kept out of `SUFFIXED_PREFIXES`: no vault entry exists yet, so listing it there would make the bws-map and builder-env-contract gates demand names that are not in the vault. Optional like the six above; move it into the tuple once the entries exist.
OAUTH_OPTIONAL_PREFIXES: tuple[str, ...] = (
    "OAUTH_MICROSOFT_CLIENT_ID",
    "OAUTH_MICROSOFT_CLIENT_SECRET",
)

# The bank transfer details and the invoice foot line (operator decision 2026-12-17), in `KEYS` order: SELLER_* by name but NOT the contracting entity (`bws_env.SELLER_BANK_FIELDS`, outside `SELLER_FIELDS`), so each is optional and an unset one is left off the invoice; the same value goes to every region. `read_env` reads them through this tuple rather than one literal `os.environ.get` each, for the reason `OAUTH_OPTIONAL_PREFIXES` gives: no vault entry exists yet, and a literal read makes check:ci-region-consistency demand that each account-secrets-<region> profile bind the name and check:ci-builder-env-contract demand that cd-deploy-account.yml export it, while check:ci-secret-supply refuses a profile name the vault map does not hold. Once the operator has written the five entries and the map is refreshed: bind them as optional in the account-secrets-<region> and deploy-bench-<region> profiles, export them from the workflow step, drain their secret-supply residue entries, and replace this loop with literal reads.
SELLER_BANK_KEYS: tuple[str, ...] = (
    "SELLER_PAYEE_NAME",
    "SELLER_IBAN",
    "SELLER_BANK_NAME",
    "SELLER_BIC",
    "SELLER_INVOICE_FOOTER",
)

# The first day of the One Stop Shop registration (YYYY-MM-DD) and the phone number of the withdrawal notice. Optional, and LEFT OUT while empty like `PARTNER_PROGRAM_KEYS`: a deploy from a shell without them must not end the registration on a Worker that has it. They live in OpenBao only (profile `seller-optional`), so no Bitwarden profile binds them; wrap the push: `PYTHONPATH=.ci python3 -m rediacc_ci.core.bao_env exec --profile seller-optional -- <deploy command>`.
SELLER_OPTIONAL_KEYS: tuple[str, ...] = ("SELLER_OSS_FROM", "SELLER_PHONE")

# The agent interview and the partner chatbot (PLAN-partner-interview IV8, ruling D19: neutral names). Every one is optional and pushed under its own name to every region: without them the Worker starts and refuses only that feature. They are not in `KEYS`, because a missing one is LEFT OUT of the document rather than pushed empty, so a value set on the Worker by hand survives the next deploy. No vault entry carries these names yet, so no profile binds them and cd-deploy-account.yml cannot request them (an unmapped name fails the whole fetch).
PARTNER_PROGRAM_KEYS: tuple[str, ...] = (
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

# What a store entry holds before the operator pastes the real value (login_bench.PLACEHOLDER, and the one ANTHROPIC_API_KEY_BENCH was created with): the same as no value.
PLACEHOLDERS = frozenset({"PLACEHOLDER-operator-fills", "PASTE-ANTHROPIC-API-KEY-HERE"})

# Every social sign-in client name, in the order of the last entries of `KEYS`.
OAUTH_KEYS: tuple[str, ...] = (*SUFFIXED_PREFIXES[5:], *OAUTH_OPTIONAL_PREFIXES)

# The forensics evidence bucket's connection (PLAN-forensics-shipping FS12), one triple per REGION: the bucket `forensics-<region>` serves both channels, so the names carry the suffix only, `<PREFIX>_<SUFFIX>`. The bucket name and region are plain vars in workers/account/wrangler.*.toml. The endpoint is the evidence account's own S3 host, so no jurisdiction label is spliced into it.
FORENSICS_PREFIXES: tuple[str, ...] = (
    "ACCOUNT_FORENSICS_S3_ENDPOINT",
    "ACCOUNT_FORENSICS_S3_ACCESS_KEY_ID",
    "ACCOUNT_FORENSICS_S3_SECRET_ACCESS_KEY",
)

# What bash will accept as the target of `${!var}`. Divergence B: bash also
# accepts an array reference, this does not.
IDENTIFIER = re.compile(r"[A-Za-z_][A-Za-z0-9_]*\Z")

# bash's own wording when `${!var}` is handed something else. The twin's output
# prefixes this with its file and a line number; the port cannot.
INVALID_VARIABLE_NAME = "%s: invalid variable name"

# The suffix ASIA borrows from, and the two names it borrows (:128-131). Literal in the twin, literal here: `regions.json` gives asia `sesRegion: eu-central-1`, so the region and the credential agree once the borrow has happened.
ASIA = "ASIA"
ASIA_BORROWS = ("AWS_SES_ACCESS_KEY_ID_EU", "AWS_SES_SECRET_ACCESS_KEY_EU")

# The bucket, by channel (:139-143). Not a secret: the names are public and already committed in workers/account/wrangler.*.toml as the BACKUP_BUCKET binding. Two constants rather than a table, because the twin's `if` has exactly two arms and a table invites a third that does not exist.
BUCKET_VAR_STABLE = "BACKUP_BUCKET_STABLE"
BUCKET_VAR_EDGE = "BACKUP_BUCKET_EDGE"

# The backup key pair, by channel, exactly as the bucket is: (key id variable, secret variable). Each pair is a separate bucket-scoped token (object read and write on its own channel's three buckets, agent/plans/PLAN-backup-credential-isolation.md), so a stable Worker can never be handed a key that reaches edge's buckets, or the other way round.
BACKUP_PAIR_STABLE = (
    "ACCOUNT_BACKUP_S3_ACCESS_KEY_ID_STABLE",
    "ACCOUNT_BACKUP_S3_SECRET_ACCESS_KEY_STABLE",
)
BACKUP_PAIR_EDGE = (
    "ACCOUNT_BACKUP_S3_ACCESS_KEY_ID_EDGE",
    "ACCOUNT_BACKUP_S3_SECRET_ACCESS_KEY_EDGE",
)

# The region-and-channel fan-ins, `<PREFIX>_<SUFFIX>_<CHANNEL>`: one vault name per region and channel, none shared. `read_env` reads both channels of this run's region so `config_server_key` can refuse the other one. A tuple, as `SUFFIXED_PREFIXES` is, because `check:ci-builder-env-contract` reads the prefixes from it and expands each over the three regions and both channels to meet the six names per prefix (twelve for the two prefixes) that cd-deploy-account.yml exports.
SUFFIXED_CHANNEL_PREFIXES: tuple[str, ...] = (
    "ACCOUNT_CONFIG_SERVER_KEY",
    "ACCOUNT_BACKUP_STORE_KEK",
)
CONFIG_KEY_PREFIX = SUFFIXED_CHANNEL_PREFIXES[0]
BACKUP_KEK_PREFIX = SUFFIXED_CHANNEL_PREFIXES[1]
CHANNEL_STABLE = "STABLE"
CHANNEL_EDGE = "EDGE"

# The lines under a backup-pair refusal; the first is dynamic. Names only, never a value.
BACKUP_PAIR_REFUSAL: tuple[str, ...] = (
    "  Each channel's Workers take only that channel's bucket-scoped backup key pair",
    "  (the deploy workflow fetches one pair per run). Refusing to deploy with a key",
    "  that reaches another environment's buckets.",
)

# The four lines of the bucket refusal (:151-154). The first is dynamic; the other three are byte for byte, including their two-space indent.
BUCKET_REFUSAL: tuple[str, ...] = (
    "  Expected BACKUP_BUCKET_STABLE / BACKUP_BUCKET_EDGE from the deploy",
    "  matrix (regions.json backupR2). Refusing to deploy a",
    "  Worker that would presign against an empty bucket name.",
)

# The R2 host the jurisdiction label is spliced into (:162-165). bash's
# `${var/pat/rep}` replaces the FIRST occurrence only, hence `count=1` below.
R2_HOST = ".r2.cloudflarestorage.com"

# The two explanation lines under a failed `_require_nonempty` (:189-190), byte
# for byte. Identical to `set_www_worker_secrets.GUARD_EXPLANATION` and NOT to
# the preview sibling's, which offers two possibilities instead of one.
GUARD_EXPLANATION: tuple[str, ...] = (
    "  The Worker's schema accepts an empty value and silently disables the feature it",
    "  drives, so this refuses to deploy instead. Check the secret store for that name.",
)

# The forty-two `--arg <var> <value>` pairs (the twin's at :219-247, plus the port's own additions: the config server key, the register name, the sales-digest recipient, the four contact and alerts sender and recipient addresses, the ops-health ingest bearer and the three forensics store values) in the twin's ORDER, which is also the key order of the object it builds (:248-277). ORDER IS OBSERVABLE: it is the byte order of the document on wrangler's stdin, and the differential re-derives this list from the twin's source and compares.
#
# (Worker key, jq variable, environment variable read for it). The third field is EMPTY for the twelve values whose source is not a plain name: nine this script COMPUTES rather than reads, and the three forensics values, which it reads under a CONSTRUCTED name (`<PREFIX>_<SUFFIX>`, `forensics_triple`). Those twelve are the whole difference between this script and its two siblings: `resolve` is where each one is decided. ACCOUNT_BACKUP_S3_BUCKET and the backup key pair come from the channel, so none of the three is read under its own name; ACCOUNT_CONFIG_SERVER_KEY comes from the region and the channel.
KEYS: tuple[tuple[str, str, str], ...] = (
    ("ACCOUNT_ED25519_PUBLIC_KEY", "ed25519_pub", "ACCOUNT_ED25519_PUBLIC_KEY"),
    ("ACCOUNT_X25519_PRIVATE_KEY", "x25519_priv", "ACCOUNT_X25519_PRIVATE_KEY"),
    ("ACCOUNT_X25519_PUBLIC_KEY", "x25519_pub", "ACCOUNT_X25519_PUBLIC_KEY"),
    ("ACCOUNT_SERVER_API_KEY", "api_key", "ACCOUNT_SERVER_API_KEY"),
    ("ACCOUNT_JWT_SECRET", "jwt", "ACCOUNT_JWT_SECRET"),
    ("FREE_LICENSE_HMAC_KEY", "free_license_hmac", "FREE_LICENSE_HMAC_KEY"),
    ("FREE_BUDGET_KEY", "free_budget", "FREE_BUDGET_KEY"),
    ("ACCOUNT_AE_READ_TOKEN", "ae_read_token", "ACCOUNT_AE_READ_TOKEN"),
    ("AI_GATEWAY_LOGS_TOKEN", "ai_gateway_logs", "AI_GATEWAY_LOGS_TOKEN"),
    ("CLOUDFLARE_ACCOUNT_ID", "cf_account_id", "CLOUDFLARE_ACCOUNT_ID"),
    ("ACCOUNT_CONFIG_SERVER_KEY", "config_server_key", ""),
    ("ACCOUNT_BACKUP_STORE_KEK", "backup_store_kek", ""),
    ("ROOT_EMAIL", "admin", "ROOT_EMAIL"),
    ("AWS_SES_ACCESS_KEY_ID", "ses_key", ""),
    ("AWS_SES_SECRET_ACCESS_KEY", "ses_secret", ""),
    ("AWS_SES_REGION", "ses_region", "AWS_SES_REGION"),
    ("AWS_SES_FROM", "ses_from", "AWS_SES_FROM"),
    ("AWS_SES_CONFIGURATION_SET", "ses_cs", "AWS_SES_CONFIGURATION_SET"),
    ("CLOUDFLARE_TURNSTILE_SECRET_KEY", "turnstile", "CLOUDFLARE_TURNSTILE_SECRET_KEY"),
    ("OBS_OTLP_CREDENTIALS", "otlp_creds", ""),
    ("ACCOUNT_BACKUP_S3_ENDPOINT", "backup_endpoint", ""),
    ("ACCOUNT_BACKUP_S3_BUCKET", "backup_bucket", ""),
    ("ACCOUNT_BACKUP_S3_ACCESS_KEY_ID", "backup_akid", ""),
    ("ACCOUNT_BACKUP_S3_SECRET_ACCESS_KEY", "backup_secret", ""),
    ("SELLER_NAME", "seller_name", "SELLER_NAME"),
    ("SELLER_VAT_NUMBER", "seller_vat", "SELLER_VAT_NUMBER"),
    ("SELLER_REGISTRATION_NUMBER", "seller_reg", "SELLER_REGISTRATION_NUMBER"),
    ("SELLER_REGISTER_NAME", "seller_register", "SELLER_REGISTER_NAME"),
    ("SELLER_ADDRESS_LINE1", "seller_addr1", "SELLER_ADDRESS_LINE1"),
    ("SELLER_ADDRESS_LINE2", "seller_addr2", "SELLER_ADDRESS_LINE2"),
    ("SELLER_CITY", "seller_city", "SELLER_CITY"),
    ("SELLER_POSTAL_CODE", "seller_postal", "SELLER_POSTAL_CODE"),
    ("SELLER_COUNTRY", "seller_country", "SELLER_COUNTRY"),
    ("SELLER_EMAIL", "seller_email", "SELLER_EMAIL"),
    ("SELLER_PAYEE_NAME", "seller_payee", "SELLER_PAYEE_NAME"),
    ("SELLER_IBAN", "seller_iban", "SELLER_IBAN"),
    ("SELLER_BANK_NAME", "seller_bank", "SELLER_BANK_NAME"),
    ("SELLER_BIC", "seller_bic", "SELLER_BIC"),
    ("SELLER_INVOICE_FOOTER", "seller_invoice_footer", "SELLER_INVOICE_FOOTER"),
    ("SALES_NOTIFY_EMAIL", "sales_notify", "SALES_NOTIFY_EMAIL"),
    ("CONTACT_FROM_EMAIL", "contact_from", "CONTACT_FROM_EMAIL"),
    ("ALERTS_FROM_EMAIL", "alerts_from", "ALERTS_FROM_EMAIL"),
    ("CONTACT_NOTIFY_EMAIL", "contact_notify", "CONTACT_NOTIFY_EMAIL"),
    ("ALERTS_NOTIFY_EMAIL", "alerts_notify", "ALERTS_NOTIFY_EMAIL"),
    ("OPS_HEALTH_INGEST_TOKEN", "ops_health_ingest", "OPS_HEALTH_INGEST_TOKEN"),
    ("ACCOUNT_FORENSICS_S3_ENDPOINT", "forensics_endpoint", ""),
    ("ACCOUNT_FORENSICS_S3_ACCESS_KEY_ID", "forensics_akid", ""),
    ("ACCOUNT_FORENSICS_S3_SECRET_ACCESS_KEY", "forensics_secret", ""),
    ("REPORT_ED25519_PRIVATE_KEY", "report_private", ""),
    ("REPORT_ED25519_PUBLIC_KEY", "report_public", ""),
    ("OAUTH_GOOGLE_CLIENT_ID", "oauth_google_id", ""),
    ("OAUTH_GOOGLE_CLIENT_SECRET", "oauth_google_secret", ""),
    ("OAUTH_GITHUB_CLIENT_ID", "oauth_github_id", ""),
    ("OAUTH_GITHUB_CLIENT_SECRET", "oauth_github_secret", ""),
    ("OAUTH_GITLAB_CLIENT_ID", "oauth_gitlab_id", ""),
    ("OAUTH_GITLAB_CLIENT_SECRET", "oauth_gitlab_secret", ""),
    ("OAUTH_MICROSOFT_CLIENT_ID", "oauth_microsoft_id", ""),
    ("OAUTH_MICROSOFT_CLIENT_SECRET", "oauth_microsoft_secret", ""),
)

# The unconditional `_require_nonempty` calls (the twin's fifteen at :198-212, plus the port's own: the config server key, the store KEK, the free-licence key, the Analytics Engine pair and the four contact and alerts addresses), in order. The FIRST empty one ends the run, so the order is observable in the message.
#
# WHY THESE, in the twin's own words (:167-197): the Worker schema marks most of them optional() and normalises "" to undefined, so an empty value deploys cleanly and SILENTLY turns the feature off -- email stops with requests still returning 200, Turnstile disables itself, telemetry goes dark, backups 503. `required: true` on the GitHub side used to be the guard, and a job-start
# Bitwarden fetch has no equivalent: a correct UUID pointing at an empty value injects "" without complaint.
#
# THE NAME IN THE MESSAGE IS THE WORKER KEY, NOT ALWAYS THE VARIABLE TO GO LOOKING FOR. For the three fan-ins the store holds `<NAME>_<SUFFIX>`, so "Check the secret store for that name" is one suffix short of the truth on AWS_SES_ACCESS_KEY_ID, AWS_SES_SECRET_ACCESS_KEY and OBS_OTLP_CREDENTIALS. Reproduced, and reported to the driver rather than repaired
# here.
REQUIRED_NONEMPTY: tuple[str, ...] = (
    "ACCOUNT_ED25519_PUBLIC_KEY",
    "ACCOUNT_X25519_PRIVATE_KEY",
    "ACCOUNT_X25519_PUBLIC_KEY",
    "ACCOUNT_SERVER_API_KEY",
    "ACCOUNT_JWT_SECRET",
    "FREE_LICENSE_HMAC_KEY",
    "FREE_BUDGET_KEY",
    "ACCOUNT_AE_READ_TOKEN",
    "CLOUDFLARE_ACCOUNT_ID",
    "ROOT_EMAIL",
    "AWS_SES_ACCESS_KEY_ID",
    "AWS_SES_SECRET_ACCESS_KEY",
    "AWS_SES_REGION",
    "CLOUDFLARE_TURNSTILE_SECRET_KEY",
    "OBS_OTLP_CREDENTIALS",
    "ACCOUNT_BACKUP_S3_ENDPOINT",
    "ACCOUNT_BACKUP_S3_ACCESS_KEY_ID",
    "ACCOUNT_BACKUP_S3_SECRET_ACCESS_KEY",
    "ACCOUNT_CONFIG_SERVER_KEY",
    "ACCOUNT_BACKUP_STORE_KEK",
    "CONTACT_FROM_EMAIL",
    "ALERTS_FROM_EMAIL",
    "CONTACT_NOTIFY_EMAIL",
    "ALERTS_NOTIFY_EMAIL",
    *REPORT_KEY_NAMES,
)

# THE ONE VALUE THE WORKER JSON.PARSES rather than reads (the twin's shape guard, after the `_require_nonempty` block). private/account/src/routes/telemetry.ts parses OBS_OTLP_CREDENTIALS and answers {otlp: null} for anything but {"user": string, "pass": string}, so a non-empty value of the wrong shape passes every guard above and turns telemetry off as silently as an empty
# one. The store held base64 `user:pass` for all three regions until 2026-09-24, and every region served {otlp: null}. jq decides, as for the document, so the two sides cannot disagree about what counts as JSON.
JSON_SHAPE_KEY = "OBS_OTLP_CREDENTIALS"
JSON_SHAPE_FILTER = (
    'fromjson | type == "object" and (.user | type) == "string" and (.pass | type) == "string"'
)
JSON_SHAPE_EXPLANATION: tuple[str, ...] = (
    "  The Worker JSON.parses it and serves {otlp: null} for any other shape, so telemetry",
    "  goes dark silently. Re-mint it with ./run.sh rotation rotate otlp-<region>.",
)

# THE HAPPY PATH SAYS NOTHING OF ITS OWN: the twin ends on the pipe into wrangler (:278), with no closing `log_info`. Named as a constant because it is the reason the differential compares the document rather than the streams, and because it is why the preview sibling's hard-coded "15" has no third occurrence to check.
SUCCESS_IS_SILENT = True


class ScriptRefusalError(Exception):
    """One refusal the SCRIPT ITSELF prints: some stderr lines and an exit status.

    NOT `common.RefusalError`, which this module also catches. That one is the library half (`require_cmd` and friends) and its lines are printed through `rediacc_ci.log.error`, so they carry the `✗ ` marker. These are the twin's own bare `echo ... >&2` lines and carry no marker at all. Two spellings because they really are two things, and a reader who conflates them will put a
    marker on output that has never had one.
    """

    def __init__(self, *lines: str, code: int = 1) -> None:
        super().__init__(lines[0] if lines else "")
        self.lines = list(lines)
        self.code = code


class GuardError(ScriptRefusalError):
    """One `_require_nonempty` firing (:185-193): three stderr lines, exit 1; four for ACCOUNT_CONFIG_SERVER_KEY and ACCOUNT_BACKUP_STORE_KEK, whose fourth line names its per-region, per-channel store entry."""

    def __init__(self, name: str, worker: str, target: str, suffix: str) -> None:
        self.name = name
        lines = [
            "%s: %s is EMPTY for WORKER_NAME=%s TARGET=%s SUFFIX=%s."
            % (SELF, name, worker, target, suffix),
            *GUARD_EXPLANATION,
        ]
        store_prefix = {
            "ACCOUNT_CONFIG_SERVER_KEY": CONFIG_KEY_PREFIX,
            "ACCOUNT_BACKUP_STORE_KEK": BACKUP_KEK_PREFIX,
        }.get(name)
        if store_prefix:
            # The Worker key is fed from a per-region, per-channel store entry, so the name above is not one the store holds.
            channel = CHANNEL_STABLE if target == STABLE else CHANNEL_EDGE
            lines.append("  Its store entry is %s_%s_%s." % (store_prefix, suffix, channel))
        super().__init__(*lines)


def optional_settings(env: Mapping[str, str]) -> dict[str, str]:
    """The `SELLER_OPTIONAL_KEYS` and `PARTNER_PROGRAM_KEYS` of ENV that hold a value. Unset, blank and placeholder are all missing."""
    values = {name: env.get(name, "") for name in (*SELLER_OPTIONAL_KEYS, *PARTNER_PROGRAM_KEYS)}
    return {k: v for k, v in values.items() if v.strip() and v.strip() not in PLACEHOLDERS}


def read_env() -> dict[str, str]:
    """Every variable the twin reads, ONE EXPLICIT `os.environ.get` PER NAME.

    NO `dict(os.environ)` ALIAS, deliberately. The AST scanner behind `.ci/config/python-env-registry.json` records the literal NAME at the call site and cannot see through an alias, so a wholesale copy would register this module as reading nothing at all while it reads forty-three names by hand.

    UNSET AND EMPTY ARE THE SAME CASE THROUGHOUT, so a plain `str` per name is
    faithful: every read in the twin is `"${NAME:-}"`, `"${NAME:?...}"` or a
    `${!var:-}` indirection, and all three collapse the two.
    """
    suffix = os.environ.get("SUFFIX", "")
    env = {
        "WORKER_NAME": os.environ.get("WORKER_NAME", ""),
        "TARGET": os.environ.get("TARGET", ""),
        "SUFFIX": suffix,
        "AWS_SES_ACCESS_KEY_ID_EU": os.environ.get("AWS_SES_ACCESS_KEY_ID_EU", ""),
        "AWS_SES_SECRET_ACCESS_KEY_EU": os.environ.get("AWS_SES_SECRET_ACCESS_KEY_EU", ""),
        "BACKUP_BUCKET_STABLE": os.environ.get("BACKUP_BUCKET_STABLE", ""),
        "BACKUP_BUCKET_EDGE": os.environ.get("BACKUP_BUCKET_EDGE", ""),
        "R2_JURISDICTION": os.environ.get("R2_JURISDICTION", ""),
        "ACCOUNT_ED25519_PUBLIC_KEY": os.environ.get("ACCOUNT_ED25519_PUBLIC_KEY", ""),
        "ACCOUNT_X25519_PRIVATE_KEY": os.environ.get("ACCOUNT_X25519_PRIVATE_KEY", ""),
        "ACCOUNT_X25519_PUBLIC_KEY": os.environ.get("ACCOUNT_X25519_PUBLIC_KEY", ""),
        "ACCOUNT_SERVER_API_KEY": os.environ.get("ACCOUNT_SERVER_API_KEY", ""),
        "ACCOUNT_JWT_SECRET": os.environ.get("ACCOUNT_JWT_SECRET", ""),
        "FREE_LICENSE_HMAC_KEY": os.environ.get("FREE_LICENSE_HMAC_KEY", ""),
        # The HMAC key of the executor route's free-budget customerKey (PLAN-sma-executor-cost Design 5); unset, the Worker refuses every free-eligible org's executor route.
        "FREE_BUDGET_KEY": os.environ.get("FREE_BUDGET_KEY", ""),
        "ACCOUNT_AE_READ_TOKEN": os.environ.get("ACCOUNT_AE_READ_TOKEN", ""),
        # The logs-read token of the nightly AI credit reconcile (PLAN-console-ai-credits D8); optional, the reconcile skips while it is empty.
        "AI_GATEWAY_LOGS_TOKEN": os.environ.get("AI_GATEWAY_LOGS_TOKEN", ""),
        # The account whose Analytics Engine datasets the SQL API reads (PLAN-d1-scaling A2).
        "CLOUDFLARE_ACCOUNT_ID": os.environ.get("CLOUDFLARE_ACCOUNT_ID", ""),
        "ROOT_EMAIL": os.environ.get("ROOT_EMAIL", ""),
        "AWS_SES_REGION": os.environ.get("AWS_SES_REGION", ""),
        "AWS_SES_FROM": os.environ.get("AWS_SES_FROM", ""),
        "AWS_SES_CONFIGURATION_SET": os.environ.get("AWS_SES_CONFIGURATION_SET", ""),
        "CLOUDFLARE_TURNSTILE_SECRET_KEY": os.environ.get("CLOUDFLARE_TURNSTILE_SECRET_KEY", ""),
        "ACCOUNT_BACKUP_S3_ENDPOINT": os.environ.get("ACCOUNT_BACKUP_S3_ENDPOINT", ""),
        # Both channels' pairs, so that `resolve` can REFUSE the other one (only the run's own channel may be set).
        "ACCOUNT_BACKUP_S3_ACCESS_KEY_ID_STABLE": os.environ.get(
            "ACCOUNT_BACKUP_S3_ACCESS_KEY_ID_STABLE", ""
        ),
        "ACCOUNT_BACKUP_S3_SECRET_ACCESS_KEY_STABLE": os.environ.get(
            "ACCOUNT_BACKUP_S3_SECRET_ACCESS_KEY_STABLE", ""
        ),
        "ACCOUNT_BACKUP_S3_ACCESS_KEY_ID_EDGE": os.environ.get(
            "ACCOUNT_BACKUP_S3_ACCESS_KEY_ID_EDGE", ""
        ),
        "ACCOUNT_BACKUP_S3_SECRET_ACCESS_KEY_EDGE": os.environ.get(
            "ACCOUNT_BACKUP_S3_SECRET_ACCESS_KEY_EDGE", ""
        ),
        "SELLER_NAME": os.environ.get("SELLER_NAME", ""),
        "SELLER_VAT_NUMBER": os.environ.get("SELLER_VAT_NUMBER", ""),
        "SELLER_REGISTRATION_NUMBER": os.environ.get("SELLER_REGISTRATION_NUMBER", ""),
        "SELLER_REGISTER_NAME": os.environ.get("SELLER_REGISTER_NAME", ""),
        "SELLER_ADDRESS_LINE1": os.environ.get("SELLER_ADDRESS_LINE1", ""),
        "SELLER_ADDRESS_LINE2": os.environ.get("SELLER_ADDRESS_LINE2", ""),
        "SELLER_CITY": os.environ.get("SELLER_CITY", ""),
        "SELLER_POSTAL_CODE": os.environ.get("SELLER_POSTAL_CODE", ""),
        "SELLER_COUNTRY": os.environ.get("SELLER_COUNTRY", ""),
        "SELLER_EMAIL": os.environ.get("SELLER_EMAIL", ""),
        # The sales digest recipient (PLAN-licence-expiry-notices N2); optional, the digest skips with a warning when it is empty.
        "SALES_NOTIFY_EMAIL": os.environ.get("SALES_NOTIFY_EMAIL", ""),
        # The contact and alerts senders and recipients (PLAN-email-sender-separation); the cloud deploy demands all four, on-prem installs never run this script.
        "CONTACT_FROM_EMAIL": os.environ.get("CONTACT_FROM_EMAIL", ""),
        "ALERTS_FROM_EMAIL": os.environ.get("ALERTS_FROM_EMAIL", ""),
        "CONTACT_NOTIFY_EMAIL": os.environ.get("CONTACT_NOTIFY_EMAIL", ""),
        "ALERTS_NOTIFY_EMAIL": os.environ.get("ALERTS_NOTIFY_EMAIL", ""),
        # The bearer of the cron heartbeat to the ops-health ingest (PLAN-cloud-inventory DI10, DI11); optional, the Worker posts nothing while it is empty.
        "OPS_HEALTH_INGEST_TOKEN": os.environ.get("OPS_HEALTH_INGEST_TOKEN", ""),
    }
    # The bank transfer details and invoice foot line, read by name from `SELLER_BANK_KEYS` (see there for why not literally).
    for name in SELLER_BANK_KEYS:
        env[name] = os.environ.get(name, "")
    # The optional seller names and the interview and chatbot settings, read through their tuples for the same reason.
    for name in (*SELLER_OPTIONAL_KEYS, *PARTNER_PROGRAM_KEYS):
        env[name] = os.environ.get(name, "")
    # THE FOUR REGION FAN-INS. The name is constructed, so the registry records
    # the EXPRESSION rather than a literal, exactly as the twin's `${!var}` is
    # invisible to a find-and-replace. With SUFFIX=EU two of these land on names
    # the block above already read; the value is the same either way.
    for prefix in SUFFIXED_PREFIXES:
        name = "%s_%s" % (prefix, suffix)
        env[name] = os.environ.get(name, "")
    # The forensics triple of this region, read by the same constructed-name rule.
    for prefix in FORENSICS_PREFIXES:
        name = "%s_%s" % (prefix, suffix)
        env[name] = os.environ.get(name, "")
    for prefix in OAUTH_OPTIONAL_PREFIXES:
        name = "%s_%s" % (prefix, suffix)
        env[name] = os.environ.get(name, "")
    # BOTH channels' config server key names for this region, so that `resolve` can REFUSE the other one.
    for prefix in SUFFIXED_CHANNEL_PREFIXES:
        for channel in (CHANNEL_STABLE, CHANNEL_EDGE):
            key_name = "%s_%s_%s" % (prefix, suffix, channel)
            env[key_name] = os.environ.get(key_name, "")
    return env


def indirect(env: dict[str, str], prefix: str, suffix: str) -> str:
    """`var="<PREFIX>_${SUFFIX}"; "${!var:-}"`, with bash's own refusal.

    Raises `ScriptRefusalError` when the constructed name is not something bash would accept as a variable name, which is divergence B in the module docstring.
    """
    name = "%s_%s" % (prefix, suffix)
    if not IDENTIFIER.match(name):
        raise ScriptRefusalError(INVALID_VARIABLE_NAME % name)
    return env.get(name, "")


def forensics_triple(env: dict[str, str], suffix: str) -> tuple[str, str, str]:
    """The (endpoint, key id, secret) of SUFFIX's forensics bucket, all empty when the region has none yet.

    The Worker reads all three or none (`forensicsStoreFromEnv` throws on a half-configured store), so a partly set triple is refused here rather than deployed as a Worker whose forensics routes fail at request time. All empty is a valid push: the routes answer 503 FORENSICS_NOT_CONFIGURED until the store entries exist.
    """
    values = tuple(indirect(env, prefix, suffix) for prefix in FORENSICS_PREFIXES)
    if any(values) and not all(values):
        unset = [
            "%s_%s" % (p, suffix) for p, v in zip(FORENSICS_PREFIXES, values, strict=True) if not v
        ]
        raise ScriptRefusalError(
            "%s: the forensics store of SUFFIX=%s is half configured, %s unset."
            % (SELF, suffix, ", ".join(unset)),
            "  Set all three of the region's forensics names or none of them.",
        )
    return values[0], values[1], values[2]


def apply_jurisdiction(endpoint: str, jurisdiction: str) -> str:
    """Splice the R2 jurisdiction label into the host (:160-165).

    An EU-jurisdiction bucket lives at `<account>.eu.r2.cloudflarestorage.com` and the default host cannot see it, so a correct bucket name against the default host still fails. An endpoint already carrying the jurisdictional form is left alone, which is why the third clause is a NEGATIVE test rather than an unconditional splice.
    """
    if not jurisdiction:
        return endpoint
    labelled = ".%s%s" % (jurisdiction, R2_HOST)
    if R2_HOST in endpoint and labelled not in endpoint:
        return endpoint.replace(R2_HOST, labelled, 1)
    return endpoint


def backup_pair(env: dict[str, str], target: str) -> tuple[str, str]:
    """The (key id, secret) for TARGET's channel: the `_STABLE` pair on stable, the `_EDGE` pair on every other TARGET, as the bucket chooses.

    Raises `ScriptRefusalError` when the other channel's pair carries a value. An EMPTY own pair is not refused here: `check_nonempty` names it as the Worker key, in its turn, as before.
    """
    own, other = (
        (BACKUP_PAIR_STABLE, BACKUP_PAIR_EDGE)
        if target == STABLE
        else (BACKUP_PAIR_EDGE, BACKUP_PAIR_STABLE)
    )
    stray = [name for name in other if env.get(name, "")]
    if stray:
        raise ScriptRefusalError(
            "%s: TARGET=%s takes its backup key pair from %s / %s only, and %s %s also set."
            % (SELF, target, own[0], own[1], ", ".join(stray), "is" if len(stray) == 1 else "are"),
            *BACKUP_PAIR_REFUSAL,
        )
    return env.get(own[0], ""), env.get(own[1], "")


def config_server_key(env: dict[str, str], target: str, suffix: str) -> str:
    """The ACCOUNT_CONFIG_SERVER_KEY for TARGET's channel and SUFFIX's region: `ACCOUNT_CONFIG_SERVER_KEY_<SUFFIX>_STABLE` on stable, `_EDGE` on every other TARGET.

    Raises `ScriptRefusalError` when the other channel's name for this region carries a value. An EMPTY own name is not refused here: `check_nonempty` names the Worker key, in its turn.
    """
    return _channel_key(env, CONFIG_KEY_PREFIX, "config server key", target, suffix)


def backup_store_kek(env: dict[str, str], target: str, suffix: str) -> str:
    """The ACCOUNT_BACKUP_STORE_KEK for TARGET's channel and SUFFIX's region, resolved exactly as `config_server_key` is: `ACCOUNT_BACKUP_STORE_KEK_<SUFFIX>_STABLE` on stable, `_EDGE` otherwise, and a refusal when the other channel's name is also set."""
    return _channel_key(env, BACKUP_KEK_PREFIX, "backup store KEK", target, suffix)


def _channel_key(env: dict[str, str], prefix: str, label: str, target: str, suffix: str) -> str:
    own_channel, other_channel = (
        (CHANNEL_STABLE, CHANNEL_EDGE) if target == STABLE else (CHANNEL_EDGE, CHANNEL_STABLE)
    )
    own = "%s_%s_%s" % (prefix, suffix, own_channel)
    other = "%s_%s_%s" % (prefix, suffix, other_channel)
    if env.get(other, ""):
        raise ScriptRefusalError(
            "%s: TARGET=%s takes its %s from %s only, and %s is also set."
            % (SELF, target, label, own, other),
            "  Each channel and region has its own key (the deploy workflow fetches one name",
            "  per run). Refusing to deploy with a key that belongs to another environment.",
        )
    return env.get(own, "")


def resolve(env: dict[str, str]) -> dict[str, str]:
    """The three decisions, in the twin's order, as jq variable -> value.

    ORDER IS OBSERVABLE and it is the reason this is one function rather than four: an invalid SUFFIX is refused at the FIRST indirection reached, the SES key, and the bucket refusal (:150) comes before every `_require_nonempty` guard.
    """
    target = env.get("TARGET", "")
    suffix = env.get("SUFFIX", "")

    # 1. SES region fan-in, and 2. the ASIA borrow, which happens AFTER the suffixed pair has been read.
    ses_access_key_id = indirect(env, "AWS_SES_ACCESS_KEY_ID", suffix)
    ses_secret_access_key = indirect(env, "AWS_SES_SECRET_ACCESS_KEY", suffix)
    if suffix == ASIA:
        ses_access_key_id = env.get(ASIA_BORROWS[0], "")
        ses_secret_access_key = env.get(ASIA_BORROWS[1], "")

    otlp_creds = indirect(env, "OBS_OTLP_CREDENTIALS", suffix)
    forensics = forensics_triple(env, suffix)

    # 3. The backup plane. The bucket follows the CHANNEL and is refused when empty: backup-chunk-store.ts reads `env.ACCOUNT_BACKUP_S3_BUCKET ?? ''`, so an empty value does NOT throw there. It mints presigned URLs against bucket "" and every backup upload 404s at runtime.
    bucket_var = BUCKET_VAR_STABLE if target == STABLE else BUCKET_VAR_EDGE
    backup_bucket = env.get(bucket_var, "")
    if not backup_bucket:
        raise ScriptRefusalError(
            "%s: no backup bucket for TARGET=%s." % (SELF, target), *BUCKET_REFUSAL
        )

    backup_akid, backup_secret = backup_pair(env, target)

    config_key = config_server_key(env, target, suffix)
    store_kek = backup_store_kek(env, target, suffix)

    backup_endpoint = apply_jurisdiction(
        env.get("ACCOUNT_BACKUP_S3_ENDPOINT", ""), env.get("R2_JURISDICTION", "")
    )

    values = {var: env.get(source, "") for _key, var, source in KEYS if source}
    values.update(
        {
            "ses_key": ses_access_key_id,
            "ses_secret": ses_secret_access_key,
            "otlp_creds": otlp_creds,
            "backup_endpoint": backup_endpoint,
            "backup_bucket": backup_bucket,
            "backup_akid": backup_akid,
            "backup_secret": backup_secret,
            "config_server_key": config_key,
            "backup_store_kek": store_kek,
            "forensics_endpoint": forensics[0],
            "forensics_akid": forensics[1],
            "forensics_secret": forensics[2],
        }
    )
    values["report_private"] = indirect(env, REPORT_KEY_NAMES[0], suffix)
    values["report_public"] = indirect(env, REPORT_KEY_NAMES[1], suffix)
    # The social sign-in clients: the Worker key is the prefix itself, the value comes from `<PREFIX>_<SUFFIX>`.
    for key, var, _source in KEYS[-len(OAUTH_KEYS) :]:
        values[var] = indirect(env, key, suffix)
    return values


def check_nonempty(values: dict[str, str], env: dict[str, str]) -> None:
    """The sixteen guards, plus two more on stable. Raises on the FIRST empty one.

    An ABSENT variable and an EMPTY one are the same case: every value reaching
    here was read as `"${NAME:-}"` or through `${!var:-}`.
    """
    by_key = {key: values[var] for key, var, _source in KEYS}
    target = env.get("TARGET", "")
    for name in REQUIRED_NONEMPTY:
        if not by_key[name]:
            raise GuardError(name, env.get("WORKER_NAME", ""), target, env.get("SUFFIX", ""))


def json_shape_argv() -> list[str]:
    """`jq -e -R -s '<filter>'`, the twin's shape probe with the value on STDIN (`-R -s` reads it as one raw string, the string `--arg v` bound in the twin), as an argv a test can pin."""
    return ["jq", "-e", "-R", "-s", JSON_SHAPE_FILTER]


def _json_shape_ok(value: str) -> bool:
    """Both streams DISCARDED, as in the twin: jq's parse error quotes its input, and the input is a secret. The value goes on stdin as the bytes the environment held."""
    proc = subprocess.run(
        json_shape_argv(),
        input=value.encode("utf-8", "surrogateescape"),
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
        check=False,
    )
    return proc.returncode == 0


def check_json_shape(values: dict[str, str], env: dict[str, str]) -> None:
    """Refuse an OBS_OTLP_CREDENTIALS the Worker cannot parse. Runs after `check_nonempty`, so the value is never empty here. The message names the shape expected and never the value seen."""
    by_key = {key: values[var] for key, var, _source in KEYS}
    if not _json_shape_ok(by_key[JSON_SHAPE_KEY]):
        raise ScriptRefusalError(
            '%s: %s is not a JSON {"user","pass"} object for WORKER_NAME=%s TARGET=%s SUFFIX=%s.'
            % (
                SELF,
                JSON_SHAPE_KEY,
                env.get("WORKER_NAME", ""),
                env.get("TARGET", ""),
                env.get("SUFFIX", ""),
            ),
            *JSON_SHAPE_EXPLANATION,
        )


def jq_filter(optional: Iterable[str] = ()) -> str:
    """The object constructor (:248-277), rebuilt from `KEYS`, reading each value from the input object's field of the twin's jq variable name.

    Whitespace inside a jq program does not reach the output, so this is the twin's filter in meaning rather than in indentation. What MUST match is the key list and its order.
    """
    pairs = [(key, var) for key, var, _source in KEYS] + [(name, name) for name in optional]
    body = ", ".join("%s: .%s" % pair for pair in pairs)
    return "{%s}" % body


def jq_argv(optional: Iterable[str] = ()) -> list[str]:
    """`jq '{...}'` (:248-277) as an argv a test can pin. It carries the program only; the values are on stdin (`jq_input`)."""
    return ["jq", jq_filter(optional)]


def jq_input(values: dict[str, str], optional: Mapping[str, str] | None = None) -> str:
    """The values as one JSON object keyed by jq variable, in `KEYS` order, an absent one as the empty string. ASCII only (`ensure_ascii`), so a value the environment decoded with surrogate escapes still reaches jq."""
    document = {var: values.get(var, "") for _key, var, _source in KEYS}
    return json.dumps({**document, **(optional or {})})


def _jq(argv: list[str], document: str) -> tuple[int, str]:
    """The left half of the pipe: the values on stdin, stdout captured, stderr INHERITED.

    jq's diagnostics are the only explanation a workflow log would get if the document could not be built, and the twin's header records that this status used to be swallowed. Not captured here either.
    """
    proc = subprocess.run(argv, input=document, stdout=subprocess.PIPE, text=True, check=False)
    return proc.returncode, proc.stdout


def wrangler_argv(worker_name: str) -> list[str]:
    """`npx wrangler secret bulk --name "$WORKER_NAME"` (:278)."""
    return [*wrangler.ARGV, "secret", "bulk", "--name", worker_name]


def worker_dir() -> pathlib.Path:
    """`workers/account`, whose `node_modules/.bin/wrangler` the release installs. `wrangler.ARGV` is `npx --no-install`, which resolves only a local binary at or above its cwd and never PATH, so from any other directory it dies on `npx canceled due to missing packages` (finding e69747ea, sibling of the www pusher's fc8ad2fd)."""
    return paths.repo_root() / "workers" / "account"


def _wrangler(argv: list[str], payload: str) -> int:
    """The right half of the pipe. BOTH streams inherited, as the twin leaves them: wrangler's own output is the entire visible result of a good run. It starts in `worker_dir()`; jq, the left half, runs where the caller stands."""
    proc = subprocess.run(argv, input=payload, text=True, check=False, cwd=worker_dir())
    return proc.returncode


def main(argv: list[str]) -> int:
    refused = common.refuse_arguments(argv)
    if refused is not None:
        return refused

    # ORDER IS OBSERVABLE: `require_cmd jq` runs first, so a run missing both binaries names jq, and both run BEFORE the three `:?` refusals.
    for tool in ("jq", "npx"):
        try:
            common.require_cmd(tool)
        except common.RefusalError as exc:
            exc.report()
            return exc.code

    env = read_env()

    for name, message in MISSING_MESSAGES:
        if not env.get(name, ""):
            # DIVERGENCE A: bash prefixes this with `<path>: line <n>: `.
            print(message, file=sys.stderr)
            return 1

    try:
        values = resolve(env)
        check_nonempty(values, env)
        check_json_shape(values, env)
    except ScriptRefusalError as exc:
        for line in exc.lines:
            print(line, file=sys.stderr)
        return exc.code

    optional = optional_settings(env)
    jq_status, payload = _jq(jq_argv(optional), jq_input(values, optional))
    wrangler_status = _wrangler(wrangler_argv(env["WORKER_NAME"]), payload)

    # `set -o pipefail`: the rightmost non-zero status wins.
    return wrangler_status or jq_status


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
