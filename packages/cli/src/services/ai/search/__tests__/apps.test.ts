import { afterEach, describe, expect, it } from 'vitest';
import { createRedactor } from '../../../redact/redactor.js';
import { formBlueprints, type SearchableApp } from '../../form-blueprints.js';
import { appHits } from '../apps.js';
import { searchTool } from '../tool.js';

const APPS: SearchableApp[] = [
  {
    ...{ app: 'uptime-kuma', name: 'Uptime Kuma' },
    does: 'Watches websites and servers and sends a message when one is down',
    saidAs: ['uptime', 'status page', 'monitoring', 'ping'],
  },
  {
    ...{ app: 'gitlab', name: 'GitLab' },
    does: 'Code repositories with issues and build pipelines for a team',
    saidAs: ['source code', 'git server'],
  },
  {
    ...{ app: 'charts', name: 'Charts' },
    does: 'Charts and logs of one server and its apps',
    saidAs: ['metrics', 'cpu and memory over time'],
  },
];
const named = (query: string) => appHits(query, APPS).map((hit) => hit.split(':')[0]);

describe('the apps a search names', () => {
  it.each([
    ['source code', 'gitlab'],
    ['install GitLab on a machine', 'gitlab'],
    ['website monitoring alert', 'uptime-kuma'],
    ['charts CPU memory', 'charts'],
  ])('%s: %s', (query, app) => {
    expect(named(query)).toEqual([app]);
  });

  it.each([
    'vault status',
    'repo down',
    'repository',
    'list teams',
    'memory',
    'minecraft server',
    '',
  ])('none for "%s"', (query) => {
    expect(named(query)).toEqual([]);
  });
});

describe('the search tool', () => {
  const before = formBlueprints.searchable;
  afterEach(() => {
    formBlueprints.searchable = before;
  });
  const answer = async (query: string, kind?: string) => {
    const { search } = searchTool(createRedactor());
    const result = await search?.execute?.({ query, kind }, {
      toolCallId: 'c',
      messages: [],
    } as never);
    return (result as { output: string }).output;
  };

  it('says an app and what to do with it beside the hits, also in a search of the commands', async () => {
    formBlueprints.searchable = () => APPS;
    for (const kind of [undefined, 'commands', 'docs']) {
      const text = await answer('website monitoring alert', kind);
      expect(text).toContain('"app":["uptime-kuma: Watches websites');
      expect(text).toContain('blueprint_show');
    }
  });

  it('says nothing of apps where none fits or none is on offer', async () => {
    expect(await answer('website monitoring alert')).not.toContain('blueprint_show');
    formBlueprints.searchable = () => APPS;
    expect(await answer('fork a repository')).not.toContain('blueprint_show');
  });
});
