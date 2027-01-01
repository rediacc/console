/**
 * Whether the backup units on a machine are still what this config would write there. An older rdc wrote them, or the strategy
 * has changed since: nothing says so, and the units run on in their old form. Only the settings that matter are compared.
 */

import { createHash } from 'node:crypto';
import type { SFTPClient } from '../../remote/sftp/index.js';
import { configService } from '../config/config-resources.js';
import { machineConnections } from '../machine/machine-connection.js';
import { readSSHKey } from '../renet/renet-execution.js';
import { REMOTE_RENET_PATH } from '../renet/renet-provisioner.js';
import { withoutEmptyDatastores } from './backup-schedule-empty.js';
import {
  computeDesiredUnits,
  type DesiredUnit,
  listRemoteUnitPaths,
  parseStrategyFromPath,
  resolveMachineCpuCount,
} from './backup-schedule-reconcile.js';
import {
  enabledStrategiesOf,
  readRecordedScheduleOrigins,
  scheduleOwnerRefusal,
} from './backup-schedule-repo-change.js';
import { scheduleSliceOf } from './backup-schedule-slice.js';
import { machineUnitSpecs } from './backup-schedule-targets.js';
import { expectedAccountServerOrigin } from './backup-store-universe.js';

/** Comments, empty lines and the description say nothing about what a unit does. */
const SAYS_NOTHING = /^\s*(?:[#;]|$|Description=)/;

/** One value without the order of its options: `--a 1 --b 2` is `--b 2 --a 1`. */
const settled = (value: string): string =>
  value
    .trim()
    .split(/\s+(?=--)/)
    .sort((a, b) => a.localeCompare(b))
    .join(' ');

/** What a unit file sets, as one text. The order of the settings goes, and the order of the values of one setting stays. */
export function meaningOfUnit(content: string): string {
  const values = new Map<string, string[]>();
  let section = '';
  for (const line of content.split('\n')) {
    if (SAYS_NOTHING.test(line)) continue;
    const text = line.trim();
    if (text.startsWith('[')) {
      section = text;
      continue;
    }
    const [name, ...rest] = text.split('=');
    const key = `${section}${name.trim()}`;
    values.set(key, [...(values.get(key) ?? []), settled(rest.join('='))]);
  }
  return [...values]
    .map(([key, all]) => `${key}=${all.join('\n')}`)
    .sort((a, b) => a.localeCompare(b))
    .join('\n');
}

const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex');

/** The lines of an env file in one order. The machine makes the same of its own file, so no credential leaves it. */
const meaningOfEnv = (content: string): string => {
  const lines = content.split('\n').filter((line) => line !== '' && !line.startsWith('#'));
  return sha256(
    [...lines]
      .sort((a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)))
      .map((line) => `${line}\n`)
      .join('')
  );
};

async function capture(sftp: SFTPClient, command: string): Promise<string> {
  let out = '';
  const code = await sftp.execStreaming(command, {
    onStdout: (data) => {
      out += data.toString();
    },
    onStderr: () => {},
  });
  if (code !== 0) throw new Error(`"${command.slice(0, 40)}" ended with ${code} on the machine`);
  return out;
}

const quoted = (path: string): string => `'${path.replaceAll("'", "'\\''")}'`;

/** The header `tail -v` puts before each file. */
const FILE = /^==> (.+) <==$/m;

/** What the machine has, by unit and kind of file, each as its meaning. */
async function deployed(sftp: SFTPClient): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  const nameOf = (path: string): string | undefined => {
    const file = parseStrategyFromPath(path);
    return file ? `${file.type} ${file.strategy}` : undefined;
  };
  const paths = await listRemoteUnitPaths(sftp);
  const env = paths.filter((path) => nameOf(path)?.startsWith('env '));
  const units = paths.filter((path) => nameOf(path) !== undefined && !env.includes(path));
  if (units.length > 0) {
    const text = await capture(sftp, `sudo tail -v -n +1 ${units.map(quoted).join(' ')}`);
    const [, ...parts] = text.split(FILE);
    for (let i = 0; i < parts.length; i += 2) {
      found.set(nameOf(parts[i]) ?? parts[i], meaningOfUnit(parts[i + 1]));
    }
  }
  for (const path of env) {
    const file = quoted(path);
    const hash = await capture(
      sftp,
      `sudo test -r ${file} && sudo cat ${file} | grep -v -e '^#' -e '^$' | LC_ALL=C sort | sha256sum`
    );
    found.set(nameOf(path) ?? path, hash.slice(0, 64));
  }
  return found;
}

function wanted(units: Iterable<DesiredUnit>): Map<string, string> {
  const all = new Map<string, string>();
  for (const unit of units) {
    all.set(`service ${unit.strategyName}`, meaningOfUnit(unit.serviceContent));
    if (unit.timerContent) all.set(`timer ${unit.strategyName}`, meaningOfUnit(unit.timerContent));
    if (unit.envFileContent) all.set(`env ${unit.strategyName}`, meaningOfEnv(unit.envFileContent));
  }
  return all;
}

/** The names of the units that differ, each once: changed, missing on the machine, or there without the config wanting it. */
export function unitsThatDiffer(
  want: ReadonlyMap<string, string>,
  have: ReadonlyMap<string, string>
): string[] {
  const files = [...new Set([...want.keys(), ...have.keys()])];
  const differ = files.filter((file) => want.get(file) !== have.get(file));
  return [...new Set(differ.map((file) => file.slice(file.indexOf(' ') + 1)))].sort((a, b) =>
    a.localeCompare(b)
  );
}

/**
 * The deployed units that `rdc backup schedule` would change, none when there is nothing to say: no units, units that another
 * config owns or whose owner nobody can prove, or a run that holds a part of the config only. Throws when the machine could not
 * be asked.
 */
export async function outdatedScheduleUnits(machineName: string): Promise<string[]> {
  if (await scheduleSliceOf(machineName)) return [];
  const [local, config] = await Promise.all([
    configService.getLocalConfig(),
    configService.getCurrent(),
  ]);
  const machine = local.machines[machineName];
  if (!machine || !config) return [];
  const key = local.sshPrivateKey ?? (await readSSHKey(local.ssh.privateKeyPath));
  const lease = await machineConnections.acquireFor(machine, key);
  try {
    const { sftp } = lease;
    // The two reads below answer "no units" when sudo is refused, so that is asked first.
    await capture(sftp, 'sudo true');
    const origin = expectedAccountServerOrigin();
    if (scheduleOwnerRefusal(await readRecordedScheduleOrigins(sftp), origin)) return [];
    // One without a destination that is on gets no unit, which `rdc backup schedule` says itself.
    const specs = machineUnitSpecs(
      await enabledStrategiesOf(machineName),
      config,
      machineName
    ).filter(({ strategy }) => strategy.destinations.some((one) => one.enabled !== false));
    const units = computeDesiredUnits(
      specs,
      REMOTE_RENET_PATH,
      await resolveMachineCpuCount(sftp),
      origin,
      // Without this answer every unit would seem to differ.
      (await capture(sftp, `${REMOTE_RENET_PATH} backup snapshot --help`)).includes('--store ')
    );
    const differ = unitsThatDiffer(wanted(units.values()), await deployed(sftp));
    if (differ.length === 0) return [];
    // The unit for a datastore without a repository may be there or not (withoutEmptyDatastores), so it is not outdated.
    const kept = await withoutEmptyDatastores(machineName, specs);
    const free = new Set(specs.filter((one) => !kept.includes(one)).map((one) => one.unitName));
    return differ.filter((unit) => !free.has(unit.replace(/\.verify$/, '')));
  } finally {
    lease.release();
  }
}
