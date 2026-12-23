"""Port of `scripts/ops/linode-cluster-validation.sh` (248 lines): Linode cross-DC cluster validation for the Ceph+Kubernetes campaign.

    PYTHONPATH=.ci python3 -m rediacc_ci.ops.linode_cluster_validation [phase...] [--yes]

Validates the Linode VLAN cluster path against REAL Linode infrastructure and proves a clean provision -> teardown lifecycle with zero surviving billable resources. Nothing billable runs without `--yes`.

Phases (default `preflight plan`):
  preflight    inspect orphaned tofu state and query the live Linode API; exit 2 when live billable instances or volumes match a campaign prefix (never auto-destroys)
  plan         generate the cluster `main.tf.json` with the real CLI generator and run `tofu plan` (creates nothing)
  provision    [--yes] `rdc cluster create --declare-only` + `rdc cluster create`. BILLABLE
  verify       assert zero survivors in `tofu state list` and in the Linode API; exit 4 on any
  canary       [--yes] prove `rdc repo canary` splits real traffic on the cluster (PLAN-canary-on-clusters D5): a cluster data datastore and repo on the control node, a stable fixture brought up with `rdc repo up`, `rdc repo canary create --weight 30`, 200 Host-header requests against the control node's public IP (canary share within 30 plus or minus 10 percent), `rdc repo canary weight --weight 100` (200 of 200 on the canary), then `rdc repo canary remove`; exit 5 when a split misses its window. BILLABLE (runs on provisioned instances)
  destroy      [--yes] `rdc cluster destroy --force`, verify, remove the workdir
  crossdc      [--yes] migrate the lab cluster `CROSSDC_SOURCE` to this Linode cluster and back (PLAN-cluster-live-proofs D2): `rdc cluster migrate <source> --to <linode control node>`, the marker row read back through `rdc repo exec`, `rdc cluster migrate <source> --to <lab control node>`, the marker row read again, and both `Cutover downtime` lines printed; exit 7 when a marker read or a downtime line is missing. BILLABLE (runs on provisioned instances)
  idempotency  [--yes] provision -> canary -> destroy -> verify

`preflight` also prints a cost estimate and refuses before anything is provisioned (PLAN-cluster-live-proofs D3): the pools' instance types are priced from `GET /linode/types/<type>` (`price.hourly`), block-storage volumes at $0.10 per GB-month, over `CROSSDC_HOURS` hours (default 3); an estimate above `COST_CAP_USD` (default 1.00) exits 3, and a provider region whose `GET /regions/<id>` capabilities lack `Vlans` exits 6.

The crossdc phase reads `CROSSDC_SOURCE` (the lab cluster), `CROSSDC_MARKER_REPO` (the Postgres fixture repo), `CROSSDC_MARKER_VALUE` (the marker the row must hold), `CROSSDC_MARKER_CONTAINER` (default `postgres`) and `CROSSDC_MARKER_SQL` (default `SELECT value FROM marker ORDER BY id DESC LIMIT 1`).

Config (environment): `CLUSTER_NAME` (default `lval`), `CLUSTER_POOLS` (default `k8s:k8s-server:2:g6-nanode-1`), `PROVIDER` (default `my-linode`), `NETWORK_CIDR` (default `10.0.0.0/24`). The canary phase reads `CANARY_REPO` (default `<cluster>-canaryapp`), `CANARY_DATASTORE` (default `<cluster>-canaryds`), `CANARY_DATASTORE_SIZE` (default `2G`), `CANARY_SERVICE` (default `web`, the stable fixture's Service), `CANARY_IMAGE` (default `traefik/whoami:v1.10`), `CANARY_PORT` (default `80`), `CANARY_MARKER` (default `<repo>-canary` with each `:` in the repo name replaced by `-`, the canary set name, which the whoami body carries in its Hostname line), `CANARY_REQUESTS` (default `200`), `CANARY_POLL_SECONDS` (default `3`) and `CANARY_POLL_ATTEMPTS` (default `60`). The control node is the cluster's `controlNode`, else `<cluster>-<first k8s-server pool>-1`, and its public IP is that machine's `ip` in the config. The Linode API token is the `apiToken` of the PROVIDER entry in `~/.config/rediacc/rediacc.json`. `rdc` is `./rdc.sh`.

RULE T: WHERE THIS DELIBERATELY DIFFERS FROM THE BASH (each pinned by a test in `tests/test_ops_linode_cluster_validation.py` that fails on the bash behaviour).

  1. NOTHING IS INTERPOLATED INTO SOURCE CODE. `$CONFIG_JSON`, `$PROVIDER`, `$CLUSTER_NAME`, `$CLUSTER_POOLS`, `$NETWORK_CIDR` and the label prefix were spliced into `python3 -c "..."` and into a generated `.mts` file, so a provider name or pool spec containing a quote ran as code (and a `'` in any of them broke the script). The values reach the harness as JSON.
  2. THE LISTING IS NOT TRUNCATED. `GET /linode/instances` returns one page of at most 100 entries, so a zero-survivor verdict on a busy account read only the first page. Further pages are fetched when the response reports `pages > 1`; the first request is byte-identical to the bash.
  3. A FAILED LISTING IS A NAMED FAILURE. `curl -fsS` inside `$(...)` ended the script with curl's own status (22) and no sentence saying which scan failed, and for `verify` that is a zero-survivor check that never ran.
  4. `config cluster add` IS ALLOWED TO FAIL ONLY WHEN THE CLUSTER ALREADY EXISTS. `|| true` also swallowed a wrong provider name or a missing token, after which `cluster create` failed with a message about a cluster that was never defined. A non-zero `add` is tolerated when its output says the cluster exists, and fails the phase otherwise.
  5. `--help` PRINTS THIS MODULE'S USAGE, not `sed -n '2,40p'` of the script.
"""

from __future__ import annotations

import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile
import time

from rediacc_ci import paths
from rediacc_ci.core import curl_stdin

PHASES = (
    "preflight",
    "plan",
    "provision",
    "canary",
    "crossdc",
    "verify",
    "destroy",
    "idempotency",
)
API = "https://api.linode.com/v4"
CAMPAIGN_PREFIXES = ("rediacc", "linode", "lval")
HOURS_PER_MONTH = 730
VOLUME_USD_PER_GB_MONTH = 0.10
VLAN_CAPABILITY = "Vlans"
DOWNTIME_PATTERN = re.compile(r"Cutover downtime: ([0-9.]+)s")
HELP = __doc__ or ""


def log(message: str) -> None:
    print("\033[1;36m[linode-val]\033[0m %s" % message)


def warn(message: str) -> None:
    print("\033[1;33m[linode-val WARN]\033[0m %s" % message, file=sys.stderr)


def err(message: str) -> None:
    print("\033[1;31m[linode-val ERROR]\033[0m %s" % message, file=sys.stderr)


class PhaseError(Exception):
    """A phase failed with a specific exit status."""

    def __init__(self, status: int, message: str | None = None) -> None:
        super().__init__(message or "")
        self.status = status
        self.message = message


def _tofu_binary(home: pathlib.Path) -> str:
    """The OpenTofu binary the repo pins, resolved the way `scripts/gates/check-tofu-schema.ts` does.

    `REDIACC_TOFU` wins, then the rdc-managed pinned install under the XDG state dir (`rdc tools install tofu`), then `tofu` on PATH. The repo pins OpenTofu, so `terraform` is never invoked.
    """
    override = os.environ.get("REDIACC_TOFU")
    if override:
        return override
    pin_file = paths.repo_root() / "packages/cli/src/services/tools/opentofu-pin.generated.ts"
    try:
        found = re.search(r"version:\s*'([^']+)'", pin_file.read_text(encoding="utf-8"))
    except OSError:
        found = None
    if found:
        state = os.environ.get("XDG_STATE_HOME") or str(home / ".local" / "state")
        pinned = pathlib.Path(state) / "rediacc" / "tools" / "opentofu" / found.group(1) / "tofu"
        if pinned.is_file():
            return str(pinned)
    return "tofu"


class Validation:
    def __init__(self, yes: bool) -> None:
        self.yes = yes
        self.cluster = os.environ.get("CLUSTER_NAME") or "lval"
        self.provider = os.environ.get("PROVIDER") or "my-linode"
        self.cidr = os.environ.get("NETWORK_CIDR") or "10.0.0.0/24"
        self.pools = os.environ.get("CLUSTER_POOLS") or "k8s:k8s-server:2:g6-nanode-1"
        self.root = paths.repo_root()
        self.rdc = str(self.root / "rdc.sh")
        home = pathlib.Path(os.environ.get("HOME") or str(pathlib.Path.home()))
        self.config_json = home / ".config" / "rediacc" / "rediacc.json"
        self.tofu_dir = home / ".config" / "rediacc" / "tofu" / "clusters" / self.cluster
        self.home = home
        self.tofu = _tofu_binary(home)
        self.token = ""
        self.canary_repo = os.environ.get("CANARY_REPO") or "%s-canaryapp" % self.cluster
        self.canary_datastore = os.environ.get("CANARY_DATASTORE") or "%s-canaryds" % self.cluster
        self.canary_datastore_size = os.environ.get("CANARY_DATASTORE_SIZE") or "2G"
        self.canary_service = os.environ.get("CANARY_SERVICE") or "web"
        self.canary_image = os.environ.get("CANARY_IMAGE") or "traefik/whoami:v1.10"
        self.canary_port = os.environ.get("CANARY_PORT") or "80"
        default_marker = "%s-canary" % self.canary_repo.replace(":", "-")
        self.canary_marker = os.environ.get("CANARY_MARKER") or default_marker
        self.canary_requests = int(os.environ.get("CANARY_REQUESTS") or "200")
        self.canary_poll_seconds = float(os.environ.get("CANARY_POLL_SECONDS") or "3")
        self.canary_poll_attempts = int(os.environ.get("CANARY_POLL_ATTEMPTS") or "60")
        self.cost_hours = float(os.environ.get("CROSSDC_HOURS") or "3")
        self.cost_cap = float(os.environ.get("COST_CAP_USD") or "1.00")
        self.crossdc_source = os.environ.get("CROSSDC_SOURCE") or ""
        self.marker_repo = os.environ.get("CROSSDC_MARKER_REPO") or ""
        self.marker_value = os.environ.get("CROSSDC_MARKER_VALUE") or ""
        self.marker_container = os.environ.get("CROSSDC_MARKER_CONTAINER") or "postgres"
        self.marker_sql = (
            os.environ.get("CROSSDC_MARKER_SQL")
            or "SELECT value FROM marker ORDER BY id DESC LIMIT 1"
        )

    # ------------------------------------------------------------------ Linode API

    def require_token(self) -> None:
        try:
            cfg = json.loads(self.config_json.read_text(encoding="utf-8"))
            token = cfg["resources"]["cloudProviders"][self.provider]["apiToken"]
        except (OSError, ValueError, KeyError, TypeError):
            token = ""
        if not token:
            raise PhaseError(
                1, "No apiToken for provider '%s' in %s" % (self.provider, self.config_json)
            )
        self.token = str(token)

    def _api_page(self, path: str) -> dict:
        # The token goes on curl's stdin (`curl_stdin`), never on its argv.
        argv, config = curl_stdin.stdin_headers(
            ["curl", "-fsS", "-H", "Authorization: Bearer %s" % self.token, "%s%s" % (API, path)]
        )
        proc = subprocess.run(
            argv,
            input=config,
            capture_output=True,
            text=True,
            check=False,
        )
        if proc.returncode != 0:
            raise PhaseError(
                1,
                "the Linode API listing %s failed (curl exit %d): %s"
                % (path, proc.returncode, proc.stderr.strip()[:200]),
            )
        try:
            body = json.loads(proc.stdout)
        except ValueError:
            raise PhaseError(1, "the Linode API listing %s did not return JSON" % path) from None
        if not isinstance(body, dict):
            raise PhaseError(1, "the Linode API listing %s returned a non-object body" % path)
        return body

    def api_list(self, path: str) -> list[dict]:
        items: list[dict] = []
        body = self._api_page(path)
        pages = body.get("pages", 1)
        items += [d for d in body.get("data", []) if isinstance(d, dict)]
        page = 2
        while isinstance(pages, int) and page <= pages:
            more = self._api_page("%s?page=%d" % (path, page))
            items += [d for d in more.get("data", []) if isinstance(d, dict)]
            page += 1
        return items

    def scan_live(self, prefix: str) -> tuple[int, int, int]:
        """Counts of instances, volumes and VLANs whose label starts with `prefix`; the matches are listed on stderr."""
        self.require_token()
        instances = [
            i
            for i in self.api_list("/linode/instances")
            if str(i.get("label", "")).startswith(prefix)
        ]
        for i in instances:
            print(
                "  INSTANCE",
                i["id"],
                i["label"],
                i["status"],
                i["region"],
                i["type"],
                file=sys.stderr,
            )
        volumes = [
            v for v in self.api_list("/volumes") if str(v.get("label", "")).startswith(prefix)
        ]
        for v in volumes:
            print("  VOLUME", v["id"], v["label"], v["status"], file=sys.stderr)
        vlans = [
            v
            for v in self.api_list("/networking/vlans")
            if str(v.get("label", "")).startswith(prefix)
        ]
        for v in vlans:
            print("  VLAN", v["label"], v["region"], v.get("linodes"), file=sys.stderr)
        return len(instances), len(volumes), len(vlans)

    # ------------------------------------------------------------------ phases

    def phase_preflight(self) -> None:
        log("Orphan preflight: inspecting tofu state + live Linode API")
        self.require_token()
        for d in (
            self.home / ".config/rediacc/tofu/linode-1",
            self.home / ".config/rediacc/tofu/linodeX",
            self.tofu_dir,
        ):
            state = d / "terraform.tfstate"
            if not state.is_file():
                continue
            log("tofu state in %s:" % d)
            for resource in json.loads(state.read_text(encoding="utf-8")).get("resources", []):
                for inst in resource.get("instances", []):
                    a = inst.get("attributes", {})
                    print(
                        "  ",
                        resource.get("type"),
                        a.get("label"),
                        "id",
                        a.get("id"),
                        a.get("status"),
                        a.get("region"),
                    )
        total = 0
        for prefix in (self.cluster, *CAMPAIGN_PREFIXES):
            instances, volumes, _ = self.scan_live(prefix)
            total += instances + volumes
        if total > 0:
            err(
                "LIVE billable resources exist on Linode (see stderr list above). Surface to operator; NOT auto-destroying."
            )
            raise PhaseError(2)
        log("Preflight CLEAN: no live billable instances/volumes matching campaign prefixes.")
        self.check_region()
        self.check_cost()

    # ------------------------------------------------------------------ cost and region (D3)

    def provider_entry(self) -> dict:
        try:
            cfg = json.loads(self.config_json.read_text(encoding="utf-8"))
            entry = cfg["resources"]["cloudProviders"][self.provider]
        except (OSError, ValueError, KeyError, TypeError):
            return {}
        return entry if isinstance(entry, dict) else {}

    def check_region(self) -> None:
        """Refuse a provider region whose capabilities lack `Vlans`: the cluster's private network is a VLAN."""
        region = str(self.provider_entry().get("region") or "")
        if not region:
            warn(
                "provider '%s' names no region; the Vlans capability was not checked"
                % self.provider
            )
            return
        capabilities = self._api_page("/regions/%s" % region).get("capabilities") or []
        if VLAN_CAPABILITY not in capabilities:
            raise PhaseError(
                6,
                "region %s lacks the %s capability (capabilities: %s); pick a region with VLANs"
                % (region, VLAN_CAPABILITY, ", ".join(str(c) for c in capabilities) or "none"),
            )
        log("Region %s offers %s." % (region, VLAN_CAPABILITY))

    def estimate_cost(self) -> dict:
        """Hourly and window cost of `CLUSTER_POOLS`: instance prices from `/linode/types/<type>`, volumes at the per-GB-month rate."""
        prices: dict[str, float] = {}
        instances = 0
        volumes = 0
        volume_gb = 0
        instance_hourly = 0.0
        for pool in parse_pools(self.pools):
            if not pool["size"]:
                raise PhaseError(
                    1,
                    "pool '%s' names no instance type, so its cost cannot be estimated"
                    % pool["name"],
                )
            if pool["size"] not in prices:
                price = self._api_page("/linode/types/%s" % pool["size"]).get("price")
                hourly = price.get("hourly") if isinstance(price, dict) else None
                if not isinstance(hourly, (int, float)):
                    raise PhaseError(1, "the Linode type %s carries no price.hourly" % pool["size"])
                prices[pool["size"]] = float(hourly)
            instances += pool["count"]
            instance_hourly += prices[pool["size"]] * pool["count"]
            volumes += pool["count"] * len(pool["disks"])
            volume_gb += pool["count"] * sum(pool["disks"])
        hourly = instance_hourly + volume_gb * VOLUME_USD_PER_GB_MONTH / HOURS_PER_MONTH
        return {
            "instances": instances,
            "volumes": volumes,
            "volume_gb": volume_gb,
            "hourly": hourly,
            "total": hourly * self.cost_hours,
        }

    def check_cost(self) -> None:
        cost = self.estimate_cost()
        log(
            "Cost estimate: %d instance(s) and %d volume(s) (%d GB) at $%.4f/h over %g h = $%.2f (cap $%.2f)"
            % (
                cost["instances"],
                cost["volumes"],
                cost["volume_gb"],
                cost["hourly"],
                self.cost_hours,
                cost["total"],
                self.cost_cap,
            )
        )
        if cost["total"] > self.cost_cap:
            raise PhaseError(
                3,
                "the estimate $%.2f exceeds COST_CAP_USD $%.2f; shorten CROSSDC_HOURS, shrink the pools or raise the cap"
                % (cost["total"], self.cost_cap),
            )

    def phase_plan(self) -> None:
        log("Dry-run: generating tf.json via the real generator + tofu plan (free)")
        self.require_token()
        work = pathlib.Path(tempfile.mkdtemp())
        try:
            spec = {
                "root": str(self.root),
                "provider": self.provider,
                "cluster": self.cluster,
                "cidr": self.cidr,
                "pools": self.pools,
                "out": str(work / "main.tf.json"),
            }
            (work / "spec.json").write_text(json.dumps(spec), encoding="utf-8")
            harness = work / "gen.mts"
            harness.write_text(HARNESS, encoding="utf-8")
            self._run(
                ["npx", "--no-install", "tsx", str(harness), str(work / "spec.json")],
                cwd=self.root,
                what="tf.json generation",
            )
            self._run([self.tofu, "init", "-input=false"], cwd=work, what="tofu init", quiet=True)
            self._run([self.tofu, "plan", "-input=false", "-no-color"], cwd=work, what="tofu plan")
            log("Plan complete (nothing created). Review the '+ N to add' summary above.")
        finally:
            shutil.rmtree(work, ignore_errors=True)

    def _require_yes(self, phase: str) -> None:
        if not self.yes:
            raise PhaseError(3, "'%s' is BILLABLE and needs --yes. Refusing without it." % phase)

    def _run(self, argv: list[str], cwd=None, what: str = "", quiet: bool = False) -> int:
        try:
            proc = subprocess.run(
                argv,
                cwd=str(cwd) if cwd else None,
                check=False,
                stdout=subprocess.DEVNULL if quiet else None,
            )
        except FileNotFoundError:
            raise PhaseError(127, "%s: command not found" % argv[0]) from None
        if proc.returncode != 0:
            raise PhaseError(
                proc.returncode, "%s failed (exit %d)" % (what or argv[0], proc.returncode)
            )
        return proc.returncode

    def phase_provision(self) -> None:
        self._require_yes("provision")
        log(
            "Provisioning cluster '%s' (%s) on %s (BILLABLE)"
            % (self.cluster, self.pools, self.provider)
        )
        pool_args: list[str] = []
        for spec in self.pools.split(","):
            pool_args += ["--pool", spec]
        # The twin's declare step names a `config` subcommand the CLI no longer has, and `cluster create`/`cluster destroy` take the name positionally (check:cli-examples, 2026-10-01): its provision and destroy calls would all fail. Declare with `cluster create --declare-only` (an existing declaration is tolerated, as before), then provision with a bare `cluster create`.
        added = subprocess.run(
            [
                self.rdc,
                "cluster",
                "create",
                self.cluster,
                "--declare-only",
                "--provider",
                self.provider,
                "--network-cidr",
                self.cidr,
                "--network-primitive",
                "vlan",
                *pool_args,
            ],
            capture_output=True,
            text=True,
            check=False,
        )
        sys.stdout.write(added.stdout)
        sys.stderr.write(added.stderr)
        if added.returncode != 0 and "exist" not in (added.stdout + added.stderr).lower():
            raise PhaseError(
                added.returncode,
                "rdc cluster create --declare-only failed (exit %d)" % added.returncode,
            )
        self._run([self.rdc, "cluster", "create", self.cluster, "--yes"], what="rdc cluster create")

    def phase_verify(self) -> None:
        log("Verifying ZERO survivors for cluster '%s'" % self.cluster)
        survivors = 0
        if (self.tofu_dir / "terraform.tfstate").is_file():
            listed = subprocess.run(
                [self.tofu, "state", "list"],
                cwd=str(self.tofu_dir),
                capture_output=True,
                text=True,
                check=False,
            )
            n = (
                len([ln for ln in listed.stdout.splitlines() if ln.strip()])
                if listed.returncode == 0
                else 0
            )
            if n:
                err("tofu state still lists %d resource(s) in %s" % (n, self.tofu_dir))
                survivors += n
        instances, volumes, vlans = self.scan_live(self.cluster)
        if instances or volumes or vlans:
            err(
                "Linode API survivors: instances=%d volumes=%d vlans=%d"
                % (instances, volumes, vlans)
            )
            survivors += instances + volumes + vlans
        if survivors:
            err("ZERO-SURVIVOR CHECK FAILED (%d survivor(s))." % survivors)
            raise PhaseError(4)
        log("ZERO survivors confirmed (tofu state empty AND Linode API clean).")

    def phase_destroy(self) -> None:
        self._require_yes("destroy")
        log("Destroying cluster '%s'" % self.cluster)
        rc = subprocess.run(
            [self.rdc, "cluster", "destroy", self.cluster, "--force"], check=False
        ).returncode
        if rc != 0:
            warn("destroy returned non-zero; verifying anyway")
        self.phase_verify()
        shutil.rmtree(self.tofu_dir, ignore_errors=True)
        log("Per-cluster tofu workdir removed: %s" % self.tofu_dir)

    # ------------------------------------------------------------------ canary (D5)

    def control_node(self, cluster_name: str | None = None) -> tuple[str, str]:
        """The cluster's control machine and its public IP, read from the config the CLI wrote at provision. `cluster_name` names another cluster of the config (the crossdc source), whose pools come from the config and not from `CLUSTER_POOLS`."""
        name = cluster_name or self.cluster
        try:
            cfg = json.loads(self.config_json.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            cfg = {}
        resources = cfg.get("resources") if isinstance(cfg, dict) else None
        resources = resources if isinstance(resources, dict) else {}
        cluster = (resources.get("clusters") or {}).get(name) or {}
        control = cluster.get("controlNode") if isinstance(cluster, dict) else None
        if not control:
            if cluster_name:
                pools = [
                    "%s:%s" % (p.get("name"), p.get("role"))
                    for p in (cluster.get("pools") or [])
                    if isinstance(p, dict)
                ]
            else:
                pools = self.pools.split(",")
            server = next(
                (
                    spec.split(":")[0]
                    for spec in pools
                    if spec.split(":")[1:2] in (["k8s-server"], ["hyperconverged"])
                ),
                None,
            )
            if server is None:
                raise PhaseError(1, "cluster '%s' has no k8s-server pool in %s" % (name, pools))
            control = "%s-%s-1" % (name, server)
        machine = (resources.get("machines") or {}).get(control) or {}
        ip = machine.get("ip") if isinstance(machine, dict) else None
        if not ip:
            raise PhaseError(1, "control node '%s' has no ip in %s" % (control, self.config_json))
        return str(control), str(ip)

    def _rdc_tolerating_exists(self, argv: list[str], what: str) -> None:
        """Run an rdc create step; a non-zero exit is tolerated only when the output says the object exists (a rerun after a partial canary phase)."""
        proc = subprocess.run([self.rdc, *argv], capture_output=True, text=True, check=False)
        sys.stdout.write(proc.stdout)
        sys.stderr.write(proc.stderr)
        output = (proc.stdout + proc.stderr).lower()
        if (
            proc.returncode != 0
            and "already exists" not in output
            and "already attached" not in output
        ):
            raise PhaseError(proc.returncode, "%s failed (exit %d)" % (what, proc.returncode))

    def _canary_fixture(self, work: pathlib.Path) -> None:
        """The stable fixture: one restricted-PSA-compliant busybox httpd Deployment that answers `stable`, behind the routable Service the canary splits."""
        (work / "manifests").mkdir(parents=True)
        (work / "Rediaccfile").write_text(CANARY_REDIACCFILE, encoding="utf-8")
        (work / "manifests" / "app.yaml").write_text(
            CANARY_STABLE_MANIFEST.replace("@SERVICE@", self.canary_service), encoding="utf-8"
        )

    def _routes(self, control: str) -> dict:
        proc = subprocess.run(
            [
                self.rdc,
                "term",
                "connect",
                control,
                "-c",
                "curl -s http://127.0.0.1:%d/routes.json" % ROUTER_PORT,
            ],
            capture_output=True,
            text=True,
            check=False,
        )
        out = proc.stdout
        start = out.find("{")
        if proc.returncode != 0 or start < 0:
            return {}
        try:
            body = json.loads(out[start:])
        except ValueError:
            return {}
        http = body.get("http") if isinstance(body, dict) else None
        return http if isinstance(http, dict) else {}

    def _await_split(self, control: str, weight: int) -> str:
        """Poll the control node's router until the stable route is the expected weighted split; return the route's Host."""
        stable = "auto-kube-%s-%s-%s" % (self.cluster, self.canary_repo, self.canary_service)
        want = [100 - weight, weight]
        seen: list = []
        for attempt in range(self.canary_poll_attempts):
            if attempt:
                time.sleep(self.canary_poll_seconds)
            http = self._routes(control)
            svc = (http.get("services") or {}).get(stable) or {}
            weighted = (svc.get("weighted") or {}) if isinstance(svc, dict) else {}
            parts = weighted.get("services") or []
            by = {p.get("name"): p.get("weight") for p in parts if isinstance(p, dict)}
            seen = [by.get(stable + "-stable"), by.get(stable + "-canary")]
            if seen == want:
                rule = ((http.get("routers") or {}).get(stable + "-http") or {}).get("rule", "")
                host = rule.split("`")[1] if rule.count("`") >= 2 else ""
                if not host:
                    raise PhaseError(5, "router %s-http carries no Host rule" % stable)
                return host
        raise PhaseError(
            5,
            "the router on %s never showed %s at %d/%d (last seen %s)"
            % (control, stable, want[0], want[1], seen),
        )

    def classify(self, body: str) -> str:
        text = body.strip()
        if text == "stable":
            return "stable"
        if self.canary_marker in text:
            return "canary"
        return "other"

    def _count(self, ip: str, host: str) -> dict[str, int]:
        counts = {"stable": 0, "canary": 0, "other": 0}
        for _ in range(self.canary_requests):
            proc = subprocess.run(
                ["curl", "-s", "-m", "5", "-H", "Host: %s" % host, "http://%s/" % ip],
                capture_output=True,
                text=True,
                check=False,
            )
            counts[self.classify(proc.stdout) if proc.returncode == 0 else "other"] += 1
        return counts

    def check_split(self, weight: int, counts: dict[str, int]) -> None:
        """Every request answered by one of the two backends, and the canary share within plus or minus 10 points of the weight (exact at 0 and 100)."""
        n = self.canary_requests
        canary = counts.get("canary", 0)
        answered = counts.get("stable", 0) + canary
        low: float
        high: float
        if weight in (0, 100):
            low = high = n * weight // 100
        else:
            low, high = n * (weight - 10) / 100, n * (weight + 10) / 100
        if answered != n or not low <= canary <= high:
            raise PhaseError(
                5,
                "canary split at weight %d missed its window: %s of %d requests (canary must be %s..%s)"
                % (weight, json.dumps(counts, sort_keys=True), n, low, high),
            )

    def _split(self, control: str, ip: str, weight: int) -> None:
        host = self._await_split(control, weight)
        counts = self._count(ip, host)
        log(
            "Canary split at weight %d via %s (Host %s): %s"
            % (weight, ip, host, json.dumps(counts, sort_keys=True))
        )
        self.check_split(weight, counts)

    def phase_canary(self) -> None:
        self._require_yes("canary")
        control, ip = self.control_node()
        repo = self.canary_repo
        log(
            "Canary on cluster '%s': control node %s (%s), repo %s"
            % (self.cluster, control, ip, repo)
        )
        work = pathlib.Path(tempfile.mkdtemp())
        try:
            self._canary_fixture(work)
            self._rdc_tolerating_exists(
                [
                    "datastore",
                    "create",
                    self.canary_datastore,
                    "-m",
                    control,
                    "--size",
                    self.canary_datastore_size,
                    "--cluster",
                    self.cluster,
                ],
                "rdc datastore create",
            )
            self._rdc_tolerating_exists(
                ["datastore", "attach", self.canary_datastore, "--to", control],
                "rdc datastore attach",
            )
            self._rdc_tolerating_exists(
                ["repo", "create", repo, "--datastore", self.canary_datastore], "rdc repo create"
            )
            self._run(
                [self.rdc, "repo", "sync", "upload", repo, "--local", str(work)],
                what="rdc repo sync upload",
            )
            self._run([self.rdc, "repo", "up", repo], what="rdc repo up")
            self._run(
                [
                    self.rdc,
                    "repo",
                    "canary",
                    "create",
                    repo,
                    "--image",
                    self.canary_image,
                    "--port",
                    self.canary_port,
                    "--weight",
                    "30",
                    "--service",
                    self.canary_service,
                ],
                what="rdc repo canary create",
            )
            split_failed = True
            try:
                self._split(control, ip, 30)
                self._run(
                    [self.rdc, "repo", "canary", "weight", repo, "--weight", "100"],
                    what="rdc repo canary weight",
                )
                self._split(control, ip, 100)
                split_failed = False
            finally:
                # A failed split must not leave the canary route at its weight on the cluster.
                # A remove failure raised during another error does not replace it, and on the success path it fails the phase.
                try:
                    self._run(
                        [self.rdc, "repo", "canary", "remove", repo], what="rdc repo canary remove"
                    )
                except PhaseError:
                    if not split_failed:
                        raise
        finally:
            shutil.rmtree(work, ignore_errors=True)
        log("Canary proven on cluster '%s': 30 then 100." % self.cluster)

    # ------------------------------------------------------------------ crossdc (D2)

    def _read_marker(self, leg: str) -> None:
        """The marker row, read through `rdc repo exec` on the fixture's database container; it must hold `CROSSDC_MARKER_VALUE`."""
        proc = subprocess.run(
            [
                self.rdc,
                "repo",
                "exec",
                self.marker_repo,
                "-c",
                self.marker_container,
                "--",
                "psql",
                "-U",
                "postgres",
                "-tA",
                "-c",
                self.marker_sql,
            ],
            capture_output=True,
            text=True,
            check=False,
        )
        sys.stderr.write(proc.stderr)
        rows = [ln.strip() for ln in proc.stdout.splitlines() if ln.strip()]
        if proc.returncode != 0 or self.marker_value not in rows:
            raise PhaseError(
                7,
                "marker row %s: expected %r, read %s (exit status %d)"
                % (leg, self.marker_value, rows, proc.returncode),
            )
        log("Marker row %s: %r" % (leg, self.marker_value))

    def _migrate_leg(self, leg: str, to_machine: str) -> float:
        """One `rdc cluster migrate`; returns the cutover downtime in seconds, which the CLI prints on success."""
        argv = [self.rdc, "cluster", "migrate", self.crossdc_source, "--to", to_machine]
        proc = subprocess.run(argv, capture_output=True, text=True, check=False)
        sys.stdout.write(proc.stdout)
        sys.stderr.write(proc.stderr)
        if proc.returncode != 0:
            raise PhaseError(
                proc.returncode,
                "rdc cluster migrate %s --to %s failed (exit %d)"
                % (self.crossdc_source, to_machine, proc.returncode),
            )
        found = DOWNTIME_PATTERN.search(proc.stdout + proc.stderr)
        if not found:
            raise PhaseError(7, "the %s leg printed no 'Cutover downtime' line" % leg)
        seconds = float(found.group(1))
        log("Cutover downtime (%s): %gs" % (leg, seconds))
        return seconds

    def phase_crossdc(self) -> None:
        self._require_yes("crossdc")
        source = self.crossdc_source
        if not source:
            raise PhaseError(1, "crossdc needs CROSSDC_SOURCE, the lab cluster to migrate")
        if not self.marker_repo or not self.marker_value:
            raise PhaseError(1, "crossdc needs CROSSDC_MARKER_REPO and CROSSDC_MARKER_VALUE")
        lab_control, _ = self.control_node(source)
        site_control, _ = self.control_node()
        log("Cross-site there and back: %s <-> %s (%s)" % (source, self.cluster, site_control))
        self._read_marker("before")
        try:
            there = self._migrate_leg("there", site_control)
            self._read_marker("after there")
            back = self._migrate_leg("back", lab_control)
        except PhaseError:
            # The cluster may now sit on the Linode side, a failed there leg included (it can fail after the cutover); destroy must not run before it is back.
            warn(
                "cluster '%s' may be on the Linode site; bring it back with: %s cluster migrate %s --to %s"
                % (source, self.rdc, source, lab_control)
            )
            raise
        self._read_marker("after back")
        log("Cross-site proven: downtime there %gs, back %gs." % (there, back))

    def phase_idempotency(self) -> None:
        self._require_yes("idempotency")
        log("Idempotency loop: bare provision -> canary -> destroy -> verify")
        self.phase_provision()
        canary_error: BaseException | None = None
        try:
            self.phase_canary()
        except BaseException as exc:
            canary_error = exc
            raise
        finally:
            # A canary failure must not leave the billable cluster up. A destroy failure during that failure keeps the canary's exit status and says in its message that the cluster may still be up; on the success path the destroy failure fails the phase.
            try:
                self.phase_destroy()
            except PhaseError as destroy_error:
                if canary_error is None:
                    raise
                status = canary_error.status if isinstance(canary_error, PhaseError) else 1
                raise PhaseError(
                    status,
                    "%s; ALSO the destroy failed (%s): cluster '%s' may still be up and billing"
                    % (canary_error, destroy_error.message or destroy_error, self.cluster),
                ) from destroy_error
        log("Idempotency loop complete: clean create/destroy with zero orphans.")


def parse_pools(spec: str) -> list[dict]:
    """`name:role:count[:size][#devicePath@sizeGB...]` entries joined by commas, as `rdc cluster create --pool` takes them."""
    pools: list[dict] = []
    for entry in spec.split(","):
        pool_part, *disk_parts = entry.split("#")
        parts = pool_part.split(":")
        if len(parts) < 3 or not parts[2].isdecimal() or int(parts[2]) < 1:
            raise PhaseError(
                1, "pool spec %r must be name:role:count[:size][#devicePath@sizeGB]" % entry
            )
        disks: list[int] = []
        for disk in disk_parts:
            _, _, size = disk.partition("@")
            if not size.isdecimal():
                raise PhaseError(1, "disk spec %r must be devicePath@sizeGB" % disk)
            disks.append(int(size))
        pools.append(
            {
                "name": parts[0],
                "role": parts[1],
                "count": int(parts[2]),
                "size": parts[3] if len(parts) > 3 else "",
                "disks": disks,
            }
        )
    return pools


ROUTER_PORT = 7111

CANARY_REDIACCFILE = """#!/usr/bin/env bash
up() { :; }
down() { :; }
health() { exit 0; }
"""

CANARY_STABLE_MANIFEST = """apiVersion: v1
kind: Service
metadata:
  name: @SERVICE@
  annotations:
    rediacc.service_port: "8080"
spec:
  selector:
    app: @SERVICE@
  ports:
    - port: 8080
      targetPort: 8080
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: @SERVICE@
spec:
  replicas: 1
  selector:
    matchLabels:
      app: @SERVICE@
  template:
    metadata:
      labels:
        app: @SERVICE@
    spec:
      securityContext:
        runAsNonRoot: true
        runAsUser: 65534
        runAsGroup: 65534
        seccompProfile:
          type: RuntimeDefault
      containers:
        - name: httpd
          image: busybox:1.36
          command: ["sh", "-c", "mkdir -p /tmp/www && echo stable > /tmp/www/index.html && exec httpd -f -p 8080 -h /tmp/www"]
          securityContext:
            allowPrivilegeEscalation: false
            capabilities:
              drop: [ALL]
"""

HARNESS = """import { readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

const spec = JSON.parse(readFileSync(process.argv[2], 'utf-8'));
const { resolveProviderMapping } = await import(join(spec.root, 'packages/cli/src/services/tofu/provider-resolver.ts'));
const { generateClusterTfJson } = await import(join(spec.root, 'packages/cli/src/services/tofu/cluster-tf-generator.ts'));
const cfg = JSON.parse(readFileSync(join(homedir(), '.config/rediacc/rediacc.json'), 'utf-8'));
const pc = cfg.resources.cloudProviders[spec.provider];
const pools = spec.pools.split(',').map((s) => {
  const [poolPart, ...diskParts] = s.split('#');
  const [name, role, count, size] = poolPart.split(':');
  const disks = diskParts.map((d) => {
    const [purpose, gb] = d.split('@');
    return { purpose, size: gb };
  });
  return { name, role, count: Number(count), ...(size ? { size } : {}), ...(disks.length > 0 ? { disks } : {}) };
});
const tf = generateClusterTfJson({
  clusterName: spec.cluster,
  mapping: resolveProviderMapping(pc),
  apiToken: pc.apiToken,
  sshPublicKey: readFileSync(join(homedir(), '.ssh/id_ed25519.pub'), 'utf-8').trim(),
  network: { primitive: 'vlan', cidr: spec.cidr, mtu: 1500 },
  pools,
});
writeFileSync(spec.out, JSON.stringify(tf, null, 2));
"""


def main(argv: list[str]) -> int:
    phases: list[str] = []
    yes = False
    for arg in argv:
        if arg == "--yes":
            yes = True
        elif arg in PHASES:
            phases.append(arg)
        elif arg in ("-h", "--help"):
            sys.stdout.write(HELP)
            return 0
        else:
            err("Unknown argument: %s" % arg)
            return 1
    if not phases:
        phases = ["preflight", "plan"]
    validation = Validation(yes)
    try:
        for phase in phases:
            getattr(validation, "phase_%s" % phase)()
    except PhaseError as exc:
        if exc.message:
            err(exc.message)
        return exc.status
    log("Done: %s" % " ".join(phases))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
