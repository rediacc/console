/** The question who will use an app: the app's proposal first, plain words, and never open without somebody saying so. */
import { readFileSync } from 'node:fs';
import { answerProblems, askFieldName } from '@rediacc/shared/ai/form-asks';
import type { ExposureState } from '@rediacc/shared/exposure';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { commandToRun } from '../../serve/form-install.js';
import { formAsksOf, formBlueprints } from '../form-blueprints.js';
import { ASK_FORM_TOOL, buildFormTool } from '../form-tool.js';
import { PUBLIC_IS_THEIRS, reachAsk, reachOfAnswer } from '../reach-guidance.js';

const before = { ...formBlueprints };
beforeEach(() => {
  const asks = { wordpress: [{ id: 'title', label: 'Title?' }], 'uptime-kuma': [], gitlab: [] };
  formBlueprints.asksOf = (app) =>
    new Map<string, readonly { id: string; label: string }[]>(Object.entries(asks)).get(app);
  formBlueprints.reachOf = (app) =>
    ({
      wordpress: { proposes: 'public' as const },
      gitlab: { proposes: 'login' as const, breaks: ['phone apps', 'git'] as const },
    })[app];
});
afterEach(() => {
  Object.assign(formBlueprints, before);
});

const question = (app: string) => formAsksOf(app)?.at(-1);
const install = (app: string, answer?: string) =>
  commandToRun({
    ...{ pathKey: 'blueprint install', positionals: { app } },
    params: {
      machine: 'm1',
      repo: 'x',
      ...(answer === undefined ? {} : { 'answer-reach': answer }),
    },
  });

describe('the question', () => {
  it('proposes the login for a team tool and everybody for a public site', () => {
    const proposed = (app: string) => reachOfAnswer(question(app)?.default ?? '');
    expect(proposed('uptime-kuma')).toBe('login');
    expect(proposed('gitlab')).toBe('login');
    // Everybody is proposed and not chosen: the form waits for the person.
    expect(reachOfAnswer(question('wordpress')?.choices?.[0] ?? '')).toBe('public');
    expect(question('wordpress')).not.toHaveProperty('default');
  });

  it('is not answered with "everybody" by the model, which may write any other answer', async () => {
    const everybody = question('wordpress')?.choices?.[0] ?? '';
    const ask = buildFormTool({ config: {}, principal: {} } as never)[ASK_FORM_TOOL]?.execute;
    const problemsOf = async (answer: string) => {
      const commands = [
        { pathKey: 'blueprint install', values: { app: 'wordpress', 'answer-reach': answer } },
      ];
      const result = await ask?.({ title: 'Install', commands }, {} as never);
      return (result as { problems?: string[] }).problems ?? [];
    };
    expect(await problemsOf(everybody)).toContain(PUBLIC_IS_THEIRS);
    expect(await problemsOf('Nobody yet')).not.toContain(PUBLIC_IS_THEIRS);
  });

  it('stands behind the questions of the app, its proposal first, and offers all four', () => {
    expect(formAsksOf('wordpress')?.map(({ id }) => id)).toEqual(['title', 'reach']);
    const choices = question('wordpress')?.choices ?? [];
    expect(choices.map(reachOfAnswer)).toEqual(['public', 'login', 'private', 'closed']);
  });

  it('says what a sign-in breaks, where it breaks something', () => {
    expect(question('gitlab')?.hints).toEqual([
      expect.stringContaining('nobody can reach the app'),
      ...['Phone apps do not work with a sign-in.', 'Git does not work with a sign-in.'],
    ]);
    expect(question('gitlab')?.label).toBe('Who will use this app?');
    expect(question('uptime-kuma')?.hints).toHaveLength(1);
    expect(question('uptime-kuma')?.label).toBe('Who will use this app?');
  });

  it('has every sentence and answer in the catalog the page translates from', () => {
    const file = new URL(
      '../../../../../../private/account/web/src/i18n/locales/en/appAsks.json',
      import.meta.url
    );
    const { reach } = JSON.parse(readFileSync(file, 'utf8')) as { reach: Record<string, string> };
    const {
      label,
      choices = [],
      hints = [],
    } = reachAsk({
      proposes: 'login',
      breaks: ['phone apps', 'git', 'webhooks'],
    });
    expect(new Set([label, ...hints, ...choices])).toEqual(new Set(Object.values(reach)));
  });

  it('is asked of no app that is not offered', () => {
    expect(formAsksOf('confluence')).toBeUndefined();
  });

  it('fits the bounds a question of an app has, with everything a sign-in can break', () => {
    const {
      label,
      choices = [],
      hints = [],
    } = reachAsk({
      proposes: 'closed',
      breaks: ['phone apps', 'git', 'webhooks'],
    });
    for (const text of [label, ...hints]) expect(text.length).toBeLessThanOrEqual(120);
    expect(hints).toHaveLength(4);
    for (const choice of choices) expect(choice.length).toBeLessThanOrEqual(60);
  });
});

describe('the answer', () => {
  it.each(['login', 'public', 'private', 'closed'] as ExposureState[])(
    'becomes the state %s in the command that is approved',
    (state) => {
      const answer = question('wordpress')?.choices?.find((one) => reachOfAnswer(one) === state);
      const { params } = install('wordpress', answer);
      expect(params).toEqual({ machine: 'm1', repo: 'x', reach: state });
    }
  );

  it('is left out where nobody answered, so that the install takes the safe default', () => {
    expect(install('wordpress').params).not.toHaveProperty('reach');
  });

  it('is refused when it is none of the four, from the model as from a page', () => {
    const field = askFieldName({ id: 'reach', label: '' });
    const form = (value: string) => ({
      commands: [{ pathKey: 'blueprint install', values: { app: 'wordpress', [field]: value } }],
    });
    expect(answerProblems(form('public, please'), formAsksOf)).toHaveLength(1);
    expect(answerProblems(form('Nobody yet'), formAsksOf)).toEqual([]);
    expect(() => install('wordpress', 'public, please')).toThrow();
  });
});
