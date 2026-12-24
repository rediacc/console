import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SITE_LOCALES } from '@rediacc/locales';
import { describe, expect, it } from 'vitest';
import { resolveDocBody } from '../../src/utils/resolve-doc-body.js';
import { generate, loadGeneratedCards } from '../generate-cli-docs.js';
import { toAnchorId } from '../lib/cli-reference-catalog.js';

const en = JSON.parse(
  fs.readFileSync(
    fileURLToPath(new URL('../../../cli/src/i18n/locales/en/cli.json', import.meta.url)),
    'utf-8'
  )
);
const cards = loadGeneratedCards() as Record<
  string,
  { questions?: string[]; for?: string[]; notFor?: { use: string; when: string }[] }
>;

describe('every generated command card renders as an anchored section (R60, CT20)', () => {
  const rendered = new Set<string>();
  const doc = generate('en', en, { cards, rendered }) as string;

  it('every card key found a command section on the page', () => {
    expect(Object.keys(cards).filter((k) => !rendered.has(k))).toEqual([]);
  });

  it('every card has its anchor, its questions, for lines and use-instead links', () => {
    for (const [key, card] of Object.entries(cards)) {
      expect(doc, key).toContain(`<a id="${toAnchorId('local', key)}-card"></a>`);
      for (const q of card.questions ?? []) expect(doc, `${key} question`).toContain(`- ${q}`);
      for (const f of card.for ?? []) expect(doc, `${key} for`).toContain(`- ${f}`);
      for (const n of card.notFor ?? []) {
        expect(doc, `${key} notFor`).toContain(
          `[\`rdc ${n.use}\`](#${toAnchorId('local', n.use)})`
        );
      }
    }
  });

  it('control: a card for a command the page lacks is reported and the generator exits 1', () => {
    const orphan = { 'no such command': { questions: ['q'] } };
    const seen = new Set<string>();
    generate('en', en, { cards: orphan, rendered: seen });
    expect([...seen]).toEqual([]);
    expect(Object.keys(orphan).filter((k) => !seen.has(k))).toEqual(['no such command']);

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cards-'));
    const file = path.join(dir, 'cards.json');
    const script = fileURLToPath(new URL('../generate-cli-docs.js', import.meta.url));
    const run = (c: object) => {
      fs.writeFileSync(file, JSON.stringify({ schema: 1, cards: c }));
      return spawnSync(process.execPath, [script, '--check', '--cards', file], {
        encoding: 'utf-8',
      });
    };
    try {
      const bad = run(orphan);
      expect(bad.status).toBe(1);
      expect(bad.stderr).toContain('no such command');
      expect(run({}).status).toBe(0);

      // 849b10ec.1: a `--cards` with no path never falls back to the committed cards.
      const lone = spawnSync(process.execPath, [script, '--check', '--cards'], {
        encoding: 'utf-8',
      });
      expect(lone.status).toBe(2);
      expect(lone.stderr).toContain('--cards needs a card file path');
      const swallowed = spawnSync(process.execPath, [script, '--cards', '--check'], {
        encoding: 'utf-8',
      });
      expect(swallowed.status).toBe(2);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('the stable card labels are translated per locale on the committed pages (L1, CT20)', () => {
  const page = (lang: string) =>
    fs.readFileSync(
      fileURLToPath(new URL(`../../src/content/docs/${lang}/cli-application.md`, import.meta.url)),
      'utf-8'
    );
  for (const lang of SITE_LOCALES) {
    it(`${lang}: placeholders resolve to the locale's label`, () => {
      const body = resolveDocBody(page(lang), lang, 'cli-application');
      const labels = JSON.parse(
        fs.readFileSync(
          fileURLToPath(new URL(`../../src/i18n/translations/${lang}.json`, import.meta.url)),
          'utf-8'
        )
      ).cliReference.cardLabels;
      const any = (pick: (c: (typeof cards)[string]) => boolean) => Object.values(cards).some(pick);
      expect(any((c) => !!c.questions?.length)).toBe(true);
      expect(any((c) => !!c.for?.length)).toBe(true);
      expect(body).toContain(`**${labels.questions}**`);
      expect(body).toContain(`**${labels.for}**`);
      expect(body).not.toMatch(/\{\{t:cliReference\.cardLabels/);
    });
  }
});

describe('the not-for and use-instead labels render unconditionally, from a fixture card (4d1a63b3.1)', () => {
  const keys = Object.keys(cards);
  const fixture = {
    [keys[0]]: { questions: ['q'], notFor: [{ use: keys[1], when: 'when the fixture says so' }] },
  };
  const doc = generate('en', en, { cards: fixture, rendered: new Set<string>() }) as string;
  for (const lang of SITE_LOCALES) {
    it(`${lang}: the fixture's notFor and useInstead placeholders resolve to the locale's labels`, () => {
      const body = resolveDocBody(doc, lang, 'cli-application');
      const labels = JSON.parse(
        fs.readFileSync(
          fileURLToPath(new URL(`../../src/i18n/translations/${lang}.json`, import.meta.url)),
          'utf-8'
        )
      ).cliReference.cardLabels;
      expect(body).toContain(`**${labels.notFor}**`);
      expect(body).toContain(`when the fixture says so ${labels.useInstead}: [`);
      expect(body).not.toMatch(/\{\{t:cliReference\.cardLabels/);
    });
  }
});
