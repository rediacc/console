"""Differential: `rediacc_ci.deploy.deploy_account` against its twin `.ci/scripts/deploy/deploy-account.sh`.

RECORDING FAKE `npx` AND `npm` ON A SCRATCH PATH, AND A FIXTURE REPO ROOT. Nothing here reaches Cloudflare and nothing installs anything: the fakes log their exact argv, their cwd, and the value of `CLOUDFLARE_API_TOKEN` they were handed. the ledger (deleted in commit:936280cd35) records this path as blocked only for the "one real run" clause and says in as many words that the mocked parity
ledger is a separate, achievable piece of work. This is that piece.

HOW THE TWO SIDES ARE MADE TO AGREE ABOUT THE REPO ROOT: the port's `common.repo_root()` delegates to `paths.repo_root()`, which honours `$REDIACC_CI_ROOT`, so the port is the REAL file under test and the variable points it at the fixture. The twin resolved its root from a copy of `common.sh` inside `tmp_path`; its answers are frozen in `goldens/twins/deploy.deploy-account.jsonl`, so the twin file is not needed to run this module, and `test_the_twin_ignores_the_root_override` asserts the variable did not steer the bash side.

THE HAPPY PATH SAYS PLENTY, so the streams carry real evidence here, unlike the `set-www-worker-secrets` sibling. What the streams CANNOT show is which database got migrated with which config and which token reached the child, so every case that gets that far compares the recorded call log too.

TWO DEFECTS IN THE TWIN ARE PINNED, NOT FIXED. A `database_name` that is the first match but not in the expected shape (a comment, or a line with a trailing quoted comment) is passed through by `sed` UNCHANGED and becomes the database name, and the "Could not read database_name" guard at :51-54 never fires. Both are driven here in both directions: the port must produce the same
wrong answer, because a `tomllib` port would produce a different one and that is not a port.
"""

from __future__ import annotations

import os
import re
import shutil
import subprocess
import sys
import typing
from urllib.parse import urlparse

import pytest

from rediacc_ci import paths
from rediacc_ci.deploy import deploy_account as port
from rediacc_ci.ops import portal_captcha as pc
from rediacc_ci.tests import differential as diff
from rediacc_ci.tests.twin_names import as_twin
from rediacc_ci.well_known import ACCOUNT_DEFAULT_ORIGIN, PRODUCT_DOMAIN

EU_HOST = urlparse(ACCOUNT_DEFAULT_ORIGIN).netloc

if typing.TYPE_CHECKING:
    import pathlib

ROOT = paths.repo_root()
TWIN = ROOT / ".ci" / "scripts" / "deploy" / "deploy-account.sh"
TWIN_REL = ".ci/scripts/deploy/deploy-account.sh"
PORT = ROOT / ".ci" / "rediacc_ci" / "deploy" / "deploy_account.py"
BASH = shutil.which("bash") or "/bin/bash"

# The canonical shape of the line the twin reads, copied from `workers/account/wrangler.eu.toml:40-43`.
FIXTURE_TOML = (
    '[[d1_databases]]\nbinding = "DB"\ndatabase_name = "account-db-eu"\ndatabase_id = "x"\n'
)

# What the real binaries on the scratch PATH must be. `grep`, `head` and `sed` are the database-name pipeline on BOTH sides (the port shells out to the same three); `uname` and `dirname` are what `common.sh` needs at source time.
PATH_MINIMUM = ("grep", "head", "sed", "tr", "uname", "dirname")

FAKE_NPX = """#!/usr/bin/python3
import os
import re
import sys

log = os.environ["FAKE_CALL_LOG"]
with open(log, "a") as fh:
    fh.write("npx\\t" + "\\t".join(sys.argv[1:]) + "\\n")
    fh.write("  cwd=" + os.path.basename(os.getcwd()) + "\\n")
    fh.write("  token=" + repr(os.environ.get("CLOUDFLARE_API_TOKEN")) + "\\n")

rc = int(os.environ.get("FAKE_NPX_RC", "0"))
if rc:
    sys.stderr.write("wrangler: deploy failed\\n")
    sys.exit(rc)
sys.stdout.write("Total Upload: 1.00 KiB\\n")
"""

FAKE_NPM = """#!/usr/bin/python3
import os
import re
import sys

log = os.environ["FAKE_CALL_LOG"]
with open(log, "a") as fh:
    fh.write("npm\\t" + "\\t".join(sys.argv[1:]) + "\\n")
    fh.write("  cwd=" + os.path.basename(os.getcwd()) + "\\n")

rc = int(os.environ.get("FAKE_NPM_RC", "0"))
if rc:
    sys.stderr.write("npm ERR! install failed\\n")
    sys.exit(rc)
sys.stdout.write("added 1 package\\n")
"""

# A `wrangler` that is never invoked. Its only job is to be FOUND by `command -v` / `shutil.which`, which is half of the npm-install condition.
FAKE_WRANGLER = "#!/usr/bin/python3\nraise SystemExit('the fake wrangler must never run')\n"

FIXTURE_SITEKEY = "0x4AAAAAAAfixtureSiteKey01"

BASE_ENV = {
    "CLOUDFLARE_API_TOKEN": "tok",
    "CLOUDFLARE_ACCOUNT_ID": "acct",
}


def _fixture_root(tmp_path: pathlib.Path, *, configs: dict[str, str] | None = None) -> pathlib.Path:
    """A repo root holding a COPY of the twin, its library, and `workers/account`."""
    root = tmp_path / "root"
    (root / ".ci" / "scripts" / "lib").mkdir(parents=True, exist_ok=True)
    (root / ".ci" / "scripts" / "deploy").mkdir(parents=True, exist_ok=True)
    worker = root / "workers" / "account"
    worker.mkdir(parents=True, exist_ok=True)
    if TWIN.exists():  # the bash side is recorded only while the twin is on disk
        shutil.copy2(TWIN, root / ".ci" / "scripts" / "deploy" / TWIN.name)
    (root / ".ci" / "config").mkdir(parents=True, exist_ok=True)
    (root / ".ci" / "config" / "legal-documents.json").write_text(
        '{"documents": {}}', encoding="utf-8"
    )
    shutil.copy2(
        ROOT / ".ci" / "config" / "well-known.env", root / ".ci" / "config" / "well-known.env"
    )
    shutil.copy2(
        ROOT / ".ci" / "config" / "well-known.generated.sh",
        root / ".ci" / "config" / "well-known.generated.sh",
    )
    for name, body in (configs or {"wrangler.eu.toml": FIXTURE_TOML}).items():
        (worker / name).write_text(body, encoding="utf-8")
    return root


def _bin(tmp_path: pathlib.Path, name: str, *, with_wrangler: bool = False) -> str:
    stub = tmp_path / name
    stub.mkdir(parents=True, exist_ok=True)
    for real_name in PATH_MINIMUM:
        real = shutil.which(real_name)
        assert real is not None, f"{real_name} is missing from this machine"
        link = stub / real_name
        if not link.exists():
            link.symlink_to(real)
    for fake_name, body in (("npx", FAKE_NPX), ("npm", FAKE_NPM)):
        fake = stub / fake_name
        fake.write_text(body, encoding="utf-8")
        fake.chmod(0o755)
    wrangler = stub / "wrangler"
    if with_wrangler:
        wrangler.write_text(FAKE_WRANGLER, encoding="utf-8")
        wrangler.chmod(0o755)
    elif wrangler.exists():
        wrangler.unlink()
    assert (shutil.which("wrangler", path=str(stub)) is not None) == with_wrangler
    return str(stub)


def _run(
    subject: pathlib.Path,
    tmp_path: pathlib.Path,
    root: pathlib.Path,
    args: tuple[str, ...],
    *,
    with_wrangler: bool = False,
    drop_env: tuple[str, ...] = (),
    **extra: str,
):
    """The port runs live; the bash side is answered from its frozen golden."""
    if subject.suffix != ".sh":
        return _run_live(
            subject, tmp_path, root, args, with_wrangler=with_wrangler, drop_env=drop_env, **extra
        )
    worker = root / "workers" / "account"
    parts = [
        *args,
        "--",
        "wrangler=%s" % with_wrangler,
        "drop=%s" % ",".join(drop_env),
        "configs=%s" % ",".join(sorted(p.name for p in worker.iterdir())),
        *("%s=%s" % kv for kv in sorted(extra.items())),
    ]
    # The twin is deleted, so a re-record (`regolden --source port`) must run the PORT: handing the dead `.sh` path to a live bash would record "No such file" as the twin's answer (review ca8d42f5.2).
    return diff.twin_result(
        TWIN_REL,
        parts,
        lambda: _run_live(
            PORT, tmp_path, root, args, with_wrangler=with_wrangler, drop_env=drop_env, **extra
        ),
        work=(tmp_path,),
    )


def _run_live(
    subject: pathlib.Path,
    tmp_path: pathlib.Path,
    root: pathlib.Path,
    args: tuple[str, ...],
    *,
    with_wrangler: bool = False,
    drop_env: tuple[str, ...] = (),
    **extra: str,
):
    side = "old" if subject.suffix == ".sh" else "new"
    assets = root / "workers" / "account" / "dist" / "account" / "assets"
    planted = side == "new" and (root / "workers" / "account").is_dir() and not assets.exists()
    # The topmost directory the planting creates, and only that, is removed after the run: a `dist` the fixture already held keeps its content (review a43d7f08.2).
    created = None
    if planted:
        created = next(d for d in (assets.parent.parent, assets.parent, assets) if not d.exists())
        # A built portal that carries the sitekey, as a correct build leaves it. Only the live port reads it, and it is removed after the run, so the tree the golden key hashes stays the same.
        assets.mkdir(parents=True)
        (assets / "index-fixture.js").write_text(
            'const k="%s";' % FIXTURE_SITEKEY, encoding="utf-8"
        )
    call_log = tmp_path / f"{side}-calls.log"
    call_log.write_text("", encoding="utf-8")
    env = {
        "PATH": _bin(tmp_path, f"{side}-bin", with_wrangler=with_wrangler),
        "HOME": os.environ.get("HOME", "/tmp"),
        "LC_ALL": "C.UTF-8",
        "LANG": "C.UTF-8",
        "PYTHONPATH": str(ROOT / ".ci"),
        "PYTHONDONTWRITEBYTECODE": "1",
        "REDIACC_CI_ROOT": str(root),
        "FAKE_CALL_LOG": str(call_log),
        **BASE_ENV,
        # The live port proves the built portal carries the Turnstile sitekey before any write; the fixture root holds one that does.
        "TURNSTILE_SITE_KEY": FIXTURE_SITEKEY,
    }
    env.update(extra)
    for name in drop_env:
        env.pop(name, None)
    runner = [BASH] if subject.suffix == ".sh" else [sys.executable]
    proc = subprocess.run(
        [*runner, str(subject), *args],
        cwd=root,
        capture_output=True,
        text=True,
        env=env,
        check=False,
        timeout=120,
        input="",
    )
    if created is not None:
        shutil.rmtree(created)
    return proc, call_log.read_text(encoding="utf-8")


def run_both(tmp_path: pathlib.Path, root: pathlib.Path, *args: str, **kw):
    twin_copy = root / ".ci" / "scripts" / "deploy" / TWIN.name
    old, old_calls = _run(twin_copy, tmp_path, root, args, **kw)
    new, new_calls = _run(PORT, tmp_path, root, args, **kw)
    return old, new, old_calls, new_calls


# THE DIVERGENCES FROM THE FROZEN GOLDEN, on purpose (PLAN-product-domain-rename W2): the twin said `production <region>` because it had a target, and one shared Worker set per region removed the target; its missing-region text listed two regions. `_golden` writes the port's text back into the twin's wording so every OTHER byte is still compared.
_TARGET_LINES = (
    (re.compile(r"(Deploying account worker: )(\S+)( \()"), r"\1production \2\3"),
    (re.compile(r"(Account worker deployed: )(\S+)$", re.MULTILINE), r"\1production \2"),
)


def _golden(text: str) -> str:
    for pattern, replacement in _TARGET_LINES:
        text = pattern.sub(replacement, text)
    return text.replace("--region is required (eu, us, asia)", "--region is required (eu, us)")


def _assert_agree(old, new, label: str, old_calls=None, new_calls=None) -> None:
    assert new.returncode == old.returncode, (
        f"{label}: exit diverged: {old.returncode!r} vs {new.returncode!r}"
    )
    assert as_twin(new.stdout) == old.stdout, (
        f"{label}: stdout diverged:\nold: {old.stdout!r}\nnew: {as_twin(new.stdout)!r}"
    )
    assert _golden(as_twin(new.stderr)) == old.stderr, (
        f"{label}: stderr diverged:\nold: {old.stderr!r}\nnew: {_golden(as_twin(new.stderr))!r}"
    )
    if old_calls is not None:
        assert new_calls == old_calls, (
            f"{label}: the recorded calls diverged:\nold: {old_calls!r}\nnew: {new_calls!r}"
        )


# --------------------------------------------------------------------------- The harness itself, which is a claim before it is a tool ---------------------------------------------------------------------------


def test_the_twin_ignores_the_root_override(
    tmp_path: pathlib.Path,
) -> None:
    """$REDIACC_CI_ROOT STEERS ONLY THE PORT. The frozen golden records the bash twin resolving from its own location, so pointed at a decoy it still deployed (exit 0); the live port, pointed at the same decoy, resolves the decoy and finds no worker config. Both halves run: the golden half pins what bash did, the live half proves the override reaches the port, so the fixture root really is what the port reads."""
    root = _fixture_root(tmp_path)
    decoy = tmp_path / "decoy"
    (decoy / "workers" / "account").mkdir(parents=True)
    old, _ = _run(
        root / ".ci" / "scripts" / "deploy" / TWIN.name,
        tmp_path,
        root,
        ("--region", "eu"),
        REDIACC_CI_ROOT=str(decoy),
    )
    assert old.returncode == 0, old.stderr
    new, _ = _run(PORT, tmp_path, root, ("--region", "eu"), REDIACC_CI_ROOT=str(decoy))
    assert new.returncode != 0, "the override did not reach the port"


def test_a_rerecord_of_the_twin_runs_the_port_not_the_deleted_script(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """Review ca8d42f5.2: the callable handed to the recorder is what `regolden --source port` runs; with the twin deleted it must be the port, never a bash run of the missing `.sh`."""
    root = _fixture_root(tmp_path)
    ran: list[tuple[int, str, str]] = []

    def recorder(_twin, _parts, fn, **_kw):
        proc, calls = fn()
        ran.append((proc.returncode, proc.stderr, calls))
        return proc, calls

    monkeypatch.setattr(diff, "twin_result", recorder)
    _run(root / ".ci" / "scripts" / "deploy" / TWIN.name, tmp_path, root, ("--region", "eu"))
    rc, err, calls = ran[0]
    assert rc == 0, err
    assert "wrangler\tdeploy" in calls, "the port did not run"


# --------------------------------------------------------------------------- The happy path ---------------------------------------------------------------------------


def test_the_two_wrangler_calls_are_pinned_in_full(tmp_path: pathlib.Path) -> None:
    """MIGRATIONS FIRST, THEN DEPLOY, both with the SAME `--config`, both from inside the worker directory, both carrying the token."""
    root = _fixture_root(tmp_path)
    old, new, old_calls, new_calls = run_both(tmp_path, root, "--region", "eu")
    assert old.returncode == 0, old.stderr
    assert old_calls == (
        "npm\tinstall\n"
        "  cwd=account\n"
        "npx\t--no-install\twrangler\td1\tmigrations\tapply\taccount-db-eu\t--remote\t--config\twrangler.eu.toml\n"
        "  cwd=account\n"
        "  token='tok'\n"
        "npx\t--no-install\twrangler\tdeploy\t--config\twrangler.eu.toml\n"
        "  cwd=account\n"
        "  token='tok'\n"
    )
    assert old.stderr == (
        "→ Deploying account worker: production eu (wrangler.eu.toml)\n"
        "→ Applying migrations to account-db-eu...\n"
        "✓ Migrations applied to account-db-eu\n"
        "✓ Account worker deployed: production eu\n"
    )
    assert old.stdout == "added 1 package\nTotal Upload: 1.00 KiB\nTotal Upload: 1.00 KiB\n"
    _assert_agree(old, new, "happy-path", old_calls, new_calls)


def test_the_target_flag_is_gone(tmp_path: pathlib.Path) -> None:
    """One shared Worker set per region replaced the production/edge pair, so `--target` is refused like any unknown flag and nothing runs."""
    root = _fixture_root(tmp_path)
    new, calls = _run(PORT, tmp_path, root, ("--region", "eu", "--target", "edge"))
    assert new.returncode == 2, new.stderr
    assert "ARG_TARGET" in new.stderr or "--target" in new.stderr, new.stderr
    assert calls == "", "a refused flag must run nothing"


def test_config_name_is_the_region_file_and_nothing_else() -> None:
    assert port.config_name("eu") == "wrangler.eu.toml"
    assert port.config_name("asia") == "wrangler.asia.toml"


def test_the_token_is_stripped_of_carriage_returns_before_the_child_sees_it(
    tmp_path: pathlib.Path,
) -> None:
    """`tr -d '\\r\\n'` (:41). A token pasted out of a secret store carries a trailing newline, and wrangler sends the header verbatim."""
    root = _fixture_root(tmp_path)
    old, new, old_calls, new_calls = run_both(
        tmp_path,
        root,
        "--region",
        "eu",
        CLOUDFLARE_API_TOKEN="to\rk\n",
    )
    assert old.returncode == 0, old.stderr
    assert "  token='tok'\n" in old_calls
    assert port.strip_newlines("to\rk\n") == "tok"
    _assert_agree(old, new, "token-strip", old_calls, new_calls)


def test_the_account_id_is_not_stripped(tmp_path: pathlib.Path) -> None:
    """THE ASYMMETRY IS THE TWIN'S: only the token is cleaned (:41), so a carriage return in the account id survives into wrangler's environment."""
    root = _fixture_root(tmp_path)
    old, new, old_calls, new_calls = run_both(
        tmp_path, root, "--region", "eu", CLOUDFLARE_ACCOUNT_ID="acct\r"
    )
    assert old.returncode == 0, old.stderr
    _assert_agree(old, new, "account-id-unstripped", old_calls, new_calls)


# --------------------------------------------------------------------------- Refusals ---------------------------------------------------------------------------


def test_a_missing_region_refuses_and_the_divergence_is_bash_only(tmp_path: pathlib.Path) -> None:
    """THE ONE DIVERGENCE ON THIS PATH, asserted from both sides so nobody
    "fixes" it into agreement: bash prefixes its `${VAR:?}` diagnostic with the
    script path as invoked and a line number, the port does not."""
    root = _fixture_root(tmp_path)
    old, new, old_calls, new_calls = run_both(tmp_path, root)
    assert old.returncode == 1
    assert new.returncode == 1
    assert old.stderr.endswith(_golden(port.MISSING_REGION) + "\n")
    assert old.stderr != new.stderr
    assert ": line 21: " in old.stderr
    assert new.stderr == port.MISSING_REGION + "\n"
    assert old.stdout == new.stdout == ""
    assert old_calls == new_calls == ""


def test_an_empty_region_refuses_exactly_as_an_absent_one_does(tmp_path: pathlib.Path) -> None:
    """`:?` IS AN UNSET-OR-EMPTY TEST. A port checking only for presence would resolve `wrangler..toml` and report it missing instead, which is a different message and a different reason."""
    root = _fixture_root(tmp_path)
    old, new, _, _ = run_both(tmp_path, root, "--region=")
    assert old.returncode == new.returncode == 1
    assert old.stderr.endswith(_golden(port.MISSING_REGION) + "\n")
    assert new.stderr == port.MISSING_REGION + "\n"


def test_a_bare_region_flag_becomes_the_literal_true(tmp_path: pathlib.Path) -> None:
    """`parse_args` QUIRK: `--region` as the last token stores the string `true`, so the run refuses on a config file named after it rather than on a missing region."""
    root = _fixture_root(tmp_path)
    old, new, old_calls, new_calls = run_both(tmp_path, root, "--region")
    assert old.returncode == 1
    assert (
        old.stderr == "✗ Wrangler config not found: %s/workers/account/wrangler.true.toml\n" % root
    )
    _assert_agree(old, new, "bare-region", old_calls, new_calls)


def test_a_missing_config_names_the_absolute_path(tmp_path: pathlib.Path) -> None:
    root = _fixture_root(tmp_path)
    old, new, old_calls, new_calls = run_both(tmp_path, root, "--region", "zz")
    assert old.returncode == 1
    assert old.stderr == "✗ Wrangler config not found: %s/workers/account/wrangler.zz.toml\n" % root
    assert old_calls == "", "nothing may be invoked before the config is found"
    _assert_agree(old, new, "missing-config", old_calls, new_calls)


def test_the_two_credential_guards_fire_in_order(tmp_path: pathlib.Path) -> None:
    """`require_var CLOUDFLARE_API_TOKEN` runs first (:38-39), so a run missing BOTH names the token. The order is observable and therefore pinned."""
    root = _fixture_root(tmp_path)
    old, new, old_calls, new_calls = run_both(
        tmp_path, root, "--region", "eu", drop_env=("CLOUDFLARE_API_TOKEN", "CLOUDFLARE_ACCOUNT_ID")
    )
    assert old.returncode == 1
    assert old.stderr == "✗ Required environment variable 'CLOUDFLARE_API_TOKEN' is not set\n"
    _assert_agree(old, new, "both-missing", old_calls, new_calls)

    old, new, old_calls, new_calls = run_both(
        tmp_path, root, "--region", "eu", drop_env=("CLOUDFLARE_ACCOUNT_ID",)
    )
    assert old.returncode == 1
    assert old.stderr == "✗ Required environment variable 'CLOUDFLARE_ACCOUNT_ID' is not set\n"
    _assert_agree(old, new, "account-id-missing", old_calls, new_calls)


def test_an_empty_credential_is_refused_like_an_absent_one(tmp_path: pathlib.Path) -> None:
    """`require_var` tests EMPTINESS through indirect expansion, so
    `CLOUDFLARE_API_TOKEN=` is "not set"."""
    root = _fixture_root(tmp_path)
    old, new, old_calls, new_calls = run_both(
        tmp_path, root, "--region", "eu", CLOUDFLARE_API_TOKEN=""
    )
    assert old.returncode == 1
    assert old.stderr == "✗ Required environment variable 'CLOUDFLARE_API_TOKEN' is not set\n"
    _assert_agree(old, new, "empty-token", old_calls, new_calls)


def test_a_flag_that_is_not_a_shell_identifier_exits_two(tmp_path: pathlib.Path) -> None:
    """`printf -v ARG_FOO.BAR` is `printf`'s own failure inside `common.sh:341`, status 2, and under `set -e` it takes the whole script down before anything
    else runs. The port reports the same status with its own prefix."""
    root = _fixture_root(tmp_path)
    old, new, old_calls, new_calls = run_both(tmp_path, root, "--foo.bar", "x", "--region", "eu")
    assert old.returncode == 2
    assert new.returncode == 2
    assert old.stderr.endswith("printf: `ARG_FOO.BAR': not a valid identifier\n")
    assert (
        new.stderr
        == "rediacc_ci.deploy.deploy_account: printf: `ARG_FOO.BAR': not a valid identifier\n"
    )
    assert old_calls == new_calls == ""


# --------------------------------------------------------------------------- The database-name pipeline, including the two defects it has ---------------------------------------------------------------------------


def test_a_config_with_no_database_name_refuses(tmp_path: pathlib.Path) -> None:
    """THE GUARD THAT DOES WORK (:51-54): grep matching nothing yields an empty pipeline output. Note the message names the config RELATIVELY, unlike the "config not found" one above, because the run has already `cd`'d."""
    root = _fixture_root(tmp_path, configs={"wrangler.eu.toml": 'name = "account"\n'})
    old, new, old_calls, new_calls = run_both(tmp_path, root, "--region", "eu")
    assert old.returncode == 1
    assert old.stderr == "✗ Could not read database_name from wrangler.eu.toml\n"
    assert old_calls == "npm\tinstall\n  cwd=account\n", "the install still ran first"
    _assert_agree(old, new, "no-database-name", old_calls, new_calls)


def test_a_comment_becomes_the_database_name(tmp_path: pathlib.Path) -> None:
    """DEFECT, REPRODUCED NOT FIXED. `sed` is a substitution: a first match that does not fit the pattern is passed through UNCHANGED, so the guard sees a non-empty string and `wrangler d1 migrations apply` is handed a sentence.

    A `tomllib` port would refuse here, or find `real-db`. Either would be a different program, which is why this is asserted rather than repaired."""
    root = _fixture_root(
        tmp_path,
        configs={
            "wrangler.eu.toml": (
                "# database_name is chosen per environment\n"
                "[[d1_databases]]\n"
                'database_name = "real-db"\n'
            )
        },
    )
    old, new, old_calls, new_calls = run_both(tmp_path, root, "--region", "eu")
    assert old.returncode == 0, old.stderr
    assert "apply\t# database_name is chosen per environment\t--remote" in old_calls
    assert "real-db" not in old_calls
    assert port.A_COMMENT_BECOMES_THE_DATABASE_NAME
    _assert_agree(old, new, "comment-as-db-name", old_calls, new_calls)


def test_the_last_quote_on_the_line_wins(tmp_path: pathlib.Path) -> None:
    """DEFECT, REPRODUCED NOT FIXED. Both `.*` in the sed program are greedy, so a trailing quoted comment is swallowed into the database name."""
    root = _fixture_root(
        tmp_path,
        configs={"wrangler.eu.toml": 'database_name = "account-db-eu" # was "old-db"\n'},
    )
    old, new, old_calls, new_calls = run_both(tmp_path, root, "--region", "eu")
    assert old.returncode == 0, old.stderr
    assert 'apply\taccount-db-eu" # was "old-db\t--remote' in old_calls
    assert port.THE_LAST_QUOTE_WINS
    _assert_agree(old, new, "greedy-sed", old_calls, new_calls)


def test_the_first_of_two_database_blocks_wins(tmp_path: pathlib.Path) -> None:
    """`head -1` (:50). A config with two D1 bindings migrates the first and never mentions the second."""
    root = _fixture_root(
        tmp_path,
        configs={"wrangler.eu.toml": 'database_name = "first-db"\ndatabase_name = "second-db"\n'},
    )
    old, new, old_calls, new_calls = run_both(tmp_path, root, "--region", "eu")
    assert old.returncode == 0, old.stderr
    assert "apply\tfirst-db\t--remote" in old_calls
    assert "second-db" not in old_calls
    # THE SERVICES PREFLIGHT DIVERGES HERE ON PURPOSE: a duplicate key is not TOML, so `service_bindings_audit` gives no verdict (rc 77) and the port refuses before migrating, where the twin migrated `first-db`.
    assert new.returncode == 1
    assert "npx" not in new_calls
    assert "cannot read the Worker configs" in new.stderr
    assert "no migration was applied" in new.stderr


def test_a_tab_indented_unspaced_assignment_still_parses(tmp_path: pathlib.Path) -> None:
    """THE NEGATIVE CONTROL FOR THE TWO DEFECTS ABOVE: the pipeline is not simply broken, it reads a legitimately-formatted line correctly."""
    root = _fixture_root(tmp_path, configs={"wrangler.eu.toml": '\tdatabase_name="tabbed"\n'})
    old, new, old_calls, new_calls = run_both(tmp_path, root, "--region", "eu")
    assert old.returncode == 0, old.stderr
    assert "apply\ttabbed\t--remote" in old_calls
    _assert_agree(old, new, "tabbed", old_calls, new_calls)


# --------------------------------------------------------------------------- The install branch and the two child failures ---------------------------------------------------------------------------


def test_a_wrangler_on_path_skips_the_install(tmp_path: pathlib.Path) -> None:
    """`! command -v wrangler && [[ ! -d node_modules ]]` (:45): BOTH halves are required, so a global wrangler is enough on its own."""
    root = _fixture_root(tmp_path)
    old, new, old_calls, new_calls = run_both(tmp_path, root, "--region", "eu", with_wrangler=True)
    assert old.returncode == 0, old.stderr
    assert "npm\tinstall" not in old_calls
    assert not port.needs_npm_install(
        root / "workers" / "account", {"PATH": str(tmp_path / "new-bin")}
    )
    _assert_agree(old, new, "global-wrangler", old_calls, new_calls)


def test_an_existing_node_modules_skips_the_install(tmp_path: pathlib.Path) -> None:
    """The other half, and it is RELATIVE to the worker directory, not to cwd."""
    root = _fixture_root(tmp_path)
    (root / "workers" / "account" / "node_modules").mkdir()
    old, new, old_calls, new_calls = run_both(tmp_path, root, "--region", "eu")
    assert old.returncode == 0, old.stderr
    assert "npm\tinstall" not in old_calls
    _assert_agree(old, new, "node-modules-present", old_calls, new_calls)


def test_a_failed_install_ends_the_run_with_npms_status(tmp_path: pathlib.Path) -> None:
    root = _fixture_root(tmp_path)
    old, new, old_calls, new_calls = run_both(tmp_path, root, "--region", "eu", FAKE_NPM_RC="4")
    assert old.returncode == 4
    assert old.stderr == "npm ERR! install failed\n", "no message of the script's own"
    assert "npx" not in old_calls
    _assert_agree(old, new, "install-failed", old_calls, new_calls)


def test_a_failed_migration_stops_before_the_deploy(tmp_path: pathlib.Path) -> None:
    """`set -e` on :60. The deploy must NOT run, and the exit status is wrangler's own, not 1."""
    root = _fixture_root(tmp_path)
    old, new, old_calls, new_calls = run_both(tmp_path, root, "--region", "eu", FAKE_NPX_RC="7")
    assert old.returncode == 7
    assert old_calls.count("npx\t") == 1
    assert "Migrations applied" not in old.stderr
    _assert_agree(old, new, "migration-failed", old_calls, new_calls)


def test_diagnostics_are_prefixed_with_the_module_name() -> None:
    """The twin's `.sh` is deleted, so the prefix names the module a reader can run and find."""
    assert port.SELF == "rediacc_ci.deploy.deploy_account"
    assert port.__name__ == port.SELF


# --------------------------------------------------------------------------- The services preflight (port only: the twin had none) ---------------------------------------------------------------------------

SERVICES_TOML = (
    'name = "account-eu"\n'
    + FIXTURE_TOML
    + '\n[[services]]\nbinding = "EXECUTOR"\nservice = "proxy-eu"\n'
)

# The Cloudflare Workers listing `service_bindings_audit` reads, answered from FAKE_CF_WORKERS (comma list); FAKE_CF_FAIL makes the API refuse. It logs the URL, never a header.
FAKE_CURL = """#!/usr/bin/python3
import json
import os
import re
import sys

with open(os.environ["FAKE_CALL_LOG"], "a") as fh:
    fh.write("curl\\t" + sys.argv[-1] + "\\n")
if os.environ.get("FAKE_CF_FAIL"):
    sys.stdout.write(json.dumps({"success": False, "result": []}))
    sys.exit(0)
names = [n for n in os.environ.get("FAKE_CF_WORKERS", "").split(",") if n]
sys.stdout.write(json.dumps({"success": True, "result": [{"id": n} for n in names]}))
"""


def _run_with_curl(tmp_path: pathlib.Path, root: pathlib.Path, **extra: typing.Any):
    curl = tmp_path / "new-bin" / "curl"
    curl.parent.mkdir(parents=True, exist_ok=True)
    curl.write_text(FAKE_CURL, encoding="utf-8")
    curl.chmod(0o755)
    return _run(
        PORT,
        tmp_path,
        root,
        ("--region", "eu"),
        with_wrangler=True,
        **extra,
    )


def test_a_missing_service_worker_refuses_before_any_migration(tmp_path: pathlib.Path) -> None:
    """The 2026-10-27 eu edge run: the twin applied 0060-0066, then wrangler refused the deploy with code 10143 because EXECUTOR named a proxy Worker that did not exist. The preflight refuses first, and no migration runs."""
    root = _fixture_root(tmp_path, configs={"wrangler.eu.toml": SERVICES_TOML})
    new, calls = _run_with_curl(tmp_path, root, FAKE_CF_WORKERS="account-eu")
    assert new.returncode == 1, new.stderr
    assert "curl\thttps://api.cloudflare.com/client/v4/accounts/acct/workers/scripts" in calls
    assert "npx" not in calls, "wrangler ran before the refusal"
    assert "names Worker proxy-eu, which does not exist" in new.stderr
    assert "deploy proxy-eu first" in new.stderr
    assert "no migration was applied" in new.stderr
    assert "Applying migrations" not in new.stderr


def test_an_audit_with_no_verdict_refuses_too(tmp_path: pathlib.Path) -> None:
    """rc 77: an account listing that answers nothing confirms nothing, so it refuses as a missing Worker does."""
    root = _fixture_root(tmp_path, configs={"wrangler.eu.toml": SERVICES_TOML})
    new, calls = _run_with_curl(tmp_path, root, FAKE_CF_FAIL="1")
    assert new.returncode == 1
    assert "npx" not in calls
    assert "gave no verdict for workers/account/wrangler.eu.toml" in new.stderr


def test_an_existing_service_worker_lets_the_deploy_run(tmp_path: pathlib.Path) -> None:
    root = _fixture_root(tmp_path, configs={"wrangler.eu.toml": SERVICES_TOML})
    new, calls = _run_with_curl(tmp_path, root, FAKE_CF_WORKERS="account-eu,proxy-eu")
    assert new.returncode == 0, new.stderr
    order = [line.split("\t")[0:4] for line in calls.splitlines() if not line.startswith("  ")]
    assert [o[0] for o in order] == ["curl", "npx", "npx"]
    assert order[1][1:] == ["--no-install", "wrangler", "d1"]
    assert order[2][1:] == ["--no-install", "wrangler", "deploy"]


def test_an_unreadable_sibling_config_does_not_block_a_deploy_without_services(
    tmp_path: pathlib.Path,
) -> None:
    """Review d127ac64.1: only the deployed config is read, so a sibling that is not TOML cannot block a deploy whose own config binds no service, and that deploy makes no API call."""
    root = _fixture_root(
        tmp_path,
        configs={
            "wrangler.eu.toml": 'name = "account-eu"\n' + FIXTURE_TOML,
            "wrangler.us.toml": "this = is = not toml\n",
        },
    )
    new, calls = _run_with_curl(tmp_path, root)
    assert new.returncode == 0, new.stderr
    assert "curl" not in calls
    assert "cannot read the Worker configs" not in new.stderr


def test_an_unreadable_sibling_config_does_not_block_a_deploy_with_services(
    tmp_path: pathlib.Path,
) -> None:
    root = _fixture_root(
        tmp_path,
        configs={
            "wrangler.eu.toml": SERVICES_TOML,
            "wrangler.us.toml": "this = is = not toml\n",
        },
    )
    new, calls = _run_with_curl(tmp_path, root, FAKE_CF_WORKERS="account-eu,proxy-eu")
    assert new.returncode == 0, new.stderr
    assert "curl" in calls


def test_an_unreadable_own_config_still_refuses(tmp_path: pathlib.Path) -> None:
    root = _fixture_root(
        tmp_path,
        configs={"wrangler.eu.toml": 'database_name = "db"\nthis = is = not toml\n'},
    )
    new, calls = _run_with_curl(tmp_path, root)
    assert new.returncode == 1
    assert "npx" not in calls
    assert "cannot read the Worker configs" in new.stderr


def test_an_unreadable_sibling_config_never_blocks_a_config_without_bindings(
    tmp_path: pathlib.Path,
) -> None:
    acc = tmp_path / "workers" / "account"
    acc.mkdir(parents=True)
    (acc / "wrangler.eu.toml").write_text('name = "account-eu"\n')
    (acc / "wrangler.us.toml").write_text("not = = toml\n")

    def no_api(_url: str, _token: str) -> dict:
        raise AssertionError("a config with no [[services]] makes no API call")

    port.check_services(tmp_path, "workers/account/wrangler.eu.toml", {}, no_api)
    with pytest.raises(port.ServiceBindingError, match="cannot read the Worker configs"):
        port.check_services(tmp_path, "workers/account/wrangler.us.toml", {}, no_api)


def test_a_portal_without_the_sitekey_refuses_before_any_write(tmp_path: pathlib.Path) -> None:
    """The 2026-10-28 stable incident: a keyless portal on disk (built for bench) must never be uploaded to a captcha-enforcing Worker."""
    worker = tmp_path / "workers" / "account"
    (worker / "dist" / "account" / "assets").mkdir(parents=True)
    bundle = worker / "dist" / "account" / "assets" / "index-a.js"
    bundle.write_text("const turnstileToken=undefined;", encoding="utf-8")
    refusal = port.portal_sitekey_refusal(worker, {"TURNSTILE_SITE_KEY": FIXTURE_SITEKEY})
    assert refusal is not None
    assert "carries no Turnstile sitekey" in refusal
    bundle.write_text('const k="%s";' % FIXTURE_SITEKEY, encoding="utf-8")
    assert port.portal_sitekey_refusal(worker, {"TURNSTILE_SITE_KEY": FIXTURE_SITEKEY}) is None


def test_an_unbound_or_malformed_sitekey_refuses(tmp_path: pathlib.Path) -> None:
    worker = tmp_path / "w"
    assert "not bound" in (port.portal_sitekey_refusal(worker, {}) or "")
    # Review a43d7f08.1: the build-time name alone does not bind the deploy check.
    assert "not bound" in (
        port.portal_sitekey_refusal(worker, {"VITE_TURNSTILE_SITE_KEY": FIXTURE_SITEKEY}) or ""
    )
    assert "does not look like" in (
        port.portal_sitekey_refusal(worker, {"TURNSTILE_SITE_KEY": "abc"}) or ""
    )
    assert "no built portal" in (
        port.portal_sitekey_refusal(worker, {"TURNSTILE_SITE_KEY": FIXTURE_SITEKEY}) or ""
    )


# --------------------------------------------------------------------------- The post-deploy portal smoke (2026-10-28) ---------------------------------------------------------------------------

ROUTED_TOML = 'routes = [\n  { pattern = "%s", custom_domain = true }\n]\n' % EU_HOST + FIXTURE_TOML
LOGIN_HTML = '<script type="module" src="/account/assets/index-AbC123.js"></script>'


def _fake_site(bundle: str, login_answer: str, calls: list, *, unreachable: int = 0):
    """A served portal: the login page, its index bundle and the login API. The first `unreachable` requests get no answer."""

    def fetch(method, url, _body):
        calls.append((method, url))
        if len(calls) <= unreachable:
            return pc.Reply(0, error="URLError")
        if url.endswith("/account/login"):
            return pc.Reply(200, LOGIN_HTML)
        if url.endswith("/account/assets/index-AbC123.js"):
            return pc.Reply(200, bundle)
        if url.endswith("/account/api/v1/auth/login") and method == "POST":
            return pc.Reply(400, login_answer)
        return pc.Reply(404, "")

    return fetch


ENFORCED = '{"error":"Captcha verification required"}'


def test_the_smoke_passes_a_served_portal_that_carries_the_deployed_key(
    tmp_path: pathlib.Path,
) -> None:
    config = tmp_path / "wrangler.eu.toml"
    config.write_text(ROUTED_TOML)
    calls: list = []
    fetch = _fake_site('const k="%s";' % FIXTURE_SITEKEY, ENFORCED, calls)
    assert (
        port.portal_smoke(config, {"TURNSTILE_SITE_KEY": FIXTURE_SITEKEY}, fetch, lambda _s: None)
        is None
    )
    assert ("POST", ACCOUNT_DEFAULT_ORIGIN + "/account/api/v1/auth/login") not in calls
    assert calls[0] == ("GET", ACCOUNT_DEFAULT_ORIGIN + "/account/login")


def test_the_smoke_refuses_the_2026_10_28_keyless_portal_on_an_enforcing_worker(
    tmp_path: pathlib.Path,
) -> None:
    config = tmp_path / "wrangler.eu.toml"
    config.write_text(ROUTED_TOML)
    calls: list = []
    slept: list = []
    fetch = _fake_site('const k="";', ENFORCED, calls)
    refusal = port.portal_smoke(
        config, {"TURNSTILE_SITE_KEY": FIXTURE_SITEKEY}, fetch, slept.append
    )
    assert refusal is not None
    assert "BROKEN" in refusal
    assert EU_HOST in refusal
    # The rebuild command and the rollback are both named.
    # Inside the single-quoted `sh -c` script the quotes are plain, so the inner shell binds the bare key (review 760ca2d1.1).
    assert '\'(cd private/account/web && VITE_TURNSTILE_SITE_KEY="$TURNSTILE_SITE_KEY" ' in refusal
    assert '\\"' not in refusal
    assert "deploy_account --region eu" in refusal
    assert "wrangler rollback" in refusal
    assert "wrangler.eu.toml" in refusal
    # It retried for propagation before refusing, and never printed the key.
    assert len(slept) == 5
    assert FIXTURE_SITEKEY not in refusal


def test_the_smoke_refuses_a_bundle_carrying_another_key_than_the_deployed_one(
    tmp_path: pathlib.Path,
) -> None:
    config = tmp_path / "wrangler.eu.toml"
    config.write_text(ROUTED_TOML)
    fetch = _fake_site('const k="0x4AAAAAAAsomeOtherKey99";', ENFORCED, [])
    refusal = port.portal_smoke(
        config, {"TURNSTILE_SITE_KEY": FIXTURE_SITEKEY}, fetch, lambda _s: None
    )
    assert refusal is not None
    assert "BROKEN" in refusal


def test_a_keyless_portal_on_a_worker_without_captcha_passes(tmp_path: pathlib.Path) -> None:
    config = tmp_path / "wrangler.eu.toml"
    config.write_text(ROUTED_TOML)
    fetch = _fake_site('const k="";', '{"error":"Invalid credentials"}', [])
    assert (
        port.portal_smoke(config, {"TURNSTILE_SITE_KEY": FIXTURE_SITEKEY}, fetch, lambda _s: None)
        is None
    )


def test_the_smoke_retries_through_propagation(tmp_path: pathlib.Path) -> None:
    config = tmp_path / "wrangler.eu.toml"
    config.write_text(ROUTED_TOML)
    calls: list = []
    slept: list = []
    fetch = _fake_site('const k="%s";' % FIXTURE_SITEKEY, ENFORCED, calls, unreachable=2)
    assert (
        port.portal_smoke(config, {"TURNSTILE_SITE_KEY": FIXTURE_SITEKEY}, fetch, slept.append)
        is None
    )
    assert len(slept) == 2


def test_an_unreachable_host_is_a_refusal_not_a_pass(tmp_path: pathlib.Path) -> None:
    config = tmp_path / "wrangler.eu.toml"
    config.write_text(ROUTED_TOML)
    fetch = _fake_site("", "", [], unreachable=10_000)
    refusal = port.portal_smoke(
        config, {"TURNSTILE_SITE_KEY": FIXTURE_SITEKEY}, fetch, lambda _s: None
    )
    assert refusal is not None
    assert "UNKNOWN" in refusal


def test_a_config_without_a_route_is_not_smoked(tmp_path: pathlib.Path) -> None:
    config = tmp_path / "wrangler.eu.toml"
    config.write_text(FIXTURE_TOML)

    def never(*_a):
        raise AssertionError("no route, no request")

    assert port.portal_smoke(config, {}, never, lambda _s: None) is None


def test_every_region_config_has_a_route_to_smoke() -> None:
    worker = ROOT / "workers" / "account"
    for region in ("eu", "us", "asia"):
        name = port.config_name(region)
        assert port.route_host(worker / name) == "%s.%s" % (region, PRODUCT_DOMAIN), name


def test_main_fails_a_deploy_whose_served_portal_is_broken(
    tmp_path: pathlib.Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    """In process: the smoke runs AFTER `wrangler deploy` and its refusal is exit 1."""
    root = _fixture_root(tmp_path, configs={"wrangler.eu.toml": ROUTED_TOML})
    (root / "workers" / "account" / "node_modules").mkdir()
    order: list[str] = []
    monkeypatch.setattr(port.common, "repo_root", lambda: root)
    monkeypatch.setattr(port, "portal_sitekey_refusal", lambda *_a: None)
    monkeypatch.setattr(port, "check_services", lambda *_a: None)

    def fake_run(argv):
        order.append(argv[-3] if "deploy" in argv else "migrate")
        return 0

    def fake_smoke(*_a):
        order.append("smoke")
        return "Portal smoke BROKEN"

    monkeypatch.setattr(port, "_run", fake_run)
    monkeypatch.setattr(port, "portal_smoke", fake_smoke)
    monkeypatch.setenv("CLOUDFLARE_API_TOKEN", "tok")
    monkeypatch.setenv("CLOUDFLARE_ACCOUNT_ID", "acct")
    monkeypatch.chdir(tmp_path)
    assert port.main(["--region", "eu"]) == 1
    assert order == ["migrate", "deploy", "smoke"]
    monkeypatch.setattr(port, "portal_smoke", lambda *_a: None)
    assert port.main(["--region", "eu"]) == 0


def test_the_live_run_removes_only_what_it_planted(tmp_path: pathlib.Path) -> None:
    """Review a43d7f08.2: a fixture `dist` that already holds other content keeps it after the live run plants and removes the portal assets."""
    root = _fixture_root(tmp_path)
    keep = root / "workers" / "account" / "dist" / "other.txt"
    keep.parent.mkdir(parents=True, exist_ok=True)
    keep.write_text("keep", encoding="utf-8")
    _run(PORT, tmp_path, root, ("--region", "eu"))
    assert keep.read_text(encoding="utf-8") == "keep"
    assert not (root / "workers" / "account" / "dist" / "account").exists()


# --------------------------------------------------------------------------- The stub bootstrap (port only: the twin had none) ---------------------------------------------------------------------------

STUB_TOML = 'name = "account-eu"\ncompatibility_date = "2026-01-20"\n' + FIXTURE_TOML


def _run_stub(tmp_path: pathlib.Path, root: pathlib.Path, *args: str, **extra: typing.Any):
    curl = tmp_path / "new-bin" / "curl"
    curl.parent.mkdir(parents=True, exist_ok=True)
    curl.write_text(FAKE_CURL, encoding="utf-8")
    curl.chmod(0o755)
    return _run(
        PORT, tmp_path, root, ("--region", "eu", "--stub", *args), with_wrangler=True, **extra
    )


def _has_d1_word(calls: str) -> bool:
    """True when some logged argv carries `d1` as a whole tab-separated word."""
    return any("d1" in line.split("\t") for line in calls.splitlines())


def test_the_d1_word_check_is_whole_word_only() -> None:
    """2d18108b.1: a migration argv trips it; a temp path or a longer word holding the two characters does not."""
    assert _has_d1_word("npx\t--no-install\twrangler\td1\tmigrations\tapply\n")
    assert not _has_d1_word("npx\t--config\t/tmp/tmpd1x9q2/wrangler.toml\n")
    assert not _has_d1_word("npx\tfoo\td1x\tbar\n")
    assert not _has_d1_word("")


def test_the_stub_uploads_a_routeless_worker_under_the_configs_name(tmp_path: pathlib.Path) -> None:
    root = _fixture_root(tmp_path, configs={"wrangler.eu.toml": STUB_TOML})
    new, calls = _run_stub(tmp_path, root, FAKE_CF_WORKERS="proxy-eu")
    assert new.returncode == 0, new.stderr
    npx = [line for line in calls.splitlines() if line.startswith("npx\t")]
    assert len(npx) == 1, calls
    argv = npx[0].split("\t")
    assert argv[1:5] == ["--no-install", "wrangler", "deploy", "--config"], argv
    assert argv[5].endswith("/wrangler.toml")
    assert "wrangler.eu.toml" not in argv[5]
    # `d1` as a WHOLE argv word, never a substring: the log carries random temp paths and URLs, and a name like /tmp/tmpd1x9q2/wrangler.toml holds the two characters without any migration.
    assert not _has_d1_word(calls), "a stub runs no migration"
    assert "Account stub deployed: account-eu" in new.stderr


def test_the_stub_refuses_to_replace_a_live_worker(tmp_path: pathlib.Path) -> None:
    root = _fixture_root(tmp_path, configs={"wrangler.eu.toml": STUB_TOML})
    new, calls = _run_stub(tmp_path, root, FAKE_CF_WORKERS="account-eu,proxy-eu")
    assert new.returncode == 1
    assert "Worker account-eu already exists on the account" in new.stderr
    assert "npx" not in calls, "the stub must not reach wrangler over a live Worker"


def test_the_stub_refuses_when_the_account_cannot_be_read(tmp_path: pathlib.Path) -> None:
    root = _fixture_root(tmp_path, configs={"wrangler.eu.toml": STUB_TOML})
    new, calls = _run_stub(tmp_path, root, FAKE_CF_FAIL="1")
    assert new.returncode == 1
    assert "cannot list the account's Workers" in new.stderr
    assert "npx" not in calls


def test_the_stub_names_a_missing_wrangler_before_any_call(tmp_path: pathlib.Path) -> None:
    """`--stub` skips `npm install`, so with no local or PATH wrangler it refuses by name, before credentials, the account listing or npx."""
    root = _fixture_root(tmp_path, configs={"wrangler.eu.toml": STUB_TOML})
    new, calls = _run(PORT, tmp_path, root, ("--region", "eu", "--stub"), with_wrangler=False)
    assert new.returncode == 1
    assert "wrangler is not installed for" in new.stderr
    assert calls == ""


def test_the_stub_dry_run_prints_the_command_and_reaches_nothing(tmp_path: pathlib.Path) -> None:
    root = _fixture_root(tmp_path, configs={"wrangler.eu.toml": STUB_TOML})
    new, calls = _run(PORT, tmp_path, root, ("--region", "eu", "--stub", "--dry-run"))
    assert new.returncode == 0, new.stderr
    assert calls == ""
    assert "would run: npx --no-install wrangler deploy --config " in new.stdout
    assert "DRY RUN: stub account-eu (wrangler.eu.toml)" in new.stderr


def test_the_stub_config_carries_only_name_main_and_date() -> None:
    text = port.stub_config_text("account-eu", "2026-01-20")
    assert text == 'name = "account-eu"\nmain = "index.js"\ncompatibility_date = "2026-01-20"\n'
    for forbidden in ("routes", "services", "d1_databases", "triggers", "migrations", "vars"):
        assert forbidden not in text


def test_the_stub_source_exports_both_entrypoints_and_answers_503() -> None:
    assert "export class CloudflareInternal extends WorkerEntrypoint" in port.STUB_SOURCE
    assert "export class ExecutorIssuer extends WorkerEntrypoint" in port.STUB_SOURCE
    assert "status: 503" in port.STUB_SOURCE


def test_the_stub_needs_a_name_and_a_compatibility_date(tmp_path: pathlib.Path) -> None:
    config = tmp_path / "c.toml"
    config.write_text('name = "x"\n', encoding="utf-8")
    with pytest.raises(port.StubError, match="no name or compatibility_date"):
        port.read_worker_identity(config)
    config.write_text("not = = toml\n", encoding="utf-8")
    with pytest.raises(port.StubError, match="cannot read"):
        port.read_worker_identity(config)
