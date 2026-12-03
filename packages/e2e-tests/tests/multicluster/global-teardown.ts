import { ALL_CLUSTERS, makeRunner } from './support';

/**
 * Global teardown of the local-only multi-cluster suite (box M1): destroys every `mc-*` cluster the
 * run declared, whatever the verdict, so a red run never leaves three clusters of VMs holding the
 * host's memory. `KEEP_CLUSTER=1` keeps them for an iteration (never set it beside another run).
 * A destroy that fails is printed and the next one still runs; the plan's M6 closes with `virsh
 * -c qemu:///system list --all` showing no `mc-*` VM.
 */
export default async function globalTeardown(): Promise<void> {
  if (process.env.KEEP_CLUSTER === '1') return;
  const runner = makeRunner();
  const { json } = await runner.runJson<{ name: string }[]>(['cluster', 'status']);
  const declared = new Set((Array.isArray(json) ? json : []).map((c) => c.name));
  for (const cluster of ALL_CLUSTERS) {
    if (!declared.has(cluster)) continue;
    const res = await runner.run(['cluster', 'destroy', cluster, '--force']);
    if (res.code !== 0) {
      console.error(
        `multicluster teardown: destroy ${cluster} exited ${res.code}: ${res.stderr.slice(-400)}`
      );
    }
  }
}
