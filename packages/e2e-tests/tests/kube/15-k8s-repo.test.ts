import { expect, test } from '@playwright/test';
import { WK_INFRA_DOMAIN, WK_OPT_DIR } from '@rediacc/shared/config/well-known.generated';
import { installRepoLicence } from '../../src/utils/licence';
import { RenetFunctionsTestRunner } from '../../src/utils/renet-functions/RenetFunctionsTestRunner';
import type { ExecResult } from '../../src/utils/renet-functions/types';
import { isSafeAbsolutePath, shellQuote } from '../../src/utils/shell';

// Suite 15 (`E2E K8s` job): a k8s repo end to end on the DATASTORE-CLUSTER model (redesign spec 06 §15). It promotes the wave3b deliverable-5 transcript (scratchpad/reports/p1-wave3b-vm.md) to a suite: a cluster-attached LOCAL datastore + a kube repo with a DECLARED VOLUME and a DECLARED SECRET, brought up through the runtime-generic `repository up` dispatch (kube arm:
// ApplyIsolation → ProvisionVolumes → InjectSecrets → Deploy).
//
// What it proves on the NEW model: - anchor cluster: the control plane lives INSIDE a cluster-labeled control
//     datastore (`ds-control-<cluster>`); `kube install` on its mount is the
// whole cluster (spec 02 §1 / 04 §1). Dedicated non-loopback node IP. - kube repo up: repository_up on a repo folder inside a cluster-attached data datastore materializes the isolation trio (PSA-restricted namespace + default-deny NetworkPolicies + repo-namespace VAP), a no-provisioner StorageClass, a bound local PV per declared volume, a Running pod, the ROLE ConfigMap, and the
// wave3b per-namespace Opaque Secret transport.
//   - LOCAL-tier fork: a local datastore fork is REFUSED by design (gate C8);
// repos inside a local datastore fork individually by REFLINK. So the fork proof here is `repository fork` (CoW repo clone) + `repository up` on the fork: instant, data diverges, parent untouched.
//
// RED-UNTIL-LIVE-RUN (spec 06 authoring bar): this file is authored to COMPILE (tsc) + keep the coverage gate green; its BODY is not executed by this wave (no live k3s-on-a-worker + RAM window). The live follow-up (P3 gate item 5) must exercise: node Ready on 10.150.x.1, the 9 up-verification checks, the F5 default-SC hazard, and the reflink fork divergence — mirroring
// p1-wave3b-vm.md.
//
// Gated on K8S_MODE=1 + at least one worker VM.
const enabled = process.env.K8S_MODE === '1';
const workers = (process.env.VM_WORKERS ?? '').trim().split(/\s+/).filter(Boolean);
const canRun = enabled && workers.length >= 1;

// KEEP_CLUSTER=1: iteration mode (never set on CI). First run builds the world
// and leaves it standing (teardown + afterAll skipped). Subsequent runs ADOPT the standing cluster: setup tests fast-path to verification, the CSI battery pre-cleans its own residue, and a single test can be re-run alone:
//   KEEP_CLUSTER=1 K8S_MODE=1 ... run-e2e.sh --config playwright.k8s.config.ts   # build
//   KEEP_CLUSTER=1 K8S_MODE=1 npx playwright test --config playwright.k8s.config.ts --grep "8\."
// Finish with a normal (flagless) run, or tear down by hand.
const KEEP = process.env.KEEP_CLUSTER === '1';

const K3S = '/usr/local/bin/rediacc-k3s';
const CLUSTER = 'prod';
// The anchor: a cluster-labeled control datastore whose mount holds the k3s data-dir (the control-plane image IS the cluster).
const CTRL_DS = `ds-control-${CLUSTER}`;
const CTRL_MOUNT = `/mnt/rediacc-ds/${CTRL_DS}`;
const CTRL_NET = '2816';
const KC = `${CTRL_MOUNT}/.rediacc/k3s/kubeconfig.yaml`;
// The data datastore the kube repo lives on (cluster backref ⇒ KubeRuntime).
const DATA_DS = 'shopds';
const DATA_MOUNT = `/mnt/rediacc-ds/${DATA_DS}`;
// Fixed GUIDs, not names: renet licenses a repository by its name and the account server signs UUIDs only (src/utils/licence.ts). Fixed so an adopted standing repo is found again on the next run. The namespace mirrors the name, and a GUID is a valid namespace label.
const REPO = '5c0b15a0-1515-4a15-8a15-000000000001';
const REPO_NET = '2880';
const NS = REPO; // the repo's namespace mirrors its name
const SC = `rediacc-ds-${DATA_DS}`; // the repo's no-provisioner StorageClass (static local PV)
// The per-datastore DYNAMIC CSI StorageClass (spec 09 §9, applied at datastore attach) + the one cluster-level VolumeSnapshotClass (spec 09 §11). Used by the CSI battery (tests 7-9b): dynamic PVC, snapshot/restore, clone.
const CSI_SC = `rediacc-csi-${DATA_DS}`;
const VSCLASS = 'rediacc-csi';
const APP_SECRET_VALUE = 's3cr3t-prod';
const FORK_REPO = '5c0b15a0-1515-4a15-8a15-000000000002';
const FORK_NET = '2944';

// The kube repo's declared app: an annotated ClusterIP Service (routable), a PVC naming the repo's rediacc StorageClass (the F5 hazard guard — a PVC that omits it is silently adopted by stock k3s local-path), and a restricted-PSA-compliant Deployment that writes a marker into the local PV so fork divergence is observable. `scanDeclaredVolumes` reads the PVC to provision the LUKS
// volume.
const APP_MANIFEST = `apiVersion: v1
kind: Service
metadata:
  name: web
  annotations:
    rediacc.service_port: "80"
spec:
  selector:
    app: web
  ports:
    - port: 80
      targetPort: 80
---
apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: data
spec:
  accessModes: [ReadWriteOnce]
  storageClassName: ${SC}
  resources:
    requests:
      storage: 1Gi
---
apiVersion: apps/v1
kind: Deployment
metadata:
  name: web
spec:
  replicas: 1
  selector:
    matchLabels:
      app: web
  template:
    metadata:
      labels:
        app: web
    spec:
      securityContext:
        runAsNonRoot: true
        runAsUser: 65534
        runAsGroup: 65534
        fsGroup: 65534
        seccompProfile:
          type: RuntimeDefault
      containers:
        - name: web
          image: busybox:1.36
          command: ["sh", "-c", "test -s /data/marker.txt || echo original-data > /data/marker.txt; exec tail -f /dev/null"]
          envFrom:
            - secretRef:
                name: rediacc-env
                optional: true
          securityContext:
            allowPrivilegeEscalation: false
            capabilities:
              drop: [ALL]
          volumeMounts:
            - name: data
              mountPath: /data
      volumes:
        - name: data
          persistentVolumeClaim:
            claimName: data
`;

// Canary fixture (PLAN-canary-on-clusters D4): two restricted-PSA-compliant busybox httpd Deployments that answer with their own name, the stable Service, and a canary Service carrying the router's canary contract (`rediacc.canary_of` + `rediacc.weight`). The router (installed on the control node by `kube install`, D3) rewrites the stable route into a Traefik weighted split, so the answer counts measure the real split.
const CANARY_STABLE = 'echo-stable';
const CANARY_CANARY = 'echo-canary';
const CANARY_PORT = 8080;
const CANARY_REQUESTS = 200;
const ROUTER_PORT = 7111;
const echoDeployment = (name: string): string => `apiVersion: apps/v1
kind: Deployment
metadata:
  name: ${name}
spec:
  replicas: 1
  selector:
    matchLabels:
      app: ${name}
  template:
    metadata:
      labels:
        app: ${name}
    spec:
      terminationGracePeriodSeconds: 1
      securityContext:
        runAsNonRoot: true
        runAsUser: 65534
        runAsGroup: 65534
        seccompProfile:
          type: RuntimeDefault
      containers:
        - name: httpd
          image: busybox:1.36
          command: ["sh", "-c", "mkdir -p /tmp/www && echo ${name} > /tmp/www/index.html && exec httpd -f -p ${CANARY_PORT} -h /tmp/www"]
          ports:
            - containerPort: ${CANARY_PORT}
          securityContext:
            allowPrivilegeEscalation: false
            capabilities:
              drop: [ALL]
`;
const canaryManifest = (weight: number): string => `${echoDeployment(CANARY_STABLE)}---
${echoDeployment(CANARY_CANARY)}---
apiVersion: v1
kind: Service
metadata:
  name: ${CANARY_STABLE}
  annotations:
    rediacc.service_port: "${CANARY_PORT}"
spec:
  selector:
    app: ${CANARY_STABLE}
  ports:
    - port: ${CANARY_PORT}
      targetPort: ${CANARY_PORT}
---
apiVersion: v1
kind: Service
metadata:
  name: ${CANARY_CANARY}
  annotations:
    rediacc.service_port: "${CANARY_PORT}"
    rediacc.canary_of: ${CANARY_STABLE}
    rediacc.weight: "${weight}"
spec:
  selector:
    app: ${CANARY_CANARY}
  ports:
    - port: ${CANARY_PORT}
      targetPort: ${CANARY_PORT}
`;

// A minimal Rediaccfile: the kube repo runs its lifecycle through up()/health() exactly like a docker repo (the runtime-generic dispatch), and the manifests/ deploy rides the Deploy phase.
const REDIACCFILE = `#!/usr/bin/env bash
up() { :; }
down() { :; }
health() { exit 0; }
`;

test.describe
  .serial('k8s repo end to end (datastore-cluster) @bridge @kube @k8s', () => {
    test.skip(!canRun, 'Requires K8S_MODE=1 and a worker VM');
    test.setTimeout(600_000);

    let w1: RenetFunctionsTestRunner;

    // --- kubectl-over-SSH helpers (no host kubectl; use the embedded k3s) ---
    const kubectl = async (args: string): Promise<ExecResult> =>
      w1.executeViaBridge(`sudo ${K3S} kubectl --kubeconfig ${KC} ${args}`);

    const writeFile = async (path: string, content: string): Promise<void> => {
      const b64 = Buffer.from(content).toString('base64');
      const res = await w1.executeViaBridge(
        `echo ${b64} | base64 -d | sudo tee ${path} >/dev/null`
      );
      expect(res.code, `write ${path}`).toBe(0);
    };

    const poll = async (
      fn: () => Promise<boolean>,
      timeoutMs = 120_000,
      stepMs = 5_000
    ): Promise<boolean> => {
      const attempts = Math.max(1, Math.ceil(timeoutMs / stepMs));
      for (let i = 0; i < attempts; i++) {
        if (await fn()) return true;
        await new Promise((res) => setTimeout(res, stepMs));
      }
      return fn();
    };

    const nodeReady = async (): Promise<boolean> => {
      const res = await kubectl('get nodes --no-headers');
      return res.code === 0 && /\sReady\s/.test(res.stdout);
    };

    const nodeName = async (): Promise<string> => {
      const res = await kubectl('get nodes -o jsonpath="{.items[0].metadata.name}"');
      return res.stdout.trim();
    };

    const podRunning = async (ns: string): Promise<boolean> => {
      const res = await kubectl(`-n ${ns} get pods -l app=web --no-headers`);
      return res.code === 0 && /\sRunning\s/.test(res.stdout);
    };

    const marker = async (ns: string): Promise<string> => {
      const res = await kubectl(`-n ${ns} exec deploy/web -- cat /data/marker.txt`);
      return res.stdout.trim();
    };

    // --- CSI battery helpers (tests 7-9b) ------------------------------------- The dynamic-provisioning tests use bare Pods with their own labels/names (not the web Deployment), so they need generic apply/wait/read helpers.
    const kubectlApply = (yaml: string): Promise<ExecResult> => {
      const b64 = Buffer.from(yaml).toString('base64');
      return w1.executeViaBridge(
        `echo ${b64} | base64 -d | sudo ${K3S} kubectl --kubeconfig ${KC} apply -f -`
      );
    };
    const pvcBound = async (ns: string, name: string): Promise<boolean> =>
      (await kubectl(`-n ${ns} get pvc ${name} --no-headers`)).stdout.includes('Bound');
    const namedPodRunning = async (ns: string, pod: string): Promise<boolean> =>
      /\sRunning\s/.test((await kubectl(`-n ${ns} get pod ${pod} --no-headers`)).stdout);
    const podMarker = async (ns: string, pod: string): Promise<string> =>
      (await kubectl(`-n ${ns} exec ${pod} -- cat /data/marker.txt`)).stdout.trim();
    // A restricted-PSA-compliant single-container pod that keeps a PVC mounted at /data and (optionally) seeds a marker only when /data is empty. seccomp RuntimeDefault is mandatory under PSA restricted (spec 09 §9; the #84 caveat).
    const csiPod = (name: string, claim: string, seed?: string): string => {
      const cmd = seed
        ? `test -s /data/marker.txt || echo ${seed} > /data/marker.txt; exec tail -f /dev/null`
        : 'exec tail -f /dev/null';
      return `apiVersion: v1
kind: Pod
metadata:
  name: ${name}
  namespace: ${NS}
  labels:
    app: ${name}
spec:
  terminationGracePeriodSeconds: 1
  securityContext:
    runAsNonRoot: true
    runAsUser: 65534
    runAsGroup: 65534
    fsGroup: 65534
    seccompProfile:
      type: RuntimeDefault
  containers:
    - name: c
      image: busybox:1.36
      command: ["sh", "-c", "${cmd}"]
      securityContext:
        allowPrivilegeEscalation: false
        capabilities:
          drop: [ALL]
      volumeMounts:
        - name: data
          mountPath: /data
  volumes:
    - name: data
      persistentVolumeClaim:
        claimName: ${claim}
`;
    };
    const csiPvc = (name: string, dataSource?: string): string => `apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: ${name}
  namespace: ${NS}
spec:
  accessModes: [ReadWriteOnce]
  storageClassName: ${CSI_SC}
  resources:
    requests:
      storage: 1Gi
${dataSource ?? ''}`;
    // The node-side footprint of one dynamically provisioned CSI volume (#87): the PV object, the `.img`, the dm mapper and the canonical symlink. kubelet refused to unstage a volume whose device had a second mount reference, so all four survived the PVC's deletion; #98 fixed that and these probes prove it against a real kubelet.
    type CsiFootprint = { pv: string; img: string; mapper: string; canonical: string };
    const csiFootprints = new Map<string, CsiFootprint>();
    // Each probe prints name=1 or name=0 so no exit code or `$` expansion has to cross the three shells of executeViaBridge.
    // The `=0` marker is printed only after a bare `sudo true` succeeds, so a sudo failure (no marker) throws instead of reading as "absent".
    // Fails closed: a probe whose output lacks its `name=0|1` marker (bridge or ssh failure, empty stdout) or whose PV lookup exits non-zero throws, so it can never read as "absent".
    const csiProbe = async (fp: CsiFootprint): Promise<Record<string, boolean>> => {
      const flag = async (name: string, cmd: string): Promise<[string, boolean]> => {
        const res = await w1.executeViaBridge(
          `sudo ${cmd} && echo ${name}=1 || { sudo true && echo ${name}=0; }`
        );
        const m = new RegExp(`(?:^|\\s)${name}=([01])(?:\\s|$)`).exec(res.stdout);
        if (!m) {
          throw new Error(
            `csi probe ${name} printed no ${name}=0|1 marker (code ${res.code}): stdout=${JSON.stringify(res.stdout)} stderr=${JSON.stringify(res.stderr)}`
          );
        }
        return [name, m[1] === '1'];
      };
      const pvRes = await kubectl(`get pv ${fp.pv} --no-headers --ignore-not-found`);
      if (pvRes.code !== 0) {
        throw new Error(`csi probe pv lookup failed (code ${pvRes.code}): ${pvRes.stderr}`);
      }
      return Object.fromEntries([
        ['pv', pvRes.stdout.trim().length > 0],
        await flag('img', `test -f ${fp.img}`),
        await flag('mapper', `test -e /dev/mapper/${fp.mapper}`),
        await flag('canonical', `test -L ${fp.canonical}`),
      ]);
    };
    // While the pod runs: record the volume's footprint and assert every part of it exists.
    const csiAssertPresent = async (ns: string, pvc: string): Promise<void> => {
      const pv = (
        await kubectl(`-n ${ns} get pvc ${pvc} -o jsonpath="{.spec.volumeName}"`)
      ).stdout.trim();
      expect(pv, `${pvc} has a bound PV`).not.toBe('');
      const handle = (
        await kubectl(`get pv ${pv} -o jsonpath="{.spec.csi.volumeHandle}"`)
      ).stdout.trim();
      // volumeHandle is repos/<repo>/volumes/<base>.img, relative to the datastore mount.
      const base = handle.replace(/^.*\//, '').replace(/\.img$/, '');
      const fp: CsiFootprint = {
        pv,
        img: `${DATA_MOUNT}/${handle}`,
        mapper: `rediacc-vol-${ns}-${base}`,
        canonical: `${DATA_MOUNT}/mounts/volumes/${ns}/${base}`,
      };
      const present = await csiProbe(fp);
      expect(present, `${ns}/${pvc} footprint while its pod runs: ${JSON.stringify(fp)}`).toEqual({
        pv: true,
        img: true,
        mapper: true,
        canonical: true,
      });
      csiFootprints.set(`${ns}/${pvc}`, fp);
    };
    // After the pod and PVC are deleted: the PV, the .img, the mapper and the canonical symlink are all gone within 120s.
    const csiReclaimed = async (ns: string, pvc: string): Promise<void> => {
      const fp = csiFootprints.get(`${ns}/${pvc}`);
      expect(fp, `${ns}/${pvc} footprint was recorded while its pod ran`).toBeDefined();
      if (!fp) return;
      let last: Record<string, boolean> = {};
      const gone = await poll(
        async () => {
          last = await csiProbe(fp);
          return Object.values(last).every((v) => !v);
        },
        120_000,
        3_000
      );
      process.stdout.write(
        `[suite15 csi reclaim ${ns}/${pvc}] ${JSON.stringify(fp)} remaining=${JSON.stringify(last)}\n`
      );
      expect(gone, `${ns}/${pvc} not reclaimed (still present: ${JSON.stringify(last)})`).toBe(
        true
      );
      csiFootprints.delete(`${ns}/${pvc}`);
    };

    // Delete a bare pod + its PVC and wait for the volume to actually release (reclaimPolicy Delete ⇒ the driver removes the .img). Keeps the CSI battery
    // from leaking mounts into test 10's no-leak assertion.
    const csiCleanup = async (pods: string[], pvcs: string[]): Promise<void> => {
      for (const p of pods) {
        await kubectl(`-n ${NS} delete pod ${p} --ignore-not-found --wait=true --timeout=60s`);
      }
      for (const c of pvcs) {
        await kubectl(`-n ${NS} delete pvc ${c} --ignore-not-found --wait=true --timeout=60s`);
        // A PVC whose footprint was recorded while its pod ran must leave none of it behind (#87 / #98).
        if (csiFootprints.has(`${NS}/${c}`)) {
          await csiReclaimed(NS, c);
        }
      }
    };

    // Bring the kube repo up carrying its declared secret. Secrets ride the SAME CLI transport as the docker path: REDIACC_SECRET_<NAME> in the environment → collectEnvSecrets → SecretSet.Env → InjectSecrets → per-namespace Opaque Secret (wave3b). So the up call must carry the env var (bridge-once cannot).
    //
    // xargs is the exit-status source of this pipeline: renet exiting 1-125 comes back as 123 (255 as 124, a signal as 125), so the code is only good for zero versus non-zero. A variable-free pipe cannot do better, because executeViaBridge relays through three shells that expand `$`. A caller that needs renet's real exit code must run it another way, and the stderr prefix below says so when the up fails.
    const repoUpWithSecret = async (name: string): Promise<ExecResult> => {
      const res = await w1.executeViaBridge(
        // The value arrives on stdin and xargs places it in the env, so it is not in the logged command text.
        `sudo xargs -d '\n' -I{} env REDIACC_SECRET_APP_SECRET={} renet repository up ` +
          `--name ${name} --datastore ${DATA_MOUNT} --network-id ${REPO_NET}`,
        undefined,
        { stdin: `${APP_SECRET_VALUE}\n` }
      );
      return res.code === 0
        ? res
        : {
            ...res,
            stderr: `[repoUpWithSecret: exit ${res.code}; from xargs, 123 is any renet exit 1-125, 124 is renet's 255 and 125 is a signal; 126/127 is renet not runnable, and 255 comes from the bridge or SSH]\n${res.stderr}`,
          };
    };

    // A stopped k3s node leaves KERNEL mounts behind in TWO places: submounts UNDER the datastore mount (kubelet pod volumes) and containerd overlays mounted at /run/k3s/containerd/... whose lowerdir/upperdir point INTO the datastore (they hold it busy from OUTSIDE its path). `kube uninstall` (cgroup-kill) unwinds neither, so the datastore release is then CORRECTLY refused by the
    // no-lazy-success guard (spec 03 §2b, "target is busy"). The suite unwinds what it created; the missing product porcelain is gate finding #20 (4 witnesses).
    //
    // Shell form: every path is interpolated by TypeScript, so the selection needs no shell variable. Excluding `^<root>/` from the outside-holder branch keeps a SIBLING datastore (a prefix match) out of the list.
    const unwindSubmounts = async (
      runner: RenetFunctionsTestRunner,
      mount: string
    ): Promise<void> => {
      const root = mount.replace(/\/[^/]+$/, '');
      const select =
        `{ cut -d" " -f2 /proc/mounts | grep "^${mount}/"; ` +
        `grep -F "${mount}" /proc/mounts | cut -d" " -f2 | grep -v "^${root}/"; } | sort -ru`;
      const res = await runner.executeViaBridge(
        `sudo bash -c 'for i in 1 2 3; do ${select} | xargs -r -n1 umount 2>/dev/null; ${select} | xargs -r -n1 umount -l 2>/dev/null; sleep 1; done; udevadm settle 2>/dev/null; ` +
          `sync; echo REMAINING_HOLDERS:; ${select}'; true`
      );
      process.stdout.write(
        `[suite15 unwind ${mount}] ${res.stdout.trim().replaceAll('\n', ' | ')}\n`
      );
    };

    // Every mountpoint the PRODUCT owns under the repo folder (the per-volume LUKS mounts). `repository down` must leave none (CT-07 converge, no leak).
    const repoVolumeMounts = async (): Promise<string[]> => {
      const res = await w1.executeViaBridge(
        `grep -F "${DATA_MOUNT}/repos/" /proc/mounts | cut -d" " -f2 || true`
      );
      return res.stdout
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean);
    };

    // `renet kube install` auto-starts the node CSI units (rediacc-csi / -provisioner / -snapshotter) as HOST daemons whose socket + state live INSIDE the datastore, and NO verb ever stops them (`renet kube csi-node-down` exists with zero callers) → every storage release hits EBUSY with no mount holder to find. Gate finding #26. The suite stops what the product started.
    const csiNodeDown = async (runner: RenetFunctionsTestRunner): Promise<void> => {
      await runner.executeViaBridge('sudo renet kube csi-node-down 2>/dev/null; true');
    };

    const teardownAll = async (): Promise<void> => {
      await csiNodeDown(w1);
      // Repos down first (releases the LUKS volume mounts), then the fork, then the cluster + datastores. Every step tolerates already-absent state.
      for (const [n, net] of [
        [FORK_REPO, FORK_NET],
        [REPO, REPO_NET],
      ] as const) {
        await w1.executeViaBridge(
          `sudo renet repository down --name ${n} --datastore ${DATA_MOUNT} --network-id ${net} 2>/dev/null; true`
        );
      }
      await w1.executeViaBridge(`sudo renet datastore detach --name ${DATA_DS} 2>/dev/null; true`);
      await w1.executeViaBridge(`sudo renet datastore delete --name ${DATA_DS} 2>/dev/null; true`);
      await w1.executeViaBridge(
        `sudo renet kube uninstall --mount-path ${CTRL_MOUNT} --network-id ${CTRL_NET} 2>/dev/null; true`
      );
      await w1.executeViaBridge(`sudo renet datastore detach --name ${CTRL_DS} 2>/dev/null; true`);
      await w1.executeViaBridge(`sudo renet datastore delete --name ${CTRL_DS} 2>/dev/null; true`);
      await w1.executeViaBridge(`sudo ip link del rdk${CTRL_NET} 2>/dev/null; true`);
      // The zot pull-through cache (test R1) is a machine-scoped systemd unit, not a repo/cluster resource, so nothing above removes it — stop it here.
      await w1.executeViaBridge('sudo systemctl stop rediacc-zot 2>/dev/null; true');
    };

    // KEEP iteration state: true when a standing cluster from a previous KEEP_CLUSTER run was detected and adopted instead of torn down.
    let adopted = false;

    test.beforeAll(async () => {
      w1 = RenetFunctionsTestRunner.forWorker(1);
      if (KEEP) {
        // The harness's global setup REBOOTS the VMs, so a standing cluster is mid-recovery here (autostart reconciler reattaches the datastores, systemd restarts k3s). A single readiness probe would falsely demote to a full rebuild: check for the control datastore RECORD (cheap, survives reboot) and only then wait out the boot.
        const rec = await w1.executeViaBridge(
          `sudo renet datastore list --json 2>/dev/null | grep -c '"${CTRL_DS}"'; true`
        );
        if (rec.stdout.trim() !== '0' && (await poll(() => nodeReady(), 180_000))) {
          adopted = true;
          return;
        }
      }
      await teardownAll();
    });

    test.afterAll(async () => {
      if (KEEP) return;
      await teardownAll().catch(() => undefined);
    });

    test('R1. zot pull-through cache: registry up + wire BEFORE k3s so image pulls resolve through it', async () => {
      // Revives the coverage the (now deleted) kube-registry.test.ts anchor stood in for. Bring the zot cache online and point containerd/k3s at it BEFORE the k3s install (test 1), so the workload image pull (test 4) resolves THROUGH the cache. `up` extracts the embedded zot binary + renders its sync.onDemand config + installs the rediacc-zot unit; `wire` writes the containerd
      // certs.d hosts.toml + k3s registries.yaml.
      if (!adopted) {
        expect(
          w1.isSuccess(
            await w1.kubeRegistryUp({ upstreams: 'docker.io,ghcr.io,quay.io', scope: 'machine' })
          )
        ).toBe(true);
        expect(w1.isSuccess(await w1.kubeRegistryWire({ endpoint: '127.0.0.1:5000' }))).toBe(true);
      }
      // The zot systemd unit is actually running (not merely installed).
      const active = await w1.executeViaBridge(
        'systemctl is-active rediacc-zot 2>/dev/null || true'
      );
      expect(active.stdout.trim()).toBe('active');
    });

    test('1. anchor cluster: control datastore + kube install → node Ready on a non-loopback IP', async () => {
      // The control plane lives inside a cluster-labeled control datastore.
      if (!adopted) {
        expect(
          w1.isSuccess(
            await w1.datastoreCreate({
              name: CTRL_DS,
              backend: 'local',
              size: '10G',
              cluster: CLUSTER,
            })
          )
        ).toBe(true);
        expect(w1.isSuccess(await w1.datastoreAttach({ name: CTRL_DS }))).toBe(true);

        const install = await w1.kubeInstall({
          mountPath: CTRL_MOUNT,
          networkId: CTRL_NET,
          role: 'server',
          // R1 wired the zot mirror, but kube install must NAME the registries file or k3s starts without --private-registry and every pull silently bypasses the cache (found live: the R2 through-pull assert stayed empty until this line existed — the wire verb alone is half a wiring).
          registriesYaml: '/etc/rancher/k3s/registries.yaml',
        });
        expect(w1.isSuccess(install)).toBe(true);
      }
      expect(await poll(() => nodeReady(), 120_000)).toBe(true);

      // S1 verdict 1: the node's InternalIP is the dedicated non-loopback node IP (10.150.x.1), NOT a 127/8 loopback.
      const ip = await kubectl(
        'get nodes -o jsonpath="{.items[0].status.addresses[?(@.type==\\"InternalIP\\")].address}"'
      );
      expect(ip.stdout.trim()).toMatch(/^10\.150\.\d+\.1$/);
    });

    test('2. kube_health ready + kube_kubeconfig server URL is the reachable node IP', async () => {
      expect(
        w1.isSuccess(await w1.kubeHealth({ mountPath: CTRL_MOUNT, networkId: CTRL_NET }))
      ).toBe(true);
      const kc = await w1.kubeKubeconfig({ mountPath: CTRL_MOUNT, networkId: CTRL_NET });
      expect(w1.isSuccess(kc)).toBe(true);
      // The rewritten server URL must be reachable (not k3s's 127.0.0.1 default).
      expect(kc.stdout + kc.stderr).toMatch(/server:\s*https:\/\/10\.150\.\d+\.1:6443/);
    });

    test('3. cluster-attached data datastore + kube repo folder + node-label for local PVs', async () => {
      // A cluster-attached LOCAL data datastore. Its cluster backref makes repos on it dispatch to KubeRuntime.
      if (!adopted) {
        expect(
          w1.isSuccess(
            await w1.datastoreCreate({
              name: DATA_DS,
              backend: 'local',
              size: '4G',
              cluster: CLUSTER,
            })
          )
        ).toBe(true);
        expect(w1.isSuccess(await w1.datastoreAttach({ name: DATA_DS }))).toBe(true);
      }

      // Author the repo-as-folder: repos/shop/{Rediaccfile, manifests/app.yaml}.
      const repoPath = `${DATA_MOUNT}/repos/${REPO}`;
      const grandLicence = await installRepoLicence(w1.executeViaBridge.bind(w1), {
        repositoryGuid: REPO,
        kind: 'grand',
        datastorePath: DATA_MOUNT,
      });
      expect(grandLicence.code, `grand licence: ${grandLicence.stdout}${grandLicence.stderr}`).toBe(
        0
      );
      await w1.executeViaBridge(`sudo mkdir -p ${repoPath}/manifests`);
      await writeFile(`${repoPath}/manifests/app.yaml`, APP_MANIFEST);
      await writeFile(`${repoPath}/Rediaccfile`, REDIACCFILE);

      // Carry-in 1: attach does NOT yet auto-label the hosting node, so a local-PV
      // pod stays Pending until the node carries rediacc.io/ds-<ds>=true. Invoke
      // the primitive (the wave3b BUG #2 fix seam).
      const node = await nodeName();
      expect(
        w1.isSuccess(
          await w1.kubeNodeLabel({
            mountPath: CTRL_MOUNT,
            networkId: CTRL_NET,
            node,
            datastore: DATA_DS,
          })
        )
      ).toBe(true);
      const label = await kubectl(
        `get node ${node} -o jsonpath="{.metadata.labels.rediacc\\.io/ds-${DATA_DS}}"`
      );
      expect(label.stdout.trim()).toBe('true');
    });

    test('4. repository up (kube arm): isolation trio + no-provisioner SC + bound local PV + pod + secret', async () => {
      // Adopted standing repo → the asserts below are all reads; skip the up.
      if (!(adopted && (await podRunning(NS)))) {
        const up = await repoUpWithSecret(REPO);
        expect(up.code, up.stderr).toBe(0);
      }

      // (1) PSA-restricted, repo-labeled namespace.
      const nsLabels = await kubectl(`get ns ${NS} -o jsonpath="{.metadata.labels}"`);
      expect(nsLabels.stdout).toContain('"pod-security.kubernetes.io/enforce":"restricted"');
      expect(nsLabels.stdout).toContain(`"${WK_INFRA_DOMAIN}/repo-namespace":"true"`);
      expect(nsLabels.stdout).toContain(`"${WK_INFRA_DOMAIN}/datastore":"${DATA_DS}"`);
      expect(nsLabels.stdout).toContain(`"${WK_INFRA_DOMAIN}/injected":"true"`);

      // (2) three default-deny NetworkPolicies.
      for (const np of [
        'rediacc-default-deny-ingress',
        'rediacc-allow-intra-namespace',
        'rediacc-allow-proxy',
      ]) {
        const got = await kubectl(`-n ${NS} get networkpolicy ${np} --no-headers`);
        expect(got.code, `NetworkPolicy ${np}`).toBe(0);
      }

      // (3) the repo-namespace ValidatingAdmissionPolicy guard.
      const vap = await kubectl(
        'get validatingadmissionpolicy rediacc-repo-namespace-guard --no-headers'
      );
      expect(vap.code, vap.stderr).toBe(0);

      // (4) no-provisioner StorageClass: Retain + WaitForFirstConsumer. Read each field via jsonpath (compact, exact) — `-o json` pretty-prints with `": "` so a compact `"key":"value"` substring never matches.
      const scProvisioner = await kubectl(`get storageclass ${SC} -o jsonpath="{.provisioner}"`);
      expect(scProvisioner.stdout.trim()).toBe('kubernetes.io/no-provisioner');
      const scReclaim = await kubectl(`get storageclass ${SC} -o jsonpath="{.reclaimPolicy}"`);
      expect(scReclaim.stdout.trim()).toBe('Retain');
      const scVbm = await kubectl(`get storageclass ${SC} -o jsonpath="{.volumeBindingMode}"`);
      expect(scVbm.stdout.trim()).toBe('WaitForFirstConsumer');

      // (5)+(6) the declared volume's local PV bound to the PVC.
      expect(
        await poll(
          async () =>
            (await kubectl(`-n ${NS} get pvc data --no-headers`)).stdout.includes('Bound'),
          120_000
        )
      ).toBe(true);
      const pvcSc = await kubectl(`-n ${NS} get pvc data -o jsonpath="{.spec.storageClassName}"`);
      expect(pvcSc.stdout.trim()).toBe(SC);

      // (7) pod Running with the marker in the local PV. On an adopted cluster test 6 has already reseeded the parent marker, so accept either value.
      expect(await poll(() => podRunning(NS), 120_000)).toBe(true);
      expect(await marker(NS)).toMatch(
        adopted ? /^(original-data|parent-data-)/ : /^original-data$/
      );

      // Router contract: the exposed Service carries rediacc.cluster.
      const ann = await kubectl(
        `-n ${NS} get svc web -o jsonpath="{.metadata.annotations.rediacc\\.cluster}"`
      );
      expect(ann.stdout.trim()).toBe(CLUSTER);

      // (8) ROLE ConfigMap.
      const role = await kubectl(
        `-n ${NS} get configmap rediacc-role -o jsonpath="{.data.REDIACC_ROLE}"`
      );
      expect(role.stdout.trim()).toBe('primary');

      // (9) the declared secret landed as the labeled Opaque Secret + is seen in the pod (env transport end to end).
      const secret = await kubectl(
        `-n ${NS} get secret rediacc-env -o jsonpath="{.data.APP_SECRET}"`
      );
      expect(Buffer.from(secret.stdout.trim(), 'base64').toString()).toBe(APP_SECRET_VALUE);
      const seen = await kubectl(`-n ${NS} exec deploy/web -- printenv APP_SECRET`);
      expect(seen.stdout.trim()).toBe(APP_SECRET_VALUE);
    });

    // The two canary fixture Deployments are removed after a failed 4b too, so a red run does not leave echo-stable and echo-canary behind. A passing 4b already removed them and cleared the flag.
    let canaryFixturesLive = false;
    test.afterEach(async () => {
      if (!canaryFixturesLive) return;
      canaryFixturesLive = false;
      await kubectl(
        `-n ${NS} delete deploy,svc ${CANARY_STABLE} ${CANARY_CANARY} --ignore-not-found --wait=true --timeout=60s`
      );
    });

    test('4b. canary split on the cluster: kube install started rediacc-router, routes.json carries the weighted service, Traefik splits 30/70 then 100/0', async () => {
      // PLAN-canary-on-clusters C3 (D4). The overlay rides `renet kube apply` (the command kube_apply builds, the transport `rdc repo canary` uses), stamped with the cluster so the router's annotation contract holds.
      const applyCanary = async (weight: number): Promise<void> => {
        const res = await w1.executeViaBridge(
          `sudo renet kube apply --mount-path ${CTRL_MOUNT} --namespace ${NS} --cluster ${CLUSTER} -f -`,
          undefined,
          { stdin: canaryManifest(weight) }
        );
        expect(res.code, `kube apply canary weight ${weight}: ${res.stderr}`).toBe(0);
      };
      type RouterHttp = { routers?: Record<string, unknown>; services?: Record<string, unknown> };
      const daemonId = `kube-${CLUSTER}-${NS}`;
      const stableService = `auto-${daemonId}-${CANARY_STABLE}`;
      // The last routes.json body that did not parse, so a malformed or non-JSON answer reads in the failure message as itself and not as "the router has not rewritten the route yet".
      let unparsedRoutes = 'none';
      const routes = async (): Promise<RouterHttp> => {
        const res = await w1.executeViaBridge(
          `curl -s http://127.0.0.1:${ROUTER_PORT}/routes.json`
        );
        try {
          unparsedRoutes = 'none';
          return (JSON.parse(res.stdout) as { http?: RouterHttp }).http ?? {};
        } catch {
          unparsedRoutes = res.stdout.slice(0, 300);
          return {};
        }
      };
      // [stable weight, canary weight] of the weighted split, or [] while the router has not rewritten the stable route yet.
      const weights = async (): Promise<number[]> => {
        const svc = (await routes()).services?.[stableService] as
          | { weighted?: { services?: { name: string; weight: number }[] } }
          | undefined;
        const parts = svc?.weighted?.services ?? [];
        const by = (suffix: string) => parts.find((p) => p.name === `${stableService}-${suffix}`);
        const stable = by('stable');
        const canary = by('canary');
        return stable && canary ? [stable.weight, canary.weight] : [];
      };
      const countAnswers = async (
        host: string,
        requests = CANARY_REQUESTS
      ): Promise<Partial<Record<string, number>>> => {
        // No shell variables: executeViaBridge relays through shells that expand them.
        const res = await w1.executeViaBridge(
          `seq ${requests} | xargs -I{} curl -s -m 5 -H "Host: ${host}" http://127.0.0.1/`,
          180_000
        );
        const counts: Partial<Record<string, number>> = {};
        for (const line of res.stdout.split('\n').map((l) => l.trim())) {
          if (line) counts[line] = (counts[line] ?? 0) + 1;
        }
        return counts;
      };

      canaryFixturesLive = true;
      await applyCanary(30);
      for (const app of [CANARY_STABLE, CANARY_CANARY]) {
        expect(
          await poll(async () => {
            const res = await kubectl(`-n ${NS} get pods -l app=${app} --no-headers`);
            return /\sRunning\s/.test(res.stdout);
          }, 180_000),
          `${app} pod Running`
        ).toBe(true);
      }

      // D3: the server-role kube install (test 1) left the router running on this control node.
      const active = await w1.executeViaBridge(
        'systemctl is-active rediacc-router 2>/dev/null || true'
      );
      expect(active.stdout.trim(), 'rediacc-router after kube install').toBe('active');

      // D2: the router found the ds-control kubeconfig and rewrote the stable route into the split.
      expect(
        await poll(async () => (await weights()).join(',') === '70,30', 90_000, 3_000),
        `weighted ${stableService} at 70/30; routes.json services: ${Object.keys((await routes()).services ?? {}).join(' ')}; unparsed routes.json: ${unparsedRoutes}`
      ).toBe(true);
      const httpRouter = (await routes()).routers?.[`${stableService}-http`] as
        | { rule?: string }
        | undefined;
      const host = /Host\(`([^`]+)`\)/.exec(httpRouter?.rule ?? '')?.[1] ?? '';
      expect(host, `http router of ${stableService}`).not.toBe('');

      // Traefik serves the router's routes on :80. A control node with no infra push runs none, so bring the proxy up with its default config.
      const traefikAnswers = async (): Promise<boolean> => {
        const res = await w1.executeViaBridge(
          `curl -s -m 5 -H "Host: ${host}" http://127.0.0.1/ || true`
        );
        return [CANARY_STABLE, CANARY_CANARY].includes(res.stdout.trim());
      };
      if (!(await traefikAnswers())) {
        const up = await w1.executeViaBridge(
          'sudo renet proxy init && sudo renet proxy up',
          300_000
        );
        expect(up.code, `renet proxy up: ${(up.stderr + up.stdout).slice(-700)}`).toBe(0);
      }
      expect(await poll(() => traefikAnswers(), 120_000, 3_000), `Traefik routes ${host}`).toBe(
        true
      );

      // 30% plus or minus 10 points of the canary (statistical bound, plan Risks).
      const at30 = await countAnswers(host);
      process.stdout.write(`[suite15 canary weight 30] ${JSON.stringify(at30)}\n`);
      const canary30 = at30[CANARY_CANARY] ?? 0;
      expect((at30[CANARY_STABLE] ?? 0) + canary30, `answers at 30: ${JSON.stringify(at30)}`).toBe(
        CANARY_REQUESTS
      );
      expect(canary30, `canary share at 30: ${JSON.stringify(at30)}`).toBeGreaterThanOrEqual(
        CANARY_REQUESTS * 0.2
      );
      expect(canary30, `canary share at 30: ${JSON.stringify(at30)}`).toBeLessThanOrEqual(
        CANARY_REQUESTS * 0.4
      );

      // The flip: weight 100 sends every request to the canary.
      await applyCanary(100);
      expect(
        await poll(async () => (await weights()).join(',') === '0,100', 90_000, 3_000),
        `weighted ${stableService} at 0/100`
      ).toBe(true);
      // Traefik polls the router every 5 s (providers.http.pollInterval), so the flip reaches it after routes.json does: counting at once measured the previous 70/30 split (60 canary of 200, 2026-12-02). Wait for a short probe to answer canary only, then count.
      const canaryOnly = async (): Promise<boolean> => {
        const probe = await countAnswers(host, 10);
        return (probe[CANARY_CANARY] ?? 0) === 10;
      };
      expect(await poll(() => canaryOnly(), 60_000, 3_000), `Traefik applied weight 100`).toBe(
        true
      );
      const at100 = await countAnswers(host);
      process.stdout.write(`[suite15 canary weight 100] ${JSON.stringify(at100)}\n`);
      expect(at100[CANARY_CANARY] ?? 0, `answers at 100: ${JSON.stringify(at100)}`).toBe(
        CANARY_REQUESTS
      );

      // Leave the namespace as test 4 built it: the fork (test 6) and teardown (test 10) assert on it.
      const del = await kubectl(
        `-n ${NS} delete deploy,svc ${CANARY_STABLE} ${CANARY_CANARY} --ignore-not-found --wait=true --timeout=60s`
      );
      expect(del.code, `canary cleanup: ${del.stderr}`).toBe(0);
      canaryFixturesLive = false;
    });

    test('5. F5 hazard: stock k3s local-path is the DEFAULT SC; the rediacc SC is not', async () => {
      // The PVC MUST name the rediacc SC or it is silently adopted by local-path (the default), escaping the forkable per-volume LUKS image. Assert the default-SC layout that makes the hazard real, and that our PVC bound to the rediacc SC rather than local-path.
      const defaultSc = await kubectl(
        `get sc -o jsonpath='{.items[?(@.metadata.annotations.storageclass\\.kubernetes\\.io/is-default-class=="true")].metadata.name}'`
      );
      expect(defaultSc.stdout).toContain('local-path');
      expect(defaultSc.stdout).not.toContain(SC);
    });

    test('6. `repository fork` on a kube repo: folder+volumes cloned, own namespace, ROLE=fork, secrets scrubbed (F1, design 06 §3)', async () => {
      // F1 (P4): the kube arm of `repo fork`, which RETIRES the old CT-11 refusal. The parent's PLACEMENT selects the engine — there is no runtime flag. ONE reflink of the repo folder clones the manifests AND every per-volume LUKS image (repos/<repo>/volumes/<pvc>.img is kept mount-boundary-free precisely
      // so the folder forks as a single unit = one snapshot spanning the repo's
      // volumes). The fork then deploys as its OWN repo: its own name → its own
      // namespace, manifests re-rendered to it, ROLE=fork, and its namespace scrubbed
      // fork-empty (F6 at namespace scope, via KubeRuntime.Fork). SEED a value only the PARENT could have written. This is what makes the clone PROVABLE: the app's entrypoint writes 'original-data' whenever the marker file is empty, so a fork whose volume was freshly provisioned (rather than carrying the parent's cloned LUKS image) would ALSO read 'original-data' — the two are
      // indistinguishable. A unique value the fork's own pod would never write is the only assertion that proves the DATA rode the reflink. (Live-caught: the first version of this test could not tell a clone from a fresh volume, and passed
      // while the parent's writes were in fact never reaching the clone.)
      // Adopted standing fork → skip seed+fork; the lineage proof degrades gracefully: parent and fork still carry the SAME seeded value from the original fork (nothing writes the marker after it), which a fresh volume could not reproduce.
      const forkStanding =
        adopted &&
        (await kubectl(`get ns ${FORK_REPO} --no-headers`)).code === 0 &&
        (await podRunning(FORK_REPO));
      const seeded = forkStanding ? await marker(NS) : `parent-data-${Date.now()}`;
      if (!forkStanding) {
        const seed = await kubectl(
          `-n ${NS} exec deploy/web -- sh -c "echo ${seeded} > /data/marker.txt"`
        );
        expect(seed.code, `seed parent marker: ${seed.stderr}`).toBe(0);
        expect(await marker(NS)).toBe(seeded);

        const forkLicence = await installRepoLicence(w1.executeViaBridge.bind(w1), {
          repositoryGuid: FORK_REPO,
          kind: 'fork',
          grandGuid: REPO,
          datastorePath: DATA_MOUNT,
        });
        expect(forkLicence.code, `fork licence: ${forkLicence.stdout}${forkLicence.stderr}`).toBe(
          0
        );
        const fork = await w1.executeViaBridge(
          `sudo renet repository fork --name ${REPO} --tag ${FORK_REPO} --datastore ${DATA_MOUNT} --network-id ${FORK_NET} --up`
        );
        expect(fork.code, `kube repo fork failed: ${(fork.stderr + fork.stdout).slice(-700)}`).toBe(
          0
        );
      }
      expect(seeded).toMatch(/^parent-data-/);

      // The fork is its OWN repo → its own namespace.
      const forkNs = await kubectl(`get ns ${FORK_REPO} -o jsonpath="{.metadata.name}"`);
      expect(forkNs.stdout.trim()).toBe(FORK_REPO);

      // The DATA rode the reflink: the fork's volume carries the PARENT'S SEEDED value, which the fork's own entrypoint would never write. Wait for the pod to be exec-able first (Running is set before the entrypoint's first read completes).
      expect(await poll(() => podRunning(FORK_REPO))).toBe(true);
      expect(await poll(async () => (await marker(FORK_REPO)).length > 0)).toBe(true);
      expect(await marker(FORK_REPO)).toBe(seeded);

      // ROLE=fork — a fork must never boot claiming primary (02 §1.2 effect isolation).
      const role = await kubectl(
        `-n ${FORK_REPO} get configmap rediacc-role -o jsonpath="{.data.REDIACC_ROLE}"`
      );
      expect(role.stdout.trim()).toBe('fork');

      // F6 at NAMESPACE scope — asserted so it can actually FAIL for the right reason. A bare "the fork's secret is empty" check is unfalsifiable: it also passes when the kubectl call simply fails (missing namespace, broken exec), and it never shows the fork's WORKLOAD is free of the parent's material. So prove absence END TO END, on a channel already proven live: the marker read
      // above establishes that exec into the fork's pod WORKS, so an empty APP_SECRET here is a real absence rather than a failed command. The parent's pod DOES see this value (test 4), which is what makes the fork's not seeing it meaningful.
      const forkEnvVar = await kubectl(`-n ${FORK_REPO} exec deploy/web -- printenv APP_SECRET`);
      expect(forkEnvVar.stdout.trim()).not.toBe(APP_SECRET_VALUE);
      expect(forkEnvVar.stdout.trim()).toBe('');
      // ...and the Secret object itself carries none of the parent's material.
      const forkSecret = await kubectl(
        `-n ${FORK_REPO} get secret rediacc-env -o jsonpath="{.data.APP_SECRET}"`
      );
      expect(forkSecret.stdout.trim()).toBe('');

      // The PARENT is untouched: its seeded data, its secret, AND its role survive. The parent staying `primary` is what makes the fork's `fork` above a real distinction rather than a value that happens to be written everywhere.
      expect(await marker(NS)).toBe(seeded);
      const parentSecret = await kubectl(
        `-n ${NS} get secret rediacc-env -o jsonpath="{.data.APP_SECRET}"`
      );
      expect(Buffer.from(parentSecret.stdout.trim(), 'base64').toString()).toBe(APP_SECRET_VALUE);
      const parentRole = await kubectl(
        `-n ${NS} get configmap rediacc-role -o jsonpath="{.data.REDIACC_ROLE}"`
      );
      expect(parentRole.stdout.trim()).toBe('primary');
    });

    test('7. CSI dynamic PVC: pod-triggered WFFC provisioning binds a per-datastore CSI volume + marker persists', async () => {
      // spec 09 §12 e2e item 1: a PVC on the DYNAMIC per-datastore CSI class (rediacc-csi-<ds>, WaitForFirstConsumer) is provisioned only once a consuming pod schedules; the pod writes a marker into the CSI volume. KEEP iteration: a prior run (or a mid-battery failure) may have left battery residue standing — pre-clean so the battery is re-entrant.
      if (KEEP) {
        await csiCleanup(
          ['csi-writer', 'csi-restored', 'csi-cloned', 'csi-toobig-pod'],
          ['csi-dyn', 'csi-restore', 'csi-clone', 'csi-toobig']
        );
        await kubectl(
          `-n ${NS} delete volumesnapshot csi-snap --ignore-not-found --wait=true --timeout=60s`
        );
      }
      const pvcRes = await kubectlApply(csiPvc('csi-dyn'));
      expect(pvcRes.code, `apply csi-dyn pvc: ${pvcRes.stderr}`).toBe(0);
      const podRes = await kubectlApply(csiPod('csi-writer', 'csi-dyn', 'csi-original'));
      expect(podRes.code, `apply csi-writer pod: ${podRes.stderr}`).toBe(0);
      // WFFC: the PVC binds only after the pod schedules onto the datastore node.
      expect(await poll(() => pvcBound(NS, 'csi-dyn'), 120_000)).toBe(true);
      expect(await poll(() => namedPodRunning(NS, 'csi-writer'), 120_000)).toBe(true);
      // The bound PV is a real csi.rediacc.io volume, not stock local-path.
      const volName = await kubectl(`-n ${NS} get pvc csi-dyn -o jsonpath="{.spec.volumeName}"`);
      const drv = await kubectl(
        `get pv ${shellQuote(volName.stdout.trim())} -o jsonpath="{.spec.csi.driver}"`
      );
      expect(drv.stdout.trim()).toBe('csi.rediacc.io');
      // The marker the pod seeded is present in the CSI volume.
      expect(await poll(async () => (await podMarker(NS, 'csi-writer')).length > 0)).toBe(true);
      expect(await podMarker(NS, 'csi-writer')).toBe('csi-original');
      await csiAssertPresent(NS, 'csi-dyn');
    });

    test('8. CSI VolumeSnapshot restore is point-in-time (snapshot precedes the 2nd write)', async () => {
      // spec 09 §12 e2e item 2. Snapshot csi-dyn (holding only 'csi-original'), THEN write a 2nd marker, THEN restore the snapshot into a new PVC. The restored volume must carry the 1st marker and NOT the 2nd — that is what proves point-in-time restore rather than copy-of-latest (same falsifiability discipline as test 6's secret check).
      const snapYaml = `apiVersion: snapshot.storage.k8s.io/v1
kind: VolumeSnapshot
metadata:
  name: csi-snap
  namespace: ${NS}
spec:
  volumeSnapshotClassName: ${VSCLASS}
  source:
    persistentVolumeClaimName: csi-dyn
`;
      expect((await kubectlApply(snapYaml)).code).toBe(0);
      expect(
        await poll(
          async () =>
            (
              await kubectl(
                `-n ${NS} get volumesnapshot csi-snap -o jsonpath="{.status.readyToUse}"`
              )
            ).stdout.trim() === 'true',
          120_000
        )
      ).toBe(true);
      // Second write AFTER the snapshot.
      const w2 = await kubectl(
        `-n ${NS} exec csi-writer -- sh -c "echo csi-second > /data/marker.txt"`
      );
      expect(w2.code, w2.stderr).toBe(0);
      expect(await podMarker(NS, 'csi-writer')).toBe('csi-second');
      // Restore the snapshot into a fresh PVC via dataSource, boot a pod on it.
      const restoreDs = `  dataSource:
    name: csi-snap
    kind: VolumeSnapshot
    apiGroup: snapshot.storage.k8s.io
`;
      expect((await kubectlApply(csiPvc('csi-restore', restoreDs))).code).toBe(0);
      expect((await kubectlApply(csiPod('csi-restored', 'csi-restore'))).code).toBe(0);
      expect(await poll(() => namedPodRunning(NS, 'csi-restored'), 120_000)).toBe(true);
      // Point-in-time: the restore carries the pre-snapshot marker, not the later write.
      expect(await poll(async () => (await podMarker(NS, 'csi-restored')).length > 0)).toBe(true);
      expect(await podMarker(NS, 'csi-restored')).toBe('csi-original');
      await csiAssertPresent(NS, 'csi-restore');
    });

    test('9. CSI clone (PVC→PVC dataSource) is independent of its parent', async () => {
      // spec 09 §12 e2e item 3. Clone csi-dyn into a new PVC, write into the CLONE, and assert the PARENT is unchanged — divergence proof in both directions.
      const cloneDs = `  dataSource:
    name: csi-dyn
    kind: PersistentVolumeClaim
`;
      expect((await kubectlApply(csiPvc('csi-clone', cloneDs))).code).toBe(0);
      expect((await kubectlApply(csiPod('csi-cloned', 'csi-clone'))).code).toBe(0);
      expect(await poll(() => namedPodRunning(NS, 'csi-cloned'), 120_000)).toBe(true);
      // The clone starts as a copy of the parent's CURRENT content ('csi-second').
      expect(await poll(async () => (await podMarker(NS, 'csi-cloned')).length > 0)).toBe(true);
      expect(await podMarker(NS, 'csi-cloned')).toBe('csi-second');
      // Write into the clone; the parent must NOT see it (independence).
      const wc = await kubectl(
        `-n ${NS} exec csi-cloned -- sh -c "echo clone-only > /data/marker.txt"`
      );
      expect(wc.code, wc.stderr).toBe(0);
      expect(await podMarker(NS, 'csi-cloned')).toBe('clone-only');
      expect(await podMarker(NS, 'csi-writer')).toBe('csi-second');
      await csiAssertPresent(NS, 'csi-clone');
    });

    test('9b. CSI negative: an oversize PVC stays Pending with a teaching event; battery cleans up', async () => {
      // spec 09 §12 e2e item 7 (negative battery, cheap slice). A PVC far larger
      // than the datastore + a consumer pod: WFFC provisioning must NOT succeed;
      // the PVC stays Pending and surfaces a scheduling/capacity/provisioning event.
      const bigYaml = `apiVersion: v1
kind: PersistentVolumeClaim
metadata:
  name: csi-toobig
  namespace: ${NS}
spec:
  accessModes: [ReadWriteOnce]
  storageClassName: ${CSI_SC}
  resources:
    requests:
      storage: 900Ti
`;
      expect((await kubectlApply(bigYaml)).code).toBe(0);
      expect((await kubectlApply(csiPod('csi-toobig-pod', 'csi-toobig'))).code).toBe(0);
      // A Bound oversize PVC would be the bug — it must NOT bind in a bounded wait.
      expect(await poll(() => pvcBound(NS, 'csi-toobig'), 30_000), 'oversize PVC bound').toBe(
        false
      );
      const phase = await kubectl(`-n ${NS} get pvc csi-toobig -o jsonpath="{.status.phase}"`);
      expect(phase.stdout.trim()).toBe('Pending');
      // A teaching event exists (falsifiable: an empty event stream fails here).
      const events = await kubectl(
        `-n ${NS} get events --field-selector involvedObject.name=csi-toobig-pod --no-headers`
      );
      expect(
        events.stdout.trim().length,
        'no scheduling/provisioning event for the oversize pod'
      ).toBeGreaterThan(0);

      // Tear the whole CSI battery down so test 10's no-leak assertion sees only the repo's own declared volume (reclaimPolicy Delete removes the .img).
      await csiCleanup(
        ['csi-writer', 'csi-restored', 'csi-cloned', 'csi-toobig-pod'],
        ['csi-dyn', 'csi-restore', 'csi-clone', 'csi-toobig']
      );
      await kubectl(
        `-n ${NS} delete volumesnapshot csi-snap --ignore-not-found --wait=true --timeout=60s`
      );
    });

    test('R9. pulls route through the zot mirror (containerd wired + zot serves the image)', async () => {
      // Placed LAST: an auxiliary cache-integration assert must not mask the primary coverage above (.serial skips everything after a failure — learned when this assert hid the whole CSI battery for six runs).
      //
      // The zot journal cannot prove a serve: renet configures zot at log level "warn" (pkg/kube/registry/zot.go), so a SUCCESSFUL serve logs nothing and only failing syncs appear. The assertions are therefore on observable behavior:
      // (1) k3s ingested the wiring: its generated containerd config names the mirror endpoint. NOTE the relocated data-dir: this cluster's k3s lives INSIDE the control datastore (the image IS the cluster), so the agent tree is under the mount, not /var/lib/rancher;
      // (2) zot serves a manifest-list image within a bound, and lists it in the catalog;
      // (3) the repeat GET is served from the cache: fast, with no new line of any level in the zot journal (a readable journal is asserted first, so an empty read cannot pass as zero lines);
      // (4) after the pod smoke below, the blob store holds the committed index for the image.
      const containerdCfg = await w1.executeViaBridge(
        `sudo grep -rl '127.0.0.1:5000' ${CTRL_MOUNT}/.rediacc/k3s/data/agent/etc/containerd/ 2>/dev/null | head -5; true`
      );
      expect(
        containerdCfg.stdout.trim(),
        'k3s generated no containerd config referencing the mirror — registries.yaml was not ingested'
      ).not.toBe('');
      const manifestGet = `curl -s --max-time 60 -o /dev/null -w '%{http_code} %{time_total}' -H 'Accept: application/vnd.docker.distribution.manifest.list.v2+json, application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.v2+json' http://127.0.0.1:5000/v2/library/busybox/manifests/1.36; true`;
      const serve = await w1.executeViaBridge(manifestGet);
      expect(
        serve.stdout.trim().split(' ')[0],
        `zot manifest GET for library/busybox:1.36 did not return 200 within 60s (got '${serve.stdout.trim() || 'HANG/timeout'}')`
      ).toBe('200');
      const catalog = await w1.executeViaBridge(
        `curl -s --max-time 15 http://127.0.0.1:5000/v2/_catalog; true`
      );
      expect(
        catalog.stdout,
        `zot catalog does not list library/busybox: ${catalog.stdout.trim().slice(0, 200) || 'EMPTY'}`
      ).toContain('library/busybox');
      // `wc -l` alone would make the pipeline status wc's, so an unreadable journal (a sudo failure, a wrong unit) would count 0 before and after and the equality below would pass without proving a cache hit. pipefail plus an active-unit check and a numeric count close that.
      const zotUnit = await w1.executeViaBridge(`systemctl is-active rediacc-zot; true`);
      expect(zotUnit.stdout.trim(), 'the rediacc-zot unit is not active').toBe('active');
      const zotJournalLines = async (): Promise<string> => {
        const res = await w1.executeViaBridge(
          `bash -c 'set -o pipefail; sudo journalctl -u rediacc-zot --no-pager -q | wc -l'`
        );
        expect(res.code, `zot journal unreadable: ${res.stderr.slice(-200)}`).toBe(0);
        expect(res.stdout.trim(), 'zot journal line count is not a number').toMatch(/^\d+$/);
        return res.stdout.trim();
      };
      const journalBefore = await zotJournalLines();
      const repeat = await w1.executeViaBridge(manifestGet);
      expect(
        repeat.stdout.trim().split(' ')[0],
        `repeat manifest GET did not return 200 (got '${repeat.stdout.trim() || 'HANG/timeout'}')`
      ).toBe('200');
      expect(
        Number.parseFloat(repeat.stdout.trim().split(' ')[1] ?? ''),
        'repeat manifest GET took 5s or more: it was not served from the cache'
      ).toBeLessThan(5);
      const journalAfter = await zotJournalLines();
      expect(
        journalAfter,
        'the repeat GET added zot journal lines: it triggered an upstream sync instead of a cache hit'
      ).toBe(journalBefore);
      // Smoke: a pod pulling through the wired runtime still comes Ready.
      const probe = `{"spec":{"securityContext":{"runAsNonRoot":true,"runAsUser":65534,"seccompProfile":{"type":"RuntimeDefault"}},"containers":[{"name":"zotprobe","image":"busybox:1.36","imagePullPolicy":"Always","command":["sleep","30"],"securityContext":{"allowPrivilegeEscalation":false,"capabilities":{"drop":["ALL"]}}}]}}`;
      const run = await kubectl(
        `-n ${NS} run zotprobe --image=busybox:1.36 --overrides='${probe}' --restart=Never`
      );
      expect(run.code, `zotprobe create: ${run.stderr.slice(-200)}`).toBe(0);
      const ready = await kubectl(
        `-n ${NS} wait pod/zotprobe --for=condition=Ready --timeout=120s`
      );
      await kubectl(
        `-n ${NS} delete pod zotprobe --ignore-not-found --grace-period=1 --timeout=60s`
      );
      expect(ready.code, `zotprobe never Ready: ${ready.stderr.slice(-200)}`).toBe(0);
      // The blob store holds the committed index: the cache commits manifest lists, it does not only proxy them. The store root is read from the config zot runs with: kube_registry_up passes the bridge's datastore (`--datastore /mnt/rediacc` puts it at /mnt/rediacc/zot), so the /var/lib/rediacc/zot default is not where this cache lives (vm:check 2026-12-05 read the default and found no index).
      const zotConfig = await w1.executeViaBridge(`sudo cat ${WK_OPT_DIR}/zot/config.json`);
      expect(zotConfig.code, `zot config unreadable: ${zotConfig.stderr.slice(-200)}`).toBe(0);
      const zotRoot = (JSON.parse(zotConfig.stdout) as { storage?: { rootDirectory?: string } })
        .storage?.rootDirectory;
      expect(
        zotRoot !== undefined && isSafeAbsolutePath(zotRoot),
        `zot config storage.rootDirectory is not a plain absolute path: ${JSON.stringify(zotRoot)}`
      ).toBe(true);
      const committed = await w1.executeViaBridge(
        `sudo cat ${shellQuote(`${zotRoot}/library/busybox/index.json`)} 2>/dev/null; true`
      );
      // The 1.36 entry itself, by its ref-name annotation: a substring match would also pass for another tag such as 1.36.1.
      const committedTags = ((): string[] => {
        try {
          const index = JSON.parse(committed.stdout) as {
            manifests?: { annotations?: Record<string, string> }[];
          };
          return (index.manifests ?? []).map(
            (m) => m.annotations?.['org.opencontainers.image.ref.name'] ?? ''
          );
        } catch {
          return [];
        }
      })();
      expect(
        committedTags,
        'zot blob store has no committed index entry for library/busybox:1.36'
      ).toContain('1.36');
    });

    test('10. teardown: repository down (no leak) + cluster + datastores + dummy interface removed', async () => {
      test.skip(KEEP, 'KEEP_CLUSTER=1: cluster left standing for iteration');
      // BOTH repos come down: the FORK first, then the parent. Since F1 landed, test 6 creates a real fork — its own namespace with a RUNNING pod holding its own cloned per-volume LUKS mounts. Those are live holders of the data datastore, and a DATA-datastore release must never kill node processes, so the product (correctly) refuses the detach while they exist: the workload has to
      // be stopped before its storage is released. `repository down` on the fork deletes its namespace and releases its volumes; then the parent's does the same. `repository down` releases the per-volume LUKS mounts (CT-07 converge, no leak).
      const downFork = await w1.executeViaBridge(
        `sudo renet repository down --name ${FORK_REPO} --datastore ${DATA_MOUNT} --network-id ${FORK_NET}`
      );
      expect(downFork.code, `down ${FORK_REPO}: ${downFork.stderr}`).toBe(0);
      const down = await w1.executeViaBridge(
        `sudo renet repository down --name ${REPO} --datastore ${DATA_MOUNT} --network-id ${REPO_NET}`
      );
      expect(down.code, `down ${REPO}: ${down.stderr}`).toBe(0);
      // CT-07 no-leak, asserted DIRECTLY: `repository down` released every per-volume LUKS mount the product owns under the repo folder.
      expect(await repoVolumeMounts(), 'LUKS volume mounts leaked by repository down').toEqual([]);

      // What still holds the datastores is node-side residue no lifecycle verb clears: the CSI daemons the product itself started (#26 — the holder that actually blocks the release) and k3s's leftover containerd/kubelet kernel mounts (#20).
      await csiNodeDown(w1);
      await unwindSubmounts(w1, DATA_MOUNT);
      // Detach as a bounded CONVERGENCE poll: kubelet/containerd release their mounts asynchronously after pod/namespace deletion, so a just-torn-down node can hold the datastore for a few more seconds.
      // The product correctly refuses while holders exist (no lazy unmount);
      // the test retries within a bound instead of racing it — observed live: a detach refused at T+0 succeeded seconds later.
      expect(
        await poll(async () => w1.isSuccess(await w1.datastoreDetach(DATA_DS)), 60_000, 5_000),
        `${DATA_DS} detach did not converge within 60s — holders never drained`
      ).toBe(true);
      expect(
        w1.isSuccess(await w1.kubeUninstall({ mountPath: CTRL_MOUNT, networkId: CTRL_NET }))
      ).toBe(true);
      await unwindSubmounts(w1, CTRL_MOUNT);
      expect(
        await poll(async () => w1.isSuccess(await w1.datastoreDetach(CTRL_DS)), 60_000, 5_000),
        `${CTRL_DS} detach did not converge within 60s — holders never drained`
      ).toBe(true);
      // The per-cluster dummy interface is removed on uninstall.
      const iface = await w1.executeViaBridge(
        `ip link show rdk${CTRL_NET} 2>/dev/null && echo PRESENT || echo GONE`
      );
      expect(iface.stdout).toContain('GONE');
    });
  });
