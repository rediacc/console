import { describe, expect, it } from 'vitest';
import {
  buildCommandLinkList,
  buildCommandsSection,
  leavesOf,
  loadCards,
  loadContract,
} from '../lib/llms-commands.js';

const card = {
  purpose: 'Restore a backup into a repository.',
  for: ['bringing a repo back from an archive'],
  notFor: [{ use: 'repo fork', when: 'A copy for testing needs no archive.' }],
  questions: ['q1', 'q2', 'q3', 'q4', 'q5'],
  heldOut: [4],
  aiDescription: 'Restore an archive.',
  cliOnly: null,
  sources: [{ file: 'a.ts', symbol: 'x' }],
  review: { by: 'x', at: 'x', sourceHash: 'x' },
};

const leaf = (pathKey: string, extra: object = {}) => ({
  pathKey,
  summary: `summary of ${pathKey}`,
  hasSubcommands: false,
  options: [{ flags: '--tag <tag>', label: 'Fork tag' }],
  positionals: [{ name: 'ref', required: true, variadic: false }],
  ...extra,
});

const contract = {
  commands: [leaf('backup restore'), leaf('repo fork'), { ...leaf('repo'), hasSubcommands: true }],
};

describe('llms-commands', () => {
  it('lists every leaf and no group', () => {
    const section = buildCommandsSection({ contract, cards: { 'backup restore': card } });
    expect(section).toContain('### rdc backup restore');
    expect(section).toContain('### rdc repo fork');
    expect(section).not.toContain('### rdc repo\n');
    expect(section).toContain('rdc backup restore <ref> [options]');
    expect(section).toContain('Use `rdc repo fork` instead.');
  });

  it('keeps held-out questions out of the section', () => {
    const section = buildCommandsSection({ contract, cards: { 'backup restore': card } });
    expect(section).toContain('- q1');
    expect(section).not.toContain('- q5');
  });

  it('refuses a card that is no leaf', () => {
    expect(() => buildCommandsSection({ contract, cards: { repo: card } })).toThrow(
      /no contract leaf/
    );
  });

  it('refuses an unresolved placeholder', () => {
    const bad = { ...card, purpose: 'See {{t:cli.docs.x}}.' };
    expect(() => buildCommandsSection({ contract, cards: { 'backup restore': bad } })).toThrow(
      /unresolved/
    );
  });

  it('refuses a section over the budget', () => {
    expect(() => buildCommandsSection({ contract, cards: {}, budgetTokens: 10 })).toThrow(
      /over the budget/
    );
  });

  it('link list holds one line per leaf, the card text first', () => {
    const list = buildCommandLinkList({ contract, cards: { 'backup restore': card } });
    expect(list.split('\n').filter((l) => l.startsWith('- '))).toEqual([
      '- [rdc backup restore](/en/docs/commands/backup-restore): Restore an archive.',
      '- [rdc repo fork](/en/docs/commands/repo-fork): summary of repo fork',
    ]);
  });

  it('builds from the real contract and cards within the default budget', () => {
    const real = loadContract();
    const section = buildCommandsSection({ contract: real, cards: loadCards() });
    for (const cmd of leavesOf(real)) expect(section).toContain(`### rdc ${cmd.pathKey}\n`);
  });
});
