/**
 * CLI contract shape guard.
 *
 * The contract is generated, so this is not testing hand-written logic — it is
 * proving that what the generator committed still parses against the schema the
 * consumers (web console, proxy client, executor) rely on, and that its derived
 * fields are self-consistent.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CLI_CONTRACT, CLI_CONTRACT_VERSION } from '../data/contract.generated.js';
import { RESOURCE_DISCOVERY } from '../discovery.js';
import { EXECUTOR_SERVED } from '../executor-served.js';
import {
  commandsByDomain,
  commandsForContext,
  getCommand,
  proxyCapableCommands,
} from '../index.js';
import {
  ContractStringsSchema,
  checkContractInvariants,
  EXECUTOR_SERVED_COMMANDS,
  parseCliContract,
} from '../validation.js';

/** Code-point order, so the comparison never depends on a locale. */
const byCodePoint = (a: string, b: string): number => Number(a > b) - Number(a < b);

/**
 * Read as an asset rather than imported: a static import of a 348KB JSON makes
 * TypeScript serialise the whole literal type and give up (TS7056), and reading
 * it is closer to how a consumer loads it anyway.
 */
function readJson(relative: string): unknown {
  return JSON.parse(readFileSync(fileURLToPath(new URL(relative, import.meta.url)), 'utf-8'));
}

const contractJson = readJson('../data/contract.json');

/**
 * For one command, collect example descriptionKeys missing from the English
 * bundle and `values` keys that name no real field. Split out of the assertion
 * so each function stays under the cognitive-complexity ceiling.
 */
function collectExampleIssues(
  cmd: (typeof CLI_CONTRACT.commands)[number],
  en: Record<string, string>
): { missingKeys: string[]; strayValues: string[] } {
  const fieldNames = new Set([
    ...cmd.positionals.map((p) => p.name),
    ...cmd.options.map((o) => o.long),
  ]);
  const missingKeys: string[] = [];
  const strayValues: string[] = [];
  for (const ex of cmd.examples ?? []) {
    if (!(ex.descriptionKey in en)) {
      missingKeys.push(`${cmd.pathKey} -> ${ex.descriptionKey}`);
    }
    for (const key of Object.keys(ex.values)) {
      if (!fieldNames.has(key)) strayValues.push(`${cmd.pathKey}: values.${key}`);
    }
  }
  return { missingKeys, strayValues };
}

/** Every command and option descriptionKey that the given bundle does not define. */
function missingDescriptionKeys(bundle: Record<string, string>): string[] {
  const missing: string[] = [];
  for (const cmd of CLI_CONTRACT.commands) {
    if (cmd.descriptionKey && !(cmd.descriptionKey in bundle)) {
      missing.push(`${cmd.pathKey} -> ${cmd.descriptionKey}`);
    }
    for (const opt of cmd.options) {
      if (opt.descriptionKey && !(opt.descriptionKey in bundle)) {
        missing.push(`${cmd.pathKey} --${opt.long} -> ${opt.descriptionKey}`);
      }
    }
  }
  return missing;
}

describe('CLI contract', () => {
  it('contract.json parses against the schema', () => {
    expect(() => parseCliContract(contractJson)).not.toThrow();
  });

  it('the generated literal parses against the schema', () => {
    expect(() => parseCliContract(CLI_CONTRACT)).not.toThrow();
  });

  it('contract.json and the generated literal are the same data', () => {
    expect(contractJson).toEqual(CLI_CONTRACT);
  });

  it('satisfies its invariants', () => {
    expect(checkContractInvariants(CLI_CONTRACT)).toEqual([]);
  });

  it('has a version', () => {
    expect(CLI_CONTRACT_VERSION.length).toBeGreaterThan(0);
    expect(CLI_CONTRACT.version).toBe(CLI_CONTRACT_VERSION);
  });

  it('is English only: one declared language and one text file', () => {
    expect(CLI_CONTRACT.languages).toEqual(['en']);
    expect(readdirSync(fileURLToPath(new URL('../data/i18n/', import.meta.url)))).toEqual([
      'en.json',
    ]);

    const en = readJson('../data/i18n/en.json') as Record<string, string>;
    expect(ContractStringsSchema.safeParse(en).success).toBe(true);
    expect(Object.keys(en).length).toBeGreaterThan(1000);
  });

  it('every descriptionKey resolves in the English bundle', () => {
    const path = fileURLToPath(new URL('../data/i18n/en.json', import.meta.url));
    const en: Record<string, string> = JSON.parse(readFileSync(path, 'utf-8'));

    expect(missingDescriptionKeys(en)).toEqual([]);
  });

  it('proxyCapable implies a non-interactive command, and an off-machine one only through EXECUTOR_SERVED', () => {
    for (const cmd of CLI_CONTRACT.commands) {
      if (cmd.proxyCapable) expect(cmd.interactive, cmd.pathKey).toBe(false);
    }
    // PLAN-rmcp-local-mcp LM10 (D57): the 29 config and `other` plane commands of the surface table run on the executor against the session config. A command joins this set only through the EXECUTOR_SERVED table of the generator, so the count is a drift alarm, and none of them is a machine job. 29 -> 32: PLAN-forensics-investigation FI11 serves `incident status`, `repo flows` and `repo opens` with the single-use read ticket. 32 -> 46: the config-plane commands the console runs through the executor (`config set|clear`, `config field set|unset|list`, `backup strategy set|bind|unbind|remove`, `machine access set|remove`, `machine infra set`, `machine infra tls clear|status`), each pushed back through the config writeback. 46 -> 48: `advisory list` and `advisory show` (CL1), served read-only. 48 -> 49: `repo canary status` (PLAN-canary-on-clusters C7), served read-only like `repo replicate status`. 49 -> 50: `machine fingerprint`, which reads the host keys of the address in the request and nothing of the config. 50 -> 52: `blueprint list` and `blueprint show`, which print the app packages built into the CLI.
    const offMachine = CLI_CONTRACT.commands.filter((c) => c.proxyCapable && c.plane !== 'machine');
    expect(offMachine).toHaveLength(54);
    expect(offMachine.map((c) => c.pathKey).sort(byCodePoint)).toEqual(
      [...EXECUTOR_SERVED_COMMANDS].sort(byCodePoint)
    );
    for (const cmd of offMachine) {
      expect(cmd.detachable, cmd.pathKey).toBe(false);
      expect(cmd.detachBlockedReason, cmd.pathKey).toMatch(/without --background/);
    }

    // A pinned count is a deliberate drift alarm: it fires when the proxy-capable
    // surface changes so the change is noticed rather than silent. 80 = the
    // machine-plane, non-interactive, non-direct-SFTP, non-local-effect commands after the P4-w2a config exodus, the w2b retirement of the hidden `_refprobe run` P4 task-zero probe (its `repo cat` acceptance vehicle is a real, already-counted leaf), and the w2b fold of `repo mount`/`repo unmount` into `repo up`/`repo down` (both were proxy-capable, so 82 -> 80), including the five
    // `rdc job` verbs.
    //
    // 80 -> 85 across the rest of w2b: `repo canary create` replaced the actionable parent (net 0), `cluster snapshot create|list` (+2), the subscription flatten collapsed 5 machine-plane leaves into 2 (-3), the datastore family went from a 5-leaf facade to 10 real leaves (+5), and `repo logs` + `repo exec` landed (+2). The `repo admin` subtree move is net 0: every relocated verb
    // kept the plane it already had, `repo template list` included, because its COMMAND_PLANES entry moved with it.
    //
    // 85 -> 82: `repo admin archive {list,restore,purge}` are now config-plane. They
    // had been machine-plane and PROXY-CAPABLE purely by inheritance — the §5.4 relocation carried them out of the `config` noun (config-plane by default) into `repo` (machine-plane by default) and no plane entry was written. Their effect is entirely on the caller's config file, so offering them for remote execution was a §4.9 wrong-target bug: a proxied `archive purge` would have
    // permanently deleted the PROXY HOST's archived records. The plane gate checks domains, not leaves, so it could not see this. 82 -> 83: the chunk-store `backup verify` landed — a machine-plane, non-interactive verification verb (the backup_verify FunctionDef runs on the machine that holds the anchor), so it is genuinely proxy-capable like its `backup list`/`status`/`restore`
    // siblings. The two other new backup reads (`usage`, `manifests`) are `other`-plane account-tunnel reads, so they are NOT proxy-capable and do not move this count. 83 -> 84: the chunk-store `backup snapshot` landed — machine-plane and non-interactive, and the work genuinely happens on the machine holding the repo, so it is proxy-capable for the same reason `backup verify` is.
    // It arrived without moving this pin, which is precisely what the pin is
    // for; it was caught by wiring `packages/shared`'s tests into the LOCAL
    // gate set (they ran in CI and nowhere else, so nothing failed until a push). 84 -> 85: `backup browse` landed. It reads rather than writes, but the read happens where the repository image is: it opens the LUKS image on the machine and walks its filesystem, exactly as `backup verify` opens the anchor there. Machine-plane and non-interactive, so proxy-capable
    // for the same reason. Note that "local" in its help means "no account
    // server, no network, no credentials" — it does NOT mean the caller's laptop, and reading it that way is how a reviewer would talk themselves into `other`-plane, which would then refuse to run through a proxy. Update this only when the surface genuinely changes.
    //
    // 85 -> 88: `machine gpu list`, `repo gpu grant` and `repo gpu revoke` landed (PLAN-gpu-device-grants). Each runs a renet function on the machine that holds the GPU (the grant writes the machine's CDI grant file and the list reads its inventory), is non-interactive, and its config mirror is a cache of renet's own listing, so all three are genuinely proxy-capable like `repo up`.
    //
    // 88 -> 89: `repo prune` landed (PLAN-repo-docker-storage-prune R5). It runs repository_docker_prune on the machine holding the repository and is non-interactive, so it is proxy-capable like `repo trim`. `machine access push` (PLAN-ssh-key-source-ranges C1) is machine-plane but excluded below: an executor never rewrites its own access.
    //
    // 89 -> 90: `rdc job wait` landed (PLAN-detached-jobs J5). It follows a machine job over SSH like the other `job *` verbs, which are proxy-capable and never detachable (they read the spool).
    //
    // 90 -> 93: `repo privilege grant`, `repo privilege revoke` and `repo privilege show` landed. Each runs a repository_permission_* renet function on the machine that holds the repository and is non-interactive, so all three are proxy-capable and detachable like `repo gpu grant`.
    //
    // 93 -> 94: `repo health` (PLAN-health-checks-local G3) runs repository_health on the machine that holds the repository, non-interactive, so proxy-capable and detachable like `repo status`.
    //
    // 94 -> 96: `repo repair` and `machine repair` (PLAN-health-checks-local X2, X4) run renet functions on the machine that holds the repository, non-interactive, so proxy-capable and detachable.
    //
    // 96 -> 97: `rdc job dismiss` landed. It acknowledges a ticket in the machine's job spool over SSH like the other `job *` verbs, which are proxy-capable and never detachable.
    // 97 -> 96: `machine prune` judges --orphaned-repos and --prune-unknown against the caller's configs, so it is excluded from proxying.
    //
    // 96 -> 132: PLAN-rmcp-local-mcp LM10 (D57). Seven machine-plane commands left PROXY_EXCLUSIONS (`backup check`, `backup repair`, `backup toc-key sync`, `machine converge`, `machine prune`, `machine scan-keys`, `config reconcile`), because the executor holds the session config their reason named as the caller's, and 29 config and `other` plane commands joined through EXECUTOR_SERVED.
    // 132 -> 133: `forensics level` (PLAN-forensics-investigation FI8) joined the machine plane as one forensics_level job.
    // 133 -> 136: FI11 serves `incident status`, `repo flows` and `repo opens` through EXECUTOR_SERVED with the single-use forensics read ticket.
    // 136 -> 138: `vscode expose` and `vscode unexpose` (PLAN-vscode-browser-exposure V3) run repository_vscode_expose and repository_vscode_unexpose on the machine that holds the repository, non-interactive, so proxy-capable.
    // 138 -> 141: PLAN-ai-security-fixes-mobile CL1 (`advisory check`, `advisory list`, `advisory show`).
    // 141 -> 155: the 14 config-plane commands that joined EXECUTOR_SERVED with the console fix of 2026-12-01.
    // 155 -> 159: `repo freeze`, `repo thaw`, `repo route switch` and `repo route reset` (PLAN-ai-security-fixes-mobile RV1-RV4) run repository_freeze, repository_thaw, repository_route_switch and repository_route_reset on the machine that holds the repository, non-interactive, so proxy-capable.
    // 159 -> 160: `stack propose` (PLAN-ai-security-fixes-mobile SL2) reads the repository's containers on its machine, non-interactive, so proxy-capable.
    // 160 -> 161: `repo canary status` (PLAN-canary-on-clusters C7) joins EXECUTOR_SERVED, read-only against the session config.
    // 161 -> 162: `machine fingerprint` joins EXECUTOR_SERVED, a read of one address.
    // 162 -> 165: `repo exact-browse enable`, `disable` and `status` (PLAN-backup-toc-exact-opt-in X2) run the repository_exact_browse_* renet functions on the repository's machine, non-interactive once --yes answers, so proxy-capable.
    // 165 -> 166: `repo deleted list` asks the machines which deleted repositories they still keep; non-interactive, so proxy-capable.
    // 166 -> 167: `repo undelete` brings one of them back.
    // 167 -> 168: `repo own-port` gives an app a port of the machine under its own number, or takes it back.
    // 168 -> 172: `blueprint list|show|install|publish`, the tested app packages.
    // 172 -> 174: `backup store key set|remove`, for a person with the passkey.
    expect(proxyCapableCommands().length).toBe(174);
  });

  it('every refusal carries a reason, and every proxyable command carries none', () => {
    // The CLI's --proxy guard prints proxyBlockedReason, so a command can never be refused without telling the operator why.
    for (const cmd of CLI_CONTRACT.commands) {
      if (cmd.proxyCapable) {
        expect(cmd.proxyBlockedReason, cmd.pathKey).toBeUndefined();
      } else {
        expect(cmd.proxyBlockedReason, cmd.pathKey).toBeTruthy();
      }
    }
  });

  it('excludes the machine commands a remote executor must not run', () => {
    // Two classes. Client-side transfer: the paths exist only on the operator's own disk. Local effect: the command reaches a machine, but its whole point is to write what it found back into the CALLER's config or filesystem.
    const excluded = [
      'repo sync upload',
      'repo sync download',
      'repo sync status',
      'machine infra tls pull',
      'cluster kubeconfig',
    ];
    // Rewrites the machine's authorized_keys, including the executor's own key's line: an executor never changes its own access (PLAN-ssh-key-source-ranges C1).
    excluded.push('machine access push');
    // First contact takes a password typed at the caller's terminal and pins the host key into the caller's config (PLAN-machine-access-approvals MA15).
    excluded.push('machine enrol');
    // Client-side rsync of the encrypted repo image to or from the operator's own disk (PLAN-backup-local-image C1).
    excluded.push('backup download', 'backup upload');
    // The operator's credential or token drives them: the listing key, the passphrase checks and the repair's account calls (PLAN-backup-integrity C3 to C5, S2).
    excluded.push('backup churn');
    // `rdc server` finds the box through the caller's install record, drives child commands and prints the server's keys; `server install` is interactive (PLAN-enterprise-tenants C7).
    excluded.push('server status', 'server upgrade', 'server backup', 'server cert apply');
    // Judged against every config the caller can read: an executor would judge against its own configs and could delete an image the caller's config names.
    excluded.push('repo admin orphan list', 'repo admin orphan delete');
    // It gives a disk key of the caller's config to a disk, at the caller's terminal only.
    excluded.push('repo admin orphan adopt');
    // Reads a source tree on the caller's disk (--path) or the caller's own computer, and asks the caller's renet for the verdict.
    excluded.push('repo import-check');

    for (const pathKey of excluded) {
      const cmd = getCommand(pathKey);
      expect(cmd?.plane, pathKey).toBe('machine');
      expect(cmd?.interactive, pathKey).toBe(false);
      expect(cmd?.proxyCapable, pathKey).toBe(false);
      expect(cmd?.proxyBlockedReason, pathKey).toBeTruthy();
    }

    // Every other machine-plane, non-interactive command IS proxyable, so this list is the complete exclusion set rather than a sample.
    const blocked = CLI_CONTRACT.commands
      .filter((c) => c.plane === 'machine' && !c.interactive && !c.proxyCapable)
      .map((c) => c.pathKey)
      .sort((a, b) => Number(a > b) - Number(a < b));
    expect(blocked).toEqual([...excluded].sort((a, b) => Number(a > b) - Number(a < b)));

    // Reads a local file but ships the bytes inside the renet params, which crosses the wire fine — param building, not a transfer.
    expect(getCommand('repo admin template apply')?.proxyCapable).toBe(true);
  });

  it('looks a command up by path key', () => {
    const repoUp = getCommand('repo up');
    expect(repoUp?.domain).toBe('repo');
    expect(repoUp?.plane).toBe('machine');
    expect(repoUp?.proxyCapable).toBe(true);
    expect(repoUp?.machineOption).toBe('machine');
    expect(getCommand('nope not a command')).toBeUndefined();
  });

  it('groups by domain', () => {
    const byDomain = commandsByDomain();
    expect(byDomain.get('repo')?.length).toBeGreaterThan(0);
    expect(byDomain.get('repo')?.every((c) => c.domain === 'repo')).toBe(true);
  });

  it('filters to the commands a selected resource can drive', () => {
    // A command drives a resource through EITHER binding: the flag or the positional. `repo cat` binds its repo positionally (repoOption is null, repoPositional is "ref"), so a repoOption-only filter would drop it.
    const forMachine = commandsForContext({ machine: true });
    expect(forMachine.every((c) => c.machineOption !== null || c.machinePositional !== null)).toBe(
      true
    );
    expect(forMachine.map((c) => c.pathKey)).toContain('repo up');

    const forRepo = commandsForContext({ repo: true });
    expect(forRepo.every((c) => c.repoOption !== null || c.repoPositional !== null)).toBe(true);
    // `repo cat` binds its repo positionally, and still shows up on a repo page.
    expect(forRepo.map((c) => c.pathKey)).toContain('repo cat');

    // No context means no filtering.
    expect(commandsForContext({}).length).toBe(CLI_CONTRACT.commands.length);
  });

  it('records the enum options, so a consumer can render a hard Select', () => {
    // An option carries `choices` exactly when it declared Commander .choices(). Absent means free-form, so the console renders a text input instead.
    const enums = CLI_CONTRACT.commands
      .flatMap((c) => c.options.map((o) => ({ cmd: c.pathKey, opt: o })))
      .filter(({ opt }) => opt.choices)
      .map(({ cmd, opt }) => `${cmd} --${opt.long}=${opt.choices?.join('|')}`)
      .sort((a, b) => Number(a > b) - Number(a < b));

    expect(enums).toEqual([
      'backup restore --lineage=fork|original',
      'backup strategy set --mode=hot|cold',
      'blueprint install --reach=public|login|private|closed',
      'cluster create --control-ds-backend=local|ceph',
      'cluster fork --writes=local|ceph',
      'config audit log --actor=human|agent',
      // #34: `datastore init` dispatched a renet verb that does not exist. The real named-registry surface replaces it, and `--backend` names the two BACKENDS the schema actually has (local file-backed vs rbd), not the old local|ceph.
      'datastore attach --writes=local|ceph',
      'datastore create --backend=local|rbd',
      'datastore fork --writes=local|ceph',
      'machine converge --policy=epoch|always',
      // A4 .choices() sweep: machine list --sort, provider add --ssh-key-format, repo migrate/pull/push --strategy, and the three vscode --server-provider commands are the eight enums added this wave.
      'machine list --sort=name|ip|user|port|datastore',
      'ops down --backend=kvm|qemu|hyperv',
      'ops ssh --backend=kvm|qemu|hyperv',
      'ops status --backend=kvm|qemu|hyperv',
      'ops up --backend=kvm|qemu|hyperv',
      'provider add --ssh-key-format=inline_list|resource_id',
      'repo merge --resolve=ours|theirs',
      'repo migrate --strategy=auto|physical|shared',
      'repo policy set --auto-grow=true|false',
      'repo policy set --auto-trim=true|false',
      'repo policy set --egress-shells=bound|exempt',
      'repo policy set --lineage=fork|original',
      'repo policy set --workers=run|held',
      'repo pull --strategy=auto|physical|shared',
      'repo push --strategy=auto|physical|shared',
      'repo secret set --fork=none|placeholder|test-value',
      'repo secret set --mode=env|file',
      'serve --mode=daemon|container',
      'server bundle --arch=amd64|arm64',
      'server install --ai-kv=f16|q8_0',
      'server install --licence=auto|free',
      'server install --tls=letsencrypt|cloudflare|byo',
      'vscode connect --server-provider=openvscode|code-server',
      'vscode serve status --server-provider=openvscode|code-server',
      'vscode serve stop --server-provider=openvscode|code-server',
    ]);
  });

  it('no enum option defaults outside its own choices', () => {
    // The CLI would reject its own default. checkContractInvariants enforces
    // this too; asserted here so the failure names the option.
    for (const cmd of CLI_CONTRACT.commands) {
      for (const opt of cmd.options) {
        if (opt.choices && opt.defaultValue !== null) {
          expect(opt.choices, `${cmd.pathKey} --${opt.long}`).toContain(opt.defaultValue);
        }
      }
    }
  });

  it('serialises positional arguments, and binds a repo-ref positional to repoPositional', () => {
    // The contract used to be options-only (this test used to assert zero positionals). The ref concept added the serialisation rule, so positionals now travel — and a repo-ref positional MUST surface as repoPositional, or the console picker and the executor's policy scope silently degrade.
    const cat = getCommand('repo cat');
    expect(cat?.positionals).toEqual([
      {
        name: 'ref',
        kind: 'repo-ref',
        required: true,
        variadic: false,
        descriptionKey: 'options.repoRef',
        label:
          'Repository ref: name, or name:tag, optionally with @machine (for example shop or shop:test)',
      },
    ]);
    expect(cat?.repoPositional).toBe('ref');
    expect(cat?.machinePositional).toBeNull();

    // job status/logs name the job positionally (kind job-id, no picker binding).
    for (const pathKey of ['job status', 'job logs']) {
      const cmd = getCommand(pathKey);
      expect(
        cmd?.positionals.map((p) => p.kind),
        pathKey
      ).toEqual(['job-id']);
      expect(cmd?.repoPositional, pathKey).toBeNull();
      expect(cmd?.machinePositional, pathKey).toBeNull();
    }

    // A machine verb's `<name>` positional names an EXISTING machine, so it MUST bind machinePositional (the console's machine picker and container discovery resolve the machine from it). The creators name a machine that does not exist yet, so they stay unbound.
    const status = getCommand('machine status');
    expect(status?.positionals.map((p) => p.kind)).toEqual(['machine']);
    expect(status?.machinePositional).toBe('name');
    expect(getCommand('machine add')?.machinePositional).toBeNull();

    // Every positional a command declares has a non-empty name, so a consumer can key a form field or a positionals-bag entry off it.
    for (const cmd of CLI_CONTRACT.commands) {
      for (const positional of cmd.positionals) {
        expect(positional.name.length, `${cmd.pathKey}`).toBeGreaterThan(0);
      }
    }
  });

  it('marks a proxyable non-job command detachable, and never a job command', () => {
    // detachable = proxyCapable && domain !== 'job', minus the section 24 exceptions. It is the field --background
    // and the serve dispatch read to decide whether to start a machine job.
    expect(getCommand('repo up')?.detachable).toBe(true);
    expect(getCommand('repo cat')?.detachable).toBe(true);
    for (const cmd of CLI_CONTRACT.commands) {
      if (cmd.domain === 'job') expect(cmd.detachable, cmd.pathKey).toBe(false);
      if (cmd.detachable) expect(cmd.proxyCapable, cmd.pathKey).toBe(true);
    }
  });

  it('pins the detachable set to the J0b machine-plane job audit', () => {
    // agent/plans/PLAN-detached-jobs.md, "J0b machine-plane job audit": every proxyable machine-plane command runs as one machine job (section 14) except the rows whose form is `exempt`. The proxyable exempt rows are exactly these, each with its reason in DETACH_EXCLUSIONS (`stack propose`, PLAN-ai-security-fixes-mobile SL2, runs two fixed listings per container from the operator side). A command added to the machine plane joins the detachable set by default, and this list changes with it, which is the point: the set is decided, never drifted into.
    const exceptions = CLI_CONTRACT.commands
      .filter((c) => c.proxyCapable && c.plane === 'machine' && c.domain !== 'job' && !c.detachable)
      .map((c) => c.pathKey)
      .sort((a, b) => a.localeCompare(b));
    expect(exceptions).toEqual([
      'advisory check',
      'backup check',
      'backup repair',
      'backup toc-key sync',
      'blueprint install',
      'blueprint publish',
      'cluster destroy',
      'datastore list',
      'machine deprovision',
      'machine infra tls push',
      'machine scan-keys',
      'repo deleted list',
      'repo own-port',
      'repo undelete',
      'stack propose',
      'vscode serve status',
      'vscode serve stop',
    ]);
    const detachable = CLI_CONTRACT.commands.filter((c) => c.detachable).map((c) => c.pathKey);
    // 81 -> 82: `repo health` (one repository_health read job, its print a step). 82 -> 84: `repo repair` and `machine repair` (PLAN-health-checks-local X2, X4). 84 -> 83: `machine prune` was not proxy-capable, so not detachable.
    // 83 -> 86: LM10 (D57) made seven machine-plane commands of the surface table proxy-capable; `machine prune`, `machine converge` and `config reconcile` run as machine jobs, and the other four are section 24 exceptions above. 86 -> 87: `forensics level` (FI8), a CONVERTED single-call job of plans-repo.ts.
    // 87 -> 89: `vscode expose` and `vscode unexpose` (PLAN-vscode-browser-exposure V3), CONVERTED single-call jobs of plans-repo.ts. 89 -> 90: `advisory check` (CL1), a detachable machine-plane probe.
    // 90 -> 93: `repo freeze`, `repo thaw`, `repo route switch` and `repo route reset`, repo-exclusive single-call machine jobs of plans-repo.ts. `advisory check` is not detachable: its DETACH_EXCLUSIONS row (several renet calls across repositories) is listed above, so the earlier 89 -> 90 note for it was wrong.
    // 93 -> 96: `repo exact-browse enable`, `disable` and `status` (X2), single-call machine jobs of plans-repo.ts.
    expect(detachable).toHaveLength(96);
    expect(getCommand('machine prune')?.proxyCapable).toBe(true);
    expect(getCommand('machine prune')?.detachable).toBe(true);
    // The J0 covered verbs and the J0b converted rows a conversion box owns are all jobs; spot the four forms (single call, precondition fold, command-kind, multi-call).
    for (const pathKey of [
      'repo list',
      'repo create',
      'backup run',
      'repo migrate',
      'machine setup',
    ]) {
      expect(detachable, pathKey).toContain(pathKey);
    }
  });

  it('keys the exclusion tables only on commands that exist, and a planted unknown key is caught', () => {
    // The generator is a script that writes files on import, so it cannot be imported. Its staleExclusions statement is
    // lifted from the source text and evaluated, so weakening that statement turns this test red, and a planted key is the control.
    const source = readFileSync(
      fileURLToPath(new URL('../../../../cli/scripts/generate-cli-contract.ts', import.meta.url)),
      'utf-8'
    );
    // The two exclusion tables live in the curation module the generator imports, so their keys are read from that file's text.
    const curation = readFileSync(
      fileURLToPath(new URL('../../../../cli/scripts/lib/contract-curation.ts', import.meta.url)),
      'utf-8'
    );
    const tableKeys = (name: string): Record<string, string> => {
      const block =
        new RegExp(`const ${name}[^=]*=\\s*\\{([\\s\\S]*?)\\n\\};`).exec(curation)?.[1] ?? '';
      return Object.fromEntries(
        [...block.matchAll(/^ {2}'([^']+)':/gm)].map((m) => [m[1] as string, ''])
      );
    };
    const expression = /const staleExclusions = (\[[\s\S]*?\]\.filter\([^;]*\));/.exec(source)?.[1];
    if (!expression) throw new Error('staleExclusions statement not found in the generator');
    const generatorStale = new Function(
      'PROXY_EXCLUSIONS',
      'DETACH_EXCLUSIONS',
      'EXECUTOR_SERVED',
      'livePathKeys',
      `return ${expression.replaceAll(' as const', '')};`
    ) as (
      proxy: Record<string, string>,
      detach: Record<string, string>,
      served: Record<string, string>,
      live: Set<string>
    ) => Array<readonly [string, string]>;
    const proxy = tableKeys('PROXY_EXCLUSIONS');
    const detach = tableKeys('DETACH_EXCLUSIONS');
    // EXECUTOR_SERVED lives in this package (executor-served.ts) and the curation module re-exports it.
    expect(curation).toMatch(
      /export \{ EXECUTOR_SERVED \} from '@rediacc\/shared\/cli-contract\/executor-served';/
    );
    const served = { ...EXECUTOR_SERVED };
    expect(Object.keys(proxy).length).toBeGreaterThan(0);
    expect(Object.keys(detach).length).toBeGreaterThan(0);
    expect(Object.keys(served).length).toBeGreaterThan(0);
    const live = new Set(CLI_CONTRACT.commands.map((c) => c.pathKey));
    expect(generatorStale(proxy, detach, served, live)).toEqual([]);
    expect(generatorStale(proxy, { ...detach, 'repo no-such-verb': '' }, served, live)).toEqual([
      ['repo no-such-verb', 'DETACH_EXCLUSIONS'],
    ]);
    expect(generatorStale({ ...proxy, 'repo no-such-proxy': '' }, detach, served, live)).toEqual([
      ['repo no-such-proxy', 'PROXY_EXCLUSIONS'],
    ]);
    expect(generatorStale(proxy, detach, { ...served, 'repo no-such-served': '' }, live)).toEqual([
      ['repo no-such-served', 'EXECUTOR_SERVED'],
    ]);
  });

  it('gives every section 24 exception a --background refusal reason, and no other command one', () => {
    for (const cmd of CLI_CONTRACT.commands) {
      const exception = cmd.proxyCapable && cmd.domain !== 'job' && !cmd.detachable;
      if (exception) expect(cmd.detachBlockedReason, cmd.pathKey).toMatch(/without --background/);
      else expect(cmd.detachBlockedReason, cmd.pathKey).toBeUndefined();
    }
  });

  it('refuses a contract whose exception carries no reason, or whose job verb is detachable', () => {
    // Control for checkDetachable: the committed contract is clean, so plant each defect and watch the invariant name it.
    const cmd = getCommand('datastore list');
    const job = getCommand('job list');
    if (!cmd || !job) throw new Error('fixture commands missing');
    const planted = {
      ...CLI_CONTRACT,
      commands: [
        { ...cmd, detachBlockedReason: undefined },
        { ...job, detachable: true },
        { ...getCommand('repo up')!, detachBlockedReason: 'stray' },
      ],
    };
    const problems = checkContractInvariants(planted);
    expect(problems).toContain(
      'datastore list: proxyable but not detachable, with no detachBlockedReason'
    );
    expect(problems).toContain('job list: a job verb cannot be detachable');
    expect(problems).toContain(
      'repo up: detachBlockedReason set on a command that is not an exception'
    );
  });

  it('binds resource-shaped options to the right kinds', () => {
    // `kinds` is the picker HINT (pick-or-type combobox), distinct from the hard `choices` Select. The cross-plane transfer flags carry more than one kind: a repo can be migrated to a machine OR a cluster, while push and pull name only a machine. These are load-bearing for the console's PickerField.
    const kindsOf = (pathKey: string, long: string) =>
      getCommand(pathKey)?.options.find((o) => o.long === long)?.kinds;
    expect(kindsOf('repo push', 'to')).toEqual(['machine']);
    expect(kindsOf('repo pull', 'from')).toEqual(['machine']);
    expect(kindsOf('repo migrate', 'to')).toEqual(['machine', 'cluster']);
    expect(kindsOf('datastore attach', 'to')).toEqual(['machine']);

    // Every `--machine` flag, across the whole surface, binds the machine kind.
    for (const cmd of CLI_CONTRACT.commands) {
      for (const opt of cmd.options) {
        if (opt.long === 'machine') {
          expect(opt.kinds, `${cmd.pathKey} --machine`).toEqual(['machine']);
        }
      }
    }
  });

  it('gives every option a tier and never hides a mandatory option', () => {
    // tier is required (STAGE-3 tightening): the console reads it to fold `advanced` options behind a disclosure. A mandatory option can never be `advanced` — the CLI refuses to run without it, so it must always show.
    for (const cmd of CLI_CONTRACT.commands) {
      for (const opt of cmd.options) {
        expect(['common', 'advanced'], `${cmd.pathKey} --${opt.long}`).toContain(opt.tier);
        if (opt.mandatory) {
          expect(opt.tier, `${cmd.pathKey} --${opt.long}`).not.toBe('advanced');
        }
      }
    }
  });

  it('only binds kinds that the discovery registry can resolve', () => {
    // Every kind a console renders a picker for must have an entry in RESOURCE_DISCOVERY, or the picker would have no source to populate from.
    const known = new Set(Object.keys(RESOURCE_DISCOVERY));
    for (const cmd of CLI_CONTRACT.commands) {
      for (const opt of cmd.options) {
        for (const kind of opt.kinds ?? []) {
          expect(known, `${cmd.pathKey} --${opt.long}`).toContain(kind);
        }
      }
    }
  });

  it('resolves every example description key and only fills real fields', () => {
    // An example's descriptionKey feeds the CLI help "Examples:" block, so it must exist in the English bundle. Its `values` drive console click-to-fill, so every key must name a real form field — a positional or an option — of that same command, or the fill would target a field the form never renders.
    const enPath = fileURLToPath(new URL('../data/i18n/en.json', import.meta.url));
    const en: Record<string, string> = JSON.parse(readFileSync(enPath, 'utf-8'));

    const missingKeys: string[] = [];
    const strayValues: string[] = [];
    for (const cmd of CLI_CONTRACT.commands) {
      const issues = collectExampleIssues(cmd, en);
      missingKeys.push(...issues.missingKeys);
      strayValues.push(...issues.strayValues);
    }

    expect(missingKeys).toEqual([]);
    expect(strayValues).toEqual([]);
  });

  it('gives every output hint a primaryKey among its columns', () => {
    // ResultView routes a table row to a detail page via primaryKey, so it must be one of the columns actually shown. (checkContractInvariants enforces
    // this too; asserted here so a failure names the command.)
    for (const cmd of CLI_CONTRACT.commands) {
      if (cmd.output) {
        expect(cmd.output.columns, cmd.pathKey).toContain(cmd.output.primaryKey);
      }
    }
  });

  it('keeps keywords lowercase palette-safe tokens', () => {
    // Keywords are untranslated english search tokens the palette scores against. They must be lowercase kebab-shaped so the scorer treats them uniformly.
    for (const cmd of CLI_CONTRACT.commands) {
      for (const kw of cmd.keywords ?? []) {
        expect(kw, `${cmd.pathKey}: ${kw}`).toMatch(/^[a-z][a-z0-9-]*$/);
      }
    }
  });

  it('marks a secret-bearing option sensitive so the console can redact it', () => {
    // `repo secret set --value` carries the secret; the console masks the input
    // and redacts it from run history. The `--key` names the secret, not its value, so it is NOT sensitive.
    const set = getCommand('repo secret set');
    expect(set?.options.find((o) => o.long === 'value')?.sensitive).toBe(true);
    expect(set?.options.find((o) => o.long === 'key')?.sensitive).toBeUndefined();
  });
});

describe('proxyCapable on a non-executor command', () => {
  it('fails validation for a planted proxyCapable local-only command and passes the real contract', () => {
    const local = CLI_CONTRACT.commands.find(
      (c) => c.plane !== 'machine' && !c.proxyCapable && !EXECUTOR_SERVED_COMMANDS.has(c.pathKey)
    );
    if (!local) throw new Error('fixture: no non-executor off-machine command');
    const planted = {
      ...CLI_CONTRACT,
      commands: [
        {
          ...local,
          interactive: false,
          proxyCapable: true,
          proxyBlockedReason: undefined,
        },
      ],
    };
    expect(checkContractInvariants(planted)).toContain(
      `${local.pathKey}: proxyCapable but plane is "${local.plane}" and the command is not executor-served`
    );
    expect(checkContractInvariants(CLI_CONTRACT)).toEqual([]);
  });
});
