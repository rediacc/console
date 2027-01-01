"""A scratch world for driving the retired `scripts/ops/*.sh` twins' frozen answers and their Python ports against FAKE binaries.

The scratch PATH is REPLACED, never prepended: it holds the fakes plus symlinks to the few real tools the scripts need, so no real `curl`, `npx` or `wrangler` is reachable. Every fake appends one JSON line to `$FAKE_LOG` (argv, cwd and, for `npx`, which Cloudflare variables were set, never their values) and answers from `$FAKE_ROUTES`.

The bash twins are retired (PLAN-retire-bash-oracles B3): `World.twin_run` answers from `goldens/twins/scripts.ops.<name>.jsonl`, the exit code, both streams, the fake-binary call log the twin appended and the files it wrote under the scratch root. Only a re-freeze (`REDIACC_CI_REGOLDEN=bash`, while the `.sh` still exists) runs bash, from a COPY in the scratch root so `ROOT_DIR` resolves there. The Python port runs from the real package with `REDIACC_CI_ROOT` pointing at the scratch root.
"""

from __future__ import annotations

import json
import os
import pathlib
import re
import shutil
import subprocess
import sys

from rediacc_ci import paths
from rediacc_ci.tests import differential as diff

ROOT = paths.repo_root()
BASH = shutil.which("bash") or "/bin/bash"
# The one fake R2 S3 endpoint the backup tests hand to code that only parses it.
R2_ENDPOINT = "https://acct.r2.cloudflarestorage.com"

REAL_TOOLS = (
    "jq",
    "dirname",
    "basename",
    "mkdir",
    "cat",
    "grep",
    "sed",
    "date",
    "wc",
    "cut",
    "tr",
    "du",
    "awk",
    "head",
    "uname",
    "env",
)

FAKE_CURL = """#!{py}
import json, os, sys
argv = sys.argv[1:]
method = "GET"
if "-X" in argv:
    method = argv[argv.index("-X") + 1]
url = next((a for a in argv if a.startswith("http")), "")
body = argv[argv.index("-d") + 1] if "-d" in argv else None
stdin_has_user = None
stdin_headers = []
if "-K" in argv:
    config = sys.stdin.read()
    # None, not False, for a config with no `user` line: a header-only config is not a credential pair, and the bash never sent one.
    stdin_has_user = config.startswith('user = "') or None
    # A `header = "..."` line is a header curl sends (rediacc_ci.core.curl_stdin): recorded with the argv ones, so the request reads as the twin's.
    import ast
    stdin_headers = [ast.literal_eval(line.split("=", 1)[1].strip()) for line in config.splitlines()
                     if line.split("=", 1)[0].strip() == "header"]
with open(os.environ["FAKE_LOG"], "a") as fh:
    fh.write(json.dumps({{"tool": "curl", "method": method, "url": url, "body": body,
                          "headers": sorted([*(argv[i + 1] for i, a in enumerate(argv) if a == "-H"), *stdin_headers]),
                          "sigv4": "--aws-sigv4" in argv, "creds_on_stdin": stdin_has_user,
                          "creds_on_argv": any(a in ("-u", "--user") for a in argv)}}) + "\\n")
if argv[:2] == ["--help", "all"]:
    # A help text far longer than the pipe buffer, with the flag near the top: `grep -q` stops reading at once.
    sys.stdout.write("     --aws-sigv4 <provider1[:provider2:region:service]>\\n" + "     --other-option text\\n" * int(os.environ.get("FAKE_HELP_LINES", "5")))
    sys.exit(0)
routes = json.load(open(os.environ["FAKE_ROUTES"]))
# `body_has` narrows a route to requests whose `-d` body carries that text: every D1 query goes to one URL, so a port's extra SELECT needs its own answer.
for route in routes:
    if route["method"] == method and route["match"] in url and route.get("body_has", "") in (body or ""):
        if route.get("rc"):
            sys.exit(route["rc"])
        sys.stdout.write(route["raw"] if "raw" in route else json.dumps(route["body"]))
        if "-w" in argv and route.get("bare"):
            sys.stdout.write("%d" % route.get("status", 200))
        elif "-w" in argv:
            sys.stdout.write("\\n%d" % route.get("status", 200))
        sys.exit(0)
sys.stdout.write(json.dumps({{"success": False, "errors": [{{"message": "no fake route"}}]}}))
"""

FAKE_NPX = """#!{py}
import json, os, sys
argv = sys.argv[1:]
raw = argv
assert raw[:1] == ["--no-install"], raw
argv = raw[1:]
stdin = None
if argv[:3] == ["wrangler", "secret", "bulk"]:
    stdin = sys.stdin.read()
with open(os.environ["FAKE_LOG"], "a") as fh:
    fh.write(json.dumps({{"tool": "npx", "argv": raw, "cwd": os.path.relpath(os.getcwd(), os.environ["FAKE_ROOT"]),
                          "stdin": json.loads(stdin) if stdin else None,
                          "cf_env": sorted(k for k in os.environ if k.startswith(("CLOUDFLARE_", "CF_")) and k != "CF_BREAK_GLASS")}}) + "\\n")
# deploy_bench runs the rotation check directly through tsx, where the bash called `./run.sh rotation check`; it answers from the same FAKE_ROTATION_* variables.
if argv[:3] == ["tsx", "scripts/rotation/index.ts", "check"]:
    sys.stderr.write(os.environ.get("FAKE_ROTATION_STDERR", ""))
    sys.exit(int(os.environ.get("FAKE_ROTATION_RC", "0")))
if argv[:3] == ["wrangler", "d1", "export"] and "--remote" in argv:
    out = next(a for a in argv if a.startswith("--output="))[len("--output="):]
    if os.environ.get("FAKE_EXPORT_WRITES", "1") == "1":
        open(out, "w").write("CREATE TABLE a;\\nINSERT INTO a;\\n")
    print("Exporting database " + argv[3])
    print("Upload to https://x.r2.cloudflarestorage.com/abc?sig=SECRET")
    print("The link is valid for one hour")
    print("Done")
# deploy_bench records the version wrangler printed and the 100% version it lists after the secrets push (deploy_record.worker_version, b8601cfde); a fake that printed neither failed every full deploy with RecordError.
if argv[:2] == ["wrangler", "deploy"]:
    print("Current Version ID: 0b1f2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d")
if argv[:3] == ["wrangler", "deployments", "list"]:
    print(json.dumps([{{"created_on": "2026-10-28T00:00:00Z", "versions": [{{"version_id": "bb3e1ba3-0000-4000-8000-000000000000", "percentage": 100}}]}}]))
# deploy_bench lists the Worker's secret names to delete the retired private key (finding 87f7acb9); an empty list is the clean Worker.
if argv[:3] == ["wrangler", "secret", "list"]:
    print("[]")
if argv[:4] == ["wrangler", "r2", "bucket", "list"]:
    print("name:           configs-bench")
    print("name:           backups-bench")
fail = os.environ.get("FAKE_NPX_FAIL")
if fail and " ".join(argv).startswith(fail):
    sys.exit(int(os.environ.get("FAKE_NPX_RC", "1")))
sys.exit(0)
"""

FAKE_PLAIN = """#!{py}
import json, os, sys
with open(os.environ["FAKE_LOG"], "a") as fh:
    fh.write(json.dumps({{"tool": "{name}", "argv": sys.argv[1:], "cwd": os.path.relpath(os.getcwd(), os.environ["FAKE_ROOT"])}}) + "\\n")
sys.exit(0)
"""

FAKE_RUN_SH = """#!{py}
import json, os, sys
with open(os.environ["FAKE_LOG"], "a") as fh:
    fh.write(json.dumps({{"tool": "run.sh", "argv": sys.argv[1:]}}) + "\\n")
sys.stderr.write(os.environ.get("FAKE_ROTATION_STDERR", ""))
sys.exit(int(os.environ.get("FAKE_ROTATION_RC", "0")))
"""

TOKEN_ROUTES = [
    {
        "method": "GET",
        "match": "/user/tokens/verify",
        "body": {"result": {"id": "TID"}, "success": True},
    },
    {"method": "DELETE", "match": "/user/tokens/TID", "body": {"success": True}},
    {"method": "GET", "match": "/user", "body": {"result": {"id": "USER1"}}},
    {"method": "GET", "match": "/zones", "body": {"result": [{"id": "ZONE1"}, {"id": "ZONE2"}]}},
    {"method": "POST", "match": "/user/tokens", "body": {"result": {"value": "MINTED"}}},
]

# The permission-group listing a scoped mint (`cf_auth.resolve_scoped`) reads. Like PROBE_ROUTES it is NOT in TOKEN_ROUTES: a twin golden's key holds the route table, so a test adds it AFTER its `twin_run`.
PERMISSION_GROUP_ROUTES = [
    {
        "method": "GET",
        "match": "/user/tokens/permission_groups",
        "body": {
            "success": True,
            "result": [
                {"id": "D1ID", "name": "D1 Write", "scopes": ["com.cloudflare.api.account"]},
            ],
        },
    }
]

# The read-only GETs `cf_auth.await_propagation` sends for a minted token (verify is answered by TOKEN_ROUTES). NOT in TOKEN_ROUTES: the route table is part of a twin golden's key, so a test adds these with `World.add_routes` AFTER its `twin_run`, or in a port-only test.
PROBE_ROUTES = [
    {"method": "GET", "match": "/d1/database?per_page=1", "body": {"success": True, "result": []}},
    {"method": "GET", "match": "/workers/scripts", "body": {"success": True, "result": []}},
]
PROBE_MATCHES = ("/user/tokens/verify", "/d1/database?per_page=1", "/workers/scripts")


def split_probe_block(calls: list[dict]) -> tuple[list[dict], list[dict]]:
    """(calls without the readiness probes, the probes): the contiguous run of probe GETs right after the token-mint POST."""
    rest: list[dict] = []
    block: list[dict] = []
    after_mint = False
    for call in calls:
        is_probe = (
            call.get("tool") == "curl"
            and call.get("method") == "GET"
            and any(m in call.get("url", "") for m in PROBE_MATCHES)
        )
        if after_mint and is_probe:
            block.append(call)
            continue
        after_mint = (
            call.get("tool") == "curl"
            and call.get("method") == "POST"
            and call.get("url", "").endswith("/user/tokens")
        )
        rest.append(call)
    return rest, block


ANSI = re.compile(r"\x1b\[[0-9;]*m")


class World:
    """One scratch tree, one fake PATH, one call log."""

    def __init__(self, tmp: pathlib.Path, bws_profiles: str = "deploy-bench"):
        # The profile the twins' environment names. It is part of every golden case key, so a twin recorded with `deploy-bench` keeps its key, and only the deploy-bench family asks for the region's own profile.
        self.bws_profiles = bws_profiles
        self.root = tmp / "root"
        self.bin = tmp / "bin"
        self.log = tmp / "calls.jsonl"
        self.routes = tmp / "routes.json"
        self.root.mkdir()
        self.bin.mkdir()
        self.log.write_text("")
        self.set_routes(TOKEN_ROUTES)
        py = sys.executable
        for name, text in (
            ("curl", FAKE_CURL.format(py=py)),
            ("npx", FAKE_NPX.format(py=py)),
            ("npm", FAKE_PLAIN.format(py=py, name="npm")),
            ("sleep", FAKE_PLAIN.format(py=py, name="sleep")),
        ):
            self._write_exec(self.bin / name, text)
        for tool in REAL_TOOLS:
            real = shutil.which(tool)
            if real:
                (self.bin / tool).symlink_to(real)
        (self.bin / "python3").symlink_to(py)
        (self.bin / "bash").symlink_to(BASH)
        for rel in (
            "scripts/ops/deploy-bench.sh",
            "scripts/ops/lib/cf-auth.sh",
            ".ci/config/well-known.env",
            ".ci/config/well-known.generated.sh",
            "regions.json",  # backup_d1 names the shared databases from it
        ):
            if not (ROOT / rel).is_file():  # a retired twin: only a re-freeze from bash needs it
                continue
            dest = self.root / rel
            dest.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(ROOT / rel, dest)
        # reset_bench fails closed on a missing or EMPTY declaration, so the world arms it with an entry for a region no test wipes (asia); the eu wipes the twins replay are then admitted.
        (self.root / ".ci/config").mkdir(parents=True, exist_ok=True)
        (self.root / ".ci/config/bench-production.json").write_text(
            json.dumps(
                {
                    "protected": [
                        {
                            "subscription_id": "00000000-0000-4000-8000-000000000000",
                            "region": "asia",
                            "machine": "fixture",
                            "reason": "arms the reset guard in the test world",
                        }
                    ]
                }
            )
        )
        (self.root / "workers/account/node_modules").mkdir(parents=True)
        (self.root / "workers/account/wrangler.bench-eu.toml").write_text(
            # The [assets] line deploy_bench.bench_assets_refusal requires: the keyless bench portal builds outside ./dist.
            '[assets]\ndirectory = "./bench/dist"\n\n'
            '[[d1_databases]]\nbinding = "DB"\ndatabase_name = "account-bench"\n'
            'database_id = "ac45c2de-053b-404c-bc47-9ad9cbd2bb15"\n\n'
            '[[r2_buckets]]\nbinding = "CONFIG_BUCKET"\nbucket_name = "configs-bench"\n'
        )
        (self.root / "private/account/web/node_modules").mkdir(parents=True)
        (self.root / "private/account").mkdir(parents=True, exist_ok=True)
        (self.root / ".ci").mkdir(exist_ok=True)
        (self.root / ".ci/rediacc_ci").symlink_to(ROOT / ".ci/rediacc_ci")
        self._write_exec(self.root / "run.sh", FAKE_RUN_SH.format(py=py))

    @staticmethod
    def _write_exec(path: pathlib.Path, text: str) -> None:
        path.write_text(text)
        path.chmod(0o755)

    def set_routes(self, routes: list[dict]) -> None:
        self.routes.write_text(json.dumps(routes))

    def add_routes(self, *routes: dict) -> None:
        """Put `routes` ahead of the current table (first match wins)."""
        self.set_routes([*routes, *json.loads(self.routes.read_text())])

    def env(self, **extra: str) -> dict[str, str]:
        env = {
            "PATH": str(self.bin),
            "HOME": str(self.root),
            "LC_ALL": "C",
            "FAKE_LOG": str(self.log),
            "FAKE_ROUTES": str(self.routes),
            "FAKE_ROOT": str(self.root),
            "REDIACC_CI_ROOT": str(self.root),
            "PYTHONPATH": str(ROOT / ".ci"),
            "REDIACC_BWS_PROFILES": self.bws_profiles,
        }
        env.update(extra)
        return env

    def calls(self) -> list[dict]:
        return [json.loads(line) for line in self.log.read_text().splitlines() if line]

    def reset_log(self) -> None:
        self.log.write_text("")

    def snapshot(self) -> dict[str, tuple[int, str]]:
        """Every regular file under the scratch root as `{relative path: (mode, text)}`; symlinks are not followed."""
        seen: dict[str, tuple[int, str]] = {}
        for here, dirs, names in os.walk(self.root):
            dirs[:] = [d for d in dirs if not (pathlib.Path(here, d)).is_symlink()]
            for name in names:
                path = pathlib.Path(here, name)
                if path.is_symlink():
                    continue
                rel = os.path.relpath(path, self.root)
                seen[rel] = (
                    path.stat().st_mode & 0o7777,
                    path.read_text(encoding="utf-8", errors="replace"),
                )
        return seen

    def twin_run(
        self, script: str, args: list[str], env: dict[str, str], stdin: str = ""
    ) -> tuple[int, str, str]:
        """What the retired bash twin `script` answered, from its frozen golden.

        Besides `(rc, stdout, stderr)` the golden holds what the twin left behind: the lines it appended to the fake-binary call log and the files it created or changed under the scratch root. Both are replayed here, so a test reads `world.calls()` and the tree exactly as it did when bash ran live. The key is the argv, the environment, stdin and the route table; the scratch parent folds to a token.
        """
        log_before: list[str] = []
        files_before: list[dict[str, tuple[int, str]]] = []

        def go() -> tuple[int, str, str]:
            log_before.append(self.log.read_text())
            files_before.append(self.snapshot())
            proc = subprocess.run(
                [BASH, str(self.root / script), *args],
                capture_output=True,
                text=True,
                env=env,
                input=stdin,
                cwd=str(self.root),
                check=False,
                timeout=60,
            )
            return proc.returncode, proc.stdout, proc.stderr

        def written() -> str:
            after = self.snapshot()
            old = files_before[0]
            delta = {k: list(v) for k, v in after.items() if old.get(k) != v}
            return json.dumps(delta, sort_keys=True)

        rc, out, err, got = diff.twin_run(
            script,
            [
                "args=%r" % (args,),
                "env=%r" % (sorted(env.items()),),
                "stdin=%r" % (stdin,),
                "routes=%s" % self.routes.read_text(),
            ],
            go,
            extras={
                "log": lambda: self.log.read_text()[len(log_before[0]) :],
                "files": written,
            },
            work=(str(self.root.parent),),
        )
        # A port re-record answered from a replay too, so the log and files are written back.
        if diff.regolden_mode(script) != "bash":
            with self.log.open("a") as fh:
                fh.write(got["log"])
            for rel, (mode, text) in json.loads(got["files"]).items():
                target = self.root / rel
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text(text, encoding="utf-8")
                target.chmod(mode)
        return rc, out, err

    def port(
        self, module: str, args: list[str], env: dict[str, str], stdin: str = ""
    ) -> tuple[int, str, str]:
        proc = subprocess.run(
            [sys.executable, "-m", module, *args],
            capture_output=True,
            text=True,
            # A port takes the bench lock; the per-test lock directory (conftest `_isolated_lock_dir`) keeps it off the operator's real one. Set here, not in `env()`, because the golden keys hash the twin's env.
            # CF_BREAK_GLASS is set for the same reason: the Global API Key mint is break-glass only (PLAN-cf-token-hardening B6), and the twin never had the gate.
            env={
                "XDG_RUNTIME_DIR": os.environ.get("XDG_RUNTIME_DIR", ""),
                "CF_BREAK_GLASS": "1",
                **env,
            },
            input=stdin,
            cwd=str(self.root),
            check=False,
            timeout=60,
        )
        return proc.returncode, proc.stdout, proc.stderr


def normalise_calls(calls: list[dict], mask_token_policies: bool = True) -> list[dict]:
    """The comparable form of a call log: curl bodies parsed so key spacing is not a difference.

    The token-mint POST's policy list is masked by default: the port adds one permission group on purpose (Workers R2 Storage Write), and the mint tests that look at it pass `mask_token_policies=False`.
    """
    out = []
    for raw in calls:
        call = dict(raw)
        if call.get("body"):
            call["body"] = json.loads(call["body"])
            if (
                mask_token_policies
                and call["url"].endswith("/user/tokens")
                and call["method"] == "POST"
            ):
                call["body"] = {"name": call["body"]["name"], "policies": "<masked>"}
        out.append(call)
    return out


def strip(text: str) -> str:
    return ANSI.sub("", text)


def mask_stamp(text: str) -> str:
    return re.sub(r"\d{4}-\d\d-\d\dT\d\d-\d\d-\d\d", "<STAMP>", text)


def mask_root(text: str, world: World) -> str:
    return text.replace(str(world.root), "<ROOT>")
