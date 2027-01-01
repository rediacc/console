/**
 * Which machines a cluster or datastore command reaches, for the one question whether all of them are test VMs of the ops
 * fleet (utils/ops-vm.ts). There the rule that an agent needs a person's opt-in for these commands does not apply, as the
 * grand-repo rule does not.
 *
 * The answer is yes only when every machine is known and every one has an address of the fleet in this config. So a command
 * that is not in the table is never one: `cluster create`, `scale`, `fork` and `migrate` make machines, or reach another
 * place, that nobody can name beforehand. Names prove nothing, and neither does an environment variable.
 */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import { isOpsVmMachine } from '../../utils/ops-vm.js';
import { configService } from '../config/config-resources.js';

/** The arguments of a command, by name. */
type Args = Readonly<Record<string, unknown>>;

/** What a command names. An entry that is undefined is one it names nowhere: then nobody can tell. */
interface Reach {
  machines?: (string | undefined)[];
  clusters?: (string | undefined)[];
  /**
   * `anywhere`: the datastore can be detached, and then the machine that held it last counts. One of kind `local` lies on the machine that
   * the config names for it, so that one counts as well, and alone for a datastore that was never attached.
   */
  datastore?: { ref: string | undefined; anywhere?: boolean };
}

const text = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined;

const optional = (value: unknown): string[] => (value === undefined ? [] : [String(value)]);

const ofCluster = (_params: Args, at: Args): Reach => ({ clusters: [text(at.cluster)] });
const ofDatastore = (_params: Args, at: Args): Reach => ({
  datastore: { ref: text(at.datastore) },
});

const REACH: Readonly<Record<string, (params: Args, positionals: Args) => Reach>> = {
  'cluster destroy': ofCluster,
  'cluster snapshot create': ofCluster,
  'cluster join': (params, at) => ({
    machines: [text(at.machine)],
    clusters: [text(params.cluster)],
  }),
  'cluster evict': (_params, at) => ({ machines: [text(at.machine)] }),
  'datastore create': (params) => ({
    machines: [text(params.machine)],
    clusters: optional(params.cluster),
  }),
  'datastore attach': (params, at) => ({
    machines: [text(params.to)],
    datastore: { ref: text(at.datastore), anywhere: true },
  }),
  'datastore fork': (params, at) => ({
    machines: optional(params['attach-to']),
    datastore: { ref: text(at.datastore) },
  }),
  'datastore detach': ofDatastore,
  'datastore delete': ofDatastore,
  'datastore resize': ofDatastore,
  'datastore snapshot create': ofDatastore,
};

/** The machines of a cluster; undefined in it for each node that has no entry in the config. */
function clusterMachines(config: RdcConfig, name: string | undefined): (string | undefined)[] {
  const cluster = name === undefined ? undefined : config.resources?.clusters?.[name];
  if (!cluster) return [undefined];
  const members = Object.entries(config.resources?.machines ?? {})
    .filter(([, machine]) => machine.cluster?.cluster === name)
    .map(([machine]) => machine);
  const nodes = cluster.pools.reduce((sum, pool) => sum + pool.count, 0);
  const missing = Array.from({ length: Math.max(nodes - members.length, 0) }, () => undefined);
  return [...members, ...optional(cluster.controlNode), ...missing];
}

type Datastore = NonNullable<NonNullable<RdcConfig['resources']>['datastores']>[string];

/** The machine that a datastore of kind `local` lies on, for a command that can meet it detached. */
const homeOf = ({ backend }: Datastore, anywhere: boolean): string | undefined =>
  anywhere && backend.kind === 'local' ? backend.machine : undefined;

function datastoreMachines(
  config: RdcConfig,
  { ref, anywhere = false }: NonNullable<Reach['datastore']>
): (string | undefined)[] {
  const datastore = ref === undefined ? undefined : config.resources?.datastores?.[ref];
  if (ref === undefined || !datastore) return [undefined];
  const state = config.state?.datastores?.[ref];
  const holder = state?.attachedTo ?? (anywhere ? state?.lastHolder : undefined);
  const home = homeOf(datastore, anywhere);
  return datastore.cluster === undefined
    ? [holder ?? home, ...optional(home)]
    : // Its pool lies on every node, so an attach needs no holder besides them.
      [...clusterMachines(config, datastore.cluster), ...(anywhere ? optional(holder) : [holder])];
}

/** The cluster of a machine counts with it: its other nodes notice when it joins or leaves. */
function machineAndItsCluster(config: RdcConfig, name: string | undefined): (string | undefined)[] {
  const cluster = name === undefined ? undefined : config.resources?.machines?.[name]?.cluster;
  return cluster ? [name, ...clusterMachines(config, cluster.cluster)] : [name];
}

/** Whether every machine that `pathKey` reaches with these arguments is a test VM of the ops fleet. */
export async function reachesOnlyOpsVms(
  pathKey: string,
  params: Args,
  positionals: Args
): Promise<boolean> {
  if (!Object.hasOwn(REACH, pathKey)) return false;
  const config = await configService.getCurrent();
  if (!config) return false;
  const { machines = [], clusters = [], datastore } = REACH[pathKey](params, positionals);
  const reached = [
    ...machines.flatMap((name) => machineAndItsCluster(config, name)),
    ...clusters.flatMap((name) => clusterMachines(config, name)),
    ...(datastore ? datastoreMachines(config, datastore) : []),
  ];
  if (reached.length === 0) return false;
  const judged = await Promise.all(reached.map((name) => isOpsVmMachine(name)));
  return judged.every(Boolean);
}
