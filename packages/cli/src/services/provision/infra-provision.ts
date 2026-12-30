/**
 * Infrastructure Provisioning Service
 *
 * Pushes machine infrastructure configuration to remote machines via SSH.
 * Calls `sudo renet proxy configure` which generates config.env,
 * router.env, and docker-compose.override.yml on the remote machine.
 * Also ensures Cloudflare DNS records for the machine subdomain.
 */

import { AsyncLocalStorage } from 'node:async_hooks';
import { WK_OPT_DIR } from '@rediacc/shared/config/well-known.generated';
import { t } from '../../i18n/index.js';
import { parentRepoName } from '../../remote/repository/index.js';
import { ERROR_CODES } from '../../types/errors.js';
import { EXIT_CODES, type InfraConfig, type MachineConfig } from '../../types/index.js';
import { CliExitError } from '../../utils/cli-exit-error.js';
import { shellQuote } from '../../utils/shell-quote.js';
import { configService } from '../config/config-resources.js';
import { machineNotFoundError } from '../config/machine-lookup.js';
import { outputService } from '../core/output.js';
import { setExitCode } from '../core/request-context.js';
import { pendingExitCode, runCommandJob } from '../jobs/command-job.js';
import { bindStepHandler, planStep } from '../jobs/steps.js';
import { machineConnections } from '../machine/machine-connection.js';
import { readSSHKey } from '../renet/renet-execution.js';
import {
  CloudflareDnsClient,
  CloudflareRefusedError,
  type DnsAction,
  isRefusal,
} from './cloudflare-dns.js';
import { infraPushFailed } from './infra-push-failed.js';
import { askAboutPrivateAddress } from './private-address.js';

/** See {@link PushInfraOptions.onRefusal}. */
type OnRefusal = 'stop' | 'warn';

interface PushInfraOptions {
  debug?: boolean;
  /**
   * What a refusal of Cloudflare means. `stop` (the default): the push does not begin with a token Cloudflare refuses,
   * and a refused record ends it with an exit code. `warn`: the push is a part of setting a machine or a cluster up,
   * which must not stay half done for a DNS answer, so it is said and the work goes on. A machine that has a token already,
   * or cannot be asked about it, keeps what it has: then the push is left out.
   */
  onRefusal?: OnRefusal;
}

/** The push that runs right now, told by its last step what Cloudflare refused. */
const currentPush = new AsyncLocalStorage<{ refused?: string }>();

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Build snake_case JSON payload for Go consumption.
 * Machine-level infra fields + config-level shared fields + machine name.
 */
export function buildInfraPayload(
  machineName: string,
  infra: InfraConfig,
  configLevel: { cfDnsApiToken?: string; certEmail?: string; team?: string }
): string {
  const payload: Record<string, unknown> = {};
  payload.machine_name = machineName;
  payload.team_name = configLevel.team ?? '';
  if (infra.publicIPv4) payload.public_ipv4 = infra.publicIPv4;
  if (infra.publicIPv6) payload.public_ipv6 = infra.publicIPv6;
  payload.private_address = infra.privateAddress; // left out of the JSON without one
  if (infra.baseDomain) payload.base_domain = infra.baseDomain;
  if (configLevel.certEmail) payload.cert_email = configLevel.certEmail;
  if (configLevel.cfDnsApiToken) payload.cf_dns_api_token = configLevel.cfDnsApiToken;
  if (infra.tcpPorts && infra.tcpPorts.length > 0) payload.tcp_ports = infra.tcpPorts;
  if (infra.udpPorts && infra.udpPorts.length > 0) payload.udp_ports = infra.udpPorts;
  return JSON.stringify(payload);
}

function logDnsAction(action: DnsAction, type: string, name: string, content: string): void {
  const key =
    `commands.config.infra.push.dns${action.charAt(0).toUpperCase() + action.slice(1)}` as const;
  outputService.info(t(key, { type, name, content }));
}

/**
 * The Cloudflare zone ID for the given base domain. It is asked every time and not kept in the config: the base domains of
 * one config's machines may lie in different zones.
 */
function resolveZoneId(client: CloudflareDnsClient, baseDomain: string): Promise<string> {
  outputService.info(t('commands.config.infra.push.dnsResolvingZone', { domain: baseDomain }));
  return client.getZoneId(baseDomain);
}

/** Why a machine gets no public DNS records, undefined when it gets them. Without a public domain none are wanted, so that is asked first. */
function whyNoDns(
  infra: InfraConfig,
  token: string | undefined
): 'local' | 'noToken' | 'noAddress' | undefined {
  if (!infra.baseDomain || infra.baseDomain.endsWith('.local')) return 'local';
  if (!token) return 'noToken';
  return infra.publicIPv4 ? undefined : 'noAddress';
}

/** Say before the push that it writes no DNS records. The step after the job skips them without a word, so this is said once. */
function sayNoDns(
  name: string,
  infra: InfraConfig,
  token: string | undefined,
  debug: boolean | undefined
): void {
  switch (whyNoDns(infra, token)) {
    case 'local':
      if (debug) outputService.info(t('commands.config.infra.push.dnsSkipLocal'));
      return;
    case 'noToken':
      outputService.warn(t('commands.config.infra.push.dnsSkipNoToken', { name }));
      return;
    case 'noAddress':
      outputService.warn(t('commands.config.infra.push.dnsSkipNoAddress', { name }));
      return;
    default:
  }
}

/**
 * Build DNS record list for a machine subdomain.
 */
function buildMachineDnsRecords(
  machineName: string,
  infra: InfraConfig
): { type: string; name: string; content: string }[] {
  const baseName = `${machineName}.${infra.baseDomain}`;
  const wildcardName = `*.${machineName}.${infra.baseDomain}`;

  const records: { type: string; name: string; content: string }[] = [
    { type: 'A', name: baseName, content: infra.publicIPv4! },
    { type: 'A', name: wildcardName, content: infra.publicIPv4! },
  ];
  if (infra.publicIPv6) {
    records.push(
      { type: 'AAAA', name: baseName, content: infra.publicIPv6 },
      { type: 'AAAA', name: wildcardName, content: infra.publicIPv6 }
    );
  }
  return records;
}

/** Tell the push that a record was refused. When it has been handed back there is no push to tell, and the step fails. */
function handOnRefusal(error: unknown, { onRefusal }: PushInfraOptions): void {
  const message = messageOf(error);
  const push = currentPush.getStore();
  if (push) push.refused = message;
  else if (onRefusal === 'stop') {
    throw new CliExitError(
      ERROR_CODES.INFRA_FAILED,
      t('commands.config.infra.push.dnsFailed', { message })
    );
  }
}

/**
 * Ensure Cloudflare DNS records exist for the machine subdomain.
 * Creates/updates: {machineName}.{baseDomain} and *.{machineName}.{baseDomain}
 */
async function ensureMachineDnsRecords(
  machineName: string,
  infra: InfraConfig,
  config: { cfDnsApiToken?: string },
  options: PushInfraOptions
): Promise<void> {
  if (whyNoDns(infra, config.cfDnsApiToken)) return;

  const client = new CloudflareDnsClient(config.cfDnsApiToken!);

  try {
    const zoneId = await resolveZoneId(client, infra.baseDomain!);
    const records = buildMachineDnsRecords(machineName, infra);

    for (const { type, name, content } of records) {
      const action = await client.ensureRecord(zoneId, type, name, content);
      logDnsAction(action, type, name, content);
    }
  } catch (error) {
    if (isRefusal(error)) handOnRefusal(error, options);
    outputService.warn(t('commands.config.infra.push.dnsError', { message: messageOf(error) }));
  }
}

/**
 * Ensure Cloudflare DNS wildcard records for a repo subdomain.
 * Creates: *.{repoName}.{machineName}.{baseDomain} A/AAAA records.
 * Called after `repo up` to enable auto-route DNS resolution.
 */
export async function ensureRepoDnsRecords(
  machineName: string,
  repoName: string,
  infra: InfraConfig,
  config: { cfDnsApiToken?: string }
): Promise<void> {
  if (!config.cfDnsApiToken) return;
  if (!infra.baseDomain || infra.baseDomain.endsWith('.local')) return;
  if (!infra.publicIPv4) return;

  const client = new CloudflareDnsClient(config.cfDnsApiToken);

  try {
    const zoneId = await resolveZoneId(client, infra.baseDomain);
    const wildcardName = `*.${parentRepoName(repoName)}.${machineName}.${infra.baseDomain}`;

    const action = await client.ensureRecord(zoneId, 'A', wildcardName, infra.publicIPv4);
    logDnsAction(action, 'A', wildcardName, infra.publicIPv4);

    if (infra.publicIPv6) {
      const action6 = await client.ensureRecord(zoneId, 'AAAA', wildcardName, infra.publicIPv6);
      logDnsAction(action6, 'AAAA', wildcardName, infra.publicIPv6);
    }
  } catch (error) {
    const message = messageOf(error);
    outputService.warn(t('commands.config.infra.push.dnsError', { message }));
  }
}

/**
 * Ensure Cloudflare DNS records for a cluster subdomain.
 * Creates: {clusterName}.{machineName}.{baseDomain} and
 * *.{clusterName}.{machineName}.{baseDomain} A/AAAA records, so the flat k8s
 * hostname scheme ({svc}--{ns}.{cluster}.{machine}.{baseDomain}) resolves under
 * one per-cluster wildcard (new cert/DNS only per cluster, never per namespace
 * or fork). Additive analog of ensureRepoDnsRecords; called after cluster create.
 */
export async function ensureClusterDnsRecords(
  machineName: string,
  clusterName: string,
  infra: InfraConfig,
  config: { cfDnsApiToken?: string }
): Promise<void> {
  if (!config.cfDnsApiToken) return;
  if (!infra.baseDomain || infra.baseDomain.endsWith('.local')) return;
  if (!infra.publicIPv4) return;

  const client = new CloudflareDnsClient(config.cfDnsApiToken);

  try {
    const zoneId = await resolveZoneId(client, infra.baseDomain);
    const clusterBase = `${clusterName}.${machineName}.${infra.baseDomain}`;
    const records: { type: string; name: string; content: string }[] = [
      { type: 'A', name: clusterBase, content: infra.publicIPv4 },
      { type: 'A', name: `*.${clusterBase}`, content: infra.publicIPv4 },
    ];
    if (infra.publicIPv6) {
      records.push(
        { type: 'AAAA', name: clusterBase, content: infra.publicIPv6 },
        { type: 'AAAA', name: `*.${clusterBase}`, content: infra.publicIPv6 }
      );
    }

    for (const { type, name, content } of records) {
      const action = await client.ensureRecord(zoneId, type, name, content);
      logDnsAction(action, type, name, content);
    }
  } catch (error) {
    const message = messageOf(error);
    outputService.warn(t('commands.config.infra.push.dnsError', { message }));
  }
}

/**
 * Delete every record under `suffix`. One that fails is named and the others are still deleted; the count is of the
 * records that are gone. A search that fails is thrown: nobody knows then what is left.
 */
async function deleteRecordsUnder(
  client: CloudflareDnsClient,
  zoneId: string,
  suffix: string
): Promise<number> {
  let deleted = 0;
  for (const { id, type, name } of await client.searchRecordsBySuffix(zoneId, suffix)) {
    try {
      await client.deleteRecord(zoneId, id);
      deleted += 1;
      outputService.info(t('commands.machine.deprovision.dnsDeleted', { type, name }));
    } catch (error) {
      const message = messageOf(error);
      outputService.warn(t('commands.machine.deprovision.dnsNotDeleted', { type, name, message }));
    }
  }
  return deleted;
}

/**
 * Remove all Cloudflare DNS records for a machine subdomain.
 * Deletes: {machineName}.{baseDomain}, *.{machineName}.{baseDomain},
 * and any repo-level wildcards (*.{repo}.{machineName}.{baseDomain}).
 * Returns the number of records that are gone.
 */
export async function removeMachineDnsRecords(
  machineName: string,
  infra: InfraConfig,
  config: { cfDnsApiToken?: string }
): Promise<number> {
  if (!config.cfDnsApiToken) return 0;
  if (!infra.baseDomain || infra.baseDomain.endsWith('.local')) return 0;

  const client = new CloudflareDnsClient(config.cfDnsApiToken);
  const zoneId = await resolveZoneId(client, infra.baseDomain);
  const suffix = `${machineName}.${infra.baseDomain}`;

  return deleteRecordsUnder(client, zoneId, suffix);
}

/**
 * Remove all Cloudflare DNS records for a cluster subdomain.
 * Deletes {clusterName}.{machineName}.{baseDomain},
 * *.{clusterName}.{machineName}.{baseDomain}, and any namespace/fork wildcards
 * under it (suffix match). Additive analog of removeMachineDnsRecords; called on
 * cluster destroy. Returns the number of records that are gone.
 */
export async function removeClusterDnsRecords(
  machineName: string,
  clusterName: string,
  infra: InfraConfig,
  config: { cfDnsApiToken?: string }
): Promise<number> {
  if (!config.cfDnsApiToken) return 0;
  if (!infra.baseDomain || infra.baseDomain.endsWith('.local')) return 0;

  const client = new CloudflareDnsClient(config.cfDnsApiToken);
  const zoneId = await resolveZoneId(client, infra.baseDomain);
  const suffix = `${clusterName}.${machineName}.${infra.baseDomain}`;

  return deleteRecordsUnder(client, zoneId, suffix);
}

/**
 * Upload the cached acme.json before the proxy starts (avoids re-requesting certs). The upload is a plain SSH write, so it runs on the client before the `infra-push` job starts; a failure never blocks the push.
 */
async function uploadCachedCerts(
  machine: Awaited<ReturnType<typeof configService.getLocalMachine>>,
  sshPrivateKey: string,
  baseDomain: string,
  debug: boolean | undefined
): Promise<void> {
  try {
    const lease = await machineConnections.acquireFor(machine, sshPrivateKey);
    try {
      const { uploadCertCacheViaConnection } = await import('../account/cert-cache.js');
      const uploaded = await uploadCertCacheViaConnection(lease.sftp, baseDomain, { debug });
      if (uploaded && debug) outputService.info(t('commands.config.infra.push.certCacheUploaded'));
    } finally {
      lease.release();
    }
  } catch {
    // Non-fatal: cert cache upload failure should not block push-infra
  }
}

/**
 * The success step of an infra push: the machine's Cloudflare DNS records, read from the config when the job finishes. The
 * push itself is told of a refusal while it runs. When it was handed back before, a refusal fails the step instead: it
 * stays owed, `rdc job wait` ends with its code, and a command that only passes by names it and keeps its own code.
 */
async function ensureMachineDns(machineName: string, onRefusal: OnRefusal): Promise<void> {
  const localConfig = await configService.getLocalConfig();
  const infra = localConfig.machines[machineName]?.infra;
  if (!infra) return;
  await ensureMachineDnsRecords(machineName, infra, localConfig, { onRefusal });
}

/**
 * A step planned by an rdc that did not know `onRefusal` warns, as that rdc did. Its ticket reads the same for a push and
 * for a setup, so nothing tells whether a failure would be right.
 */
bindStepHandler('ensureMachineDns', ({ machine, params }) =>
  ensureMachineDns(machine, params.onRefusal === 'stop' ? 'stop' : 'warn')
);

/**
 * The success step of a provision's setup job: push the infra config the previous step recorded. A failed push fails
 * the step, as the inline call aborted the command: the step is reported and stays pending for the next observer.
 */
bindStepHandler('pushProvisionedInfra', async ({ machine, params }) => {
  try {
    await pushInfraConfig(machine, { debug: params.debug === true, onRefusal: 'warn' });
  } catch (error) {
    throw new Error(infraPushFailed(machine, error), { cause: error });
  }
});

/**
 * What `renet proxy configure` writes the Cloudflare token to, and its lines: one that holds a token, one that leaves it
 * empty, and any that names it outside a comment. A line written by hand may be indented or begin with `export`.
 * What begins with `#` right after the sign is a value and no comment, so such a line is not judged.
 */
const ROUTER_SETTINGS = `${WK_OPT_DIR}/proxy/config.env`;
const TOKEN_IS = '^[[:space:]]*(export[[:space:]]+)?CF_DNS_API_TOKEN[[:space:]]*[=:][[:space:]]*';
const TOKEN_LINE = `${TOKEN_IS}["']?[^"'#[:space:]]`;
const EMPTY_LINE = `${TOKEN_IS}((""|'')([[:space:]]+#.*|[[:space:]]*))?$`;
const NAMING_LINE = '^([^#]*[^#A-Za-z0-9_])?CF_DNS_API_TOKEN([^A-Za-z0-9_]|$)';

/** The answers of the look at the router. sudo, the shell and SSH end with other codes when they fail. */
const HAS_TOKEN = 10;
const HAS_NONE = 11;

/**
 * Whether the machine's router holds a Cloudflare token, told by an exit code alone, so no value leaves the machine. It
 * has none only when every line that names one leaves it empty; a line in a form of its own is not judged.
 */
async function routerToken(
  machine: MachineConfig,
  sshPrivateKey: string
): Promise<'one' | 'none' | 'unknown'> {
  const file = shellQuote(ROUTER_SETTINGS);
  const script = [
    `[ -e ${file} ] || exit ${HAS_NONE}`,
    `grep -Eqs ${shellQuote(TOKEN_LINE)} ${file}`,
    `case $? in 0) exit ${HAS_TOKEN};; 1) ;; *) exit 1;; esac`,
    `grep -Es ${shellQuote(NAMING_LINE)} ${file} | grep -Evq ${shellQuote(EMPTY_LINE)}`,
    `[ $? -eq 1 ] && exit ${HAS_NONE}`,
    'exit 1',
  ].join('; ');
  try {
    const lease = await machineConnections.acquireFor(machine, sshPrivateKey);
    try {
      const code = await lease.sftp.execStreaming(`sudo -n sh -c ${shellQuote(script)}`, {});
      if (code === HAS_TOKEN) return 'one';
      return code === HAS_NONE ? 'none' : 'unknown';
    } finally {
      lease.release();
    }
  } catch {
    return 'unknown';
  }
}

/**
 * Ask Cloudflare about the token before the machine gets it, since the push replaces a token that may work. The answer covers reading only: whether the
 * token may also edit records shows when they are written, after the push.
 *
 * Without an answer (no internet here) the push goes on. Returns the sentence that says a refusal under `warn`.
 */
async function askAboutToken(
  machineName: string,
  infra: InfraConfig,
  token: string | undefined,
  onRefusal: OnRefusal
): Promise<string | undefined> {
  const domain = infra.baseDomain;
  if (!token || !domain || domain.endsWith('.local')) return;

  let reason: string;
  try {
    if (await new CloudflareDnsClient(token).mayReadZoneOf(domain)) return;
    const refusal = t('commands.config.infra.push.dnsNoZone', { domain });
    reason = t('commands.config.infra.push.reasonRefused', { refusal });
  } catch (error) {
    const message = messageOf(error);
    if (!isRefusal(error)) {
      outputService.warn(t('commands.config.infra.push.dnsNotAsked', { message }));
      return;
    }
    reason =
      error instanceof CloudflareRefusedError
        ? t('commands.config.infra.push.reasonRefused', { refusal: message })
        : t('commands.config.infra.push.reasonUnreadable', { message });
  }
  if (onRefusal === 'warn') return reason;
  throw new CliExitError(
    ERROR_CODES.INFRA_FAILED,
    t('commands.config.infra.push.tokenRefused', { reason, name: machineName })
  );
}

/** After a refusal in a setup: whether the machine is left as it is, which is said. Only one known to have no token gets this one. */
async function keepsItsToken(
  machineName: string,
  machine: MachineConfig,
  sshPrivateKey: string,
  reason: string
): Promise<boolean> {
  const said = { reason, name: machineName };
  switch (await routerToken(machine, sshPrivateKey)) {
    case 'one':
      outputService.warn(t('commands.config.infra.push.tokenRefusedKept', said));
      return true;
    case 'unknown':
      outputService.warn(t('commands.config.infra.push.tokenRefusedUnknown', said));
      return true;
    case 'none':
      outputService.warn(t('commands.config.infra.push.tokenRefusedWarning', { reason }));
      return false;
  }
}

/** The `infra-push` job and its DNS step. False when the job was handed back still running. */
async function runPushJob(
  machineName: string,
  payload: string,
  debug: boolean | undefined,
  onRefusal: OnRefusal
): Promise<boolean> {
  const push: { refused?: string } = {};
  const outcome = await currentPush.run(push, () =>
    runCommandJob(
      'machine infra push',
      {
        functionName: 'infra-push',
        machineName,
        params: {},
        commandKind: { name: 'infra-push', payload },
        debug,
      },
      [planStep('ensureMachineDns', { machine: machineName, onRefusal })]
    )
  );
  if (outcome.kind === 'pending') {
    const code = pendingExitCode(outcome);
    if (code !== undefined) setExitCode(code);
    return false;
  }
  if (!outcome.result.success) {
    throw new Error(
      outcome.result.error ?? `infra push exited with code ${outcome.result.exitCode}`
    );
  }
  if (push.refused && onRefusal === 'stop') {
    outputService.fail(EXIT_CODES.INFRA_FAILED, push.refused);
  }
  return true;
}

/**
 * Push infrastructure configuration to a remote machine.
 *
 * Flow:
 * 1. Load machine config + SSH keys from context
 * 2. Ask Cloudflare whether it takes the token (askAboutToken); a refusal ends the push before the machine is touched. In a setup it only leaves the push out, unless the machine is known to have no token yet
 * 3. Ask the machine about its private address (askAboutPrivateAddress); a refusal ends the push before anything is changed there
 * 4. Build infra JSON (snake_case keys for Go)
 * 5. Upload the cached acme.json over SSH (before the job)
 * 6. One `infra-push` job: `renet proxy configure` with the JSON as its payload, then `renet proxy install`
 * 7. Step on success: ensure Cloudflare DNS records for the machine subdomain. A refused record is a warning with an exit code
 *
 * Resolves true when the job finished here or was left out, false when a person said no to a question of the push, and when the job was handed back still running (its step runs when `rdc job wait` or the finished notice sees it finish).
 */
export async function pushInfraConfig(
  machineName: string,
  { debug, onRefusal = 'stop' }: PushInfraOptions = {}
): Promise<boolean> {
  const localConfig = await configService.getLocalConfig();
  const machine = localConfig.machines[machineName];
  if (!machine) {
    throw await machineNotFoundError(machineName, localConfig.machines);
  }

  if (!machine.infra) {
    throw new Error(
      `Machine "${machineName}" has no infrastructure config. Set it with: rdc machine infra set ${machineName}`
    );
  }

  const token = localConfig.cfDnsApiToken;
  const reason = await askAboutToken(machineName, machine.infra, token, onRefusal);

  const sshPrivateKey =
    localConfig.sshPrivateKey ?? (await readSSHKey(localConfig.ssh.privateKeyPath));

  if (reason !== undefined && (await keepsItsToken(machineName, machine, sshPrivateKey, reason))) {
    return true;
  }

  const verdict = await askAboutPrivateAddress({
    machineName,
    machine,
    sshPrivateKey,
    settings: buildInfraPayload(machineName, machine.infra, {}),
    debug,
    isSetup: onRefusal === 'warn',
  });
  if (!verdict) return false;

  sayNoDns(machineName, machine.infra, token, debug);

  const team = (await configService.applyDefaults({})).team ?? '';
  const infraJSON = buildInfraPayload(machineName, machine.infra, {
    cfDnsApiToken: localConfig.cfDnsApiToken,
    certEmail: localConfig.certEmail,
    team,
  });

  if (machine.infra.baseDomain) {
    await uploadCachedCerts(machine, sshPrivateKey, machine.infra.baseDomain, debug);
  }

  return runPushJob(machineName, infraJSON, debug, onRefusal).catch(verdict.onFailure);
}
