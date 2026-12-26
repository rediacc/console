import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { localesOn } from '@rediacc/locales';
import { afterEach, describe, expect, it } from 'vitest';
import {
  emptySubject,
  slotProblems,
} from '../../../../scripts/gates/check-docs-inline-translations.js';

const HELP_LANGUAGES = localesOn('docs');
const made: string[] = [];
afterEach(() => {
  for (const dir of made.splice(0)) rmSync(dir, { recursive: true, force: true });
});

/** Catalogs in which every language has the frame text `flag`, except the given one. */
function roots(without?: string) {
  const dir = mkdtempSync(path.join(tmpdir(), 'inline-slots-'));
  made.push(dir);
  const site = path.join(dir, 'site');
  const cli = path.join(dir, 'cli.json');
  mkdirSync(site);
  writeFileSync(cli, '{"options":{"force":"Force"}}');
  for (const lang of HELP_LANGUAGES) {
    const cliReference = lang === without ? {} : { flag: `Flag ${lang}` };
    writeFileSync(path.join(site, `${lang}.json`), JSON.stringify({ cliReference }));
  }
  return { cli, site };
}

describe('check:ci-i18n-docs-inline: each slot against the catalog the page reads', () => {
  it('a frame text missing in one language is one finding that names its catalog', () => {
    const problems = slotProblems('cliReference.flag', roots('de'));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/^\{\{t:cliReference\.flag\}\} has no text in .*\/de\.json$/);
  });

  it('control: a frame text present in every language is no finding', () => {
    expect(slotProblems('cliReference.flag', roots())).toEqual([]);
  });

  it('a text of rdc is asked for in English only, and its absence is one finding', () => {
    expect(slotProblems('cli.options.force', roots())).toEqual([]);
    expect(slotProblems('cli.options.gone', roots())).toEqual([
      expect.stringMatching(/^\{\{t:cli\.options\.gone\}\} has no text in .*cli\.json$/),
    ]);
  });

  it('an unknown namespace and a malformed key are findings', () => {
    expect(slotProblems('web.title', roots())).toEqual([
      '{{t:web.title}} names no namespace the site can fill',
    ]);
    expect(slotProblems('cli.options force', roots())).toHaveLength(1);
  });
});

describe('check:ci-i18n-docs-inline: a run that read nothing is refused', () => {
  const full = () => new Map(HELP_LANGUAGES.map((lang) => [lang as string, 2]));

  it('no slot at all, and one language without a slot, are named', () => {
    // The page with the slots is the command reference; where that one is English, no slot is missed.
    expect(emptySubject(new Map())).toContain(localesOn('cli').join(', '));
    const slots = full();
    slots.delete('de');
    expect(emptySubject(slots)).toMatch(/no slot.*: de$/);
  });

  it('control: a slot in every language is a subject', () => {
    expect(emptySubject(full())).toBeNull();
  });
});
