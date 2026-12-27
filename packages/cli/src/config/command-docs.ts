import { WK_ACCOUNT_DEFAULT_ORIGIN } from '@rediacc/shared/config/well-known.generated';
/**
 * Curated per-command documentation registries: worked examples, palette
 * search keywords, and list-output tabulation hints. A separate module from
 * COMMAND_METADATA (which is at its max-lines budget), this file is pure
 * data with NO imports, so the contract generator AND the repo-root
 * scripts/gen/validate-cli-examples.ts can both load it without dragging in the
 * CLI. Keep it dependency-free.
 *
 * Every registry is keyed by a command's pathKey (e.g. "repo fork"). The
 * generator gates every key against the live tree, a stale key fails the
 * regen loudly. Curation rules per registry:
 *
 * COMMAND_EXAMPLES, ~35 high-traffic commands, 1-3 examples each.
 *   - `command`: the full line a laptop would type, positional-ref syntax,
 *     CONCRETE dummy values (shop, prod-1, test), never `<placeholders>`.
 *   - `descriptionKey`: `commands.<path>.examples.<slug>`; the English string
 *     MUST exist in i18n/locales/en/cli.json (the generator resolves the label
 *     from it and fails when missing). The key shape makes the strings flow
 *     into the English texts of the contract automatically.
 *   - The generator parses each command against the command's own declared
 *     positionals/options to derive the click-to-fill `values` map; an unknown
 *     flag, bad arity, out-of-choices value, missing mandatory option, or
 *     missing required positional fails the regen.
 *
 * COMMAND_KEYWORDS, 3-8 lowercase english tokens per command, beyond the
 *   words already in the path and label. Untranslated by design (the palette
 *   scores against the operator's typing, which is language-neutral for CLI
 *   nouns). Gated: lowercase ascii ([a-z][a-z0-9-]*).
 *
 * COMMAND_OUTPUT_HINTS, the ~17 list-shaped commands. `columns` must be read
 *   from the command's REAL `-o json` output implementation (never guessed),
 *   in display order; `primaryKey` is the column that identifies a row and
 *   must be one of `columns` (gated).
 */

/** A worked example: the command line plus the i18n key of its description. */
export interface CommandExampleDef {
  /** Full example line, e.g. "rdc repo fork shop --tag test". */
  command: string;
  /** i18n key following `commands.<path>.examples.<slug>`. */
  descriptionKey: string;
}

export { COMMAND_KEYWORDS, COMMAND_OUTPUT_HINTS } from './command-docs-hints.js';

export const COMMAND_EXAMPLES: Record<string, readonly CommandExampleDef[]> = {
  // ── repo lifecycle ───────────────────────────────────────────────────────
  'repo up': [
    { command: 'rdc repo up shop', descriptionKey: 'commands.repo.up.examples.basic' },
    { command: 'rdc repo up --all -m prod-1', descriptionKey: 'commands.repo.up.examples.all' },
  ],
  'repo down': [
    { command: 'rdc repo down shop', descriptionKey: 'commands.repo.down.examples.basic' },
    {
      command: 'rdc repo down shop --unmount',
      descriptionKey: 'commands.repo.down.examples.unmount',
    },
  ],
  'backup store key set': [
    {
      command: 'rdc backup store key set office',
      descriptionKey: 'commands.backup.store.key.set.examples.basic',
    },
    {
      command: 'rdc backup store key set office --stdin',
      descriptionKey: 'commands.backup.store.key.set.examples.stdin',
    },
  ],
  'backup store key remove': [
    {
      command: 'rdc backup store key remove office',
      descriptionKey: 'commands.backup.store.key.remove.examples.basic',
    },
  ],
  'blueprint install': [
    {
      command:
        'rdc blueprint install wordpress -m prod-1 --repo blog --answer admin_email=admin@example.com',
      descriptionKey: 'commands.blueprint.install.examples.basic',
    },
    {
      command:
        'rdc blueprint install wordpress -m prod-1 --repo blog --size 20G --answer admin_email=admin@example.com --answer site_title=Blog',
      descriptionKey: 'commands.blueprint.install.examples.sized',
    },
  ],
  'blueprint publish': [
    {
      command: 'rdc blueprint publish blog',
      descriptionKey: 'commands.blueprint.publish.examples.basic',
    },
  ],
  'repo create': [
    {
      command: 'rdc repo create shop -m prod-1 --size 2G',
      descriptionKey: 'commands.repo.create.examples.basic',
    },
    {
      command: 'rdc repo create shop -m prod-1 --size 5G',
      descriptionKey: 'commands.repo.create.examples.sized',
    },
  ],
  'repo fork': [
    {
      command: 'rdc repo fork shop --tag test',
      descriptionKey: 'commands.repo.fork.examples.basic',
    },
    {
      command: 'rdc repo fork shop --tag staging --up',
      descriptionKey: 'commands.repo.fork.examples.andStart',
    },
    {
      command: 'rdc repo fork shop --tag fix --read-only',
      descriptionKey: 'commands.repo.fork.examples.readOnly',
    },
  ],
  'repo freeze': [
    {
      command: 'rdc repo freeze shop --maintenance-page --max 45m',
      descriptionKey: 'commands.repo.freeze.examples.maintenance',
    },
  ],
  'repo thaw': [
    { command: 'rdc repo thaw shop', descriptionKey: 'commands.repo.thaw.examples.basic' },
  ],
  'repo route switch': [
    {
      command: 'rdc repo route switch shop --to shop:fix',
      descriptionKey: 'commands.repo.route.switch.examples.basic',
    },
  ],
  'repo route reset': [
    {
      command: 'rdc repo route reset shop',
      descriptionKey: 'commands.repo.route.reset.examples.basic',
    },
  ],
  'repo policy set': [
    {
      command: 'rdc repo policy set shop:fix --egress registry',
      descriptionKey: 'commands.repo.policy.set.examples.egress',
    },
    {
      command: 'rdc repo policy set shop:fix --workers held',
      descriptionKey: 'commands.repo.policy.set.examples.workers',
    },
  ],
  'repo delete': [
    { command: 'rdc repo delete shop', descriptionKey: 'commands.repo.delete.examples.basic' },
    { command: 'rdc repo delete shop:test', descriptionKey: 'commands.repo.delete.examples.fork' },
  ],
  'repo promote': [
    {
      command: 'rdc repo promote shop:test',
      descriptionKey: 'commands.repo.promote.examples.basic',
    },
    {
      command: 'rdc repo promote shop:test --yes',
      descriptionKey: 'commands.repo.promote.examples.noConfirm',
    },
  ],
  'repo list': [
    { command: 'rdc repo list -m prod-1', descriptionKey: 'commands.repo.list.examples.basic' },
    {
      command: 'rdc repo list --datastore data-1',
      descriptionKey: 'commands.repo.list.examples.byDatastore',
    },
  ],
  // The storage examples are gone with the arm they demonstrated. An example is the most load-bearing documentation there is: the backup-restore tutorial ran `rdc repo push my-app --to my-storage` straight out of this list and failed 14 seconds into a CI job.
  'repo push': [
    {
      command: 'rdc repo push shop --to-machine server-1',
      descriptionKey: 'commands.repo.push.examples.toMachine',
    },
  ],
  'repo pull': [
    {
      command: 'rdc repo pull shop --from-machine server-1',
      descriptionKey: 'commands.repo.pull.examples.basic',
    },
    {
      command: 'rdc repo pull shop --from-machine server-1 --up',
      descriptionKey: 'commands.repo.pull.examples.andStart',
    },
  ],
  'repo migrate': [
    {
      command: 'rdc repo migrate shop --to server-1',
      descriptionKey: 'commands.repo.migrate.examples.basic',
    },
    {
      command: 'rdc repo migrate shop --to server-1 --strategy physical',
      descriptionKey: 'commands.repo.migrate.examples.strategy',
    },
  ],
  'repo logs': [
    { command: 'rdc repo logs shop', descriptionKey: 'commands.repo.logs.examples.basic' },
    {
      command: 'rdc repo logs shop -c web --lines 50',
      descriptionKey: 'commands.repo.logs.examples.container',
    },
  ],
  'repo exec': [
    {
      command: 'rdc repo exec shop -c web whoami',
      descriptionKey: 'commands.repo.exec.examples.basic',
    },
    {
      command: 'rdc repo exec shop -c web -i bash',
      descriptionKey: 'commands.repo.exec.examples.interactive',
    },
    {
      command: 'rdc repo exec shop -c web -- ls -la /var/log',
      descriptionKey: 'commands.repo.exec.examples.separator',
    },
  ],
  'repo cat': [
    {
      command: 'rdc repo cat shop --remote-file etc/config.toml',
      descriptionKey: 'commands.repo.cat.examples.basic',
    },
  ],
  'repo sync upload': [
    {
      command: 'rdc repo sync upload shop --local ./site',
      descriptionKey: 'commands.repo.sync.upload.examples.dir',
    },
    {
      command: 'rdc repo sync upload shop --local ./config.toml --remote-file etc/config.toml',
      descriptionKey: 'commands.repo.sync.upload.examples.file',
    },
  ],
  'repo sync download': [
    {
      command: 'rdc repo sync download shop --local ./backup',
      descriptionKey: 'commands.repo.sync.download.examples.dir',
    },
    {
      command: 'rdc repo sync download shop --local ./out --remote-file etc/config.toml',
      descriptionKey: 'commands.repo.sync.download.examples.file',
    },
  ],
  'repo secret set': [
    {
      command: 'rdc repo secret set shop --key API_TOKEN --value -',
      descriptionKey: 'commands.repo.secret.set.examples.basic',
    },
    {
      command: 'rdc repo secret set shop --key DB_PASSWORD --value - --mode env',
      descriptionKey: 'commands.repo.secret.set.examples.envMode',
    },
  ],
  'repo secret get': [
    {
      command: 'rdc repo secret get shop --key API_TOKEN',
      descriptionKey: 'commands.repo.secret.get.examples.basic',
    },
  ],
  // ── machine ──────────────────────────────────────────────────────────────
  'machine add': [
    {
      command: 'rdc machine add prod-1 --ip 203.0.113.10 --user root',
      descriptionKey: 'commands.machine.add.examples.basic',
    },
    {
      command: 'rdc machine add prod-1 --ip 203.0.113.10 --user admin --port 2222',
      descriptionKey: 'commands.machine.add.examples.customPort',
    },
    {
      command: 'rdc machine add prod-1 --ip 203.0.113.10 --user root --ask-password',
      descriptionKey: 'commands.machine.add.examples.password',
    },
  ],
  'machine fingerprint': [
    {
      command: 'rdc machine fingerprint --ip 203.0.113.10',
      descriptionKey: 'commands.machine.fingerprint.examples.basic',
    },
  ],
  'machine list': [
    { command: 'rdc machine list', descriptionKey: 'commands.machine.list.examples.basic' },
    {
      command: 'rdc machine list --sort name',
      descriptionKey: 'commands.machine.list.examples.sorted',
    },
  ],
  'machine status': [
    {
      command: 'rdc machine status prod-1',
      descriptionKey: 'commands.machine.status.examples.basic',
    },
    {
      command: 'rdc machine status prod-1 --containers',
      descriptionKey: 'commands.machine.status.examples.containers',
    },
  ],
  'machine provision': [
    {
      command: 'rdc machine provision prod-1 --provider hetzner',
      descriptionKey: 'commands.machine.provision.examples.basic',
    },
    {
      command: 'rdc machine provision prod-1 --provider hetzner --region fsn1 --type cx22',
      descriptionKey: 'commands.machine.provision.examples.sized',
    },
  ],
  // ── backup ───────────────────────────────────────────────────────────────
  'backup run': [
    {
      command: 'rdc backup run nightly -m prod-1',
      descriptionKey: 'commands.backup.run.examples.basic',
    },
  ],
  'backup list': [
    { command: 'rdc backup list -m prod-1', descriptionKey: 'commands.backup.list.examples.basic' },
    {
      command: 'rdc backup list -m prod-1 --path hot',
      descriptionKey: 'commands.backup.list.examples.byPath',
    },
  ],
  'backup restore': [
    {
      command: 'rdc backup restore shop@backup-1 -m prod-1',
      descriptionKey: 'commands.backup.restore.examples.basic',
    },
    {
      command: 'rdc backup restore shop@backup-1 --as shop-restored -m prod-1 --up',
      descriptionKey: 'commands.backup.restore.examples.asNewRepo',
    },
  ],
  'backup strategy set': [
    {
      command: 'rdc backup strategy set nightly --cron "0 3 * * *" --mode hot',
      descriptionKey: 'commands.backup.strategy.set.examples.configure',
    },
    {
      command: 'rdc backup strategy set nightly --disable',
      descriptionKey: 'commands.backup.strategy.set.examples.disable',
    },
  ],
  // ── datastore ────────────────────────────────────────────────────────────
  'datastore create': [
    {
      command: 'rdc datastore create data-1 -m prod-1 --size 50G',
      descriptionKey: 'commands.datastore.create.examples.basic',
    },
    {
      command: 'rdc datastore create pool-a -m prod-1 --size 100G --backend rbd',
      descriptionKey: 'commands.datastore.create.examples.ceph',
    },
  ],
  'datastore attach': [
    {
      command: 'rdc datastore attach data-1 --to prod-1',
      descriptionKey: 'commands.datastore.attach.examples.basic',
    },
    {
      command: 'rdc datastore attach data-1 --to prod-1 --writes ceph',
      descriptionKey: 'commands.datastore.attach.examples.cephWrites',
    },
  ],
  'datastore fork': [
    {
      command: 'rdc datastore fork data-1 --tag test',
      descriptionKey: 'commands.datastore.fork.examples.basic',
    },
    {
      command: 'rdc datastore fork data-1 --tag test --attach-to prod-1 --writes local',
      descriptionKey: 'commands.datastore.fork.examples.andAttach',
    },
  ],
  'datastore list': [
    { command: 'rdc datastore list', descriptionKey: 'commands.datastore.list.examples.basic' },
    {
      command: 'rdc datastore list prod-1',
      descriptionKey: 'commands.datastore.list.examples.byPlace',
    },
  ],
  // ── cluster ──────────────────────────────────────────────────────────────
  'cluster create': [
    {
      command: 'rdc cluster create k8s-main --provider hetzner --pool k8s:k8s-server:3',
      descriptionKey: 'commands.cluster.create.examples.basic',
    },
    {
      command:
        'rdc cluster create k8s-main --declare-only --provider hetzner --pool k8s:k8s-server:3 --control-node prod-1',
      descriptionKey: 'commands.cluster.create.examples.declareOnly',
    },
  ],
  'cluster fork': [
    {
      command: 'rdc cluster fork k8s-main --tag test --to k8s-copy',
      descriptionKey: 'commands.cluster.fork.examples.basic',
    },
    {
      command: 'rdc cluster fork k8s-main --tag staging --to k8s-stage --up',
      descriptionKey: 'commands.cluster.fork.examples.andStart',
    },
  ],
  'cluster join': [
    {
      command: 'rdc cluster join server-2 --cluster k8s-main',
      descriptionKey: 'commands.cluster.join.examples.basic',
    },
  ],
  // ── access ───────────────────────────────────────────────────────────────
  'term connect': [
    {
      command: 'rdc term connect prod-1',
      descriptionKey: 'commands.term.connect.examples.machine',
    },
    { command: 'rdc term connect shop', descriptionKey: 'commands.term.connect.examples.repo' },
    {
      command: 'rdc term connect prod-1 -c uptime',
      descriptionKey: 'commands.term.connect.examples.runCommand',
    },
  ],
  'vscode connect': [
    {
      command: 'rdc vscode connect shop',
      descriptionKey: 'commands.vscode.connect.examples.basic',
    },
    {
      command: 'rdc vscode connect shop -f /workspace',
      descriptionKey: 'commands.vscode.connect.examples.folder',
    },
  ],
  // ── jobs ─────────────────────────────────────────────────────────────────
  'job list': [
    { command: 'rdc job list -m prod-1', descriptionKey: 'commands.job.list.examples.basic' },
  ],
  'job status': [
    {
      command: 'rdc job status 12345 -m prod-1',
      descriptionKey: 'commands.job.status.examples.basic',
    },
  ],
  'job logs': [
    { command: 'rdc job logs 12345 -m prod-1', descriptionKey: 'commands.job.logs.examples.basic' },
    {
      command: 'rdc job logs 12345 -m prod-1 --follow',
      descriptionKey: 'commands.job.logs.examples.follow',
    },
  ],
  'job wait': [
    { command: 'rdc job wait 12345', descriptionKey: 'commands.job.wait.examples.basic' },
  ],
  'job cancel': [
    {
      command: 'rdc job cancel 12345 -m prod-1',
      descriptionKey: 'commands.job.cancel.examples.basic',
    },
  ],
  // ── config / server ──────────────────────────────────────────────────────
  'config init': [
    {
      command: 'rdc config init production',
      descriptionKey: 'commands.config.init.examples.basic',
    },
    {
      command: `rdc config init staging --server ${WK_ACCOUNT_DEFAULT_ORIGIN}`,
      descriptionKey: 'commands.config.init.examples.withServer',
    },
  ],
  serve: [
    { command: 'rdc serve', descriptionKey: 'commands.serve.examples.basic' },
    { command: 'rdc serve --port 8080', descriptionKey: 'commands.serve.examples.customPort' },
    { command: 'rdc serve --mode container', descriptionKey: 'commands.serve.examples.container' },
  ],
  'server install': [
    {
      command: 'rdc server install --ip 203.0.113.10 --user admin --domain accounts.example.com',
      descriptionKey: 'commands.server.install.examples.brought',
    },
    {
      command:
        'rdc server install server-1 --domain accounts.example.com --owner owner@example.com --yes',
      descriptionKey: 'commands.server.install.examples.configured',
    },
    {
      command:
        'rdc server install lab --domain lab.example.internal --tls byo --tls-cert host.crt --tls-key host.key --tls-ca ca.crt --cert licence.cert --no-dns-wait --yes',
      descriptionKey: 'commands.server.install.examples.lan',
    },
  ],
  'server backup': [
    {
      command: 'rdc server backup accounts.example.com --out elite-recovery.env',
      descriptionKey: 'commands.server.backup.examples.out',
    },
  ],
};
