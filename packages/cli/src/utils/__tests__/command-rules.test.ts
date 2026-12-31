/**
 * Option rules (PLAN-sma-command-knowledge.md Design 5): every rule kind refuses before the handler runs, and on the real tree every declared rule fires before the handler's own throw (the parity test, run through createCli with each handler replaced by a sentinel).
 */
import { Command } from 'commander';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  anyOf,
  type CommandRule,
  checkCommandRules,
  commandRules,
  excludes,
  oneOf,
  requires,
  rules,
  shape,
} from '../command-rules.js';

const HANDLER = 'HANDLER RAN';

/** A one-command tree whose preAction hook runs the generic check, as cli.ts does, and whose handler throws a sentinel. */
function tree(ruleList: CommandRule[]): Command {
  const root = new Command().exitOverride();
  root.hook('preAction', (_root, action) => checkCommandRules(action));
  const cmd = root
    .command('restore')
    .argument('[artifact-ref]')
    .option('-m, --machine <name>')
    .option('--datastore <name>')
    .option('--path <p>')
    .option('--at <t>')
    .option('--to <dir>')
    .option('--as <name>')
    .option('--up')
    .option('--depth <n>', 'depth', '3')
    .action(() => {
      throw new Error(HANDLER);
    });
  rules(cmd, ruleList);
  return root;
}

async function outcome(ruleList: CommandRule[], argv: string[]): Promise<string> {
  try {
    await tree(ruleList).parseAsync(['node', 'rdc', 'restore', ...argv]);
    return 'no error';
  } catch (error) {
    return (error as Error).message;
  }
}

describe('each rule kind refuses before the handler runs', () => {
  it('oneOf required refuses neither and both, and passes exactly one through', async () => {
    const r = [oneOf(['machine', 'datastore'], { required: true })];
    expect(await outcome(r, [])).toBe('Pass exactly one of --machine, --datastore.');
    expect(await outcome(r, ['-m', 'a', '--datastore', 'b'])).toBe(
      'Pass exactly one of --machine, --datastore.'
    );
    expect(await outcome(r, ['-m', 'a'])).toBe(HANDLER);
  });

  it('oneOf required is lifted by its unless argument, which still refuses both', async () => {
    const r = [oneOf(['machine', 'datastore'], { required: true, unless: 'path' })];
    expect(await outcome(r, ['--path', 'f'])).toBe(HANDLER);
    expect(await outcome(r, ['--path', 'f', '-m', 'a', '--datastore', 'b'])).toBe(
      'Pass at most one of --machine, --datastore.'
    );
  });

  it('oneOf without required refuses only two or more', async () => {
    const r = [oneOf(['machine', 'datastore'])];
    expect(await outcome(r, [])).toBe(HANDLER);
    expect(await outcome(r, ['-m', 'a', '--datastore', 'b'])).toBe(
      'Pass at most one of --machine, --datastore.'
    );
  });

  it('anyOf refuses none, and a single name reads as required', async () => {
    expect(await outcome([anyOf(['machine', 'datastore'])], [])).toBe(
      'Pass at least one of --machine, --datastore.'
    );
    expect(await outcome([anyOf(['machine', 'datastore'])], ['--datastore', 'b'])).toBe(HANDLER);
    expect(await outcome([anyOf(['machine'])], [])).toBe('--machine is required.');
  });

  it('requires names only the missing arguments', async () => {
    const r = [requires('to', ['path', 'at'])];
    expect(await outcome(r, ['--to', 'd', '--at', 's'])).toBe('--to needs --path.');
    expect(await outcome(r, ['--to', 'd', '--path', 'f', '--at', 's'])).toBe(HANDLER);
    expect(await outcome(r, [])).toBe(HANDLER);
  });

  it('excludes names the first clashing argument', async () => {
    const r = [excludes('path', ['as', 'up'])];
    expect(await outcome(r, ['--path', 'f', '--up'])).toBe('--path cannot be combined with --up.');
    expect(await outcome(r, ['--path', 'f'])).toBe(HANDLER);
  });

  it('shape place refuses a ref without @place and passes one with it', async () => {
    const r = [shape('artifact-ref', 'place')];
    expect(await outcome(r, ['shop'])).toBe(
      '<artifact-ref> must name where it lives: use repo@place (for example shop:nightly@backup-1).'
    );
    expect(await outcome(r, ['shop:nightly@backup-1'])).toBe(HANDLER);
    // An absent optional positional is the handler's concern, not a shape violation.
    expect(await outcome(r, [])).toBe(HANDLER);
  });

  it('a default value is not a given option', async () => {
    expect(await outcome([requires('depth', 'path')], [])).toBe(HANDLER);
    expect(await outcome([requires('depth', 'path')], ['--depth', '4'])).toBe(
      '--depth needs --path.'
    );
  });

  it('rules refuse in declaration order and accumulate across calls', async () => {
    const root = tree([requires('to', 'path')]);
    const cmd = root.commands[0];
    rules(cmd, [anyOf(['machine'])]);
    expect(commandRules(cmd)).toHaveLength(2);
    await expect(root.parseAsync(['node', 'rdc', 'restore', '--to', 'd'])).rejects.toThrow(
      '--to needs --path.'
    );
  });
});

// ── Parity on the real tree ──────────────────────────────────────────────

vi.mock('../ops-vm.js', () => ({
  isOpsVmPlacement: vi.fn(() => Promise.resolve(false)),
  isOpsVmMachine: vi.fn(() => Promise.resolve(false)),
}));

const { createCli } = await import('../../cli.js');
const { configFileStorage } = await import('../../adapters/config-file-storage.js');

class Exited extends Error {
  constructor(readonly code: number | undefined) {
    super(`process.exit(${code})`);
  }
}

/** Each declared rule, with one call that breaks it and the message the check must answer with. */
const PARITY: { path: string; rule: number; argv: string[]; message: string }[] = [
  // backup restore
  {
    path: 'backup restore',
    rule: 0,
    argv: ['s@m', '--salvage', '-m', 'm'],
    message: '--salvage needs --as.',
  },
  {
    path: 'backup restore',
    rule: 1,
    argv: ['s@m', '--salvage', '--as', 'n', '--to', 'd'],
    message: '--salvage cannot be combined with --to.',
  },
  { path: 'backup restore', rule: 2, argv: ['s@m', '--to', 'd'], message: '--to needs --path.' },
  { path: 'backup restore', rule: 3, argv: ['s@m', '--path', 'f'], message: '--path needs --at.' },
  {
    path: 'backup restore',
    rule: 4,
    argv: ['s@m', '--path', 'f', '--at', 'x', '--as', 'n'],
    message: '--path cannot be combined with --as.',
  },
  {
    path: 'backup restore',
    rule: 5,
    argv: ['shop', '-m', 'm'],
    message:
      '<artifact-ref> must name where it lives: use repo@place (for example shop:nightly@backup-1).',
  },
  {
    path: 'backup restore',
    rule: 6,
    argv: ['s@m'],
    message: 'Pass exactly one of --machine, --datastore.',
  },
  { path: 'backup list', rule: 0, argv: [], message: '--machine is required.' },
  {
    path: 'repo create',
    rule: 0,
    argv: ['shop'],
    message: 'Pass exactly one of --machine, --datastore.',
  },
  { path: 'repo create', rule: 1, argv: ['shop', '-m', 'm'], message: '--machine needs --size.' },
  {
    path: 'repo admin template apply',
    rule: 0,
    argv: ['shop'],
    message: 'Pass at least one of --template, --file.',
  },
  {
    path: 'repo push',
    rule: 0,
    argv: ['shop'],
    message: 'Pass at least one of --to, --to-machine.',
  },
  {
    path: 'repo pull',
    rule: 0,
    argv: ['shop'],
    message: 'Pass at least one of --from, --from-machine.',
  },
  {
    path: 'repo replicate',
    rule: 0,
    argv: ['shop', '--image', 'i', '--port', '1'],
    message: '--replicas is required.',
  },
  {
    path: 'repo replicate',
    rule: 1,
    argv: ['shop', '--replicas', '2', '--port', '1'],
    message: '--image is required.',
  },
  {
    path: 'repo replicate',
    rule: 2,
    argv: ['shop', '--replicas', '2', '--image', 'i'],
    message: '--port is required.',
  },
  {
    path: 'backup verify',
    rule: 0,
    argv: ['shop', '--restore-to', 'm'],
    message: '--restore-to needs --restore-test.',
  },
  {
    path: 'backup verify',
    rule: 1,
    argv: ['shop', '--restore-test', '--deep'],
    message: '--restore-test cannot be combined with --deep.',
  },
  {
    path: 'backup verify',
    rule: 2,
    argv: ['shop', '--deep', '--store'],
    message: 'Pass at most one of --deep, --store.',
  },
  { path: 'backup browse', rule: 0, argv: ['shop', '--from', 's'], message: '--from needs --at.' },
  {
    path: 'repo fork',
    rule: 0,
    argv: ['shop', '--tag', 't', '--immutable', '--up'],
    message: '--immutable cannot be combined with --up.',
  },
  {
    path: 'repo fork',
    rule: 1,
    argv: ['shop', '--tag', 't', '--writable', 'a'],
    message: '--writable needs --read-only.',
  },
  {
    path: 'repo fork',
    rule: 2,
    argv: ['shop', '--tag', 't', '--to', 'm2', '--immutable'],
    message: '--to cannot be combined with --immutable.',
  },
  {
    path: 'repo diff',
    rule: 0,
    argv: ['shop', '--stat', '--name-only'],
    message: 'Pass at most one of --name-only, --stat, --content.',
  },
  {
    path: 'repo exact-browse disable',
    rule: 0,
    argv: ['shop', '-m', 'a'],
    message: 'Pass exactly one of <ref>, --machine.',
  },
  {
    path: 'repo exact-browse status',
    rule: 0,
    argv: ['shop', '-m', 'a'],
    message: 'Pass exactly one of <ref>, --machine.',
  },
  {
    path: 'repo list',
    rule: 0,
    argv: ['-m', 'a', '--datastore', 'b'],
    message: 'Pass at most one of --machine, --datastore.',
  },
  {
    path: 'config prune',
    rule: 0,
    argv: ['--certs-only', '--refs-only'],
    message: 'Pass at most one of --certs-only, --archives-only, --refs-only.',
  },
  {
    path: 'machine add',
    rule: 0,
    argv: ['m', '--ip', '203.0.113.10', '--user', 'root', '--password-env', 'P', '--ask-password'],
    message: 'Pass at most one of --password, --password-env, --ask-password.',
  },
  {
    path: 'config prune',
    rule: 1,
    argv: ['--kept-disks'],
    message: '--kept-disks needs --purge-archived.',
  },
  {
    path: 'machine status',
    rule: 0,
    argv: ['m', '--health-check', '--stability-check'],
    message: 'Pass at most one of --health-check, --stability-check, --strict.',
  },
  {
    path: 'machine status',
    rule: 0,
    argv: ['m', '--stability-check', '--strict'],
    message: 'Pass at most one of --health-check, --stability-check, --strict.',
  },
  {
    path: 'machine status',
    rule: 0,
    argv: ['m', '--health-check', '--strict'],
    message: 'Pass at most one of --health-check, --stability-check, --strict.',
  },
  {
    path: 'machine restart-services',
    rule: 0,
    argv: ['m', '--repo', 'shop'],
    message: '--repo needs --include-docker.',
  },
  {
    path: 'feedback report',
    rule: 0,
    argv: ['--last', '--command', '1'],
    message: 'Pass at most one of --last, --command.',
  },
  {
    path: 'feedback report',
    rule: 1,
    argv: [],
    message: 'Pass at least one of --last, --command, --message, --list-recent.',
  },
  {
    path: 'job dismiss',
    rule: 0,
    argv: [],
    message: 'Pass exactly one of <job-id>, --stale.',
  },
  {
    path: 'job dismiss',
    rule: 1,
    argv: ['j1', '--older-than', '1h'],
    message: '--older-than needs --stale.',
  },
  {
    path: 'repo delete',
    rule: 0,
    argv: ['shop', '--old-disk', '--now'],
    message: '--old-disk cannot be combined with --now.',
  },
  {
    path: 'repo migrate',
    rule: 0,
    argv: ['shop', '--to', 'm', '--abandon', '--skip-dns'],
    message: '--abandon cannot be combined with --skip-dns.',
  },
  { path: 'repo prune', rule: 0, argv: ['--offline'], message: '--offline needs --apply.' },
  { path: 'repo prune', rule: 1, argv: ['--apply'], message: '--apply needs <ref>.' },
  {
    path: 'repo prune',
    rule: 2,
    argv: ['shop', '-m', 'm'],
    message: '<ref> cannot be combined with --machine.',
  },
  {
    path: 'repo secret set',
    rule: 0,
    argv: ['shop', '--key', 'K', '--value', 'v', '--current', 'c', '--rotate-secret'],
    message: '--current cannot be combined with --rotate-secret.',
  },
  {
    path: 'repo secret unset',
    rule: 0,
    argv: ['shop', '--key', 'K', '--current', 'c', '--rotate-secret'],
    message: '--current cannot be combined with --rotate-secret.',
  },
  {
    path: 'datastore fork',
    rule: 0,
    argv: ['d', '--tag', 't', '--attach-to', 'm'],
    message: '--attach-to needs --writes.',
  },
  {
    path: 'cluster create',
    rule: 0,
    argv: ['k', '--provider', 'hetzner'],
    message: '--provider needs --pool.',
  },
  {
    path: 'cluster create',
    rule: 1,
    argv: ['k', '--declare-only'],
    message: '--declare-only needs --provider.',
  },
  {
    path: 'backup strategy set',
    rule: 0,
    argv: ['s', '--target', 't'],
    message: '--target needs --destination.',
  },
  {
    path: 'backup strategy set',
    rule: 1,
    argv: ['s', '--replicate-from', 't'],
    message: '--replicate-from needs --destination.',
  },
  {
    path: 'backup strategy set',
    rule: 2,
    argv: ['s', '--destination', 'd', '--read-bwlimit', '1M'],
    message: '--destination cannot be combined with --read-bwlimit.',
  },
  {
    path: 'machine access set',
    rule: 0,
    argv: ['m', '--key', 'k', '--clear-ranges', '--ipv4', '10.0.0.0/8'],
    message: '--clear-ranges cannot be combined with --ipv4.',
  },
  {
    path: 'config access ranges',
    rule: 0,
    argv: ['--clear', '--ipv6', '::1/128'],
    message: '--clear cannot be combined with --ipv6.',
  },
  {
    path: 'repo policy set',
    rule: 0,
    argv: ['--egress', 'deny'],
    message: '--egress needs <ref>.',
  },
  {
    path: 'repo policy set',
    rule: 1,
    argv: ['--egress-shells', 'exempt'],
    message: '--egress-shells needs <ref>.',
  },
  {
    path: 'repo policy set',
    rule: 2,
    argv: ['--workers', 'held'],
    message: '--workers needs <ref>.',
  },
  {
    path: 'config reconcile',
    rule: 0,
    argv: ['--accept-observed', '--machine', 'm'],
    message: '--accept-observed cannot be combined with --machine.',
  },
];

function leaves(cmd: Command, prefix: string[] = []): { path: string; cmd: Command }[] {
  return cmd.commands.flatMap((c) => {
    const path = [...prefix, c.name()];
    return [{ path: path.join(' '), cmd: c }, ...leaves(c, path)];
  });
}

describe('parity: on the real tree every declared rule fires before the handler', () => {
  let out = '';
  const saved = { ...process.env };
  beforeEach(() => {
    delete process.env.REDIACC_PROXY_URL;
    vi.spyOn(configFileStorage, 'exists').mockResolvedValue(false);
    out = '';
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk: unknown) => {
      out += String(chunk);
      return true;
    });
    vi.spyOn(process.stderr, 'write').mockImplementation(() => true);
    vi.spyOn(process, 'exit').mockImplementation((code?: unknown) => {
      throw new Exited(code as number | undefined);
    });
  });
  afterEach(() => {
    process.env = { ...saved };
    vi.restoreAllMocks();
  });

  it('the table covers every declared rule of the tree, and nothing else', () => {
    const declaredRules = leaves(createCli()).flatMap(({ path, cmd }) =>
      commandRules(cmd).map((_, i) => `${path}#${i}`)
    );
    const covered = PARITY.map((row) => `${row.path}#${row.rule}`);
    const byText = (a: string, b: string) => a.localeCompare(b);
    expect([...new Set(covered)].sort(byText)).toEqual([...declaredRules].sort(byText));
  });

  it.each(PARITY)('$path rule $rule: $message', async ({ path, argv, message }) => {
    const cli = createCli();
    const target = leaves(cli).find((l) => l.path === path);
    expect(target, `no command "${path}"`).toBeDefined();
    const handler = vi.fn(() => {
      throw new Error(HANDLER);
    });
    target?.cmd.action(handler);
    const result = await cli
      .parseAsync(['node', 'rdc', '-o', 'json', ...path.split(' '), ...argv])
      .catch((e: unknown) => e);
    expect(handler).not.toHaveBeenCalled();
    expect(result).toBeInstanceOf(Exited);
    const envelope = JSON.parse(out) as { errors?: { message?: string }[] };
    expect(envelope.errors?.[0]?.message).toBe(message);
  });
});
