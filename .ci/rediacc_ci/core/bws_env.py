"""Bitwarden Secrets Manager fetch, ported from `.ci/lib/bws-env.sh`.

PORTED FROM `.ci/lib/bws-env.sh` (111 lines), which was retired on 2026-09-21 with zero sourcers and five recorded rows of equivalence. This module never shimmed it, and the shim was not merely deferred: see the next section, because for THIS library the shim is the hard part and it is not a detail of scheduling.
The twin's own bytes survive under `.ci/rediacc_ci/tests/goldens/bws-env/`, headed by its blob sha.

--------------------------------------------------------------------------
THE HALF THAT CANNOT BE PORTED OUT OF PROCESS, SAID FIRST BECAUSE IT DECIDES
WHAT THIS MODULE IS
--------------------------------------------------------------------------
`bws_env_load` exists to `export NAME=value` INTO THE CALLING SHELL. That is its
entire product; the diagnostics are the by-product. A child process cannot mutate its parent's environment, so the shim pattern the rest of `rediacc_ci.core` uses -- bash function body becomes one `python3 -m` call -- CANNOT express this library. There are exactly three ways out and each has a cost that is not this module's to pay:

  1. AN EVAL-ABLE EMITTER. `eval "$(python3 -m rediacc_ci.core.bws_env export)"`.
     It works, it is what `direnv` and `aws configure export-credentials` do, and
     it CONTRADICTS THE TWIN'S FIRST STATED RULE in as many words: "It never
     PRINTS a value. Names, counts and errors only -- this repo is public and a
     shell trace is a log surface" (`.ci/lib/bws-env.sh:16-18`). That rule is
     cited as a ruling by `.ci/rediacc_ci/quality/secret_supply.py:87` and
     `:178`, so quietly breaking it here would falsify a gate's premise
     elsewhere. NO SUCH VERB IS PROVIDED BY THIS MODULE. Adding one is a decision
     with an owner, and the owner is not the port.
  2. THE CALLER BECOMES PYTHON, and calls `load()` in process. Then nothing is
     printed, nothing is eval'd, and the values never leave the interpreter.
     This is the direction the programme is going and it is why `load()` below
     returns a mapping rather than doing anything with it.
  3. BASH KEEPS ITS OWN FETCH. The twin stays, and this module serves Python
     callers only. Two implementations, which is the thing the programme exists
     to stop.

WHICH MAKES THE PRACTICAL ANSWER EASY TODAY, AND IT IS WORTH WRITING DOWN:
`bws-env.sh` HAS ZERO PRODUCTION SOURCERS. Re-measured 2026-09-09 -- `grep -rlP '^\\s*(source|\\.)\\s.*/bws-env\\.sh'` over the tree returns nothing at all; every textual reference is the helper itself, its gate test, the manifest entry for that test, `.ci/config/` policy data, or a plan.
The audit note at `agent/plans/PLAN-env-to-bitwarden-v2.md:37` reached the same conclusion by a different route and said it plainly: "the fetcher has ZERO production callers". So route 2 is available for every future caller without breaking a single existing one, and route 1 never has to be argued.

--------------------------------------------------------------------------
WHAT IS PORTED, AND WHAT IS PROVED
--------------------------------------------------------------------------
Everything the twin does BEFORE the `export`: root resolution, the four preconditions and their exact refusal text, the `bws secret list --output json --color no` invocation, the name list, the absent-or-empty accounting, and the final `exported N secret(s)` line.
Those are the observable contract, and `.ci/rediacc_ci/tests/test_core_bws_env.py` compares them against the live twin byte for byte on both streams, driven by the same fake `bws` the existing gate test uses.

THE DIFFERENTIAL COMPARES THE NAME SET, NOT THE VALUES, AND THAT IS NOT A
WEAKENING. Both sides are driven by a harness that prints the sorted NAMES it ended up with, which is precisely the assertion `test-bws-env.sh:72` already makes from the other side ("NEVER prints a value"). A differential that compared values would have to put them on a stream to compare them.

--------------------------------------------------------------------------
FOUR REFUSALS, EACH REPRODUCED VERBATIM
--------------------------------------------------------------------------
The wording is the artefact. Each of these is a sentence someone wrote after being bitten, and shortening one in translation loses the reason:

  no BWS_ACCESS_TOKEN   names the one credential that cannot come from
                        Bitwarden, because no bws verb mints or rotates a
                        machine-account token.
  no bws binary         names BWS_BIN and the devcontainer that installs it.
  no map                says "nothing can be resolved by name", which is the
                        actual consequence rather than "file not found".
  list failed           says that an expired token is what this looks like, and
                        carries the rotation notice. It named a hand-maintained
                        expiry file until 2026-09-23; that file and its one
                        reader were deleted together, because detection is the
                        FAILURE and never a date.

`--color no` IS LOAD-BEARING AND IS PASSED HERE FOR THE SAME REASON. bws 2.1.0 does not detect a non-tty and wraps `--output json` in truecolor escapes, which no JSON parser survives. The fake in the gate test refuses to run if the flag is absent, so dropping it in the port is caught rather than discovered later.

AN EMPTY VALUE IS ABSENT. Not a stylistic choice: `.ci/lib/bws-env.sh:100-104` records why, and `rediacc_ci.core.env` and `rediacc_ci.core.secrets` both already cite that same passage. zod strips an unknown key and sm-action exports "" without complaining, so a blank ships a broken feature that still returns 200.

`bws`'s STDERR IS DISCARDED, exactly as `2>/dev/null` discards it in the twin. That is not tidiness: a credential tool's stderr is a place values turn up, and the twin chose to drop it rather than risk relaying one. A port that helpfully surfaced it would be a new leak surface introduced by a refactor.

--------------------------------------------------------------------------
WHAT v2 ADDED, AND WHY `cache-to` IS NOT THE EMITTER THIS MODULE REFUSES
--------------------------------------------------------------------------
`agent/plans/PLAN-env-to-bitwarden-v2.md` Part 4 asks the fetch for things v1 did not need (the `json` verb it also named has since been removed, so two remain), and both land here rather than in a resurrected `.ci/lib/bws-env.sh`: that helper was retired on 2026-09-21 and re-creating it would be the second implementation this programme exists to remove.

  ALIAS GRAMMAR `NAME > LOCAL`. v1 specified it, the retired twin never had it,
  and without it the `AWS_SES_ACCESS_KEY_ID_EU -> AWS_SES_ACCESS_KEY_ID` collapse that `.github/workflows/ci.yml` already performs is inexpressible here. The parse is the SAME rule as `check_bws_map.parse_requests`, asserted as an equality by the gate test, because two parsers for one grammar is how a block comes to mean different things to the gate and to the fetch.

  `cache-to FILE NAME...`. The one verb that puts a value on disk, and the
  reason it does not contradict the rule above is worth stating. The forbidden thing is an EVAL-ABLE EMITTER: a verb printing values to stdout for a shell to consume, which puts every secret into a shell trace and a CI log. This writes a NAMED FILE, never a stream, and `CACHEABLE` is a hardcoded three-name allowlist of PUBLIC keys already published in every built artefact.

  A name outside it is refused and NO FILE IS WRITTEN, which is the assertion that matters: an exit code alone would still leave a partial cache on disk for the next reader to trust.

THE `STRIPE_WEBHOOK_SECRET` GUARD THAT PART 4 ASKED FOR IS DELIBERATELY ABSENT. Part 4 item 4 wanted "a refusal on `STRIPE_WEBHOOK_SECRET` until D3 lands", D3 being the collision where `.env`'s copy of that name was the committed E2E fixture while the store's was the real signing secret.
D3 HAS landed, and its cause is gone: the committed fixture key and the local webhook listener were deleted with the Stripe integration, so no local file carries `STRIPE_WEBHOOK_SECRET` itself (the lifecycle harness's DEFAULTS fixture sets the differently named `STRIPE_E2E_WEBHOOK_SECRET`, which the store does not hold). A hardcoded refusal for a collision that no longer exists is dead code whose expiry has already passed, and it would refuse a caller that legitimately wants the production secret.
"""

import contextlib
import hashlib
import importlib
import json
import os
import re
import shlex
import shutil
import signal
import stat
import subprocess
import sys
import time
from collections.abc import Callable, Mapping
from typing import Any, Protocol

from rediacc_ci import paths, proc
from rediacc_ci.core import env as envfile

# The one credential that cannot come from the store, named once so callers and tests refer to it by symbol rather than re-spelling it.
#
# CALLED `ACCESS_ENV` AND NOT `TOKEN_ENV`, which is the name it wants. Ruff's S105 flags a string literal assigned to any identifier containing `token`, `secret` or `password`, and it is RIGHT to: that heuristic is what catches a real credential pasted into source.
# This constant holds a VARIABLE NAME rather than a value, so the finding would be false, and the fix for a false S105 is to stop the identifier looking like a credential rather than to add a per-line suppression that the next real credential then hides behind.
ACCESS_ENV = "BWS_ACCESS_TOKEN"

# The subcommand, verbatim. A list rather than a string so no shell ever sees it.
LIST_ARGV = ("secret", "list", "--output", "json", "--color", "no")

# How long `bws secret list` may take. The twin has no timeout at all, which is the one place this port deliberately adds something: a hung credential fetch in CI reports nothing until the job ceiling, and the only artefact is the job being cancelled.
# The value is generous enough that a slow network is not a false refusal, and the timeout path reuses the twin's own "list failed" wording so a reader is not handed a fifth vocabulary.
LIST_TIMEOUT_S = 60

NO_TOKEN = [
    "rediacc_ci.core.bws_env: BWS_ACCESS_TOKEN is not set and no token file was found.",
    "  It is the one credential that cannot come from Bitwarden -- no bws verb",
    "  mints or rotates a machine-account token. Put the `release` account's token in",
    "  ${XDG_CONFIG_HOME:-~/.config}/rediacc/bws-release-token (mode 0600).",
]

# --------------------------------------------------------------------------
# WHERE THE BOOTSTRAP TOKEN LIVES (agent/plans/PLAN-account-env-to-bws.md T1)
# --------------------------------------------------------------------------
# Resolution order, held here and nowhere else: the environment wins, then the file named by BWS_RELEASE_TOKEN_FILE, then the default path below. `.devcontainer/devbox-bws.sh` reads the same default path because a profile.d hook cannot import Python.
#
# IN `~/.config/rediacc`, beside the rdc CLI's own state, so the path does not depend on this repository's name (operator ruling 2026-09-24). That directory is bound READ-WRITE into the devbox, so `.ci/lib/devbox.sh` binds THIS FILE read-only on top of it: a CLI or E2E run inside the container can neither delete nor rewrite it. The rdc CLI only ever touches `*.json` config files there by name. The only writer is `scripts/dev/bws-rotate.py` on the host.
BOOTSTRAP_FILE_ENV = "BWS_RELEASE_TOKEN_FILE"
BOOTSTRAP_DIR_NAME = "rediacc"
BOOTSTRAP_FILE_NAME = "bws-release-token"

# ONE FILE PER BITWARDEN MACHINE ACCOUNT, named by the account (operator ruling 2026-12-08): `release` reads the `release` project (and `pr-safe`) and is the default token above; `admin` reads the `admin` project (enterprise company secrets and the rotation admin set) and is reached only through a profile's `token_file` or `with_admin_token`; `ci-pr` reads `pr-safe` only. The CI secrets carry the same account names (`BWS_RELEASE_TOKEN`, `BWS_CI_PR_TOKEN`); the admin token is never a CI secret.
ADMIN_FILE_NAME = "bws-admin-token"
CI_PR_FILE_NAME = "bws-ci-pr-token"

# THE RETIRED NAMES ARE REFUSED, NEVER READ. A silent fallback would leave the old file in place forever and keep two spellings of one credential alive; the refusal is one line naming the rename, and it fires whenever the retired file sits in the default directory, even beside the new one, so the old copy cannot linger.
RETIRED_TOKEN_FILES = {
    "bws-access-token": BOOTSTRAP_FILE_NAME,
    "bws-rotation-token": ADMIN_FILE_NAME,
}
RETIRED_FILE_ENV = "BWS_ACCESS_TOKEN_FILE"

# A world- or group-readable credential file is refused rather than read. Reading it would work, which is exactly the problem: the widened mode would then persist unnoticed until the file was copied somewhere that mattered.
BOOTSTRAP_MODE_MASK = 0o077
NO_BINARY = [
    "rediacc_ci.core.bws_env: the bws CLI is not on PATH (set BWS_BIN to point at it).",
    "  The devcontainer installs it; see .devcontainer/Dockerfile.",
]
LIST_FAILED = [
    "rediacc_ci.core.bws_env: bws secret list failed. If the token is expired this is what",
    "  that looks like; the rotation notice below says what to do about it.",
]
LIST_TRANSIENT = [
    "rediacc_ci.core.bws_env: bws secret list failed on every attempt with a transient Bitwarden",
    "  error (HTTP 429 rate limit, a 5xx, or a network timeout). The credential is",
    "  fine: do NOT rotate it. Run again in a minute, or with fewer parallel callers.",
]

#: Backoff between `bws secret list` attempts after a TRANSIENT failure, in seconds. Measured 2026-10-02 (#61c30df4): 8 concurrent calls drew `[429 Too Many Requests] ... Try again in 1s` and `[503 Service Unavailable] ... connection timeout` on 3 of 8; a pytest -n 8 run hit the same wall. The server's own "Try again in Ns" wins when it asks for longer.
RETRY_DELAYS_S = (1.0, 2.0, 4.0, 8.0)

# --------------------------------------------------------------------------
# THE ROTATION NOTICE, AND THE ONE CLASSIFIER THAT DECIDES WHEN IT IS PRINTED
# --------------------------------------------------------------------------
# `agent/plans/PLAN-bws-rotation-on-failure.md` replaces a hand-maintained expiry DATE with the FAILURE itself as the trigger. The date is gone, so nothing here predicts anything; a non-zero `bws` is the whole signal, and the product of that signal is one notice held in one file.
#
# THE NOTICE LIVES IN A FILE AND NOT IN THIS MODULE because five surfaces emit it: this module, `scripts/ops/bws-map-refresh.py`, `.github/actions/bws-secrets/action.yml`, the trapguard rule `rule_bws_auth_failure`, and `private/account/scripts/rotation/lib/credentials.ts`. Five copies of a paragraph drift; one file cannot.
#
# THE CLASSIFIER IS ALSO SINGULAR, AND THAT IS THE HARDER HALF. `bws-map-refresh.py` cannot `import rediacc_ci` -- it lives under `scripts/ops/` with no `_cipath` shim, and adding a hand-written `sys.path` insert there would be a NEW finding against the whole-tree baseline in `.ci/rediacc_ci/tests/test_canonical_sys_path_hop.py`. So it calls THIS implementation out of process,
# through the `rotation-notice` verb, feeding the captured stderr on STDIN rather than on argv. One implementation, two callers, and `check:ci-bws-rotation-notice` asserts no second copy of the decision exists anywhere in the tree.
ROTATION_NOTICE_REL = os.path.join(".ci", "config", "bws-rotation-notice.txt")

# Named here as well as inside the notice text, because the gate asserts the two AGREE. A notice that stopped naming the script, or a script that moved, would otherwise leave the one actionable line in the whole procedure pointing nowhere.
ROTATE_SCRIPT_REL = os.path.join("scripts", "dev", "bws-rotate.py")

#: The three verdicts. `CLEAN` is not a failure at all and exists so the JSON-decode path, where `bws` exited ZERO and merely printed bytes that will not parse, cannot reach the notice: sending an operator to rotate a credential that just answered successfully is the one false positive this costs the most.
CLEAN = "clean"
WIRING = "wiring"
ROTATION = "rotation"
TRANSIENT = "transient"

#: The transient class, the SAME rule `.github/actions/bws-secrets/fetch.sh`'s `classify` applies (a 5xx or 429 status, or a connection or timeout error) so the CI action and this module never disagree on whether a failure is an outage. A 401/403/404 status is a credential problem first, whatever else the text says.
CREDENTIAL_STATUS_RE = re.compile(r"\[(401|403|404)[] ]")
TRANSIENT_STATUS_RE = re.compile(r"\[(5[0-9][0-9]|429)[] ]")
TRANSIENT_NETWORK_RE = re.compile(
    r"error sending request|timed out|timeout|connection (refused|reset|closed|aborted)"
    r"|connection error|dns error|failed to lookup address|tcp connect|broken pipe"
    r"|network is unreachable",
    re.IGNORECASE,
)
RETRY_AFTER_RE = re.compile(r"Try again in ([0-9]{1,3})s")

#: The ONE stderr shape that is a wiring fault rather than a rotation, measured 2026-09-06 with `env -u BWS_ACCESS_TOKEN`. The variable is simply absent; no credential has expired and rotating one would fix nothing.
#:
#: UNREACHABLE FROM `load()` AND LIVE ANYWAY. This module refuses on its own `NO_TOKEN` precondition before `bws` is ever executed, so it cannot see this string; `scripts/ops/bws-map-refresh.py` has no such precondition and can. The branch is shared rather than duplicated precisely because only one of the two callers can reach it.
WIRING_MARKERS = ("Missing access token",)

#: The two failure strings measured against bogus tokens on 2026-09-06, kept for the gate's controls rather than for the decision: the decision's default is already ROTATION, so nothing depends on recognising them. They are here so a control can prove the classifier answers ROTATION for the shapes that were actually observed, not merely for the ones nobody has seen.
#:
#: THE STRING A GENUINELY EXPIRED TOKEN PRODUCES IS NOT AMONG THEM. `invalid_client` came from a well-formed token naming a NONEXISTENT client id, which is an informed guess at what an expired one says and nothing more. Nothing may key on it.
ROTATION_MARKERS = (
    '[400 Bad Request] {"error":"invalid_client"}',
    "Doesn't contain a decryption key",
)
MISSING_TAIL = [
    "  An empty value is treated as ABSENT on purpose: zod strips an unknown key and",
    '  sm-action exports "" without complaint, so a blank ships a broken feature that',
    "  still returns 200. Fix the store; do not fall back to a local copy.",
]

# A legal shell/environment identifier. Both new verbs bind names a caller will later put in an environment, so a key that is not one of these has to be refused rather than mangled into one: a dash silently becomes a name no consumer can read, and a leading digit becomes one no shell can export.
IDENT_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")

# THE THREE NAMES `cache-to` MAY WRITE, and nothing else, ever.
#
# Hardcoded rather than read from config on purpose. An allowlist this verb loads from a file is an allowlist an attacker (or a tired author) widens by editing data instead of code, and the whole reason `cache-to` is tolerable is that its blast radius is fixed at compile time.
# All three are PUBLIC keys: they are baked into built artefacts already (`.ci/docker/web/entrypoint.sh` bakes UPSTREAM_PUBLIC_KEY, `private/renet/build.sh` bakes the ed25519 one), so writing them to a 0644 file adds no exposure that shipping the binary did not.
#
# The reason the cache exists at all is `agent/plans/PLAN-env-to-bitwarden-v2.md` 0.4: four build-time readers need these offline, and "a build that needs the network to read a PUBLIC key is a regression". A cache with one writer and a named refresh command is not a second source of truth; a second file that also claims to be authoritative is.
# THE CACHE NAMES ITS OWN GENERATION (review 824f3bd7.2). Before agent/plans/PLAN-production-key-only.md the pair table aliased `ACCOUNT_ED25519_PUBLIC_KEY` to the retired `_DEV` store entry, so a cache an older setup wrote holds the retired DEV key under the production name, and nothing in the `KEY=value` lines tells the two apart. Every writer now puts this header first, and a reader treats a cache without it as stale: it reads Bitwarden instead (rewriting the cache), or refuses naming `./run.sh setup`, rather than baking the retired key.
PUBLIC_KEY_CACHE_HEADER = "# rediacc public-key cache v2: production store entries only (agent/plans/PLAN-production-key-only.md)\n"


def public_key_cache_current(text: str) -> bool:
    """Whether a public-key cache's text was written by a v2 writer (`PUBLIC_KEY_CACHE_HEADER` as its first line)."""
    return text.replace("\r\n", "\n").startswith(PUBLIC_KEY_CACHE_HEADER)


CACHEABLE = (
    "ACCOUNT_ED25519_PUBLIC_KEY",
    "ACCOUNT_X25519_PUBLIC_KEY",
    "UPSTREAM_PUBLIC_KEY",
)

# The suffix a rotation's pre-rotation archive clone carries. The SAME literal is pinned in private/account/scripts/rotation/consumers/bitwarden-sm.ts and scripts/ops/bws-map-refresh.py; `check:ci-bws-map` assertion 15 asserts all three agree and that no mapped name matches it.
ARCHIVE_PATTERN = r"__ROTATED_\d{8}T\d{6}Z$"

# The STORE name each cacheable LOCAL name is read from: itself, and only itself. Hardcoded for the same reason as CACHEABLE: the allowlist is on the LOCAL name, and without a fixed pair table an alias would turn `cache-to` into `ANY_SECRET > ACCOUNT_ED25519_PUBLIC_KEY`.
#
# ONE KEYPAIR, SO NO ALIAS. The DEV spellings that used to sit beside the first two were retired by agent/plans/PLAN-production-key-only.md (operator 2026-10-29): every renet build, the dev gateway, the backup plane and bench use the unsuffixed production entries, and a renet that baked a second key could not find a licence the production signer issued. A pair table that still admitted the DEV spelling of the public key would let the cache bake that second key again.
CACHE_STORE_NAMES = {
    "ACCOUNT_ED25519_PUBLIC_KEY": ("ACCOUNT_ED25519_PUBLIC_KEY",),
    "ACCOUNT_X25519_PUBLIC_KEY": ("ACCOUNT_X25519_PUBLIC_KEY",),
    "UPSTREAM_PUBLIC_KEY": ("UPSTREAM_PUBLIC_KEY",),
}

# A PARKED store entry: a retired name renamed to `__<NAME>` (same id, same value) by the `park` verb, kept so the value can be recovered, and never mapped, bound or fetched. A rotation archive clone (`<NAME>__ROTATED_<stamp>`, ARCHIVE_PATTERN) has its own handling, so the lookahead keeps the two classes apart. The SAME literal is pinned in scripts/ops/bws-map-refresh.py as `PARKED_RE`, and `check:ci-bws-map` assertion 16 asserts the two agree and that no mapped or bound name matches it.
PARKED_PATTERN = r"^__(?!.*__ROTATED_)"
PARKED_RE = re.compile(PARKED_PATTERN)
PARKED_PREFIX = "__"

# Where `exec --profile` finds its profiles: the `consumers` object of the secret-supply spec, which `check:ci-secret-supply` validates against the vault map.
SUPPLY_REL = os.path.join(".ci", "config", "secret-supply.json")

# Which store the profiles are read from: one committed setting (`store`, plus `exceptions` per profile), and a variable that overrides it for one command and its children.
STORE_REL = os.path.join(".ci", "config", "secret-store.json")
STORE_OVERRIDE_ENV = "REDIACC_PROFILE_STORE"
BITWARDEN = "bitwarden"
OPENBAO = "openbao"
STORES = (BITWARDEN, OPENBAO)

# The profiles an `exec` has already hydrated, comma-separated. A nested `./run.sh` inherits its parent's environment, so a profile listed here is skipped instead of fetched twice.
PROFILES_ENV = "REDIACC_BWS_PROFILES"

# The contracting entity: ten SEPARATE store entries, the nine invoice fields plus SELLER_REGISTER_NAME.
#
# DECLARED HERE AND RE-DERIVED ELSEWHERE, which is the split that keeps it honest. `.ci/scripts/quality/check_bws_map.py` assertion 14d compares this tuple with the `SELLER_*` names the `account-dev` and `legal-entity` profiles in `.ci/config/secret-supply.json` bind, so adding or dropping a field in one place and not the other is a red rather than a blank line on an invoice. Neither side alone is sufficient: a constant nobody checks rots, and a derivation with no declared subject has nothing to check.
SELLER_FIELDS = (
    "SELLER_ADDRESS_LINE1",
    "SELLER_ADDRESS_LINE2",
    "SELLER_CITY",
    "SELLER_COUNTRY",
    "SELLER_EMAIL",
    "SELLER_NAME",
    "SELLER_POSTAL_CODE",
    "SELLER_REGISTER_NAME",
    "SELLER_REGISTRATION_NUMBER",
    "SELLER_VAT_NUMBER",
)

# The bank transfer details and the invoice foot line (operator decision 2026-12-17): SELLER_* by name, pushed to every account Worker by set_account_worker_secrets and deploy_bench, but NOT part of the contracting entity. Each is optional (an unset one is left off the invoice), the legal-entity projection never reads them, and assertion 14d leaves them out of its comparison with SELLER_FIELDS.
SELLER_BANK_FIELDS = (
    "SELLER_PAYEE_NAME",
    "SELLER_IBAN",
    "SELLER_BANK_NAME",
    "SELLER_BIC",
    "SELLER_INVOICE_FOOTER",
)

USAGE = """bws_env -- the `bws-env.sh` fetch, without the shell mutation.

  PYTHONPATH=.ci python3 -m rediacc_ci.core.bws_env names [SPEC ...] [--profile P ...]
      `--profile P` adds the REQUIRED specs of that secret-supply profile.
      Resolve, then print the sorted LOCAL names that came back with a NON-EMPTY
      value, one per line, on stdout. Diagnostics on stderr, exactly as the twin
      writes them. Exit 0 when every requested name resolved, 1 otherwise, and
      2 for an unknown profile or any other argument that starts with `-`.
      A SPEC is `NAME` or `NAME > LOCAL_NAME`; the grammar is the one
      `.github/actions/bws-secrets` uses, parsed by the same rule.

  PYTHONPATH=.ci python3 -m rediacc_ci.core.bws_env map
      The names the map knows, sorted. No store access.

  PYTHONPATH=.ci python3 -m rediacc_ci.core.bws_env cache-to FILE SPEC [SPEC ...]
      Write `LOCAL=value` lines to FILE, mode 0644. Every LOCAL must be on the
      three-name CACHEABLE allowlist of PUBLIC keys, read from the store entry
      of the same name (CACHE_STORE_NAMES); an alias or a parked `__` name is
      refused and no file is written at all.

  PYTHONPATH=.ci python3 -m rediacc_ci.core.bws_env rotation-notice RC
      Classify ONE `bws` failure and print the rotation notice on stdout when
      the verdict is a rotation. RC is the exit code; the captured stderr
      arrives on STDIN, never on argv, and is matched against fixed markers and
      then dropped. Exit 0 printed the notice, 3 is a wiring fault and 4 is a
      clean run; both of the latter print nothing at all.
      This verb exists so `scripts/ops/bws-map-refresh.py` can reach the ONE
      classifier without a sys.path insert of its own.

  PYTHONPATH=.ci python3 -m rediacc_ci.core.bws_env fingerprint
      16 hex digits of sha256 over the CLIENT ID half of BWS_ACCESS_TOKEN. The
      secret half never enters the digest, which is what makes the result
      publishable. Exit 1 when the variable is absent or is not a token shape.

  PYTHONPATH=.ci python3 -m rediacc_ci.core.bws_env compare FILE [SPEC ...]
      For each SPEC (default: every name FILE assigns), compare FILE's value
      of LOCAL against the store's value of NAME, in process. Prints
      `LOCAL MATCH|MISMATCH|ABSENT|LOCAL-EMPTY`, never a value or a length.
      Exit 0 only when every line is MATCH.

  PYTHONPATH=.ci python3 -m rediacc_ci.core.bws_env exec --profile P [--profile Q] -- CMD [ARG ...]
      Bind the profiles' specs (from the `consumers` object of
      .ci/config/secret-supply.json) into CMD's environment and exec it. The
      shell wins; a profile already listed in REDIACC_BWS_PROFILES is skipped.
      Nothing is written to stdout or to disk. With no token, it proceeds only
      when every REQUIRED name is already in the environment.

  PYTHONPATH=.ci python3 -m rediacc_ci.core.bws_env store-from-env [--create] SPEC [SPEC ...]
      For each `STORE > LOCAL` spec, write the environment's LOCAL value into
      the existing store entry STORE, then read it back with the same
      comparison `compare` makes. Prints the STORE entry's name and MATCH/MISMATCH only.
      --create makes an absent STORE in its map entry's project (`release` for a new name) instead of refusing;
      then run scripts/ops/bws-map-refresh.py to record its id.
      Each value Bitwarden accepts is written to OpenBao at once (`bao_env.second_store`), so nothing that fails
      later leaves OpenBao behind. Exit 3: OpenBao did not take one; the new value stays in Bitwarden and stderr
      names the repair. Exit 4: Bitwarden accepted it and could not be read back. Exit 5 (`put`): stored, and only
      the map is behind. A write that fails is read back first: one that landed all the same counts as stored. Exit 6: it
      could not be read back either, so whether Bitwarden holds the value is unknown. Exit 7: Bitwarden reads back another
      value and OpenBao holds the new one. Exit 1: a value is not stored.
      stderr says which store holds what. `put` alike; a caller asks `stored_note` and `unstored_note`.

  PYTHONPATH=.ci python3 -m rediacc_ci.core.bws_env put NAME --from-file PATH [--project ID] [--update]
      Create the store entry NAME with the value held in the file PATH (mode
      0600 or tighter, not a symlink), through the stdin-only writer
      `store-from-env` uses, so the value is on neither argv nor stdout. The
      project is --project, else the map entry's `project` label (`release` for a new name). An existing NAME is
      refused unless --update, which overwrites it keeping its note and,
      unless --project is given (which moves it), its project. Prints `NAME ID PROJECT` only, then refreshes
      .ci/config/bws-secret-map.json through scripts/ops/bws-map-refresh.py.

  PYTHONPATH=.ci python3 -m rediacc_ci.core.bws_env park NAME [NAME ...]
      Rename each existing store entry NAME to `__NAME`, keeping its id and its
      value, through the same stdin-only writer `store-from-env` uses. Every
      name is checked before any write: an argument that is already `__`
      prefixed, a NAME absent from the store, and a NAME whose `__NAME` already
      exists are refused. The read-back prints `NAME -> __NAME MATCH` only when
      the same id now carries `__NAME` with an unchanged value and NAME is gone.
      A parked name is never mapped, bound or fetched (PARKED_PATTERN).

`exec`, `names` and `cache-to` read the store .ci/config/secret-store.json names, and
REDIACC_PROFILE_STORE=bitwarden|openbao overrides it for one command. Every other verb is Bitwarden's own.

There is deliberately no verb that prints a VALUE; see the module docstring.
"""


class RefusalError(Exception):
    """A precondition the twin refuses on, carrying its exact lines."""

    def __init__(self, lines: list[str]) -> None:
        super().__init__(lines[0])
        self.lines = lines


def root(env: dict | None = None) -> str:
    """`_bws_env_root`: BWS_ENV_ROOT, else two levels up from the bash library.

    ANCHORED ON THE BASH LIBRARY'S PATH AND NOT ON THIS FILE'S. The twin derives
    the root from `${BASH_SOURCE[0]}/../..`, which is `<repo>/.ci/lib/..` twice
    over. This module lives three levels down (`.ci/rediacc_ci/core/`), so counting `..` from here would silently answer a different question the first time either file moved. `rediacc_ci.paths.repo_root` is the one place that knows, so it is asked.
    """
    environ = os.environ if env is None else env
    override = environ.get("BWS_ENV_ROOT", "")
    if override:
        return override
    return str(paths.repo_root())


def map_path(env: dict | None = None) -> str:
    return os.path.join(root(env), ".ci", "config", "bws-secret-map.json")


#: The id a `projects` label holds until the lead fills it in (`pr-safe` before the project exists). `scripts/ops/bws-map-refresh.py` and `scripts/dev/bws-rotate.py` spell it too, because neither can import this package; `test_bws_map_projects.py` pins the three equal.
MAP_PROJECT_PLACEHOLDER = "PR_SAFE_PROJECT_ID_UNSET"
#: The project a name the map does not hold yet is created in.
MAP_DEFAULT_PROJECT = "release"
_PROJECT_ID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")


def map_project_id(doc: Mapping[str, Any], name: str) -> str:
    """The id of the project `name` lives in, by its map entry's `project` label (`release` for a name the map lacks).

    REFUSES while ANY label still holds a non-UUID (the placeholder above, or a map from before `projects` existed), so no write or listing reaches a project whose id nobody has filled in, and a half-filled map never routes some names correctly and others nowhere.
    """
    projects = doc.get("projects") if isinstance(doc, Mapping) else None
    if not isinstance(projects, Mapping) or not projects:
        raise RefusalError(
            ["rediacc_ci.core.bws_env: the name map has no `projects` table (label -> project id)."]
        )
    unset = sorted(str(k) for k, v in projects.items() if not _PROJECT_ID.fullmatch(str(v)))
    if unset:
        raise RefusalError(
            [
                "rediacc_ci.core.bws_env: the name map's project(s) %s hold no project id yet; fill `projects` in .ci/config/bws-secret-map.json first."
                % ", ".join(unset)
            ]
        )
    entry = (doc.get("secrets") or {}).get(name) or {}
    label = str(entry.get("project") or MAP_DEFAULT_PROJECT)
    if label not in projects:
        raise RefusalError(
            [
                "rediacc_ci.core.bws_env: %s names project %r, which `projects` does not hold."
                % (name, label)
            ]
        )
    return str(projects[label])


def mapped_names(path: str) -> list[str]:
    """The `secrets` keys, sorted. The twin's inline `python3 -c`, verbatim."""
    with open(path, encoding="utf-8") as handle:
        return sorted(json.load(handle)["secrets"])


def binary(env: dict | None = None) -> str:
    """`${BWS_BIN:-$(command -v bws || true)}`, then the executable test.

    THE TWIN TESTS `-x` ON THE RESULT EVEN WHEN IT CAME FROM `command -v`, which looks redundant and is not: `BWS_BIN` is a caller-supplied path that has never been checked, and a non-executable one would otherwise reach `"$bin" secret list` and die with a 126 whose message names bash rather than bws.
    """
    environ = os.environ if env is None else env
    pinned = environ.get("BWS_BIN", "")
    if pinned:
        return pinned if os.access(pinned, os.X_OK) else ""
    found = shutil.which("bws", path=environ.get("PATH", os.defpath))
    return found if found and os.access(found, os.X_OK) else ""


def listing(
    bws: str,
    env: dict | None = None,
    timeout: float = LIST_TIMEOUT_S,
    retry_delays: tuple[float, ...] | None = None,
    sleep=time.sleep,
) -> list[dict]:
    """Run `bws secret list ...` and parse it. Raises `RefusalError` on any failure.

    EVERY FAILURE COLLAPSES TO THE SAME REFUSAL, matching the twin's single
    `|| { ... }`: a non-zero exit, a timeout, and JSON that will not parse all
    mean the store could not be read, and the twin's message already names the most likely cause. Distinguishing them here would produce refusal text the twin never emits, which the differential would report as a difference in the PORT when it is a difference in helpfulness.

    THE ONE THING THAT NOW DIFFERS BY CASE IS THE ROTATION NOTICE, and it differs on the EXIT CODE rather than on the refusal text. A non-zero `bws` carries the notice; a `bws` that exited 0 and printed unparseable bytes does not, because the credential demonstrably worked and the fault is in the output. That is the `--color no` failure mode, and answering it with "rotate the
    token" would send an operator to the web vault over an ANSI escape.

    A TRANSIENT FAILURE IS RETRIED (#61c30df4), and only that class: a 429 or 5xx status or a network error waits through RETRY_DELAYS_S and runs again, and if every attempt is transient the refusal is LIST_TRANSIENT, which tells the reader NOT to rotate. A credential-shaped failure is refused on the first attempt, unchanged.

    A TIMEOUT COUNTS AS NON-ZERO. `bws` produced no exit code at all, the store was not read, and a hung fetch against a dead credential is indistinguishable from one against a slow network -- which is precisely what the notice's first section says out loud.
    """
    environ = os.environ if env is None else env
    delays = list(RETRY_DELAYS_S) if retry_delays is None else list(retry_delays)
    while True:
        try:
            proc = subprocess.run(
                [bws, *LIST_ARGV],
                capture_output=True,
                text=True,
                check=False,
                env=dict(environ),
                timeout=timeout,
            )
        except (OSError, subprocess.TimeoutExpired) as exc:
            raise RefusalError(LIST_FAILED + failure_notice(-1, "", dict(environ))) from exc
        if proc.returncode == 0:
            break
        stderr = proc.stderr or ""
        if classify_failure(proc.returncode, stderr) != TRANSIENT:
            raise RefusalError(LIST_FAILED + failure_notice(proc.returncode, stderr, dict(environ)))
        if not delays:
            raise RefusalError(LIST_TRANSIENT)
        asked = RETRY_AFTER_RE.search(stderr)
        sleep(max(delays.pop(0), float(asked.group(1)) if asked else 0.0))
    try:
        rows = json.loads(proc.stdout)
    except json.JSONDecodeError as exc:
        raise RefusalError(LIST_FAILED) from exc
    return rows if isinstance(rows, list) else []


def pick(rows: list[dict], want: str) -> str:
    """The FIRST row whose `key` matches, or "".

    First and not last, because the twin's loop `break`s. A store with a duplicate key is a store problem, and the two implementations have to agree about which duplicate wins or they disagree about whether a name resolved.
    """
    for row in rows:
        if row.get("key") == want:
            return row.get("value") or ""
    return ""


def parse_spec(raw: str) -> tuple[str, str] | None:
    """One request line -> (store_name, local_name), or None for a blank/comment.

    THE RULE IS COPIED FROM `check_bws_map.parse_requests`, DELIBERATELY AND EXACTLY: strip a `#` comment to end of line, strip surrounding space, drop what is left if it is empty, then split on the FIRST `>` if there is one.
    The gate test asserts the two agree on a fixture list rather than trusting this sentence, because a grammar with two parsers is a grammar that means two things -- and the alias set is down to three names (`agent/plans/PLAN-env-to-bitwarden-v2.md` 0.2), which is few enough that a broken alias parser would look like it works.

    SPLIT ON THE FIRST `>` AND NOT THE LAST, again matching `split(">", 1)`. No legal secret name contains `>`, so the two agree on every well-formed input; they diverge only on malformed ones, and diverging there is how the gate would forgive a request the fetch rejects.
    """
    text = re.sub(r"#.*$", "", raw).strip()
    if not text:
        return None
    if ">" in text:
        name, local = (p.strip() for p in text.split(">", 1))
        return name, local
    return text, text


def parse_specs(items: list[str]) -> list[tuple[str, str]]:
    """`parse_spec` over a list, dropping blanks and comments."""
    out: list[tuple[str, str]] = []
    for raw in items:
        spec = parse_spec(raw)
        if spec is not None:
            out.append(spec)
    return out


def parked_refusal(specs: list[tuple[str, str]], verb: str) -> list[str] | None:
    """The refusal for any spec with a `__`-prefixed half, or None. Pure, so each caller checks before the store is touched.

    A parked entry is a retired value kept for recovery only. Binding it would put the second keypair agent/plans/PLAN-production-key-only.md retired back into a process, so `load`, `exec` and `cache-to` refuse the spec outright instead of resolving it. Either half counts: a `__` LOCAL name is no legal consumer variable either.
    """
    parked = sorted(
        {
            "%s > %s" % (name, local) if name != local else name
            for name, local in specs
            if name.startswith(PARKED_PREFIX) or local.startswith(PARKED_PREFIX)
        }
    )
    if not parked:
        return None
    return [
        "rediacc_ci.core.bws_env: %s refuses %d parked spec(s): %s"
        % (verb, len(parked), ", ".join(parked)),
        "  A `__` name is a retired store entry kept only for recovery; it is never",
        "  mapped, bound or fetched. Bind the live, unsuffixed entry instead.",
    ]


def cache_refusal(names: list[str]) -> list[str] | None:
    """The `cache-to` allowlist check, pure so the control can drive it directly.

    Returns the refusal lines, or None when every name is cacheable. Separated from the write so the gate test can assert BOTH halves of B10 -- that it refuses, and that it wrote no file -- without the second depending on the first having been reached.

    Each item is a SPEC. The allowlist is checked on the LOCAL half, and an aliased STORE half must be one `CACHE_STORE_NAMES` pairs with that local name, so `ANY_SECRET > ACCOUNT_ED25519_PUBLIC_KEY` is refused as firmly as `ANY_SECRET`.
    """
    specs = parse_specs(names)
    parked = parked_refusal(specs, "cache-to")
    if parked:
        return [*parked, "  No file was written."]
    outside = [local for _name, local in specs if local not in CACHEABLE]
    unpaired = [
        "%s > %s" % (name, local)
        for name, local in specs
        if local in CACHEABLE and name not in CACHE_STORE_NAMES.get(local, ())
    ]
    if unpaired and not outside:
        return [
            "rediacc_ci.core.bws_env: cache-to refuses %d alias(es) outside the pair table: %s"
            % (len(unpaired), ", ".join(unpaired)),
            "  A cacheable local name may only be read from the store names paired",
            "  with it in CACHE_STORE_NAMES. No file was written.",
        ]
    if not outside:
        return None
    return [
        "rediacc_ci.core.bws_env: cache-to refuses %d name(s) outside the public allowlist: %s"
        % (len(outside), " ".join(sorted(set(outside)))),
        "  Only these may ever be written to disk: %s" % " ".join(CACHEABLE),
        "  All three are PUBLIC keys already baked into built artefacts. Caching anything",
        "  else would make this a general secret-to-disk primitive one argument away.",
        "  No file was written.",
    ]


def classify_failure(returncode: int, stderr: str) -> str:
    """THE ONE CLASSIFIER. `CLEAN`, `WIRING` or `ROTATION` for a `bws` invocation.

    THE DEFAULT IS ROTATION, AND THAT DIRECTION IS CHOSEN. Expired, revoked, deleted and network-fault all exit 1, and they are separated only by wording Bitwarden may change in any release. A classifier that recognised a fixed list and stayed silent on everything else would go quiet on exactly the string nobody has seen yet, which is the one case this whole design exists for.
    So an unrecognised non-zero prints the notice, and the notice's own first section says plainly that a network fault looks identical from here.

    THE COST OF THAT DIRECTION, STATED RATHER THAN HIDDEN: a transient network failure prints a rotation notice. That is a wasted paragraph. The opposite error is a dead credential failing silently in CD, which is the failure this plan was written after.

    STDERR IS READ AND NEVER RELAYED. The twin discarded `bws`'s stderr with `2>/dev/null` because a credential tool's stderr is a place values turn up, and that decision is not reopened here: the bytes are matched against fixed markers and then dropped. Nothing this function returns contains any part of its input.
    """
    if returncode == 0:
        return CLEAN
    if any(marker in stderr for marker in WIRING_MARKERS):
        return WIRING
    if CREDENTIAL_STATUS_RE.search(stderr):
        return ROTATION
    if TRANSIENT_STATUS_RE.search(stderr) or TRANSIENT_NETWORK_RE.search(stderr):
        return TRANSIENT
    return ROTATION


def notice_path(env: dict | None = None) -> str:
    return os.path.join(root(env), ROTATION_NOTICE_REL)


def notice_lines(env: dict | None = None) -> list[str]:
    """The notice text, or a DANGLING-POINTER refusal naming the path it wanted.

    A MISSING NOTICE IS REPORTED, NEVER SWALLOWED. The alternative is an empty string appended to a failure message, which reads as "there is nothing more to say" at the exact moment there is a great deal more to say. The refusal names the file so the reader can see the emitter is intact and the text is not.
    """
    path = notice_path(env)
    try:
        with open(path, encoding="utf-8") as handle:
            text = handle.read()
    except OSError:
        text = ""
    if not text.strip():
        return [
            "rediacc_ci.core.bws_env: %s is missing or empty, so the rotation procedure cannot be"
            % path,
            "  printed. The credential still needs rotating; the instructions for it are",
            "  what is absent. Restore that file from git.",
        ]
    return text.rstrip("\n").split("\n")


def failure_notice(returncode: int, stderr: str, env: dict | None = None) -> list[str]:
    """The lines a caller appends to its own failure message. Empty unless ROTATION.

    Callers pass the exit code and the captured stderr; they never pass a verdict, so the decision cannot be made twice or made differently by two of them.
    """
    if classify_failure(returncode, stderr) != ROTATION:
        return []
    return notice_lines(env)


def client_fingerprint(token: str) -> str:
    """sha256 of the CLIENT ID half of a BWS access token, first 16 hex digits.

    MOVED HERE FROM `scripts/ops/bws-map-refresh.py`, whose `warn_if_token_expiring()` was deleted with the expiry file it read. This computation was the one part of that reader binding a claim to the LIVE token rather than to a hand-written date, so it survives its caller.

    The token's shape is `0.<client-id>.<secret>:<key>`. Only the identifier half is hashed and only a prefix of the digest is kept, so nothing derived from the secret can leave this function. That is the same rule `.ci/config/bws-token-expiry.json` recorded before it was deleted, and it is why a fingerprint may be printed at all: the identifier is not a credential, and 16 hex
    digits of a digest of it cannot be walked back to one.

    RETURNS "" RATHER THAN RAISING on a token that has no such shape. A caller comparing two fingerprints has to be able to say "this value is not a token" without an exception, and "" compares unequal to every real digest.
    """
    client_id = token.split(".")[1] if token.count(".") >= 2 else ""
    if not client_id:
        return ""
    return hashlib.sha256(client_id.encode()).hexdigest()[:16]


def token_path(env: Mapping[str, str] | None = None) -> str:
    """Where the bootstrap (`release` account) token file is: BWS_RELEASE_TOKEN_FILE, else the XDG default.

    The default is `${XDG_CONFIG_HOME:-$HOME/.config}/rediacc/bws-release-token`, computed from the mapping handed in rather than from `os.path.expanduser`, so a test that builds its own environment gets its own path and never the operator's real file.
    """
    environ = os.environ if env is None else env
    pinned = environ.get(BOOTSTRAP_FILE_ENV, "")
    if pinned:
        return pinned
    return os.path.join(_default_dir(environ), BOOTSTRAP_FILE_NAME)


def read_token(env: dict | None = None) -> str:
    """The bootstrap token: the environment first, then the token file. "" when neither has one.

    Raises `RefusalError` for a file (or its directory) that group or other can read. The first line of the file is the token; surrounding whitespace and a CR are dropped, and nothing else in the file is read.
    """
    environ = os.environ if env is None else env
    direct = environ.get(ACCESS_ENV, "")
    if direct:
        return direct
    _refuse_retired(environ, BOOTSTRAP_FILE_NAME)
    return _read_token_file(token_path(environ))


def _default_dir(environ: Mapping[str, str]) -> str:
    base = environ.get("XDG_CONFIG_HOME", "")
    if not base:
        home = environ.get("HOME", "") or os.path.expanduser("~")
        base = os.path.join(home, ".config")
    return os.path.join(base, BOOTSTRAP_DIR_NAME)


def _refuse_retired(environ: Mapping[str, str], new_name: str) -> None:
    """Raise a one-line `RefusalError` naming the rename when a retired spelling of `new_name`'s file, or the retired variable, is present."""
    if new_name == BOOTSTRAP_FILE_NAME and environ.get(RETIRED_FILE_ENV, ""):
        raise RefusalError(
            [
                "rediacc_ci.core.bws_env: %s is retired; set %s instead (the `release` account's token file)."
                % (RETIRED_FILE_ENV, BOOTSTRAP_FILE_ENV)
            ]
        )
    # A pinned BWS_RELEASE_TOKEN_FILE is the caller's explicit choice of the release token, so no retired neighbour is looked for beside it; a profile file still lives beside the pinned one, so its retired spelling is looked for there.
    if new_name == BOOTSTRAP_FILE_NAME and environ.get(BOOTSTRAP_FILE_ENV, ""):
        return
    directory = os.path.dirname(token_path(environ))
    for old, new in RETIRED_TOKEN_FILES.items():
        if new != new_name:
            continue
        old_path = os.path.join(directory, old)
        if os.path.lexists(old_path):
            raise RefusalError(
                [
                    "rediacc_ci.core.bws_env: %s is a retired name; rename it: mv %s %s (delete the old file if %s already exists)."
                    % (old, old_path, os.path.join(directory, new), new)
                ]
            )


def profile_token_path(file_name: str, env: Mapping[str, str] | None = None) -> str:
    """Where a profile's own token file is: `file_name` in the directory of the default token file."""
    return os.path.join(os.path.dirname(token_path(env)), file_name)


def read_profile_token(file_name: str, env: dict | None = None) -> str:
    """The token a profile with `token_file` fetches with: that file only, "" when absent.

    NEITHER `BWS_ACCESS_TOKEN` NOR `BWS_RELEASE_TOKEN_FILE` IS CONSULTED. Both name the `release` account's credential, and the point of a separate file is that this profile's store is never reached with it. The mode check covers the profile file itself and its directory, the same rule as the default file's.
    """
    environ = os.environ if env is None else env
    _refuse_retired(environ, file_name)
    return _read_token_file(profile_token_path(file_name, environ))


def _read_token_file(path: str) -> str:
    try:
        st = os.stat(path)
    except OSError:
        return ""
    wide = []
    if stat.S_IMODE(st.st_mode) & BOOTSTRAP_MODE_MASK:
        wide.append("%s is mode %04o" % (path, stat.S_IMODE(st.st_mode)))
    try:
        dst = os.stat(os.path.dirname(path) or ".")
        if stat.S_IMODE(dst.st_mode) & BOOTSTRAP_MODE_MASK:
            wide.append("%s is mode %04o" % (os.path.dirname(path), stat.S_IMODE(dst.st_mode)))
    except OSError:
        pass
    if wide:
        raise RefusalError(
            [
                "rediacc_ci.core.bws_env: refusing to read the bootstrap token: %s."
                % "; ".join(wide),
                "  The file must be 0600 and its directory 0700. Fix it with:",
                "    chmod 700 %s && chmod 600 %s" % (os.path.dirname(path), path),
            ]
        )
    try:
        with open(path, encoding="utf-8") as handle:
            first = handle.readline()
    except OSError:
        return ""
    return first.strip()


def with_token(env: dict | None = None) -> dict:
    """A copy of the environment carrying the resolved token, for one `bws` child. Raises NO_TOKEN."""
    environ = dict(os.environ if env is None else env)
    token = read_token(environ)
    if not token:
        raise RefusalError(NO_TOKEN)
    environ[ACCESS_ENV] = token
    return environ


def with_admin_token(env: dict | None = None) -> dict:
    """A copy of the environment carrying the `admin` account's token from `bws-admin-token`, for one `bws` child.

    THE RELEASE TOKEN IS NEVER A FALLBACK. `BWS_ACCESS_TOKEN` in the environment is overwritten, not consulted: the enterprise company secrets and the rotation admin set live in the `admin` project, which the `release` account cannot read, so a fallback would only turn a missing file into a confusing empty listing.
    """
    environ = dict(os.environ if env is None else env)
    token = read_profile_token(ADMIN_FILE_NAME, environ)
    if not token:
        raise RefusalError(
            [
                "rediacc_ci.core.bws_env: %s is missing or empty; the `admin` account's token belongs there (mode 0600)."
                % profile_token_path(ADMIN_FILE_NAME, environ)
            ]
        )
    environ[ACCESS_ENV] = token
    return environ


def store_setting(env: Mapping[str, str] | None = None) -> tuple[str, dict[str, str]]:
    """(the store of every profile, the profiles that differ) from the committed setting. Raises `RefusalError` for a file nobody can follow: a guess would read the store the operator has just left."""
    path = os.path.join(root(None if env is None else dict(env)), STORE_REL)

    def refuse(why: str) -> RefusalError:
        return RefusalError(["rediacc_ci.core.bws_env: %s %s." % (path, why)])

    try:
        with open(path, encoding="utf-8") as handle:
            doc = json.load(handle)
    except (OSError, ValueError) as exc:
        raise refuse("cannot be read (%s)" % type(exc).__name__) from None
    if not isinstance(doc, dict):
        raise refuse("is not a JSON object")
    unknown = sorted(set(doc) - {"$why", "store", "exceptions"})
    if unknown:
        raise refuse("has unknown key(s): %s" % " ".join(unknown))
    exceptions = doc.get("exceptions", {})
    if not isinstance(exceptions, dict):
        raise refuse("has `exceptions` that are not an object of profile and store")
    for where, value in (("store", doc.get("store")), *exceptions.items()):
        if value not in STORES:
            raise refuse("says %r for `%s`; it takes %s" % (value, where, " or ".join(STORES)))
    return doc["store"], exceptions


def chosen_store(
    names: list[str], environ: Mapping[str, str], known: Mapping[str, Any] | None = None
) -> tuple[str, str]:
    """(the ONE store that `names` are read from, what said so). `known` is the profile table; an exception for a profile outside it refuses.

    There is no way from one store to the other here: a store that fails or lacks a value is a refusal, and profiles of two stores in one command are refused too.
    """
    override = environ.get(STORE_OVERRIDE_ENV, "")
    if override:
        if override not in STORES:
            raise RefusalError(
                [
                    "rediacc_ci.core.bws_env: %s is %r; it takes %s."
                    % (STORE_OVERRIDE_ENV, override, " or ".join(STORES))
                ]
            )
        return override, STORE_OVERRIDE_ENV
    default, exceptions = store_setting(environ)
    strange = sorted(set(exceptions) - set(known)) if known is not None else []
    if strange:
        raise RefusalError(
            [
                "rediacc_ci.core.bws_env: `exceptions` of %s names unknown profile(s): %s"
                % (STORE_REL, " ".join(strange))
            ]
        )
    per_profile = {n: exceptions.get(n, default) for n in names}
    if len(set(per_profile.values())) > 1:
        raise RefusalError(
            [
                "rediacc_ci.core.bws_env: one command reads one store, and %s gives these profiles two: %s."
                % (STORE_REL, ", ".join("%s: %s" % kv for kv in sorted(per_profile.items()))),
                "  Set %s for this command, or change the exceptions." % STORE_OVERRIDE_ENV,
            ]
        )
    return next(iter(per_profile.values()), default), STORE_REL


def _say_store(store: str, said_by: str, err) -> None:
    print(
        "rediacc_ci.core.bws_env: secrets come from %s (%s)" % (store, said_by),
        file=err,
    )


def nothing_to_ask(refusal: RefusalError, env: dict | None = None) -> bool:
    """Whether `hydrate` refused because this host has no store to ask (no shared token of either store, or no `bws`), or because the names need the production door and only the test door is open. A gate reports both as "cannot run", never as a finding and never as green."""
    if isinstance(refusal, _openbao().BeyondDoorError):
        return True
    environ = dict(os.environ if env is None else env)
    return refusal.lines in (NO_TOKEN, NO_BINARY, _openbao().OpenBaoSource().no_token(environ))


def _openbao():
    """`bao_env`, by name at the call: it imports this module."""
    return importlib.import_module("rediacc_ci.core.bao_env")


def load(
    names: list[str] | None = None,
    *,
    env: dict | None = None,
    stderr=None,
    for_profiles: list[str] | None = None,
) -> tuple[dict[str, str], list[str], int]:
    """The twin's `bws_env_load`, minus the `export`. (resolved, missing, rc).

    `resolved` maps NAME to value for every name that came back non-empty. The caller decides what to do with it; nothing here writes it anywhere, prints it, or puts it in `os.environ`. The store is the one `chosen_store` names for `for_profiles`, or for everything when no profile is named.

    `rc` is the twin's return code: 1 if anything was absent or empty, else 0. The five preconditions (a parked spec, then the twin's four: the token, the binary, the map file, and a readable listing) raise `RefusalError` instead of returning, because they are a different kind of answer -- the twin cannot say "0 exported" for them, it stops before the fetch (review d3b47b36.2).
    """
    err = sys.stderr if stderr is None else stderr
    # Checked before the token, the binary and the store: a parked spec is refused whatever else is wrong, and its value never leaves Bitwarden.
    if names is not None:
        refusal = parked_refusal(parse_specs(list(names)), "load")
        if refusal:
            raise RefusalError(refusal)
    environ = dict(os.environ if env is None else env)
    store, said_by = chosen_store(for_profiles or [], environ)
    _say_store(store, said_by, err)
    if store == OPENBAO:
        wanted, held = _openbao().lookup(names, environ)
        return _resolve(wanted, lambda name: held.get(name, ""), err)
    environ = with_token(environ)
    bws = binary(environ)
    if not bws:
        raise RefusalError(NO_BINARY)
    path = map_path(environ)
    if not os.path.isfile(path):
        raise RefusalError(
            ["rediacc_ci.core.bws_env: %s is missing; nothing can be resolved by name." % path]
        )

    rows = listing(bws, environ)

    # A REQUESTED NAME IS NOT CHECKED AGAINST THE MAP, and that is the twin's behaviour rather than an omission: `bws_env_load FOO` looks FOO up in the store directly. The map is consulted only to enumerate the default set.
    #
    # THE DEFAULT SET IS PARSED THROUGH THE SAME GRAMMAR AS AN EXPLICIT ONE, even though a map key can never carry a `>`. Running both paths through `parse_specs` means the alias-free case is not a second code path that could drift; a map name simply parses to `(name, name)`, which is what the twin did implicitly.
    # `None` is the whole map; an empty list asks for nothing and resolves nothing.
    wanted = parse_specs(mapped_names(path) if names is None else list(names))
    return _resolve(wanted, lambda name: pick(rows, name), err)


def _resolve(
    wanted: list[tuple[str, str]], value_of: Callable[[str], str], err
) -> tuple[dict[str, str], list[str], int]:
    """`load`'s answer from what one store holds, the same for both stores."""
    resolved: dict[str, str] = {}
    missing: list[str] = []
    for name, local in wanted:
        if not name:
            continue
        value = value_of(name)
        if not value:
            # THE STORE NAME IS REPORTED, NOT THE LOCAL ONE. What is absent is an entry in the store, and a reader sent to look for the local alias would search the store for a name that was never meant to be there.
            missing.append(name)
            continue
        resolved[local] = value

    rc = 0
    if missing:
        print(
            "rediacc_ci.core.bws_env: %d name(s) absent or empty in the store: %s"
            % (len(missing), " ".join(missing)),
            file=err,
        )
        for line in MISSING_TAIL:
            print(line, file=err)
        rc = 1
    print("rediacc_ci.core.bws_env: exported %d secret(s)" % len(resolved), file=err)
    return resolved, missing, rc


def main(argv: list[str]) -> int:
    # `exec` first: its tail is another program's argv, and a `--help` there belongs to that program.
    if argv and argv[0] == "exec":
        return _exec_verb(argv[1:])
    if not argv or "--help" in argv or "-h" in argv:
        print(USAGE)
        return 0 if argv else 2
    verb, rest = argv[0], argv[1:]
    if verb == "map":
        path = map_path()
        if not os.path.isfile(path):
            print(
                "rediacc_ci.core.bws_env: %s is missing; nothing can be resolved by name." % path,
                file=sys.stderr,
            )
            return 1
        names = mapped_names(path)
        if not names:
            print(
                "rediacc_ci.core.bws_env: the map lists zero secrets, so every later lookup would\n"
                "  resolve nothing and report success. That is not an empty store,\n"
                "  it is an unusable map.",
                file=sys.stderr,
            )
            return 1
        for name in names:
            print(name)
        return 0
    if verb == "cache-to":
        if len(rest) < 2:
            print(
                "rediacc_ci.core.bws_env: cache-to takes a FILE and at least one NAME",
                file=sys.stderr,
            )
            return 2
        return _cache_verb(rest[0], rest[1:])
    if verb == "rotation-notice":
        if len(rest) != 1:
            print(
                "rediacc_ci.core.bws_env: rotation-notice takes exactly one exit code",
                file=sys.stderr,
            )
            return 2
        return _rotation_notice_verb(rest[0])
    if verb == "fingerprint":
        return _fingerprint_verb()
    if verb == "compare":
        if not rest:
            print(
                "rediacc_ci.core.bws_env: compare takes a FILE and optional SPECs", file=sys.stderr
            )
            return 2
        return _compare_verb(rest[0], rest[1:])
    if verb == "store-from-env":
        if not rest:
            print(
                "rediacc_ci.core.bws_env: store-from-env takes at least one `STORE > LOCAL` SPEC",
                file=sys.stderr,
            )
            return 2
        create = rest[0] == "--create"
        specs = rest[1:] if create else rest
        if not specs:
            print(
                "rediacc_ci.core.bws_env: store-from-env takes at least one `STORE > LOCAL` SPEC",
                file=sys.stderr,
            )
            return 2
        return _store_verb(specs, create=create)
    if verb == "put":
        return _put_verb(rest)
    if verb == "park":
        if not rest:
            print("rediacc_ci.core.bws_env: park takes at least one NAME", file=sys.stderr)
            return 2
        return _park_verb(rest)
    if verb != "names":
        print(USAGE, file=sys.stderr)
        return 2
    try:
        specs, named = _names_specs(rest)
    except RefusalError as refusal:
        for line in refusal.lines:
            print(line, file=sys.stderr)
        return 2
    try:
        # `None` (the whole map) only when nothing was asked for: a profile with no required spec resolves nothing rather than everything.
        resolved, _missing, rc = load(specs if rest else None, for_profiles=named)
    except RefusalError as refusal:
        for line in refusal.lines:
            print(line, file=sys.stderr)
        return 1
    for name in sorted(resolved):
        print(name)
    return rc


def _names_specs(argv: list[str]) -> tuple[list[str], list[str]]:
    """The SPECs `names` resolves, its positional SPECs plus the REQUIRED specs of each `--profile P`, and those profiles.

    Any other argument that starts with `-` refuses, so a mistyped flag is never looked up as a store name and reported "absent or empty in the store", which reads as a broken vault entry.
    """
    specs: list[str] = []
    profile_names: list[str] = []
    i = 0
    while i < len(argv):
        arg = argv[i]
        if arg == "--profile" and i + 1 < len(argv):
            profile_names.append(argv[i + 1])
            i += 2
            continue
        if arg.startswith("--profile="):
            profile_names.append(arg.split("=", 1)[1])
            i += 1
            continue
        if arg.startswith("-"):
            raise RefusalError(
                [
                    "rediacc_ci.core.bws_env: names: unexpected argument %r (want SPEC ... or --profile P)"
                    % arg
                ]
            )
        specs.append(arg)
        i += 1
    if profile_names:
        required, _optional = profile_specs(profiles(), profile_names)
        specs.extend(
            name if name == local else "%s > %s" % (name, local) for name, local in required
        )
    return specs, profile_names


def _cache_verb(target: str, names: list[str]) -> int:
    """`cache-to FILE NAME...`: the public-key cache of v2 section 0.4.

    THE ALLOWLIST IS CHECKED BEFORE THE STORE IS TOUCHED, which is not an optimisation. Fetching first would put a refused value in this process's memory, and a refusal that has already read the secret is a refusal in name only. Checking first means a rejected name never leaves Bitwarden.

    AN INCOMPLETE FETCH WRITES NOTHING EITHER. A cache missing one of the requested keys is worse than an absent cache: the four build-time readers would bake whatever half survived, silently. So the file is written once, whole, or not at all.
    """
    refusal = cache_refusal(names)
    if refusal:
        for line in refusal:
            print(line, file=sys.stderr)
        return 1
    try:
        resolved, missing, _rc = load(names)
    except RefusalError as exc:
        for line in exc.lines:
            print(line, file=sys.stderr)
        return 1
    if missing:
        print(
            "rediacc_ci.core.bws_env: refusing to write a partial cache to %s; %d name(s) unresolved"
            % (target, len(missing)),
            file=sys.stderr,
        )
        return 1
    body = PUBLIC_KEY_CACHE_HEADER + "".join(
        "%s=%s\n" % (local, resolved[local]) for _n, local in parse_specs(names)
    )
    with open(target, "w", encoding="utf-8") as handle:
        handle.write(body)
    # 0644 BY EXPLICIT chmod, not by umask. These are public keys and four build steps must read them under whatever user the build runs as; inheriting a 0600 umask would make the cache work for its writer and fail for its readers, which is the hardest kind of environment bug to see.
    os.chmod(target, stat.S_IRUSR | stat.S_IWUSR | stat.S_IRGRP | stat.S_IROTH)
    print(
        "rediacc_ci.core.bws_env: cached %d public key(s) to %s (mode 0644)" % (len(names), target),
        file=sys.stderr,
    )
    return 0


def _rotation_notice_verb(raw_rc: str) -> int:
    """`rotation-notice RC`: the out-of-process door to `classify_failure`.

    THE STDERR ARRIVES ON STDIN, deliberately. argv is visible in `ps`, in a shell history and in any process-accounting log, and `bws`'s stderr is the one stream a credential tool is most likely to echo something into. Reading it from a pipe keeps it between the two processes, and nothing this verb prints is derived from those bytes.

    THE EXIT CODE CARRIES THE VERDICT so a caller that wants the decision without the text does not have to parse anything. 0 is a rotation and the notice is on stdout; 3 is a wiring fault; 4 is a run that did not fail at all; 5 is a transient Bitwarden failure (rate limit, 5xx, network), which no rotation fixes. A caller passing a non-integer gets 2, the usage code, rather than a silent rotation.
    """
    try:
        rc = int(raw_rc)
    except ValueError:
        print(
            "rediacc_ci.core.bws_env: rotation-notice needs an integer exit code, got %r" % raw_rc,
            file=sys.stderr,
        )
        return 2
    stderr = sys.stdin.read() if not sys.stdin.isatty() else ""
    verdict = classify_failure(rc, stderr)
    if verdict == WIRING:
        return 3
    if verdict == CLEAN:
        return 4
    if verdict == TRANSIENT:
        return 5
    for line in notice_lines():
        print(line)
    return 0


def _fingerprint_verb() -> int:
    """`fingerprint`: the client-id digest of the token in the environment.

    READS THE ENVIRONMENT (then the token file, through `read_token`) AND NOT AN ARGUMENT, for the reason above: a token on argv is a token in `ps`. `scripts/dev/bws-rotate.py` fingerprints a CANDIDATE value by setting the variable for this one child process and nothing else.
    """
    try:
        token = read_token()
    except RefusalError as refusal:
        for line in refusal.lines:
            print(line, file=sys.stderr)
        return 1
    digest = client_fingerprint(token)
    if not digest:
        print(
            "rediacc_ci.core.bws_env: %s (and the token file) is absent or is not shaped like `0.<client-id>.<secret>:<key>`,"
            % ACCESS_ENV,
            file=sys.stderr,
        )
        print("  so there is no client id to fingerprint.", file=sys.stderr)
        return 1
    print(digest)
    return 0


# --------------------------------------------------------------------------
# compare, exec, store-from-env (PLAN-account-env-to-bws T5, T6, T16)
# --------------------------------------------------------------------------
MATCH = "MATCH"
MISMATCH = "MISMATCH"
ABSENT = "ABSENT"
LOCAL_EMPTY = "LOCAL-EMPTY"


def compare_values(
    local: dict[str, str], rows: list[dict], specs: list[tuple[str, str]]
) -> list[tuple[str, str]]:
    """(LOCAL, verdict) per spec. Pure; the values never leave this function.

    The order of the checks is the order a reader acts on: a local blank says nothing about the store, so it is reported before the store is consulted, and a store blank is ABSENT for the same reason `load` treats it as absent.
    """
    out = []
    for name, local_name in specs:
        mine = local.get(local_name, "")
        if not mine:
            out.append((local_name, LOCAL_EMPTY))
            continue
        theirs = pick(rows, name)
        if not theirs:
            out.append((local_name, ABSENT))
        elif theirs == mine:
            out.append((local_name, MATCH))
        else:
            out.append((local_name, MISMATCH))
    return out


def _compare_verb(path: str, raw_specs: list[str]) -> int:
    """`compare FILE [SPEC...]`: the read-back instrument every local-file deletion depends on.

    The file is parsed by `rediacc_ci.core.env.parse`, the same unquoting `env_file_load` applies, so a quoted value compares as the string a consumer received. With no SPEC every name the file assigns is compared under its own name.
    """

    try:
        local = envfile.read_pairs(path, missing_ok=False)
    except envfile.EnvFileError as exc:
        print("rediacc_ci.core.bws_env: %s" % exc, file=sys.stderr)
        return 1
    specs = parse_specs(raw_specs) if raw_specs else [(k, k) for k in sorted(local)]
    try:
        environ = with_token()
        bws = binary(environ)
        if not bws:
            raise RefusalError(NO_BINARY)
        rows = listing(bws, environ)
    except RefusalError as refusal:
        for line in refusal.lines:
            print(line, file=sys.stderr)
        return 1
    verdicts = compare_values(local, rows, specs)
    for local_name, verdict in verdicts:
        print("%s %s" % (local_name, verdict))
    bad = sum(1 for _n, v in verdicts if v != MATCH)
    print(
        "rediacc_ci.core.bws_env: compared %d name(s): %d MATCH, %d not"
        % (len(verdicts), len(verdicts) - bad, bad),
        file=sys.stderr,
    )
    return 1 if bad else 0


def supply_path(env: dict | None = None) -> str:
    return os.path.join(root(env), SUPPLY_REL)


def profiles(env: dict | None = None) -> dict[str, dict]:
    """The `consumers` object of the secret-supply spec. Raises `RefusalError` when it is unusable."""
    path = supply_path(env)
    try:
        with open(path, encoding="utf-8") as handle:
            doc = json.load(handle)
    except (OSError, json.JSONDecodeError) as exc:
        raise RefusalError(
            ["rediacc_ci.core.bws_env: cannot read the profiles in %s (%s)." % (path, exc)]
        ) from exc
    consumers = doc.get("consumers")
    if not isinstance(consumers, dict) or not consumers:
        raise RefusalError(["rediacc_ci.core.bws_env: %s has no `consumers` profiles." % path])
    return {k: v for k, v in consumers.items() if isinstance(v, dict)}


def profile_specs(
    table: dict[str, dict], names: list[str]
) -> tuple[list[tuple[str, str]], list[tuple[str, str]]]:
    """(required, optional) specs for the named profiles, deduplicated on LOCAL. Unknown names refuse."""
    unknown = [n for n in names if n not in table]
    if unknown:
        raise RefusalError(
            [
                "rediacc_ci.core.bws_env: unknown profile(s): %s" % " ".join(unknown),
                "  Known: %s" % " ".join(sorted(table)),
            ]
        )
    required: dict[str, tuple[str, str]] = {}
    optional: dict[str, tuple[str, str]] = {}
    for name in names:
        for spec in parse_specs(list(table[name].get("required") or [])):
            required[spec[1]] = spec
        for spec in parse_specs(list(table[name].get("optional") or [])):
            optional.setdefault(spec[1], spec)
    for local in required:
        optional.pop(local, None)
    return list(required.values()), list(optional.values())


class Source(Protocol):
    """One store, as `fill` reads it. `token_file` is a profile's own, "" for the shared token."""

    def token(self, token_file: str, env: dict) -> str:
        """The token, "" when its file is missing or empty. Raises `RefusalError` for a file others can read."""

    def token_path(self, token_file: str, env: dict) -> str: ...

    def no_token(self, env: dict) -> list[str]:
        """The refusal lines for a missing shared token."""

    def token_help(self) -> str:
        """How a profile's own token file comes to be."""

    def read(
        self, token: str, token_file: str, required: list[str], optional: list[str], env: dict
    ) -> dict[str, str]:
        """name -> value for each name the store holds. Raises `RefusalError` when it cannot be read."""

    def label(self, name: str, env: dict) -> str:
        """How a name that is absent is told."""


class BitwardenSource:
    """`bws`, one listing per token."""

    def token(self, token_file: str, env: dict) -> str:
        return read_profile_token(token_file, env) if token_file else read_token(env)

    def token_path(self, token_file: str, env: dict) -> str:
        return profile_token_path(token_file, env) if token_file else token_path(env)

    def no_token(self, env: dict) -> list[str]:
        del env
        return NO_TOKEN

    def token_help(self) -> str:
        return "Only the operator creates it (mode 0600); the steps are in private/account/CLAUDE.md, Secret Rotation."

    def read(
        self, token: str, token_file: str, required: list[str], optional: list[str], env: dict
    ) -> dict[str, str]:
        del token_file
        fetch_env = dict(env, **{ACCESS_ENV: token})
        bws = binary(fetch_env)
        if not bws:
            raise RefusalError(NO_BINARY)
        rows = listing(bws, fetch_env)
        return {n: pick(rows, n) for n in required + optional}

    def label(self, name: str, env: dict) -> str:
        del env
        return name


def hydrate(
    names: list[str], env: dict | None = None, stderr=None
) -> tuple[dict[str, str], list[str]]:
    """The child environment for `exec`, and the profiles it now carries. Raises `RefusalError`.

    The values come from the ONE store `chosen_store` names for the profiles that still need one, told on stderr. The rules are `fill`'s, whichever store it is.
    """
    err = sys.stderr if stderr is None else stderr
    environ = dict(os.environ if env is None else env)
    table = profiles(environ)

    def source(needing: list[str]) -> Source:
        store, said_by = chosen_store(needing, environ, table)
        _say_store(store, said_by, err)
        return _openbao().OpenBaoSource() if store == OPENBAO else BitwardenSource()

    return fill(names, environ, table, source, err)


def fill(
    names: list[str],
    environ: dict[str, str],
    table: dict[str, dict],
    source_for: Callable[[list[str]], Source],
    err,
) -> tuple[dict[str, str], list[str]]:
    """`environ` with the profiles' names bound, and the profiles it now carries: the one set of rules for both stores. `source_for` gets the profiles that need a value, and is not called when none does.

    THE SHELL WINS, as with `env_file_load`: a name already non-empty in the environment is neither fetched nor replaced. When every name is already present no store call is made at all, which is how a CI job that hydrated through `.github/actions/bws-secrets` runs without a token of its own.

    WITH NO TOKEN, it proceeds only when every REQUIRED name is present; the absent optional names are listed by name on stderr. A missing required name, or one the store lacks, is a refusal: there is no fallback to a file or to the other store.
    """
    environ = dict(environ)
    done = [p for p in environ.get(PROFILES_ENV, "").split(",") if p]
    names = list(dict.fromkeys(names))
    # Validates every requested name, inherited ones included: an unknown profile is a typo whether or not a parent claims to have run it. A parked spec in any of them is refused the same way, before any fetch and whether or not the environment already carries the name.
    req_all, opt_all = profile_specs(table, names)
    refusal = parked_refusal(req_all + opt_all, "exec")
    if refusal:
        raise RefusalError(refusal)
    wanted = [n for n in names if n not in done]
    if not wanted:
        return environ, done
    required, optional = profile_specs(table, wanted)
    need_req = [s for s in required if not environ.get(s[1])]
    need_opt = [s for s in optional if not environ.get(s[1])]
    resolved: dict[str, str] = {}
    # One fetch per token source: the default token, and one per distinct `token_file` a wanted profile names. A name goes to ONE source: required before optional, and a `token_file` source before the default one, whatever order the profiles were named in, because the store a `token_file` profile reads is the one built to hold its names.
    groups: dict[str, tuple[list, list]] = {}
    claimed: set[str] = set()
    ordered = sorted(wanted, key=lambda n: not table[n].get("token_file"))
    per_profile = {n: profile_specs(table, [n]) for n in ordered}
    for pname in wanted:
        groups.setdefault(str(table[pname].get("token_file") or ""), ([], []))
    for half, need in ((0, need_req), (1, need_opt)):
        for pname in ordered:
            g = groups[str(table[pname].get("token_file") or "")][half]
            for spec in per_profile[pname][half]:
                if spec in need and spec[1] not in claimed:
                    claimed.add(spec[1])
                    g.append(spec)
    missing = {*need_req, *need_opt}
    needing = [n for n in wanted if missing & {s for half in per_profile[n] for s in half}]
    if needing:
        source = source_for(needing)
    for token_file, (g_req, g_opt) in groups.items():
        if not (g_req or g_opt):
            continue
        token = source.token(token_file, environ)
        if token_file:
            token_at = source.token_path(token_file, environ)
            if not token and not g_req and not os.path.exists(token_at):
                print(
                    "rediacc_ci.core.bws_env: the token file %s is missing; %d optional name(s) left unset: %s"
                    % (
                        token_at,
                        len(g_opt),
                        " ".join(s[1] for s in g_opt),
                    ),
                    file=err,
                )
                continue
            if not token:
                raise RefusalError(
                    [
                        "rediacc_ci.core.bws_env: the token file %s is missing or empty."
                        % token_at,
                        "  Profile(s) %s read their own store with it and never with the shared token. %s"
                        % (
                            " ".join(n for n in wanted if table[n].get("token_file") == token_file),
                            source.token_help(),
                        ),
                    ]
                )
        if not token:
            if g_req:
                raise RefusalError(source.no_token(environ))
            print(
                "rediacc_ci.core.bws_env: no token; %d optional name(s) left unset: %s"
                % (len(g_opt), " ".join(s[1] for s in g_opt)),
                *source.no_token(environ),
                sep="\n",
                file=err,
            )
            continue
        held = source.read(
            token, token_file, [n for n, _l in g_req], [n for n, _l in g_opt], environ
        )
        absent_req = [source.label(n, environ) for n, _l in g_req if not held.get(n)]
        if absent_req:
            raise RefusalError(
                [
                    "rediacc_ci.core.bws_env: %d required name(s) absent or empty in the store: %s"
                    % (len(absent_req), " ".join(absent_req)),
                    *MISSING_TAIL,
                ]
            )
        absent_opt = [source.label(n, environ) for n, _l in g_opt if not held.get(n)]
        if absent_opt:
            print(
                "rediacc_ci.core.bws_env: %d optional name(s) absent in the store, left unset: %s"
                % (len(absent_opt), " ".join(absent_opt)),
                file=err,
            )
        for name, local in g_req + g_opt:
            value = held.get(name)
            if value:
                resolved[local] = value
    environ.update(resolved)
    # `passes_token`: the child itself runs `bws` (the rotation tool writes `bitwarden-sm:` consumers), so it gets the bootstrap token too. Every other profile's child never sees it.
    if any(table[n].get("passes_token") for n in wanted) and not environ.get(ACCESS_ENV):
        token = read_token(environ)
        if not token:
            raise RefusalError(NO_TOKEN)
        environ[ACCESS_ENV] = token
    carried = done + wanted
    environ[PROFILES_ENV] = ",".join(carried)
    print(
        "rediacc_ci.core.bws_env: profile(s) %s: %d name(s) bound, %d already set"
        % (
            ",".join(wanted),
            len(resolved),
            len(required) + len(optional) - len(need_req) - len(need_opt),
        ),
        file=err,
    )
    return environ, carried


def _exec_verb(argv: list[str]) -> int:
    """`exec --profile P [--profile Q] -- CMD ARGS`: route 2 of the module docstring, at process level.

    Values live only in the child's environment. Nothing reaches stdout or disk, so this is not the eval-able emitter the docstring refuses.
    """
    names: list[str] = []
    i = 0
    while i < len(argv) and argv[i] != "--":
        if argv[i] == "--profile" and i + 1 < len(argv):
            names.append(argv[i + 1])
            i += 2
            continue
        if argv[i].startswith("--profile="):
            names.append(argv[i].split("=", 1)[1])
            i += 1
            continue
        print(
            "rediacc_ci.core.bws_env: exec: unexpected argument %r (want --profile P ... -- CMD)"
            % argv[i],
            file=sys.stderr,
        )
        return 2
    cmd = argv[i + 1 :] if i < len(argv) else []
    if not names or not cmd:
        print(
            "rediacc_ci.core.bws_env: exec takes at least one --profile and a command after --",
            file=sys.stderr,
        )
        return 2
    try:
        child, _carried = hydrate(names)
    except RefusalError as refusal:
        for line in refusal.lines:
            print(line, file=sys.stderr)
        return 1
    sys.stdout.flush()
    sys.stderr.flush()
    try:
        # The child IS the product: its env carries the values, and no shell ever sees them.
        proc.exec_replace(cmd, env=child)
    except OSError as exc:
        print(
            "rediacc_ci.core.bws_env: exec: cannot run %s: %s" % (cmd[0], exc.strerror),
            file=sys.stderr,
        )
        return 127
    return 0  # pragma: no cover -- execvpe does not return


# The exit code of a write Bitwarden took and OpenBao did not: the caller must not treat the new value as lost.
SECOND_STORE_RC = 3
# The exit code of a write Bitwarden accepted and that could not be read back. Not lost either; OpenBao was given it too.
UNREAD_RC = 4
# The exit code of a `put` whose value both stores hold while the map of the names could not be refreshed.
MAP_RC = 5
# The exit code of a write that failed and could not be read back: Bitwarden holds the new value or the earlier one, and nobody knows which. OpenBao keeps the earlier one.
UNKNOWN_RC = 6
# The exit code of a write Bitwarden accepted and reads back as another value, while OpenBao holds the new one: not lost, and Bitwarden is the side that is behind.
MISMATCH_RC = 7


def stored_note(rc: int) -> str | None:
    """What the exit code of `store-from-env` or `put` means for the value: None when no store is known to hold it (`unstored_note` says whether that is certain), "" when both stores do, else what is left to do. Every caller asks this, so that none takes a stored value for a lost one."""
    return {
        0: "",
        SECOND_STORE_RC: "Bitwarden holds the new value and OpenBao does not: do not make another one, run the repair named above",
        UNREAD_RC: "Bitwarden accepted the new value but could not be read back: do not make another one, run `PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_sync check` once it answers",
        MISMATCH_RC: "OpenBao holds the new value and Bitwarden another one: do not make another one and do not run the repair, write the value OpenBao holds to Bitwarden again: `PYTHONPATH=.ci python3 -m rediacc_ci.core.bao_env get NAME --to-file PATH`, then `PYTHONPATH=.ci python3 -m rediacc_ci.core.bws_env put NAME --from-file PATH --update`, and delete PATH",
        MAP_RC: "both stores hold the new value; only the map is behind: run `python3 scripts/ops/bws-map-refresh.py`",
    }.get(rc)


def unstored_note(rc: int) -> str:
    """What to say of the value when `stored_note` is None: only a read-back that answered makes it a value Bitwarden does not hold."""
    if rc == UNKNOWN_RC:
        return (
            "whether Bitwarden holds the new value is unknown (exit %d: the write failed and could not be read back)"
            % rc
        )
    return "Bitwarden does not hold the new value (exit %d)" % rc


def _landed(bws: str, environ: dict, name: str, value: str) -> bool | None:
    """Whether Bitwarden holds the value of a write that failed: the answer may have been lost after the value landed. None when Bitwarden cannot be read."""
    try:
        held = [r.get("value") for r in listing(bws, environ) if r.get("key") == name]
    except RefusalError:
        return None
    if value in held:
        return True
    return False if all(isinstance(v, str) for v in held) else None


def _lost_answer(name: str, failure: str) -> str:
    return "%s was written, though the answer was lost (%s)" % (name, failure)


def _both_or(behind: list[str], names: list[str]) -> str:
    """Which store holds the new value of `names`, every one of which Bitwarden has accepted."""
    both = [n for n in names if n not in behind]
    said = ["both stores hold the new value of %s" % ", ".join(both)] if both else []
    if behind:
        said.append("Bitwarden alone holds the new value of %s" % ", ".join(behind))
    return "; ".join(said) or "no new value was stored"


def _failed_write(
    name: str, stored: list[str], behind: list[str], rest: list[str], *, unknown: bool
) -> str:
    """What is true after the write of `name` failed. `unknown`: it could not be read back and may have landed all the same, so the advice holds in both cases."""
    if not unknown:
        return (
            "%s. Bitwarden was read back and does not hold the new value of %s, and OpenBao was not given it%s. Run the same command again: it writes both stores"
            % (_both_or(behind, stored), name, "; %s untouched" % ", ".join(rest) if rest else "")
        )
    return (
        "%sOf %s Bitwarden holds the earlier value or, if the write landed before it failed, the new one; OpenBao holds the earlier one%s. "
        "Run the same command again: it writes both stores. Without the value, `PYTHONPATH=.ci python3 -m rediacc_ci.ops.bao_sync repair %s` makes OpenBao equal to Bitwarden, whichever value that holds"
        % (
            # Nothing before it was stored, and whether this one was is what nobody knows.
            _both_or(behind, stored) + ". " if stored or behind else "",
            name,
            "; %s untouched" % ", ".join(rest) if rest else "",
            name,
        )
    )


# The value-carrying write, done by the account submodule's REST client so the value rides stdin rather than argv (store-from-env).
WRITER_DIR_PARTS = ("private", "account")
WRITER_SCRIPT_REL = os.path.join("scripts", "rotation", "bws-write.ts")
WRITER_ARGV = ("npx", "--no", "tsx", WRITER_SCRIPT_REL)
WRITER_TIMEOUT_S = 120


# The id Secrets Manager gives an entry: a UUID, the only thing a create's answer may be.
_SECRET_ID = re.compile(
    r"[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}"
)


def write_secret(account_dir: str, request: dict, env: dict) -> str | None:
    """Run bws-write.ts with REQUEST as JSON on stdin. None on success, else a value-free reason.

    argv is the constant WRITER_ARGV and nothing else: no field of the request, the value least of all, is ever an argument. Success is exit 0 AND stdout being exactly the id asked for (for a create, which asks for none, exactly one entry id), so a writer that printed anything more is a failure too, and its stdout is never relayed.
    """
    alone = _openbao_alone([str(request.get("key") or "")])
    if alone:
        return alone
    # Its own process group, so a timeout kills the node/tsx grandchild npx spawned and no late write lands after the verb reported failure.
    try:
        proc = subprocess.Popen(
            list(WRITER_ARGV),
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            cwd=account_dir,
            env=env,
            start_new_session=True,
        )
    except OSError as exc:
        return "cannot run %s: %s" % (WRITER_ARGV[0], type(exc).__name__)
    try:
        # stderr is drained so the writer never blocks on a full pipe, and then dropped (see below).
        raw_out, _ = proc.communicate(json.dumps(request).encode(), timeout=WRITER_TIMEOUT_S)
    except subprocess.TimeoutExpired:
        with contextlib.suppress(OSError):
            os.killpg(proc.pid, signal.SIGKILL)
        proc.communicate()
        return "cannot run %s: TimeoutExpired" % WRITER_ARGV[0]
    except OSError as exc:
        with contextlib.suppress(OSError):
            os.killpg(proc.pid, signal.SIGKILL)
        proc.communicate()
        return "cannot run %s: %s" % (WRITER_ARGV[0], type(exc).__name__)
    if proc.returncode != 0:
        # The writer's stderr is never relayed: its error path may echo the request, and no masking of a value (multi-line, short or partly echoed) is complete. The exit code is the whole report.
        return (
            "rc=%d: the writer failed; its stderr is withheld because it may echo the value "
            "(to see it, run `cd %s && %s` with the same request JSON on stdin)"
            % (proc.returncode, shlex.quote(account_dir), shlex.join(WRITER_ARGV))
        )
    answered = raw_out.decode(errors="replace").strip()
    # A create carries no id (bws-write.ts refuses one), so the answer is the new entry's id and can only be held to an id's shape; an edit's answer is the id it asked for (#c938b4ab: a successful create was reported as "the writer answered an unexpected id").
    if request.get("op") == "create":
        if not _SECRET_ID.fullmatch(answered):
            return "the writer answered an unexpected id"
        return None
    wanted = request.get("id")
    if not answered or "\n" in answered or not wanted or answered != wanted:
        return "the writer answered an unexpected id"
    return None


def _store_verb(raw_specs: list[str], *, create: bool = False) -> int:
    """`store-from-env [--create] STORE > LOCAL ...`: overwrite store entries from the environment, then read back.

    Without `--create` only EXISTING entries are edited and a store name that is not there is refused. With `--create` an absent name is created in the project its `.ci/config/bws-secret-map.json` entry names (`release` for a name the map does not hold yet, `map_project_id`); the map's `secrets` row for it is then added by `scripts/ops/bws-map-refresh.py`.

    THE VALUE NEVER REACHES ARGV. `bws secret edit --value <VALUE>` is the only edit bws 2.1.0 offers, and argv is world-readable through /proc/<pid>/cmdline. The write goes through `private/account/scripts/rotation/bws-write.ts` instead, which encrypts client-side and speaks the Secrets Manager REST API (its `lib/bws-api.ts`); the request, value included, travels on its STDIN, the token in its environment. The REST edit replaces key, note and project together, so the request carries the ones `bws secret list` reported for the entry. The child prints only the id; its stderr is relayed because bws-write's errors name the operation and HTTP status and never a value.
    """
    specs = parse_specs(raw_specs)
    alone = _openbao_alone([name for name, _l in specs])
    if alone:
        print("rediacc_ci.core.bws_env: store-from-env: %s" % alone, file=sys.stderr)
        return 1
    missing_local = [local for _n, local in specs if not os.environ.get(local)]
    if missing_local:
        print(
            "rediacc_ci.core.bws_env: store-from-env: not set in the environment: %s"
            % " ".join(missing_local),
            file=sys.stderr,
        )
        return 1
    try:
        environ = with_token()
        bws = binary(environ)
        if not bws:
            raise RefusalError(NO_BINARY)
        rows = listing(bws, environ)
    except RefusalError as refusal:
        for line in refusal.lines:
            print(line, file=sys.stderr)
        return 1
    ids: dict[Any, Any] = {r.get("key"): r.get("id") for r in rows}
    absent = [n for n, _l in specs if not ids.get(n)]
    if absent and not create:
        print(
            "rediacc_ci.core.bws_env: store-from-env: not in the store, refusing to create (pass --create): %s"
            % " ".join(absent),
            file=sys.stderr,
        )
        return 1
    create_in: dict[str, str] = {}
    if absent:
        duplicated = sorted({n for n in absent if absent.count(n) > 1})
        if duplicated:
            # Two specs for one absent name would each create an entry, leaving two store rows under one key.
            print(
                "rediacc_ci.core.bws_env: store-from-env --create: named more than once: %s"
                % " ".join(duplicated),
                file=sys.stderr,
            )
            return 1
        try:
            with open(map_path(environ), encoding="utf-8") as fh:
                loaded = json.load(fh)
        except (OSError, ValueError) as exc:
            print(
                "rediacc_ci.core.bws_env: store-from-env --create: cannot read %s (%s)"
                % (map_path(environ), type(exc).__name__),
                file=sys.stderr,
            )
            return 1
        try:
            create_in = {n: map_project_id(loaded, n) for n in absent}
        except RefusalError as refusal:
            for line in refusal.lines:
                print(line, file=sys.stderr)
            return 1
    by_key = {r.get("key"): r for r in rows}
    account = os.path.join(root(environ), *WRITER_DIR_PARTS)
    if not os.path.isfile(os.path.join(account, WRITER_SCRIPT_REL)):
        print(
            "rediacc_ci.core.bws_env: store-from-env: %s is missing; the private/account submodule is needed to write"
            % os.path.join(account, WRITER_SCRIPT_REL),
            file=sys.stderr,
        )
        return 1
    stored: list[str] = []
    behind: list[str] = []

    def settled(name: str, value: str, doing: str, failure: str | None) -> int:
        """0 once Bitwarden holds the value, else the code to end with. OpenBao gets each value as soon as Bitwarden has it, so nothing that fails later leaves it behind."""
        if failure is not None:
            tag = "rediacc_ci.core.bws_env: store-from-env: "
            landed = _landed(bws, environ, name, value)
            if not landed:
                rest = [n for n, _l in specs[len(stored) + 1 :]]
                print(tag + "%s %s failed (%s)" % (doing, name, failure), file=sys.stderr)
                print(
                    tag + _failed_write(name, stored, behind, rest, unknown=landed is None),
                    file=sys.stderr,
                )
                return UNKNOWN_RC if landed is None else 1
            print(tag + _lost_answer(name, failure), file=sys.stderr)
        stored.append(name)
        if _second_store({name: value}):
            behind.append(name)
        return 0

    for name, local in specs:
        if name in absent:
            failure = write_secret(
                account,
                {
                    "op": "create",
                    "key": name,
                    "value": os.environ[local],
                    "note": "created by bws_env store-from-env --create",
                    "projectIds": [create_in[name]],
                },
                environ,
            )
            rc = settled(name, os.environ[local], "creating", failure)
            if rc != 0:
                return rc
            continue
        row = by_key[name]
        if not row.get("projectId"):
            print(
                "rediacc_ci.core.bws_env: store-from-env: %s has no projectId in the listing, so it was not written; %s"
                % (name, _both_or(behind, stored)),
                file=sys.stderr,
            )
            return 1
        failure = write_secret(
            account,
            {
                "op": "edit",
                "id": ids[name],
                "key": name,
                "value": os.environ[local],
                "note": row.get("note") or "",
                "projectIds": [row["projectId"]],
            },
            environ,
        )
        rc = settled(name, os.environ[local], "editing", failure)
        if rc != 0:
            return rc
    try:
        rows = listing(bws, environ)
    except RefusalError as refusal:
        return _unread("store-from-env", refusal, stored, behind)
    verdicts = compare_values(dict(os.environ), rows, specs)
    # compare_values names the LOCAL side; the entry written is the STORE side, so that is the name printed (the specs and the verdicts run in the same order).
    for (store, _local), (_l, verdict) in zip(specs, verdicts, strict=True):
        print("%s %s" % (store, verdict))
    odd = [n for (n, _s), (_l, v) in zip(specs, verdicts, strict=True) if v != MATCH]
    if odd:
        blank = {r.get("key") for r in rows if not isinstance(r.get("value"), str)}
        if set(odd) <= blank:
            return _unread("store-from-env", _no_value(odd), stored, behind)
        return _mismatch("store-from-env", odd, behind)
    return SECOND_STORE_RC if behind else 0


def _unread(verb: str, refusal: RefusalError, stored: list[str], behind: list[str]) -> int:
    """Bitwarden accepted every name and cannot be read back: say what each store was given."""
    for line in refusal.lines:
        print(line, file=sys.stderr)
    print(
        "rediacc_ci.core.bws_env: %s: the read-back failed, after Bitwarden had accepted the write: %s. Do not make another value"
        % (verb, _both_or(behind, stored)),
        file=sys.stderr,
    )
    return SECOND_STORE_RC if behind else UNREAD_RC


def _no_value(names: list[str]) -> RefusalError:
    return RefusalError(
        ["rediacc_ci.core.bws_env: Bitwarden lists %s without a value" % ", ".join(names)]
    )


def _mismatch(verb: str, names: list[str], behind: list[str]) -> int:
    """Bitwarden accepted these and reads back something else. The repair would then copy the wrong side. The exit code says "lost" as soon as one value is in neither store, and the line says which."""
    took = _openbao().placed([n for n in names if n not in behind])
    lost = [n for n in names if n not in took]
    print(
        "rediacc_ci.core.bws_env: %s: Bitwarden does not hold the value just written for %s%s%s. Run the same command again, and do not run `bao_sync repair` before that: it copies Bitwarden's value"
        % (
            verb,
            ", ".join(names),
            "; OpenBao does for %s" % ", ".join(took) if took else "",
            "; neither store does for %s" % ", ".join(lost) if took and lost else "",
        ),
        file=sys.stderr,
    )
    return 1 if lost else MISMATCH_RC


def _openbao_alone(names: list[str]) -> str:
    """Why Bitwarden may not take one of `names` (`bao_env.bitwarden_refusal`), or ""."""
    return _openbao().bitwarden_refusal(names)


def _second_store(values: dict[str, str]) -> list[str]:
    """Copy what Bitwarden just took to OpenBao; the names OpenBao did not take, each told with its repair. Bitwarden keeps the new value either way."""
    return _openbao().second_store(values)


def _put_args(argv: list[str]) -> tuple[str, str, str, bool] | str:
    """`put` arguments as (name, path, project, update), or a value-free usage error."""
    usage = "put takes NAME --from-file PATH [--project ID] [--update]"
    name = path = project = ""
    update = False
    i = 0
    while i < len(argv):
        arg = argv[i]
        if arg == "--update":
            update = True
        elif arg in ("--from-file", "--project") and i + 1 < len(argv):
            if arg == "--from-file":
                path = argv[i + 1]
            else:
                project = argv[i + 1]
            i += 1
        elif arg.startswith("-") or name:
            return usage
        else:
            name = arg
        i += 1
    if not name or not path:
        return usage
    return name, path, project, update


def _read_value_file(path: str) -> tuple[str | None, str]:
    """The file's value (one trailing newline dropped) or a value-free refusal.

    Refuses a symlink, a non-regular file, any group or other permission bit, and an empty value.
    """
    try:
        info = os.lstat(path)
    except OSError as exc:
        return None, "cannot read %s (%s)" % (path, type(exc).__name__)
    if not stat.S_ISREG(info.st_mode):
        return None, "%s is not a regular file" % path
    if info.st_mode & 0o077:
        return None, "%s must be mode 0600 or tighter (is %o)" % (path, stat.S_IMODE(info.st_mode))
    try:
        # O_NOFOLLOW and an fstat on the opened descriptor: a symlink swapped in after the lstat above is refused at read time.
        fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
        with os.fdopen(fd, encoding="utf-8") as fh:
            opened = os.fstat(fh.fileno())
            if not stat.S_ISREG(opened.st_mode) or (opened.st_dev, opened.st_ino) != (
                info.st_dev,
                info.st_ino,
            ):
                return None, "%s changed between the check and the read" % path
            value = fh.read()
    except (OSError, UnicodeDecodeError) as exc:
        return None, "cannot read %s (%s)" % (path, type(exc).__name__)
    value = value.removesuffix("\n")
    if not value:
        return None, "%s holds an empty value" % path
    return value, ""


def refresh_map(bws: str, env: dict) -> int:
    """Run the repo's map generator so the new entry's id is recorded. Its output is withheld; the exit code is the report."""
    script = os.path.join(root(env), "scripts", "ops", "bws-map-refresh.py")
    try:
        done = subprocess.run(
            [sys.executable, script, "--bws", bws],
            capture_output=True,
            text=True,
            check=False,
            env=env,
            timeout=WRITER_TIMEOUT_S,
        )
    except (OSError, subprocess.TimeoutExpired):
        return 1
    return done.returncode


def _put_verb(argv: list[str]) -> int:
    """`put NAME --from-file PATH [--project ID] [--update]`: write one store entry from a 0600 file.

    The value is read from the file, rides the writer's STDIN (`write_secret`), and is never printed or placed on argv. The only output is `NAME ID PROJECT`.
    """
    tag = "rediacc_ci.core.bws_env: put: "
    parsed = _put_args(argv)
    if isinstance(parsed, str):
        print("rediacc_ci.core.bws_env: %s" % parsed, file=sys.stderr)
        return 2
    name, path, project, update = parsed
    alone = _openbao_alone([name])
    if alone:
        print(tag + alone, file=sys.stderr)
        return 1
    value, why = _read_value_file(path)
    if value is None:
        print(tag + why, file=sys.stderr)
        return 1
    try:
        environ = with_token()
        bws = binary(environ)
        if not bws:
            raise RefusalError(NO_BINARY)
        rows = listing(bws, environ)
    except RefusalError as refusal:
        for line in refusal.lines:
            print(line, file=sys.stderr)
        return 1
    existing = [r for r in rows if r.get("key") == name]
    refusal_text = ""
    if len(existing) > 1:
        refusal_text = "%s is in the store more than once" % name
    elif existing and not update:
        refusal_text = "%s already exists, refusing to overwrite (pass --update)" % name
    elif update and not existing:
        refusal_text = "%s is not in the store, nothing to --update" % name
    if refusal_text:
        print(tag + refusal_text, file=sys.stderr)
        return 1
    if not project and existing:
        project = str(existing[0].get("projectId") or "")
    if not project:
        try:
            with open(map_path(environ), encoding="utf-8") as fh:
                loaded = json.load(fh)
        except (OSError, ValueError) as exc:
            print(
                tag + "cannot read %s (%s)" % (map_path(environ), type(exc).__name__),
                file=sys.stderr,
            )
            return 1
        try:
            project = map_project_id(loaded if isinstance(loaded, dict) else {}, name)
        except RefusalError as refusal:
            for line in refusal.lines:
                print(tag + line, file=sys.stderr)
            return 1
    if not _SECRET_ID.fullmatch(project):
        print(tag + "the project is not a UUID (pass --project)", file=sys.stderr)
        return 1
    account = os.path.join(root(environ), *WRITER_DIR_PARTS)
    if not os.path.isfile(os.path.join(account, WRITER_SCRIPT_REL)):
        print(
            tag
            + "%s is missing; the private/account submodule is needed to write"
            % os.path.join(account, WRITER_SCRIPT_REL),
            file=sys.stderr,
        )
        return 1
    if existing:
        request = {
            "op": "edit",
            "id": existing[0].get("id"),
            "key": name,
            "value": value,
            "note": existing[0].get("note") or "",
            "projectIds": [project],
        }
    else:
        request = {
            "op": "create",
            "key": name,
            "value": value,
            "note": "created by bws_env put",
            "projectIds": [project],
        }
    failure = write_secret(account, request, environ)
    if failure is not None:
        landed = _landed(bws, environ, name, value)
        if not landed:
            unknown = landed is None
            print(tag + "writing %s failed (%s)" % (name, failure), file=sys.stderr)
            print(tag + _failed_write(name, [], [], [], unknown=unknown), file=sys.stderr)
            return UNKNOWN_RC if unknown else 1
        print(tag + _lost_answer(name, failure), file=sys.stderr)
    behind = [name] if _second_store({name: value}) else []
    try:
        after = [r for r in listing(bws, environ) if r.get("key") == name]
    except RefusalError as refusal:
        return _unread("put", refusal, [name], behind)
    held = after[0].get("value") if len(after) == 1 else None
    if len(after) == 1 and not isinstance(held, str):
        return _unread("put", _no_value([name]), [name], behind)
    if held != value:
        if len(after) != 1:
            # Never worded as "not in the store": bws-put-clipboard.py reads that as a name to create.
            print(tag + "Bitwarden lists %s %d times" % (name, len(after)), file=sys.stderr)
        return _mismatch("put", [name], behind)
    print("%s %s %s" % (name, after[0].get("id"), after[0].get("projectId") or project))
    rc = refresh_map(bws, environ)
    if rc != 0:
        print(
            tag
            + "map refresh exited %d; run scripts/ops/bws-map-refresh.py. The value is stored: %s"
            % (rc, _both_or(behind, [name])),
            file=sys.stderr,
        )
        return SECOND_STORE_RC if behind else MAP_RC
    return SECOND_STORE_RC if behind else 0


def park_preflight(names: list[str], rows: list[dict]) -> list[str]:
    """Every reason `park NAMES` must not write anything, against one listing. Pure; values never leave it.

    All names are judged before the first write, so a refused name never leaves the store half-renamed.
    """
    problems: list[str] = []
    keys = [r.get("key") for r in rows]
    for name in names:
        if name.startswith(PARKED_PREFIX):
            problems.append("%s is already a parked name; pass the live name" % name)
        elif not IDENT_RE.match(name):
            problems.append("%r is not a store name (a bare NAME, no `>` spec)" % name)
        elif keys.count(name) != 1:
            problems.append(
                "%s is %s in the store" % (name, "absent" if not keys.count(name) else "duplicated")
            )
        elif PARKED_PREFIX + name in keys:
            problems.append(
                "%s already exists in the store; %s is already parked or collides"
                % (PARKED_PREFIX + name, name)
            )
        elif not isinstance(next(r for r in rows if r.get("key") == name).get("value"), str):
            # The rename rewrites the value with what the listing carried; a row without one would be parked EMPTY, and the read-back, defaulting both sides to "", would still say MATCH (review d3b47b36.1).
            problems.append(
                "%s carries no value in the listing, so parking it would blank it" % name
            )
    dupes = sorted({n for n in names if names.count(n) > 1})
    if dupes:
        problems.append("named more than once: %s" % " ".join(dupes))
    return problems


def park_verdicts(
    names: list[str], before: dict[str, dict], rows: list[dict]
) -> list[tuple[str, str]]:
    """(NAME, MATCH|MISMATCH) per parked name, read back from a fresh listing. Pure.

    MATCH needs all three: the entry with NAME's old id now carries `__NAME`, its value equals the value held before the write (which must have been a string; a listing that carried none proves nothing), and no entry is still called NAME.
    """
    by_id = {r.get("id"): r for r in rows}
    keys = {r.get("key") for r in rows}
    out = []
    for name in names:
        old = before[name]
        now = by_id.get(old.get("id")) or {}
        ok = (
            now.get("key") == PARKED_PREFIX + name
            and isinstance(old.get("value"), str)
            and now.get("value") == old.get("value")
            and name not in keys
        )
        out.append((name, MATCH if ok else MISMATCH))
    return out


def _park_verb(names: list[str]) -> int:
    """`park NAME...`: rename each live entry to `__NAME`, keeping its id and value, then read back.

    The REST edit (`private/account/scripts/rotation/bws-write.ts`) overwrites key, value, note and project together, so a rename is an edit carrying the new key, the same id, and the value this process already holds from `listing()`. That value rides the writer's STDIN through `write_secret`, never argv, and nothing here prints it: the report is names and a verdict.
    """
    try:
        environ = with_token()
        bws = binary(environ)
        if not bws:
            raise RefusalError(NO_BINARY)
        rows = listing(bws, environ)
    except RefusalError as refusal:
        for line in refusal.lines:
            print(line, file=sys.stderr)
        return 1
    problems = park_preflight(names, rows)
    if problems:
        print(
            "rediacc_ci.core.bws_env: park refuses; nothing was written:",
            file=sys.stderr,
        )
        for line in problems:
            print("  %s" % line, file=sys.stderr)
        return 1
    before: dict[str, dict] = {str(r.get("key")): r for r in rows if r.get("key") in names}
    missing_project = [n for n in names if not before[n].get("projectId")]
    if missing_project:
        print(
            "rediacc_ci.core.bws_env: park: no projectId in the listing for: %s; nothing was written"
            % " ".join(missing_project),
            file=sys.stderr,
        )
        return 1
    account = os.path.join(root(environ), *WRITER_DIR_PARTS)
    if not os.path.isfile(os.path.join(account, WRITER_SCRIPT_REL)):
        print(
            "rediacc_ci.core.bws_env: park: %s is missing; the private/account submodule is needed to write"
            % os.path.join(account, WRITER_SCRIPT_REL),
            file=sys.stderr,
        )
        return 1
    done: list[str] = []
    for name in names:
        row = before[name]
        failure = write_secret(
            account,
            {
                "op": "edit",
                "id": row["id"],
                "key": PARKED_PREFIX + name,
                "value": row["value"],
                "note": row.get("note") or "",
                "projectIds": [row["projectId"]],
            },
            environ,
        )
        if failure is not None:
            print(
                "rediacc_ci.core.bws_env: park: renaming %s failed (%s); already parked: %s"
                % (name, failure, " ".join(done) or "none"),
                file=sys.stderr,
            )
            return 1
        done.append(name)
    try:
        after = listing(bws, environ)
    except RefusalError as refusal:
        for line in refusal.lines:
            print(line, file=sys.stderr)
        return 1
    verdicts = park_verdicts(names, before, after)
    for name, verdict in verdicts:
        print("%s -> %s%s %s" % (name, PARKED_PREFIX, name, verdict))
    return 0 if all(v == MATCH for _n, v in verdicts) else 1


if __name__ == "__main__":
    # Through the importable module: `bao_env` imports that one, and its refusals are no `RefusalError` of a second copy named `__main__`.
    sys.exit(importlib.import_module("rediacc_ci.core.bws_env").main(sys.argv[1:]))
