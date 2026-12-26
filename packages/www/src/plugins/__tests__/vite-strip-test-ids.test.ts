import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import config from '../../../astro.config.mjs';
import {
  type KeptTestIds,
  readSelectors,
  stripTestIds,
  stripTestIdsPlugin,
} from '../vite-strip-test-ids';

const kept = (exact: string[] = [], prefixes: string[] = []): KeptTestIds => ({
  exact: new Set(exact),
  prefixes: new Set(prefixes),
});

describe('a marker', () => {
  it('is dropped when it is fixed and nothing selects by it, and nothing else is', () => {
    const ids = kept(['ai-command'], ['ai-question-']);
    expect(stripTestIds('<g data-testid="vault-cell" x={1} />', ids)).toBe('<g x={1} />');
    expect(stripTestIds('<g\n  data-testid="vault-cell"\n>a</g>', ids)).toBe('<g\n>a</g>');
    // An exact selector keeps its own marker only; a prefix keeps what starts with it, not what contains it.
    expect(stripTestIds('<g data-testid="ai-command-rows" />', ids)).toBe('<g />');
    expect(stripTestIds('<g data-testid="my-ai-question-x" />', ids)).toBe('<g />');
    for (const same of [
      '<g data-testid="ai-command" />',
      '<g data-testid="ai-question-submit" />',
      '<g data-testid={id} />',
      `el.querySelector('[data-testid="vault-cell"]')`,
    ])
      expect(stripTestIds(same, ids)).toBe(same);
  });
});

describe('a reader', () => {
  it('is resolved when the marker is written out, in any quotes', () => {
    const ids = kept();
    const code = [
      `.a [data-testid='one'] p {`,
      `const TWO = '[data-testid="two"]';`,
      `card.querySelector("[data-testid=\\"three\\"]")`,
      `.b [data-testid^='four-'] {`,
      `<g data-testid="written" />`,
      `<g data-testid={written} />`,
      `  'data-testid'?: string;`,
      ` * it holds until \`data-testid="run-result"\` is shown`,
    ].join('\n');
    expect(readSelectors(code, ids)).toEqual([]);
    expect(ids).toEqual(kept(['one', 'two', 'three'], ['four-']));
  });

  it.each([
    'card.querySelector(`[data-testid="${id}"]`)',
    'card.querySelector(`[data-testid="ai-${id}"]`)',
    `root.querySelectorAll('[data-testid]')`,
    `el.getAttribute('data-testid')`,
    `el.hasAttribute("data-testid")`,
    'el.dataset.testid',
    `el.dataset['testid']`,
    `.a [data-testid*='mark'] {`,
    `.a [data-testid$='mark'] {`,
  ])('is reported when it is not: %s', (line) => {
    expect(readSelectors(line, kept())).toEqual([line]);
  });
});

describe('the plugin', () => {
  let dir: string;
  const at = (name: string) => path.join(dir, name);
  const put = (name: string, text: string) => {
    mkdirSync(path.dirname(at(name)), { recursive: true });
    writeFileSync(at(name), text);
  };
  beforeEach(() => {
    dir = mkdtempSync(path.join(tmpdir(), 'strip-test-ids-'));
    put('site/a.css', `[data-testid='kept'] {}`);
  });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  const plugin = () => stripTestIdsPlugin({ components: [at('ui')], readers: [at('site')] });
  const code = '<g data-testid="kept" /><g data-testid="gone" />';

  it('strips the .tsx files of its folders, a query on the id or not, and no other file', () => {
    const p = plugin();
    p.buildStart();
    for (const id of ['ui/x.tsx', 'ui/deep/x.tsx?v=1'])
      expect(p.transform(code, at(id))).toEqual({
        code: '<g data-testid="kept" /><g />',
        map: null,
      });
    for (const id of ['ui/x.ts', 'ui-two/x.tsx', 'site/x.tsx'])
      expect(p.transform(code, at(id))).toBeNull();
    expect(p.transform('<g data-testid="kept" />', at('ui/x.tsx'))).toBeNull();
  });

  it('runs in builds only, before the JSX is compiled', () => {
    expect(plugin()).toMatchObject({ apply: 'build', enforce: 'pre' });
  });

  it('stops the build at a reader it cannot resolve, and leaves tests and plugins out', () => {
    put('site/__tests__/a.tsx', 'el.dataset.testid');
    put('site/a.test.ts', 'el.dataset.testid');
    put('site/plugins/a.ts', 'el.dataset.testid');
    expect(() => plugin().buildStart()).not.toThrow();
    put('site/b.ts', 'el.dataset.testid');
    expect(() => plugin().buildStart()).toThrow(/site\/b\.ts: el\.dataset\.testid/);
  });
});

describe('the built site', () => {
  it('keeps every marker it styles or finds a part by', () => {
    const plugins = (config.vite?.plugins ?? []) as ReturnType<typeof stripTestIdsPlugin>[];
    const p = plugins.find((one) => one.name === 'strip-test-ids');
    if (!p) throw new Error('astro.config.mjs has no strip-test-ids plugin');
    p.buildStart();
    const file = path.resolve(import.meta.dirname, '../../components/live/Any.tsx');
    // One of each reader: live.css, live-cards.css, HomeDifference.astro, chat-scroll.ts, QuestionChat.tsx, PasskeyMoment.tsx.
    for (const id of [
      'ai-command-state',
      'ai-question-option',
      'vault-picture',
      'ai-run-card',
      'ai-question-other',
      'ai-question-submit',
    ])
      expect(p.transform(`<g data-testid="${id}" />`, file), id).toBeNull();
    expect(p.transform('<g data-testid="vault-cell" />', file)?.code).toBe('<g />');
  });
});
