import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { AiMessageBody } from '@rediacc/shared/ai/seal';
import type { WireEvent } from '@rediacc/shared/cli-contract/wire';
import { describe, expect, it } from 'vitest';
import { parseRdcCommand } from '../../../../scripts/lib/cli-reference-catalog.js';
import { firstCommand, RUN_DATA_EXTRA, runDataOf } from '../chat-run-data';
import { commandArgs, commandLabels, refParts } from '../command-args';
import { pictureRunOf } from '../picture-run';
import { FIXED_PAIR, fillRegions } from '../regions';
import { loadSolutionChat } from '../solution-chat-loader';

interface ChatJson {
  id: string;
  family: string | null;
  messages: AiMessageBody[];
}

const root = fileURLToPath(new URL('../../../data/sample-chats/', import.meta.url));
const read = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));
const CHATS: ChatJson[] = [
  ...readdirSync(root)
    .filter((n) => n.endsWith('.json'))
    .map((n) => read(`${root}${n}`)),
  ...readdirSync(`${root}solutions/`)
    .filter((n) => n.endsWith('.json'))
    .map((n) => read(`${root}solutions/${n}`)),
].filter((c): c is ChatJson => typeof c === 'object' && c !== null && !('ref' in c));

const RUNS = CHATS.flatMap((chat) =>
  chat.messages.flatMap((m) =>
    (m.runs ?? []).map((r) => ({
      id: chat.id,
      line: fillRegions(r.commandLine ?? '', FIXED_PAIR),
      pathKey: r.pathKey,
    }))
  )
);

describe('commandArgs reads what parseRdcCommand reads', () => {
  it.each(RUNS)('$id: $line', ({ line, pathKey }) => {
    const parsed = parseRdcCommand(line) as {
      ok: boolean;
      commandPath?: string;
      positionals?: string[];
      options?: Record<string, string>;
    };
    expect(parsed.ok).toBe(true);
    expect(parsed.commandPath).toBe(pathKey);
    expect(commandArgs(line, pathKey)).toEqual({
      positionals: parsed.positionals,
      options: parsed.options,
    });
  });

  it('refuses a line that is not the run path', () => {
    expect(commandArgs('rdc repo fork files@fra-1', 'backup restore')).toBeUndefined();
    expect(commandArgs('ls -la', 'repo fork')).toBeUndefined();
  });
});

describe('commandLabels', () => {
  it('names a restore from its ref, machine and copy', () => {
    const args = commandArgs(
      'rdc backup restore orders@fra-1 -m hel-1 --as orders-drill --at 20261212T020000Z-7c41 --up',
      'backup restore'
    );
    expect(args && commandLabels(args)).toMatchObject({
      artifact: 'orders',
      machine: 'hel-1',
      as: 'orders-drill',
    });
  });

  it("names a fork's parent and fork, and a move's source and target", () => {
    const fork = commandArgs('rdc repo fork orders@fra-1 --tag upgrade', 'repo fork');
    expect(fork && commandLabels(fork)).toMatchObject({
      parent: 'orders',
      fork: 'orders:upgrade',
    });
    const move = commandArgs('rdc repo migrate files@{source} --to {target}', 'repo migrate');
    expect(move && commandLabels(move)).toMatchObject({
      repo: 'files',
      source: '{source}',
      target: '{target}',
    });
  });

  it('leaves out what the command does not carry', () => {
    const args = commandArgs('rdc config show', 'config show');
    expect(args && commandLabels(args)).toEqual({});
    expect(refParts('orders:loadtest@fra-1')).toEqual({
      name: 'orders:loadtest',
      machine: 'fra-1',
    });
    expect(refParts('files')).toEqual({ name: 'files' });
  });
});

describe('runDataOf', () => {
  const chat = (id: string) => {
    const found = CHATS.find((c) => c.id === id);
    if (!found) throw new Error(id);
    return found;
  };
  const restoreFixture: WireEvent[] = [
    { type: 'run_planned', steps: ['a'] },
    { type: 'run_data', key: 'artifact', value: 'fixture-app' },
    { type: 'run_data', key: 'as', value: 'fixture-app-restored' },
    { type: 'run_data', key: 'machine', value: 'eu-1' },
  ];

  it("labels each restore picture with its own chat's names", () => {
    // Each restore chat reads first (cards fix 2026-12-14): the picture names the restore's run (picture-run.ts).
    const restore = (id: string) => {
      const c = chat(id);
      return runDataOf(c, restoreFixture, pictureRunOf(c.messages, 'backup-vault'));
    };
    expect(restore('failover-testing')).toEqual({
      artifact: 'orders',
      machine: 'hel-1',
      as: 'orders-drill',
    });
    expect(restore('cloud-outage-protection')).toEqual({
      artifact: 'orders',
      machine: 'par-1',
      as: 'orders',
    });
  });

  it('keeps the names the hand-written table gave before', () => {
    expect(runDataOf(chat('fork-a-repo'), [])).toEqual({
      parent: 'orders',
      fork: 'orders:upgrade',
    });
    // The move first checks its target: the picture names the move's run (picture-run.ts).
    const move = chat('move-a-repo');
    expect(runDataOf(move, [], pictureRunOf(move.messages, 'transfer'))).toEqual({
      repo: 'files',
      source: '{source}',
      target: '{target}',
      bytes: 2_147_483_648,
    });
    const migration = chat('migration-safety');
    expect(runDataOf(migration, [], pictureRunOf(migration.messages, 'transfer'))).toMatchObject({
      repo: 'accounting',
      source: 'fra-1',
      target: 'hel-1',
    });
    expect(
      runDataOf(chat('fix-a-cve'), [{ type: 'run_data', key: 'machine', value: 'bench-1' }])
    ).toEqual({ machine: 'fra-1' });
    // The cluster chat reads both clusters and suggests the move (no AI cluster move from the chat).
    expect(runDataOf(chat('kubernetes-cluster-mobility'), [])).toEqual({ repo: 'prod' });
  });

  it('labels only what the family draws or the fixture reports', () => {
    // A backup upload's picture names no repo (its fixture reports none).
    expect(runDataOf(chat('back-up-now'), [])).toEqual({});
    expect(runDataOf(chat('infrastructure-costs'), [])).toEqual({
      repo: 'orders:loadtest',
      machine: 'fra-1',
    });
    expect(runDataOf(chat('retention-compliance'), [])).toEqual({ repo: 'accounting' });
  });

  it('an extra value never overrides a name the command carries', () => {
    for (const [id, extra] of Object.entries(RUN_DATA_EXTRA)) {
      const command = firstCommand(chat(id).messages);
      const args =
        command && commandArgs(fillRegions(command.commandLine, FIXED_PAIR), command.pathKey);
      const labels = args ? commandLabels(args) : {};
      for (const key of Object.keys(extra)) expect(labels, `${id}.${key}`).not.toHaveProperty(key);
    }
  });

  it('the restore drill draws orders on hel-1 as orders-drill, never the fixture names', async () => {
    const loaded = await loadSolutionChat('failover-testing', {});
    // The drill reads hel-1 first: its picture is keyed by the restore's row (c1).
    const run = loaded.runs?.['failover-testing/c1'];
    const data = Object.fromEntries(
      (run?.events ?? []).flatMap((e) => (e.type === 'run_data' && e.key ? [[e.key, e.value]] : []))
    );
    expect(data).toMatchObject({ artifact: 'orders', machine: 'hel-1', as: 'orders-drill' });
    expect(JSON.stringify(data)).not.toMatch(/fixture-app|eu-1/);
  });
});
