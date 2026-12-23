import type { RdcConfig } from '@rediacc/shared/config-schema';
import { expect, it } from 'vitest';
import { withUnchecked } from '../advisory-gaps.js';

const repo = (n: number, forks: string[] = []) => ({
  grand: 'latest',
  placement: { machine: 'm1' },
  tags: Object.fromEntries(
    ['latest', ...forks].map((tag, i) => [
      tag,
      {
        repositoryGuid: `00000000-0000-4000-8000-0000000000${n}${i}`,
        ...(i > 0 ? { grandGuid: `00000000-0000-4000-8000-0000000000${n}0` } : {}),
      },
    ])
  ),
});
const CONFIG = {
  resources: { repositories: { mail: repo(1), gitlab: repo(2, ['v17']), wiki: repo(3) } },
} as unknown as RdcConfig;
const row = (name: string) => ({ repo: name, container: 'c', verdict: 'exposed' });
const printed = (rows: object[], failures: object[] = []) =>
  JSON.stringify({ success: true, data: { advisory: { id: 'A' }, rows, failures } });
const command = (refs?: string | string[]) => ({
  pathKey: 'advisory check',
  params: {},
  positionals: { 'advisory-id': 'A', ...(refs ? { 'repo-ref': refs } : {}) },
});
const said = (text: string) => JSON.parse(text).data.notChecked as string | undefined;

it('names the repositories without a running container: they were not checked', () => {
  const text = said(withUnchecked(printed([row('mail')]), command(), CONFIG));
  expect(text).toMatch(/^gitlab, gitlab:v17, wiki: /);
  expect(text).toMatch(/not running.*not checked/);
});

it('leaves out what the check reports itself, and what was not asked about', () => {
  const failed = printed([row('mail')], [{ repo: 'wiki', error: 'no route' }]);
  expect(said(withUnchecked(failed, command(), CONFIG))).toMatch(/^gitlab, gitlab:v17: /);
  expect(said(withUnchecked(printed([]), command(['mail', 'gitlab']), CONFIG))).toMatch(
    /^mail, gitlab: /
  );
  expect(said(withUnchecked(printed([]), command('wiki@m1'), CONFIG))).toMatch(/^wiki: /);
});

it('changes nothing when all were checked, for another command, and for text it cannot read', () => {
  const all = printed(['mail', 'gitlab', 'gitlab:v17', 'wiki'].map(row));
  expect(withUnchecked(all, command(), CONFIG)).toBe(all);
  const other = printed([row('mail')]);
  expect(withUnchecked(other, { ...command(), pathKey: 'advisory list' }, CONFIG)).toBe(other);
  expect(withUnchecked('no json', command(), CONFIG)).toBe('no json');
});
