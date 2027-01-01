/** What an AI reads about an app: the names of the form, nothing it may not answer, and one line for the person. */

import { readFileSync } from 'node:fs';
import { blueprintShowView } from '@rediacc/shared/blueprint';
import { describe, expect, it } from 'vitest';
import { catalogue, listApps } from '../../blueprint/catalogue.js';
import { appForAi } from '../app-view.js';
import { formBlueprints } from '../form-blueprints.js';

const APP = {
  name: 'Shop',
  does: 'Sells things',
  needs: { memoryGb: 1, diskGb: 5, domain: 'useful' as const },
  asks: [
    { id: 'title', label: 'What is the title?', default: 'My shop' },
    { id: 'kind', label: 'Which kind?', choices: ['small', 'large'] },
    { id: 'smtp', label: 'What is the mail password?', secret: true as const },
  ],
  command: 'blueprint install',
  app: 'shop',
};

describe('appForAi', () => {
  it('names the fields as the form takes them, and the secret question only as one that the form asks itself', () => {
    const view = appForAi(APP);
    expect(Object.keys(view.fields ?? {})).toEqual([
      ...['app', 'machine', 'repo', 'size', 'answer-title', 'answer-kind'],
    ]);
    expect(view.fields).toMatchObject({
      app: 'shop',
      'answer-title': 'What is the title? (without an answer: My shop)',
      'answer-kind': 'Which kind? (one of: small, large)',
    });
    expect(view.note).toBe(
      'The form itself asks the person: What is the mail password? Who will use this app? Leave that out.'
    );
    expect(view.line).not.toContain('smtp');
  });

  it('gives an app that is not offered neither fields nor a line', () => {
    const view = appForAi({
      ...APP,
      command: undefined,
      app: undefined,
      notOffered: 'Its maker has stopped.',
    });
    expect(view).toEqual({
      ...{ name: 'Shop', does: 'Sells things', notOffered: 'Its maker has stopped.' },
      needs: '1 GB of memory, 5 GB of disk, an own domain is useful',
    });
  });

  it('is short for every app that rdc carries, on offer or not yet, and asks what its package asks', () => {
    for (const { slug, blueprint } of catalogue()) {
      const view = appForAi(blueprintShowView({ ...blueprint, notOffered: undefined }));
      expect(JSON.stringify(view).length / 4, slug).toBeLessThan(400);
      const answers = Object.keys(view.fields ?? {}).filter((field) => field.startsWith('answer-'));
      const open = blueprint.asks.filter(({ secret }) => !secret).map(({ id }) => `answer-${id}`);
      expect(answers, slug).toEqual(open);
    }
  });
});

it('the form and the search know every app on offer', () => {
  const words = formBlueprints.searchable().map(({ app }) => app);
  expect(new Set(formBlueprints.offered())).toEqual(new Set(words));
  expect(formBlueprints.searchable()).toHaveLength(listApps().length);
});

it('every question and answer of every app stands in the catalogue that the page translates from', () => {
  const path = '../../../../../../private/account/web/src/i18n/locales/en/appAsks.json';
  const catalog = JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8')) as Record<
    string,
    Record<string, string>
  >;
  const known = new Set(Object.values(catalog).flatMap((texts) => Object.values(texts)));
  for (const { slug, blueprint } of catalogue()) {
    for (const { label, choices = [] } of blueprint.asks) {
      for (const text of [label, ...choices]) expect(known, `${slug}: ${text}`).toContain(text);
    }
  }
});
