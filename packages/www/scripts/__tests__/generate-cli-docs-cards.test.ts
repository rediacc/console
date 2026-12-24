import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SITE_LOCALES } from '@rediacc/locales';
import { describe, expect, it } from 'vitest';
import { generate } from '../generate-cli-docs.js';

const en = JSON.parse(
  fs.readFileSync(
    fileURLToPath(new URL('../../../cli/src/i18n/locales/en/cli.json', import.meta.url)),
    'utf-8'
  )
);

const cards = {
  'repo fork': {
    purpose: 'Makes a copy of a repo (fork).',
    for: ['copy a repo for a test'],
    notFor: [{ use: 'repo up', when: 'To start a repo, not copy it.' }],
    questions: ['CARD-QUESTION-1', 'q2', 'q3', 'q4', 'q5'],
  },
};

describe('generate-cli-docs: command cards render on the one reference page', () => {
  const doc = generate('en', en, { cards }) as string;

  it('anchors a card section for a known command, inside the page', () => {
    expect(doc).toContain('<a id="cli-local-repo-fork-card"></a>');
    expect(doc).toContain('- CARD-QUESTION-1');
    expect(doc).toContain('- copy a repo for a test');
  });

  it('labels the sections with translated stable keys and links use-instead in page', () => {
    expect(doc).toContain('{{t:cliReference.cardLabels.questions}}');
    expect(doc).toContain(
      '{{t:cliReference.cardLabels.useInstead}}: [`rdc repo up`](#cli-local-repo-up)'
    );
  });

  it('keeps the card section after the command own anchor, before the next command', () => {
    const own = doc.indexOf('<a id="cli-local-repo-fork"></a>');
    const card = doc.indexOf('<a id="cli-local-repo-fork-card"></a>');
    expect(own).toBeGreaterThan(-1);
    expect(card).toBeGreaterThan(own);
  });

  it('control: no cards means no card section', () => {
    expect(generate('en', en, { cards: {} })).not.toContain('-card"></a>');
  });

  it('every locale carries the four stable labels', () => {
    for (const lang of SITE_LOCALES) {
      const json = JSON.parse(
        fs.readFileSync(
          fileURLToPath(new URL(`../../src/i18n/translations/${lang}.json`, import.meta.url)),
          'utf-8'
        )
      );
      const labels = json.cliReference.cardLabels;
      for (const k of ['questions', 'for', 'notFor', 'useInstead']) {
        expect(typeof labels?.[k], `${lang}.${k}`).toBe('string');
      }
    }
  });
});

describe('generate-cli-docs: every contract leaf has an anchor on the page', () => {
  it('each leaf of the CLI contract is addressable at its anchor', async () => {
    const { CONTRACT_PATH, leavesOf, loadContract } = await import('../lib/llms-commands.js');
    const { toAnchorId } = await import('../lib/cli-reference-catalog.js');
    const doc = generate('en', en, { cards: {} }) as string;
    const missing = leavesOf(loadContract(CONTRACT_PATH))
      .map((leaf: { pathKey: string }) => leaf.pathKey)
      .filter((key: string) => !doc.includes(`<a id="${toAnchorId('local', key)}"></a>`));
    expect(missing).toEqual([]);
  });
});
