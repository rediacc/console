import { tokens } from '@rediacc/shared/mcp/knowledge/bm25';
import type { SearchIndex } from '@rediacc/shared/mcp/knowledge/index-schema';
import {
  createKnowledgeSearch,
  type Found,
  READ_MAX_CHARS,
  SEARCH_MAX_HITS,
} from '@rediacc/shared/mcp/knowledge/search';
import { describe, expect, it, vi } from 'vitest';
import { ANSWER_MAX_CHARS, NO_MATCH, NO_PAGE, pageAnswer, searchAnswer } from '../answer.js';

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

const searchOf = (raw: unknown) => createKnowledgeSearch(async () => raw);
const pathsOf = (found: Found) => found.commands.map((hit) => hit.path);

describe('createKnowledgeSearch', () => {
  it('ranks the fork card first for a copy to test an upgrade', async () => {
    expect(pathsOf(await searchOf(INDEX).search('copy a repo to test an upgrade'))[0]).toBe(
      'repo fork'
    );
  });

  it('shows the headings above a part of a page, and does not rank by them', async () => {
    const part = (heading: string, text: string, above?: string) => ({
      ...{ title: 'Rules', heading, above, url: '/en/docs/rules#part', text },
    });
    const search = searchOf({
      ...INDEX,
      docs: [
        part('Labels', 'Labels mark a container.', 'Restore later'),
        part('A > B', 'Two letters.'),
        part('Restore a backup', 'A backup is restored to a machine.'),
      ],
    });
    const restore = await search.search('restore later', 'docs');
    expect(restore.docs.map(({ heading }) => heading)).toEqual(['Restore a backup']);
    const labels = searchAnswer(await search.search('labels', 'docs'), 'docs');
    expect(labels).toContain('Rules: Restore later > Labels');
    // A heading with the sign in it counts as a whole.
    expect((await search.search('letter a', 'docs')).docs[0]?.heading).toBe('A > B');
  });

  it('shows the kind asked for, and a mix by default', async () => {
    const search = searchOf(INDEX);
    const any = await search.search('repository');
    expect([any.commands.length, any.also.length, any.docs.length]).toEqual([3, 3, 1]);
    const commands = await search.search('repository', 'commands');
    expect([commands.commands.length, commands.docs.length]).toEqual([SEARCH_MAX_HITS, 0]);
    const docs = await search.search('fork a repository', 'docs');
    expect(docs.commands).toEqual([]);
    expect(docs.docs.map((hit) => hit.url)).toEqual(['/en/docs/repositories#forking-a-repository']);
  });

  it('a long page that repeats the words does not push the command away', async () => {
    const page = (n: number) => ({
      title: `Upgrades ${n}`,
      heading: 'Copy and test',
      url: `/en/docs/upgrades-${n}`,
      text: 'copy a repo, test an upgrade, copy a repo, test an upgrade. '.repeat(8),
    });
    const crowded = { ...INDEX, docs: [1, 2, 3, 4, 5, 6].map(page) };
    const found = await searchOf(crowded).search('copy a repo to test an upgrade');
    expect(pathsOf(found)[0]).toBe('repo fork');
    expect(found.docs).toHaveLength(2);
  });

  it('shows the card without the terms it is matched by', async () => {
    const found = await searchOf(INDEX).search('remove a repo');
    expect(found.commands[0]).toEqual({
      path: 'repo delete',
      purpose: 'Deletes a repository from a machine.',
      notFor: [],
      signature: '<name>',
      example: 'rdc repo delete',
      run: { kind: 'tool', tool: 'repo_delete' },
    });
  });

  it('answers nothing when no word matches, and says when the match is weak', async () => {
    const search = searchOf(INDEX);
    expect(await search.search('zebra')).toEqual({ commands: [], also: [], docs: [], weak: true });
    expect((await search.search('how do I')).commands).toEqual([]);
    expect((await search.search('zebra giraffe lion copy')).weak).toBe(true);
    expect((await search.search('copy a repository')).weak).toBe(false);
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
    expect(pathsOf(await search.search('fork'))[0]).toBe('repo fork');
  });
});

describe('searchAnswer', () => {
  const entry = (n: number, run: SearchIndex['commands'][number]['run']) => ({
    path: `repo verb${n}`,
    purpose: 'Does a thing to a repository. '.repeat(10),
    notFor: [],
    signature: '<ref> [--long <value>]',
    example: 'rdc repo verb',
    run,
  });
  const full: Found = {
    commands: [
      entry(1, { kind: 'tool', tool: 'repo_verb1' }),
      entry(2, { kind: 'handoff', line: 'rdc repo verb2 shop', reason: 'no tool' }),
      entry(3, { kind: 'terminal', reason: 'a person only' }),
    ],
    also: [4, 5, 6, 7].map((n) => ({ path: `repo verb${n}`, purpose: 'Another. '.repeat(30) })),
    docs: [1, 2, 3].map((n) => ({
      title: 'Page',
      heading: `Part ${n}`,
      url: `/en/docs/page#part-${n}`,
      text: 'Some words about it. '.repeat(57),
    })),
    weak: false,
  };

  it('says whether to run it, hand its line over, or that it is terminal only', () => {
    const { commands, docs } = JSON.parse(searchAnswer(full, 'any'));
    expect(commands.map((c: { how: string }) => c.how)).toEqual(['run', 'handoff', 'terminal']);
    expect(commands[0].tool).toBe('repo_verb1');
    expect(commands[1].line).toBe('rdc repo verb2 shop');
    expect(docs[0].url).toMatch(/^https:\/\/[^/]+\/en\/docs\/page#part-1$/);
  });

  it('never passes the cap of its kind, and keeps the best hit', () => {
    for (const kind of ['any', 'commands', 'docs'] as const) {
      const text = searchAnswer(kind === 'docs' ? { ...full, commands: [], also: [] } : full, kind);
      expect(text.length).toBeLessThanOrEqual(ANSWER_MAX_CHARS[kind]);
      expect(text).toMatch(kind === 'docs' ? /part-1/ : /repo verb1/);
    }
  });

  it('tells the model what to do with no match or a weak one', () => {
    const none = { commands: [], also: [], docs: [], weak: true };
    expect(JSON.parse(searchAnswer(none, 'any'))).toEqual({ note: NO_MATCH });
    expect(JSON.parse(searchAnswer({ ...full, weak: true }, 'any')).note).toMatch(/Weak match/);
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

describe('a question that wants an explanation', () => {
  const part = (page: string, heading: string, text: string, about?: string) => ({
    ...{ title: page, heading, text, about },
    url: `/en/docs/${page.toLowerCase()}${heading === page ? '' : `#${heading.toLowerCase()}`}`,
  });
  const deep = 'A schedule and a backup, a schedule and a backup.';
  const docs = [
    part('Limits', 'Quota', deep),
    part('Schedules', 'Schedules', 'Backups run on a timer.', 'How scheduled backups work.'),
    part('Schedules', 'Bind', `${deep} Bind it to a machine.`),
    part('Forks', 'Forks', 'A fork has the same data.', 'What a fork is.'),
  ];
  const search = searchOf({ ...INDEX, docs });

  it('leads with the page about it, once, before a deep part that only has the words', async () => {
    const found = await search.search('how do scheduled backups work', 'docs');
    const pages = found.docs.map(({ title }) => title);
    expect(pages[0]).toBe('Schedules');
    expect(new Set(pages).size).toBe(pages.length);
  });

  it('meets the words people use for a thing the docs call otherwise', async () => {
    const found = await search.search('can I clone it', 'docs');
    expect(found.docs[0]?.title).toBe('Forks');
  });

  it('reads a page from the part a link names, and from its start without one', async () => {
    const link = 'https://www.example.com/en/docs/schedules#bind';
    expect((await search.read(link))?.text).toMatch(/^## Bind\n/);
    expect((await search.read('schedules'))?.text).toMatch(/^## Schedules\n[\s\S]*## Bind\n/);
    expect((await search.read('schedules#gone'))?.text).toMatch(/^## Schedules\n/);
  });

  it('reads a long page to its end in bounded steps, each part once', async () => {
    const parts = Array.from({ length: 9 }, (_, n) =>
      part('Long', `Part${n}`, 'word '.repeat(230))
    );
    const long = searchOf({ ...INDEX, docs: parts });
    const seen: string[] = [];
    let ref: string | undefined = 'long';
    while (ref !== undefined && seen.length < 20) {
      const page = await long.read(ref);
      expect(page?.text.length).toBeLessThanOrEqual(READ_MAX_CHARS);
      seen.push(...(page?.text.match(/Part\d/g) ?? []));
      ref = page?.next;
    }
    expect(seen).toEqual(parts.map(({ heading }) => heading));
  });

  it('says that a page it does not hold is not there', async () => {
    for (const ref of ['admin-portal', '', '#bind', 'schedules@99', '../../etc/passwd'])
      expect(await search.read(ref), ref).toBeUndefined();
    expect(JSON.parse(pageAnswer(undefined))).toEqual({ note: NO_PAGE });
  });

  // Measured on 24 questions with the small model: 1 answer had a link without these words here, 19 with them.
  it('says beside the texts to stay with them and to give the link, and beside commands it does not', async () => {
    const rule = /only from these texts.*url of the page.*docs do not say/;
    for (const kind of ['docs', 'any'] as const) {
      const answer = searchAnswer(await search.search('scheduled backups', kind), kind);
      expect(JSON.parse(answer).note, kind).toMatch(rule);
    }
    expect(JSON.parse(pageAnswer(await search.read('schedules'))).note).toMatch(rule);
    const commands = searchAnswer(await search.search('back up a repo', 'commands'), 'commands');
    expect(JSON.parse(commands).note ?? '').not.toMatch(rule);
  });
});
