/**
 * Which commands a run judges without, or before, the remote config session: the recovery,
 * workstation-only, local-VM and session-optional sets, and the session-failure mode
 * (`sessionRecoveryOf`) command-policy.ts judges a run with.
 */
import type { Command } from 'commander';

/**
 * The commands that recover access to a remote config, by full command path. They must still run
 * when the session cannot be opened (an expired token, an unreachable server, a lost enrollment),
 * so a failed session leaves exactly these unjudged; every other command, config mutations
 * included, is refused with the session error. When the session opens they are judged like any
 * other command.
 *
 * - `vault enable` re-enrolls a linked config whose device credentials are gone
 *   (config-remote-reenroll.ts) and links a config for the first time.
 * - `vault status` reports whether this device can open the store.
 * - `auth login` and `plan refresh` renew the token the session is opened with.
 */
export const SESSION_RECOVERY_COMMANDS: ReadonlySet<string> = new Set([
  'vault enable',
  'vault status',
  'auth login',
  'plan refresh',
]);

/**
 * Recovery commands exempt only in one form, and only for one kind of session failure.
 * `vault disable --local` is the refusal's own way out when the server path is closed for
 * good (config-remote-unlink.ts): the store no longer holds the config, or the server refuses this
 * account. An unreachable server, a timeout or a 5xx is not that, so the unlink is refused with the
 * session error; otherwise a member could unlink during an outage and then run as the owner of the
 * now-local config. The server-backed form needs the session anyway, so it stays judged.
 */
const LOCAL_FORM_RECOVERY_COMMANDS: ReadonlySet<string> = new Set(['vault disable']);

/**
 * Commands that only READ this workstation's state and never the config store: opening the remote
 * session for them would renew the config token (and fail on a device whose login is tied to
 * another address) for nothing. Judged as the local owner with no policy ceiling, whatever the
 * active config is; an agent still meets the agent rules. `ops check|status` probe the local
 * libvirt VMs, `config current|list` read local files, `version` asks the account server with no
 * config token, and `feedback list|show` read this device's own error ring. `tools *`,
 * `completion` and `update` keep the CLI itself working, so a broken session never strands them.
 * `auth logout` is the one that writes: it removes this device's login and has the account server
 * revoke it. Giving up access must work in every state of the store, a deleted one included, so no
 * member policy of a remote config is asked, a deny rule for it included.
 */
export const WORKSTATION_ONLY_COMMANDS: ReadonlySet<string> = new Set([
  'auth logout',
  'tools install',
  'tools list',
  'completion',
  'update',
  'version',
  'ops check',
  'ops status',
  'config current',
  'config list',
  'feedback list',
  'feedback show',
]);

/**
 * Commands that act only on this workstation's local KVM ops VMs (packages/cli/src/commands/ops):
 * they create, start, stop, prepare and enter the development VMs of the local libvirt host, and
 * reach no machine or repo of any config. The active config's member policy governs that config's
 * machines, never these VMs, so they never open its session either: judged as the local owner with
 * no ceiling, like WORKSTATION_ONLY_COMMANDS; an agent still meets the agent rules. Before
 * 2026-11-30 they were session-optional, and `ops up --basic` under a production default config
 * whose login was tied to another address failed POLICY_UNJUDGED and brought no VM up.
 */
export const LOCAL_VM_COMMANDS: ReadonlySet<string> = new Set([
  'ops down',
  'ops setup',
  'ops ssh',
  'ops up',
]);

/**
 * Workstation commands that CHANGE something a config owns, so a remote config's member policy
 * still judges them, though their work never reads the config store. The session is tried first;
 * when it cannot be opened for a reason short of a closed server path (an unreachable server, a
 * token that cannot be renewed) the run is judged with the member policy the last opened session
 * recorded on this device (RemoteConfigAdapter.cachedPolicyContext). With no such record the run
 * is refused, naming the session error. The bare `config init` re-initializes the active config,
 * and `feedback report` sends the error ring. `config init <name>` is judged by
 * `createsConfig`, and the local ops VM verbs are LOCAL_VM_COMMANDS.
 */
export const SESSION_OPTIONAL_COMMANDS: ReadonlySet<string> = new Set([
  'config init',
  'feedback report',
]);

/**
 * Which session failures leave a run unjudged: `none` refuses every one, `any` admits every one
 * (SESSION_RECOVERY_COMMANDS), and `closed-server-path` admits only a definitive answer that the
 * server path is closed for good, by `closedServerPath`, the same test that names `--local` in the
 * server-backed refusal. `never-open` (WORKSTATION_ONLY_COMMANDS, LOCAL_VM_COMMANDS) does not
 * open the session at all, and `cached` (SESSION_OPTIONAL_COMMANDS) judges with this device's
 * recorded member policy when the session cannot be opened.
 */
export type SessionRecovery =
  'none' | 'any' | 'closed-server-path' | 'never-open' | 'cached' | 'creates-config';

/**
 * `config init <name>` creates a fresh local config and acts through no other. Under a local or
 * absent active config it is judged as the owner of the config it creates, which carries no policy
 * yet. Under a remote active config the member policy still applies to it (a deny rule for
 * `config init` covers the named form), judged like a session-optional run: the session first, the
 * recorded member policy when it cannot be opened, a refusal when none was recorded. A name
 * already taken is refused by the action itself, before it writes. The bare form re-initializes
 * the ACTIVE config, a remote one through its store, so it is session-optional.
 */
function createsConfig(commandPath: string, actionCommand: Command): boolean {
  if (commandPath !== 'config init') return false;
  const name: unknown = (actionCommand.args as unknown[] | undefined)?.[0];
  return typeof name === 'string' && name.length > 0;
}

/** The session failures this run may skip judgement on. */
export function sessionRecoveryOf(commandPath: string, actionCommand: Command): SessionRecovery {
  if (createsConfig(commandPath, actionCommand)) return 'creates-config';
  if (SESSION_RECOVERY_COMMANDS.has(commandPath)) return 'any';
  if (WORKSTATION_ONLY_COMMANDS.has(commandPath) || LOCAL_VM_COMMANDS.has(commandPath)) {
    return 'never-open';
  }
  if (SESSION_OPTIONAL_COMMANDS.has(commandPath)) return 'cached';
  if (!LOCAL_FORM_RECOVERY_COMMANDS.has(commandPath)) return 'none';
  return (actionCommand.opts() as { local?: unknown }).local === true
    ? 'closed-server-path'
    : 'none';
}
