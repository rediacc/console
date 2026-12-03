/**
 * Group descriptions in the CLI source (D10 of agent/plans/PLAN-ui-findings-docs-proof.md).
 *
 * Every top-level group sets its own line (`.summary()`) and its longer form (`.description()`)
 * in the CLI source, from en/cli.json. The contract generator exports them as the `groups` index,
 * and `rdc --help` prints them, so the console popup, the help and the docs read one source.
 */
import { readFileSync } from 'node:fs';
import type { CliContract } from '@rediacc/shared/cli-contract/types';
import { describe, expect, it } from 'vitest';
import { cli } from '../../cli.js';

const contract = JSON.parse(
  readFileSync(
    new URL('../../../../shared/src/cli-contract/data/contract.json', import.meta.url),
    'utf-8'
  )
) as CliContract;
const en = JSON.parse(
  readFileSync(new URL('../../i18n/locales/en/cli.json', import.meta.url), 'utf-8')
) as Record<string, unknown>;

function english(key: string): unknown {
  return key.split('.').reduce<unknown>((node, part) => {
    return node !== null && typeof node === 'object'
      ? (node as Record<string, unknown>)[part]
      : undefined;
  }, en);
}

const squash = (text: string) => text.replaceAll(/\s+/g, ' ').trim();

describe('group descriptions', () => {
  const topLevel = [...new Set(contract.commands.map((c) => c.path[0]))].sort((a, b) =>
    a.localeCompare(b)
  );

  it('indexes exactly the 30 top-level groups of the contract', () => {
    expect(topLevel).toHaveLength(30);
    expect(contract.groups.map((g) => g.name)).toEqual(topLevel);
  });

  it('gives every group both keys, each naming the English text it carries', () => {
    for (const group of contract.groups) {
      expect(group.groupDescriptionShort, group.name).not.toBe('');
      expect(group.groupDescription, group.name).not.toBe('');
      expect(english(group.groupDescriptionShortKey), group.name).toBe(group.groupDescriptionShort);
      expect(english(group.groupDescriptionKey), group.name).toBe(group.groupDescription);
      expect([...group.groupDescriptionShort].length, group.name).toBeLessThanOrEqual(100);
    }
  });

  it('takes each line from the group command in the CLI source', () => {
    for (const group of contract.groups) {
      const live = cli.commands.find((c) => c.name() === group.name);
      expect(live, group.name).toBeDefined();
      expect(live?.summary(), group.name).toBe(group.groupDescriptionShort);
      expect(live?.description(), group.name).toBe(group.groupDescription);
    }
  });

  it('prints the advisory line in `rdc --help`', () => {
    const advisory = contract.groups.find((g) => g.name === 'advisory');
    expect(advisory).toBeDefined();
    const help = squash(cli.helpInformation());
    // Agent sessions get the long form, people the short one (utils/mode-guard.ts); either is the advisory group's own line.
    const shown = [advisory?.groupDescriptionShort ?? '', advisory?.groupDescription ?? '']
      .map((line) => squash(line).slice(0, 40))
      .filter((head) => help.includes(head));
    expect(shown.length).toBeGreaterThan(0);
  });

  it('does not find a line the help never printed (control)', () => {
    expect(squash(cli.helpInformation()).includes('No group carries this line')).toBe(false);
  });
});
