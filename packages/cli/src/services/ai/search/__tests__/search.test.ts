import { describe, expect, it, vi } from 'vitest';
import { tokens } from '../bm25.js';
import type { SearchIndex } from '../index-schema.js';
import { createKnowledgeSearch, SEARCH_MAX_HITS, type SearchHit } from '../search.js';

const command = (path: string, purpose: string, terms: string[]) => ({
  path,
  purpose,
  notFor: [],
  signature: '<name>',
  example: `rdc ${path}`,
  run: { kind: 'tool' as const, tool: path.replaceAll(' ', '_') },
  terms,
});

const INDEX: SearchIndex = {
  schema: 1,
  commands: [
    command('repo create', 'Creates a new empty repository on a machine.', [
      'make a new repo',
      'start a fresh repository',
    ]),
    command('repo fork', 'Creates an independent copy of a repository on the same machine.', [
      'copy a repository',
      'try an upgrade on a copy first',
    ]),
    command('repo up', 'Starts the services of a repository.', [
      'start the app',
      'upgrade the app',
    ]),
    command('repo delete', 'Deletes a repository from a machine.', ['remove a repo']),
    command('backup create', 'Backs up a repository to storage.', ['back up a repo']),
    command('repo list', 'Lists the repositories of a machine.', ['which repos exist']),
  ],
  docs: [
    {
      title: 'Repositories',
      heading: 'Forking a repository',
      url: '/en/docs/repositories#forking-a-repository',
      text: 'A fork is a copy of a repository. Test an upgrade on the fork first.',
    },
  ],
};

const nameOf = (hit: SearchHit | undefined) => (hit?.kind === 'command' ? hit.path : hit?.url);
const searchOf = (raw: unknown) => createKnowledgeSearch(async () => raw);

describe('createKnowledgeSearch', () => {
  it('ranks the fork card first for a copy to test an upgrade', async () => {
    const hits = await searchOf(INDEX).search('copy a repo to test an upgrade', 'commands');
    expect(nameOf(hits[0])).toBe('repo fork');
  });

  it('answers at most five hits, and only the kind asked for', async () => {
    const search = searchOf(INDEX);
    const both = await search.search('repository');
    expect(both).toHaveLength(SEARCH_MAX_HITS);
    // The one docs page keeps its place after the commands, and commands fill what docs leave.
    expect(both.map((hit) => hit.kind)).toEqual([
      'command',
      'command',
      'command',
      'command',
      'doc',
    ]);
    expect((await search.search('fork a repository', 'docs')).map(nameOf)).toEqual([
      '/en/docs/repositories#forking-a-repository',
    ]);
    const kinds = (await search.search('repository', 'commands')).map((hit) => hit.kind);
    expect(new Set(kinds)).toEqual(new Set(['command']));
  });

  it('shows the card without the terms it is matched by', async () => {
    const [hit] = await searchOf(INDEX).search('remove a repo');
    expect(hit).toEqual({
      kind: 'command',
      path: 'repo delete',
      purpose: 'Deletes a repository from a machine.',
      notFor: [],
      signature: '<name>',
      example: 'rdc repo delete',
      run: { kind: 'tool', tool: 'repo_delete' },
    });
  });

  it('a long page that repeats the words does not push the command away', async () => {
    const page = (n: number) => ({
      title: `Upgrades ${n}`,
      heading: 'Copy and test',
      url: `/en/docs/upgrades-${n}`,
      text: 'copy a repo, test an upgrade, copy a repo, test an upgrade. '.repeat(8),
    });
    const crowded = { ...INDEX, docs: [1, 2, 3, 4, 5, 6].map(page) };
    const hits = await searchOf(crowded).search('copy a repo to test an upgrade');
    expect(nameOf(hits[0])).toBe('repo fork');
    expect(hits.filter((hit) => hit.kind === 'doc')).toHaveLength(2);
  });

  it('answers nothing when no word matches', async () => {
    expect(await searchOf(INDEX).search('zebra')).toEqual([]);
    expect(await searchOf(INDEX).search('how do I')).toEqual([]);
  });

  it('reads the index once, on the first search', async () => {
    const read = vi.fn(async () => INDEX as unknown);
    const search = createKnowledgeSearch(read);
    expect(read).not.toHaveBeenCalled();
    await Promise.all([search.search('fork'), search.search('backup')]);
    await search.search('list');
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('refuses a malformed index and reads it again on the next search', async () => {
    const read = vi
      .fn<() => Promise<unknown>>()
      .mockResolvedValueOnce({ ...INDEX, commands: [{ path: 'repo fork' }] })
      .mockResolvedValue(INDEX);
    const search = createKnowledgeSearch(read);
    await expect(search.search('fork')).rejects.toThrow();
    expect(nameOf((await search.search('fork', 'commands'))[0])).toBe('repo fork');
  });
});

describe('tokens', () => {
  it('folds case, plurals and verb endings and drops stop words', () => {
    expect(tokens('How do I list the Repos?')).toEqual(tokens('list repo'));
    expect(tokens('upgrading')).toEqual(tokens('upgrades'));
    expect(tokens('policies')).toEqual(tokens('policy'));
    expect(tokens('deleted')).toEqual(tokens('delete'));
  });
});
