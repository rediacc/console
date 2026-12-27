/**
 * Command Plane Coverage
 *
 * Every command the CLI can actually run must declare where it runs. The web
 * console and the proxy read `plane` to decide whether a command may be
 * executed remotely, so an unclassified command is not a missing label, it is
 * a command that reaches those consumers with no answer to "does this touch a
 * machine?".
 *
 * Walks the LIVE Commander tree (the same walker the contract generator uses)
 * and fails when a command resolves no plane, or when the plane map has grown
 * entries that no longer match a real command.
 */
import { describe, expect, it } from 'vitest';
import {
  createDescriptionResolver,
  EXCLUDED_TOP_LEVEL,
  loadEnglish,
  walkContractCommands,
} from '../../../scripts/lib/command-tree-lib.js';
import { cli } from '../../cli.js';
import { getMcpExclusions } from '../command-metadata.js';
import { COMMAND_PLANES, getCommandPlane, isInteractiveCommand } from '../command-planes.js';

const resolver = createDescriptionResolver(loadEnglish());
const COMMANDS = walkContractCommands(cli, resolver);

/** Every command path in the live tree, including non-runnable groups. */
function allTreePaths(): Set<string> {
  const paths = new Set<string>();
  const walk = (cmd: (typeof cli.commands)[number], prefix: string): void => {
    if (cmd.name() === 'help') return;
    const path = prefix ? `${prefix} ${cmd.name()}` : cmd.name();
    paths.add(path);
    for (const sub of cmd.commands) walk(sub, path);
  };
  for (const cmd of cli.commands) walk(cmd, '');
  return paths;
}

describe('command plane coverage', () => {
  it('every runnable command resolves a plane', () => {
    const unresolved: string[] = [];

    for (const cmd of COMMANDS) {
      try {
        getCommandPlane(cmd.pathKey);
      } catch {
        unresolved.push(cmd.pathKey);
      }
    }

    if (unresolved.length > 0) {
      const hint = unresolved
        .map((p) => `  - "${p}": add a plane in command-metadata.ts (or to an ancestor)`)
        .join('\n');
      expect.fail(`${unresolved.length} command(s) resolve no plane:\n${hint}`);
    }
  });

  it('resolves only known planes', () => {
    for (const cmd of COMMANDS) {
      expect(['config', 'machine', 'other']).toContain(getCommandPlane(cmd.pathKey));
    }
  });

  /**
   * A held-out top level is invisible to every consumer of the contract, this
   * gate, MCP coverage, console coverage, the docs checks. So a stale entry fails
   * OPEN: it names a command that does not exist, and the day someone adds that
   * command it is silently exempt from all of them. P4 found five stale entries
   * (`login`, `logout`, `trace`, `cancel`, `retry`) sitting in the list.
   */
  it('holds out only commands that actually exist', () => {
    const topLevel = new Set(cli.commands.map((c) => c.name()));
    const stale = [...EXCLUDED_TOP_LEVEL].filter((name) => !topLevel.has(name));

    expect(stale).toEqual([]);
  });

  /**
   * A count snapshot, so that moving a command between planes is a deliberate,
   * reviewable edit rather than a silent side effect. Update the numbers when
   * you add a command, and say why in the commit.
   */
  it('plane counts match the recorded distribution', () => {
    const counts = { config: 0, machine: 0, other: 0 };
    for (const cmd of COMMANDS) counts[getCommandPlane(cmd.pathKey)]++;

    // Post-P4-w2a totals (the config exodus consolidated ~20 leaves: config machine/provider/infra/cert-cache/storage/repository/cluster/backup-strategy all moved onto their resource nouns, and the new `backup` noun + `config reconcile` were added), minus the hidden `_refprobe run` P4 task-zero probe retired by w2b (its `repo cat` acceptance vehicle is now a real leaf), minus
    // `repo mount`/`repo unmount` folded into `repo up --no-start` / `repo down --unmount` by w2b (both machine-plane, so 93 -> 91). Still includes the +5 `rdc job` verbs.
    //
    // 160 -> 162 (machine 91 -> 93) in the w2b cluster batch: `repo canary`'s actionable parent became the real leaf `repo canary create` (net 0), and the two NEW `cluster snapshot create|list` leaves landed (R2-F13). Both reach a machine (the control node's group-snapshot bridge verbs), so both are machine-plane.
    //
    // 162 -> 157 in the w2b subscription flatten (§5.11): `activation status`, `repo status`, `refresh activation`, `refresh repos`, `refresh repo` (5 leaves) collapse into `status [-m]` and `refresh [-m] [--repo]`. Their two parent nouns go with them. `plan status` becomes machine-plane (its -m form SSHes), which is why machine only drops 93 -> 89 and other 21 -> 20.
    //
    // 157 -> 162 (machine 89 -> 94) in the w2b datastore batch (#34): the family was a facade (init dispatched a renet verb that does not exist; fork/unfork were leaves whose whole body was a throw). It becomes the real 10-leaf surface over P1's named registry: create/list/status/attach/detach/fork/ snapshot create|list/resize/delete. All machine-plane: every one dispatches a
    // datastore_* bridge verb at the machine holding the pool.
    //
    // 162 -> 164 (machine 94 -> 96): the two NEW leaves `repo logs` and `repo exec` (R2-F14). They are what let `term connect` drop its container side door (--container/--log-lines/--follow) and be honestly excluded from MCP: an agent asks for a log line or a command run, not for a shell to type into.
    //
    //
    // The `repo admin` subtree move (§5.4) relocated validate/fsck/ownership/ autostart/template. The counts are UNCHANGED by it, and that is the point: the COMMAND_PLANES exception moved WITH the command (`repo template list` -> `repo admin template list`, the one `other`-plane leaf, which prints the compiled-in catalog). Had the plane entry been left behind, the leaf would have
    // silently inherited repo's `machine` default and claimed to reach a machine it never touches, the §4.10 staleness hazard, made real.
    //
    // machine 96 -> 93, config 48 -> 51: `repo admin archive {list,restore,purge}` are
    // config-plane. That hazard had ALREADY struck them and nobody noticed: they came
    // from `config repository *-archived` (config-plane by their old domain's default),
    // the relocation into `repo` handed them repo's MACHINE default, and no entry was written. They import no executor and no SSH, they only read and write the config's archive map, so the machine plane was a false claim, and it made them proxy-capable: a proxied `archive purge` would have permanently deleted the PROXY HOST's archived records rather than the caller's (§4.9). 164
    // -> 166, config 51 -> 53: the two NEW leaves `backup strategy bind` and `unbind`. `machine.backupStrategies[]` decides which strategies `backup schedule` deploys, and nothing could write it, the only writer was config-refs-prune, which only removes, so completing a strategy rename required hand-editing the config file. They inherit the `backup strategy` subtree's config
    // plane, which is correct and deliberate: both only read-modify-write the local config and import no executor or SSH. The machine-plane default of the `backup` domain would have been a false claim. 166 -> 167, config 53 -> 54: the new `config current` leaf, a read-only config-plane command that reports the resolved server/channel/token state. 167 -> 170, machine 93 -> 94,
    // other 20 -> 22: the chunk-store backup reads. `backup verify` reaches a machine (backup_verify verb) so it keeps the backup domain's machine default; `backup usage` and `backup manifests` are account-tunnel reads (accountServerFetch), so `other` like `subscription`. 170 -> 171: `backup snapshot`, the chunk-store WRITE verb. 171 -> 174, other 22 -> 25: `backup retention` and
    // its `set`/`clear` children, the CLI half of retention enforcement, without which the policy was enforceable server-side but UNDECLARABLE. They are `other`
    // for the same reason `usage` and `manifests` are: accountServerFetch against the control plane, never a machine. Inheriting the backup domain's machine default would have made them proxyCapable, offering the command that decides what gets DELETED for remote execution.
    // 175 -> 177, other 25 -> 27: `vault versions` and `vault restore` (PLAN-config-sync-hardening T16) inherit `vault`'s `other` plane: both talk to the config store on the account server, never a machine.
    // 177 -> 178, other 27 -> 28: `auth token` mints a proxy:exec token from this device's login against the account server, never a machine, so it inherits `subscription`'s `other` plane.
    //
    // 178 -> 179, machine 96 -> 97: `machine converge` restarts stale repo daemons on a machine, so it is a machine-plane leaf.
    //
    // 179 -> 182, machine 97 -> 100: `machine gpu list`, `repo gpu grant` and `repo gpu revoke` each reach a machine (the GPU inventory and the repository's device grants live there).
    //
    // 182 -> 176, config 54 -> 50, machine 100 -> 99, other 28 -> 27: `rdc storage` (list, add, remove, import, prune, browse) was deleted with the storage retirement.
    //
    // 176 -> 179, machine 99 -> 100, other 27 -> 29: `machine restart-services` rolls renet daemons on a machine, so it is a machine-plane leaf; `backup retention preview` and `backup snapshots delete` are accountServerFetch calls against the control plane, so `other` like their `retention` siblings.
    // 179 -> 188, config 50 -> 57, machine 100 -> 101, other 29 -> 30: `config access add|remove|ranges|list` and `machine access set|remove|show` edit only the config (PLAN-ssh-key-source-ranges C1); `machine access push` rewrites the machine's authorized_keys, so it is machine-plane. `auth token` (eff7c7dcd) mints a token against the account server, so it is `other`; its commit did not update this record.
    //
    // 188 -> 189, machine 101 -> 102: `repo prune` classifies and reclaims a repository's Docker storage through renet on the machine.
    //
    // 189 -> 190, other 30 -> 31: `backup reconcile` (PLAN-backup-meter-orphaned-chunks C1) is an accountServerFetch call that reconciles the backup ledger against the store, never a machine, so `other` like `backup usage`.
    //
    // 190 -> 191, machine 102 -> 103: `job wait` (PLAN-detached-jobs J5) resumes following a job on its machine, so it is machine-plane like its `job` siblings.
    // 191 -> 193, machine 103 -> 105: `backup download` and `backup upload` (PLAN-backup-local-image C1) hold a renet session on the machine, so they keep the backup domain's machine plane; the contract keeps them off the proxy as client-side transfers.
    //
    // 193 -> 195, other 31 -> 33: `tools install` and `tools list` (PLAN-cli-tofu-toolchain T3) install and list local binaries on the workstation, never a machine.
    //
    // 195 -> 196, other 33 -> 34: `backup purge` (PLAN-backup-download-from-store) deletes a lineage through accountServerFetch, so `other` like `backup snapshots delete`.
    // 196 -> 199, machine 105 -> 108: `backup repair`, `backup check` and `backup toc-key sync` (PLAN-backup-integrity) drive a machine.
    //
    // 199 -> 203, machine 108 -> 109, other 34 -> 37: `backup immutability show`, `backup immutability set` and `backup undelete` (PLAN-backup-critical-tier N4) are accountServerFetch calls against the control plane, so `other`; `backup churn` (N5) drives the churn probe on a machine and keeps the backup domain's machine plane.
    //
    // 203 -> 206, machine 109 -> 112: `repo privilege grant`, `revoke` and `show` (PLAN-rediaccfile-unprivileged U10) reach a machine, where the repository's lifecycle grant lives.
    //
    // 206 -> 207, machine 112 -> 113: `repo health` (PLAN-health-checks-local G3) runs the repositories' health() on a machine.
    //
    // 207 -> 209, machine 113 -> 115: `repo repair` and `machine repair` (PLAN-health-checks-local X2, X4) run renet functions on the machine.
    //
    // 209 -> 210, machine 115 -> 116: `job dismiss` (PLAN-renet-restart-cycle-defects D4) forgets local job tickets; it carries the machine plane of the job domain.
    //
    // 210 -> 212, other 37 -> 39: `version` (build, channel and licence facts) and `legal` (the entity and the accepted Terms, read from the local state or the account server) never reach a machine.
    // 212 -> 213, other 39 -> 40: `auth register` starts the device-code authorisation against the account server, never a machine, so it inherits `subscription`'s `other` plane.
    //
    // 213 -> 215, other 40 -> 42: `notices` and `plan retire` (PLAN-account-notices) go through the account server, so they take `subscription`'s `other` plane.
    //
    // 215 -> 220, machine 116 -> 121: `rdc server install|status|upgrade|backup|licence` (PLAN-enterprise-tenants C7) all reach the machine over SSH.
    //
    // 220 -> 221, config 57 -> 58: `config import-machine` (PLAN-hostinger-to-bench Design 5) reads one config file and writes another on the workstation, never a machine, so it keeps the config domain's default plane.
    // 221 -> 223, other 42 -> 44: `server bundle` (local docker, local files) and `server cert mint` (account server under the caller's login) reach no machine (PLAN-enterprise-tenants C11).
    // 223 -> 225, machine 121 -> 123: `repo admin orphan list|delete` (worklist #48d790e1) read the machine's images and delete one through renet.
    // 225 -> 226, other 44 -> 45: `feedback report` files a report with the account service and reaches no machine (PLAN-rdc-feedback C3).
    // 226 -> 228, other 45 -> 47: `feedback list|show` read the account service and reach no machine (PLAN-rdc-feedback C4).
    // 228 -> 231, machine 123 -> 124, other 47 -> 49: `preview use|status` read and write the config, the installed rdc and the preview's public endpoints; `preview leave` also switches each touched server's renet back over SSH (PLAN-preview-signer C2, C3).
    // 231 -> 230, other 49 -> 48: `vault master-password change` is deleted with the password key slot (PLAN-rmcp-policy-record K4, D39).
    // 230 -> 231, other 48 -> 49: `completion` prints a shell script built from the contract and reaches no machine (PLAN-console-command-line CL12).
    // 231 -> 236, other 49 -> 54: `incident status|export`, `forensics verify`, `repo flows` and `repo opens` read the account server's forensics API or a local evidence directory (PLAN-forensics-investigation FI7).
    // 236 -> 239, machine 124 -> 125, other 54 -> 56: `forensics level` runs the forensics_level renet function on the machine; `incident declare|close` write the account record, and declare runs its machine steps as child rdc commands (PLAN-forensics-investigation FI8).
    // 239 -> 241, machine 125 -> 127: `vscode expose|unexpose` run the repository_vscode_expose and repository_vscode_unexpose renet functions on the repository's machine (PLAN-vscode-browser-exposure V3).
    // 241 -> 242, other 56 -> 57: `auth status` reads the local token and the active config and reaches no machine (PLAN-cli-vocabulary C1).
    // 242 -> 246, machine 127 -> 128, other 57 -> 60: `advisory list|show|import` read the signed advisory feed and the locally imported feed files; `advisory check` runs the probe spec over the repository's Docker daemon (PLAN-ai-security-fixes-mobile CL1).
    // 246 -> 250, machine 128 -> 132: `repo freeze|thaw` and `repo route switch|reset` run the repository_freeze, repository_thaw, repository_route_switch and repository_route_reset renet functions on the repository's machine (PLAN-ai-security-fixes-mobile RV3, RV4).
    // 250 -> 251, machine 132 -> 133: `stack propose` reads the repository's containers through renet's container_list and container_exec (PLAN-ai-security-fixes-mobile SL2).
    // 251 -> 257, config 58 -> 64: `config master-password set|change|remove` and `config seal status|on|off` read and write the local config file's seal and reach no machine (PLAN-config-sealed-local W5).
    // 257 -> 258, other 60 -> 61: `plan redeem` calls the account server's redeem route with the login token and reaches no machine (PLAN-pricing-coupons CP3).
    // 258 -> 259, other 61 -> 62: `plan upgrade` opens the portal Subscription page and reaches no machine (PLAN-pricing-billing-upgrade BU3).
    // 259 -> 260, machine 133 -> 134: `machine enrol` logs in to the machine once and installs the trust line (PLAN-machine-access-approvals MA15).
    // 260 -> 261, machine 134 -> 135: `repo import-check` reads a source machine over SSH with one fixed script (PLAN-comparison-import CM4).
    // 261 -> 265, other 62 -> 66: `plan machines list|remove|undo|extra` ask the account server and reach no machine (PLAN-license-machines LM6).
    // 265 -> 268, other 66 -> 69: `telemetry off|on|status` read and write one file of this device and reach no machine.
    // 268 -> 269, machine 135 -> 136: `repo admin orphan adopt` reads the list of a machine for a disk without an entry.
    // 269 -> 270, other 69 -> 70: `machine fingerprint` reads the host keys of an address that is in no config, so no machine of the config is reached.
    // 270 -> 273, machine 136 -> 139: `repo exact-browse enable|disable|status` run the repository_exact_browse_* renet functions on the repository's machine (PLAN-backup-toc-exact-opt-in X2).
    // 273 -> 274, machine 139 -> 140: `repo deleted list` asks each machine which deleted repositories it still keeps.
    // 274 -> 275, machine 140 -> 141: `repo undelete` brings one of them back.
    // 275 -> 276, machine 141 -> 142: `repo own-port` gives an app its own number for a port.
    // 276 -> 280, machine 142 -> 144, other 70 -> 72: `blueprint install|publish` work on a machine; `blueprint list|show` print the app packages built into the CLI.
    // 280 -> 282, config 64 -> 66: `backup store key set|remove` write one secret of the config.
    expect(COMMANDS.length).toBe(282);
    expect(counts).toEqual({ config: 66, machine: 144, other: 72 });
  });

  it('records the interactive commands', () => {
    const interactive = COMMANDS.filter((c) => isInteractiveCommand(c.pathKey))
      .map((c) => c.pathKey)
      .sort((a, b) => Number(a > b) - Number(a < b));

    // Commands that need a TTY or never return: an interactive shell, $EDITOR, a tunnel or stream held until Ctrl+C, a browser callback, or a daemon that listens until SIGINT.
    expect(interactive).toEqual([
      'config audit tail',
      'config edit',
      'config field rotate',
      'ops ssh',
      'preview leave',
      'repo tunnel',
      'serve',
      'server install',
      'term connect',
      'vault enable',
      'vscode connect',
    ]);
  });

  it('records the machine-plane commands a remote executor could run', () => {
    // These are the candidates for proxying. The contract narrows them further via PROXY_EXCLUSIONS in generate-cli-contract.ts (client-side transfers, and commands whose effect lands in the caller's own config); the exclusion set itself is asserted in the shared cli-contract tests.
    const machineNonInteractive = COMMANDS.filter(
      (c) => getCommandPlane(c.pathKey) === 'machine' && !isInteractiveCommand(c.pathKey)
    ).map((c) => c.pathKey);

    expect(machineNonInteractive).toContain('repo up');

    // The `rdc job` verbs are proxyable too: even `job logs --follow` streams to stdout and ends on its own when the job finishes, so none of them needs a TTY and a headless executor can drive all five.
    expect(machineNonInteractive).toContain('job logs');
    // The hidden `_refprobe run` P4 task-zero probe was retired by w2b (90 -> 89), then `repo mount`/`repo unmount` folded into `repo up`/`repo down` (89 -> 87), then the w2b cluster batch added `cluster snapshot create|list` (87 -> 89), then the subscription flatten collapsed 5 machine-plane leaves into 2 (89 -> 85), then the datastore family went from 5 facade leaves to 10 real
    // ones (85 -> 90), then `repo logs` + `repo exec` landed (90 -> 92). The `repo admin` subtree move changes no count: the plane exceptions moved with their commands.
    //
    // 92 -> 89: `repo admin archive {list,restore,purge}` are config-plane, so a remote
    // executor can no longer be handed them. They were never machine commands, the relocation out of the `config` noun silently gave them repo's machine default, and this list is exactly the set the proxy will run remotely, which is why an archive verb appearing in it was a wrong-target data-loss bug (§4.9). 89 -> 90: `backup verify` is a machine-plane, non-interactive read (the
    // backup_verify verb runs on the machine that holds the anchor). 90 -> 91: `backup snapshot` is machine-plane and non-interactive, so a remote executor can run it, exactly like its `backup verify` sibling. 91 -> 92: `backup browse` reads the repository IMAGE, which only exists on the machine holding it, so it is machine-plane for the same reason `backup verify` is. Note it is
    // NOT `other` like `usage`/`manifests`: those ask the account server, this one cannot be answered without the image.
    //
    // 92 -> 93: `machine converge` is machine-plane and non-interactive; the contract excludes it from proxying separately (caller-held env secrets).
    //
    // 93 -> 96: the three `gpu` leaves are machine-plane and non-interactive.
    //
    // 96 -> 95: `storage prune` went with `rdc storage`.
    //
    // 95 -> 96: `machine restart-services` is machine-plane and non-interactive.
    // 96 -> 97: `machine access push` is machine-plane and non-interactive; the contract excludes it from proxying (an executor never rewrites its own access).
    // 97 -> 98: `repo prune` is machine-plane and non-interactive (the `--offline` confirmation is a plain prompt, skipped by -y).
    // 98 -> 99: `job wait` (PLAN-detached-jobs J5) is machine-plane and non-interactive, like `job logs --follow`.
    // 99 -> 101: `backup download` and `backup upload` are machine-plane and non-interactive; PROXY_EXCLUSIONS keeps them local.
    // 101 -> 104: `backup repair`, `backup check` and `backup toc-key sync` are machine-plane and non-interactive.
    // 104 -> 105: `backup churn` (PLAN-backup-critical-tier N5) is machine-plane and non-interactive; it holds no credential or token, so it needs no PROXY_EXCLUSIONS entry unless the lead rules that a multi-hour verb must stay local.
    // 105 -> 108: the three `repo privilege` leaves are machine-plane and non-interactive.
    // 108 -> 109: `repo health` is machine-plane and non-interactive.
    // 109 -> 111: `repo repair` and `machine repair` are machine-plane and non-interactive.
    // 111 -> 112: `job dismiss` is machine-plane and non-interactive (it confirms only without --yes).
    // 112 -> 116: `server status|upgrade|backup|licence` are machine-plane and non-interactive; PROXY_EXCLUSIONS keeps them local (the caller's install record and keys).
    // 116 -> 118: `repo admin orphan list|delete` are machine-plane and non-interactive (delete confirms only without --yes).
    // 118 -> 119: `forensics level` runs the forensics_level renet function on the repository's machine (PLAN-forensics-investigation FI8).
    // 119 -> 121: `vscode expose|unexpose` (PLAN-vscode-browser-exposure V3).
    // 121 -> 122: `advisory check` runs the probe spec over the repository's Docker daemon (PLAN-ai-security-fixes-mobile CL1).
    // 122 -> 126: `repo freeze|thaw` and `repo route switch|reset` (PLAN-ai-security-fixes-mobile RV3, RV4).
    // 126 -> 127: `stack propose` (PLAN-ai-security-fixes-mobile SL2).
    // 127 -> 128: `machine enrol` is machine-plane and non-interactive (MA15).
    // 128 -> 129: `repo import-check` is machine-plane and non-interactive, and PROXY_EXCLUSIONS keeps it off the proxy (CM4).
    // 129 -> 130: `repo admin orphan adopt`, which PROXY_EXCLUSIONS keeps off the proxy.
    // 130 -> 133: `repo exact-browse enable|disable|status` are machine-plane and non-interactive (PLAN-backup-toc-exact-opt-in X2).
    // 133 -> 136: `repo deleted list`, `repo undelete` and `repo own-port` are machine-plane and non-interactive.
    // 136 -> 138: `blueprint install|publish` are machine-plane; a secret answer comes from a terminal or from the form of the portal, so an executor can run them.
    expect(machineNonInteractive.length).toBe(138);
  });

  it('plane and interactive entries all point at real commands', () => {
    const treePaths = allTreePaths();

    const stale = Object.keys(COMMAND_PLANES).filter((path) => !treePaths.has(path));

    if (stale.length > 0) {
      expect.fail(
        `COMMAND_PLANES entries that are not commands in the CLI tree: ${stale.join(', ')}`
      );
    }
  });
});

/**
 * Operator ruling ASKED:2026-10-28T13:29Z, "Bar both from MCP": `machine access set` binds a key to a machine and `machine access push` writes it into authorized_keys, so neither is an agent surface. `show` stays callable.
 */
describe('machine access MCP exclusion', () => {
  const excluded = getMcpExclusions();

  it('bars set and push from MCP with a reason', () => {
    expect(excluded['machine access set']).toBeTruthy();
    expect(excluded['machine access push']).toBeTruthy();
  });

  it('leaves show callable', () => {
    expect(excluded).not.toHaveProperty('machine access show');
  });
});
