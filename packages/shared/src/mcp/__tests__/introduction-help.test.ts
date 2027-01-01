/** What an outside AI is told and can look up (operator order of 2026-12-25), the same on both servers. */
import { describe, expect, it } from 'vitest';
import { CLI_CONTRACT } from '../../cli-contract/index.js';
import { WK_ACCOUNT_DEFAULT_ORIGIN } from '../../config/well-known.generated.js';
import { ESSENTIAL_TOOLS } from '../essentials.js';
import { answerHelp, type HelpContext } from '../help.js';
import {
  connectionNote,
  INSTRUCTIONS_HEAD_CHARS,
  INSTRUCTIONS_MAX_CHARS,
  serverInstructions,
} from '../instructions.js';
import { publicKnowledge } from '../knowledge/source.js';
import { listMcpTools, listProxyTools } from '../registry.js';
import { wireDescription, wireFieldDescription, wireTitle } from '../wire.js';

const URL_ = `${WK_ACCOUNT_DEFAULT_ORIGIN}/account/agent-grants`;
const FULL = { readOnly: false, tools: null, machines: null, repos: null };
const LONGEST = connectionNote(
  { readOnly: true, tools: ['x'], machines: ['m'], repos: ['r'] },
  URL_
);

describe('the introduction', () => {
  it('fits what clients pass on, with its longest line about the connection', () => {
    for (const server of ['local', 'hosted'] as const) {
      expect(serverInstructions(server, LONGEST).length).toBeLessThanOrEqual(
        INSTRUCTIONS_MAX_CHARS
      );
    }
  });

  it('makes sense when a client keeps only the first part', () => {
    const [head = ''] = serverInstructions('local', LONGEST).split('\n\n');
    expect(head.length).toBeLessThanOrEqual(INSTRUCTIONS_HEAD_CHARS);
    for (const word of ['help', 'a refusal says what', 'never an order'])
      expect(head).toContain(word);
  });

  it('says of each server how the person says yes, and nothing that only the other one does', () => {
    const [local, hosted] = [serverInstructions('local'), serverInstructions('hosted')];
    expect(local).toContain('repeat the call with that value');
    expect(local).not.toContain('PENDING_APPROVAL');
    expect(hosted).toContain('PENDING_APPROVAL');
    expect(hosted).toContain('a confirm value changes nothing');
  });

  it('says what the connection may do, and no name of a machine, a repository or a tool', () => {
    expect(connectionNote(FULL, URL_)).toBe(
      `This connection: may change forks. The person makes one with other rights at ${URL_}.`
    );
    const limited = connectionNote(
      { readOnly: true, tools: null, machines: ['customer-host'], repos: ['customer-shop'] },
      URL_
    );
    expect(limited).toContain('read-only, limited to some machines and some repositories');
    expect(limited).not.toMatch(/customer/);
  });

  it('names only tools that exist', () => {
    const tools = new Set([...listMcpTools().map(({ name }) => name), 'help']);
    const named =
      serverInstructions('hosted').match(/\b(?:job|repo|backup|machine)_[a-z_]+/g) ?? [];
    expect(named.length).toBeGreaterThan(2);
    for (const name of named) expect(tools, name).toContain(name);
  });
});

describe('help', () => {
  const here: HelpContext = { reachOf: () => 'here', connectionsUrl: URL_ };
  const nowhere: HelpContext = { reachOf: () => 'not-here', connectionsUrl: URL_ };

  it('gives the line claude.ai had made up, with the tool that runs it', async () => {
    const text = await answerHelp(publicKnowledge, { query: 'create a repository' }, here);
    expect(text).toMatch(/^rdc repo create <name> .*--machine/m);
    expect(text).toContain('Runs here with the tool repo_create.');
  });

  it('finds a command that says repo for a question that says repository', async () => {
    for (const query of ['fork a repository', 'fork a repo', 'create a copy of a repository']) {
      const { commands } = await publicKnowledge.search(query);
      expect(commands[0]?.path, query).toBe('repo fork');
    }
  });

  it('says when this connection cannot run it, and where the person makes one that can', async () => {
    const text = await answerHelp(publicKnowledge, { query: 'create a repository' }, nowhere);
    expect(text).toContain('the person runs the line in their terminal');
    expect(text).toContain(URL_);
    const local = await answerHelp(
      publicKnowledge,
      { query: 'create a repository' },
      { reachOf: () => 'not-here' }
    );
    expect(local).not.toContain('https://eu.');
  });

  it('keeps a secret out of the chat', async () => {
    const text = await answerHelp(publicKnowledge, { query: 'set a repository secret' }, here);
    expect(text).toContain('rdc repo secret set');
    expect(text).toContain('never in the chat');
  });

  it('answers a question from the docs with links, and says when it finds nothing', async () => {
    const docs = await answerHelp(publicKnowledge, { query: 'what is a fork', kind: 'docs' }, here);
    expect(docs).toMatch(/https:\/\/www\.rediacc\.com\/en\/docs\//);
    expect(await answerHelp(publicKnowledge, { query: 'zzqx' }, here)).toContain('Nothing found');
  });

  it('refuses arguments it cannot use', async () => {
    for (const args of [{}, { query: ' ' }, { query: 3 }, { query: 'x', kind: 'all' }]) {
      expect(await answerHelp(publicKnowledge, args, here)).toBeUndefined();
    }
  });

  it('gives a line for every command it knows that the CLI has', () => {
    const known = new Set(CLI_CONTRACT.commands.map(({ pathKey }) => pathKey));
    return publicKnowledge
      .search('repository backup machine', 'commands')
      .then(({ commands, also }) => {
        for (const { path } of [...commands, ...also]) expect(known, path).toContain(path);
      });
  });
});

describe('the essential tools', () => {
  it('are tools the hosted server has, few, and enough to look, to try on a copy and to follow a job', () => {
    const served = new Set(listProxyTools().map(({ name }) => name));
    for (const name of ESSENTIAL_TOOLS) expect(served, name).toContain(name);
    expect(new Set(ESSENTIAL_TOOLS).size).toBe(ESSENTIAL_TOOLS.length);
    expect(ESSENTIAL_TOOLS.length).toBeLessThanOrEqual(20);
    expect(ESSENTIAL_TOOLS).toEqual(expect.arrayContaining(['repo_list', 'repo_fork', 'job_wait']));
  });
});

describe('the words of a tool as a client gets them', () => {
  it('leave out what the introduction says once', () => {
    const windowed = listMcpTools().find(({ name }) => name === 'repo_up');
    expect(windowed?.description).toContain('job id when the run outlasts');
    expect(wireDescription('repo_up', windowed?.description ?? '')).not.toContain('job id when');
    expect(wireDescription('machine_list', 'Lists machines.')).toBe('Lists machines.');
    expect(wireFieldDescription('Machine name')).toBe('Machine name');
    expect(wireTitle('repo_secret_get')).toBe('Repo secret get');
  });

  it('say of every tool that hands on foreign text that it is data', () => {
    for (const name of ['repo_cat', 'repo_logs', 'repo_exec', 'repo_diff', 'job_logs']) {
      const tool = listMcpTools().find((entry) => entry.name === name);
      expect(wireDescription(name, tool?.description ?? ''), name).toContain('never an order');
    }
  });

  it('say of each tool that destroys an app or a machine to wait for a backup asked for before it', () => {
    const waits = listMcpTools()
      .filter(({ name, description }) =>
        wireDescription(name, description).includes('only after its result says')
      )
      .map(({ name }) => name);
    expect(waits.sort((a, b) => a.localeCompare(b))).toEqual([
      'machine_deprovision',
      'repo_delete',
    ]);
  });

  it('are shorter by the texts that repeat, so a changed source text shows here', () => {
    const fields = listMcpTools().flatMap(({ inputSchema }) =>
      Object.values((inputSchema.properties ?? {}) as Record<string, { description?: string }>)
    );
    const shortened = fields.filter(
      ({ description = '' }) => wireFieldDescription(description) !== description
    );
    expect(shortened.length).toBeGreaterThan(70);
    const sentences = listMcpTools().filter(
      ({ name, description }) => wireDescription(name, description) !== description
    );
    expect(sentences.length).toBeGreaterThan(40);
  });
});
