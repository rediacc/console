/** A text is masked before it is shortened, and a cut stands between two words. */
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { describe, expect, it } from 'vitest';
import { createOutputState, runInRequestContext } from '../../core/request-context.js';
import { createJobOutputCollector, jobStatusToExecuteResult } from '../../executor/job-client.js';
import { buildRenetExitError, renetFailureReason } from '../../executor/renet-output.js';
import {
  beginningOf,
  endOf,
  masked,
  maskedLines,
  maskValuesOf,
  withoutHalfJson,
} from '../shortened.js';

const LONG_WORD = 'harbour-lantern-'.repeat(8);
const SENTENCE = 'seven quiet boats lie under the old harbour lantern tonight';
const VALUES = { long: LONG_WORD, sentence: SENTENCE };
const CONFIG = {
  schemaVersion: 3,
  id: 'cfg-s',
  version: 1,
  resources: {
    repositories: {
      shop: {
        tags: {
          latest: {
            secrets: Object.fromEntries(
              Object.entries(VALUES).map(([name, value]) => [name, { value }])
            ),
          },
        },
      },
    },
  },
} as unknown as RdcConfig;

/** In a request the config is the one of the request. */
const asRequest = <T>(config: RdcConfig | undefined, run: () => T): Promise<T> =>
  runInRequestContext(
    {
      output: createOutputState(),
      stdout: [],
      stderr: [],
      ...(config && { config: { config } as never }),
    },
    () => Promise.resolve(run())
  );

/** Every run of `size` characters of a value: one of them in a text is a part of the value. */
const partsOf = (value: string, size: number): string[] =>
  Array.from({ length: value.length - size + 1 }, (_, at) => value.slice(at, at + size));
const hasPartOf = (text: string, value: string): boolean =>
  partsOf(value, 10).some((part) => text.includes(part));

const WIDTH = 300;
const words = (length: number) => 'so it went on '.repeat(length).slice(0, length);

describe.each(Object.entries(VALUES))('a value of the config across a cut: %s', (_, value) => {
  // Each place of the value at which the cut can fall.
  const places = Array.from({ length: value.length + 1 }, (_, at) => at);

  it('has no part in the beginning of a text', async () => {
    const said = await asRequest(CONFIG, () =>
      places.map((at) => beginningOf(`${words(WIDTH - at)} ${value} ${words(WIDTH)}`, WIDTH))
    );
    expect(said.filter((text) => hasPartOf(text, value))).toEqual([]);
    expect(said.every((text) => text.length <= WIDTH + 1 && text.startsWith('so it'))).toBe(true);
  });

  it('has no part in the end of a text', async () => {
    const said = await asRequest(CONFIG, () =>
      places.map((at) => endOf(`${words(WIDTH)} ${value} ${words(WIDTH - at)}`, WIDTH))
    );
    expect(said.filter((text) => hasPartOf(text, value))).toEqual([]);
    expect(said.every((text) => text.length <= WIDTH + 1 && text.startsWith('…'))).toBe(true);
  });
});

describe('without a config', () => {
  it('no word is split, at either end', async () => {
    const [begins, ends] = await asRequest(undefined, () => [
      beginningOf(`${words(280)} ${LONG_WORD} ${words(300)}`, WIDTH),
      endOf(`${words(300)} ${LONG_WORD} ${words(280)}`, WIDTH),
    ]);
    expect(hasPartOf(begins, LONG_WORD)).toBe(false);
    expect(hasPartOf(ends, LONG_WORD)).toBe(false);
    expect(begins).toMatch(/^so it.*…$/);
    expect(ends).toMatch(/^….*\w/);
  });

  it('a word that is longer than the whole width is left out, and the reader is told', async () => {
    const both = await asRequest(undefined, () => [
      beginningOf('n'.repeat(400), WIDTH),
      endOf('n'.repeat(400), WIDTH),
    ]);
    const told = '… (400 characters are left out)';
    expect(both).toEqual([told, told]);
  });

  it('the number is the one of the whole text, with the words beside the long one', async () => {
    const both = await asRequest(undefined, () => [
      beginningOf(`${'n'.repeat(400)} and more`, WIDTH),
      endOf(`it went ${'n'.repeat(400)}`, WIDTH),
    ]);
    expect(both).toEqual(['… (409 characters are left out)', '… (408 characters are left out)']);
  });

  it('the number is counted after the masking', async () => {
    const text = `${LONG_WORD}${'/n'.repeat(200)}`;
    const [clean, ...both] = await asRequest(CONFIG, () => [
      masked(text),
      beginningOf(text, WIDTH),
      endOf(text, WIDTH),
    ]);
    expect(clean).not.toHaveLength(text.length);
    const told = `… (${clean.length} characters are left out)`;
    expect(both).toEqual([told, told]);
  });

  it('a text that fits stays as it came', async () => {
    const text = `password: ${SENTENCE}`;
    expect(await asRequest(CONFIG, () => [beginningOf(text, 300), endOf(text, 300)])).toEqual([
      text,
      text,
    ]);
  });
});

const fence = (word: string) => `-----${word} PRIVATE KEY-----`;
const BODY = Array.from({ length: 40 }, () => 'ExampleExample'.repeat(4));
const KEY = [fence('BEGIN'), ...BODY, fence('END')];

describe('a key over several lines', () => {
  it.each([
    ['whole', KEY],
    ['without its end', KEY.slice(0, 30)],
    ['without its beginning', KEY.slice(10)],
  ])('%s has no line in a shortened text', async (_, lines) => {
    const text = `it failed\n${lines.join('\n')}\n${words(200)}`;
    const both = await asRequest(undefined, () => [beginningOf(text, 900), endOf(text, 900)]);
    expect(both.join()).not.toContain('ExampleExample');
  });

  it('has no line in the last lines of a job', async () => {
    const stderr = await asRequest(undefined, () => {
      const output = createJobOutputCollector();
      for (const msg of [...KEY, 'stopped']) {
        output.consume({ type: 'log', level: 'info', msg });
      }
      return jobStatusToExecuteResult({ job_id: 'j', state: 'failed' } as never, 1, output).stderr;
    });
    expect(stderr).not.toContain('ExampleExample');
    expect(stderr).toContain('stopped');
  });
});

describe('JSON over several lines', () => {
  const lines = ['{', '  "login": {', `    "text": "${SENTENCE}"`, '  }', '}'];

  it('without its beginning or its end is left out as a whole', () => {
    const [noStart, noEnd] = [lines.slice(2), lines.slice(0, 3)];
    expect(withoutHalfJson(['before', ...noStart, 'after'].join('\n'))).toBe('before\n…\nafter');
    expect(withoutHalfJson(['before', ...noEnd].join('\n'))).toBe('before\n…');
  });

  it('that is whole stays, and so does every other text', () => {
    const text = ['before', ...lines, 'after', '[repository_up] done', '', 'a } b'].join('\n');
    expect(withoutHalfJson(text)).toBe(text);
  });

  const key = [fence('BEGIN'), ...BODY, fence('END')];

  it.each([
    ['begins in the middle of it', [...lines.slice(2), 'after'], ['…', '', '', 'after']],
    ['ends in the middle of it', ['before', ...lines.slice(0, 3)], ['before', '…', '', '']],
    ['holds it whole', ['before', ...lines, 'after'], ['before', ...lines, 'after']],
  ])('lines whose text %s keep their number and their places', async (_, given, left) => {
    expect(await asRequest(undefined, () => maskedLines(given))).toEqual(left);
  });

  it('beside a key over several lines, both are away', async () => {
    const given = [...lines.slice(3), ...key, 'stopped', ...lines.slice(0, 2)];
    const [each, whole] = await asRequest(undefined, () => [
      maskedLines(given),
      masked(given.join('\n')),
    ]);
    expect(each).toHaveLength(given.length);
    const left = ['…', expect.stringMatching(/^⟦secret:[^⟧]*⟧$/), 'stopped', '…'];
    expect((each as string[]).filter((line) => line !== '')).toEqual(left);
    expect((whole as string).split('\n')).toEqual(left);
  });

  it('that is a part of a longer value does not hide the value from the masking', async () => {
    const given = ['db_password: |', '  one', '  }', '  six oars', 'port: 1'];
    const [each, whole] = await asRequest(undefined, () => [
      maskedLines(given),
      masked(given.join('\n')),
    ]);
    expect(`${(each as string[]).join('\n')}\n${whole as string}`).not.toMatch(/one|oars/);
    expect(whole).toContain('port: 1');
  });

  it('has no line in the last lines of a job that has written more than is kept', async () => {
    const stderr = await asRequest(undefined, () => {
      const output = createJobOutputCollector();
      const rows = Array.from({ length: 1990 }, (_, at) => `    "row ${at}": "${SENTENCE}",`);
      for (const msg of ['{', ...Array(20).fill('  "a": "b",'), ...rows, '}', 'stopped']) {
        output.consume({ type: 'log', level: 'info', msg });
      }
      return jobStatusToExecuteResult({ job_id: 'j', state: 'failed' } as never, 1, output).stderr;
    });
    expect(stderr).toBe('…\nstopped');
  });

  it('a long line is judged in no time', () => {
    const started = performance.now();
    withoutHalfJson(`"${'\\'.repeat(200_000)}\n${' '.repeat(200_000)}x\n${'['.repeat(200_000)}`);
    expect(performance.now() - started).toBeLessThan(2000);
  });
});

describe('the short number behind a masked value', () => {
  it.each([
    ['a text without half a JSON', ['key <redacted:secret>:abc12345 end', 'and one more line']],
    ['a text with half a JSON', ['key <redacted:secret>:abc12345 end', '  "a": 1', '}', 'end']],
  ])('is away in %s, as a whole and line by line', async (_, given) => {
    const [whole, lines] = await asRequest(CONFIG, () => [
      masked(given.join('\n')),
      maskedLines(given).filter((line) => line !== ''),
    ]);
    expect(whole).toBe((lines as string[]).join('\n'));
    expect(whole).toContain('key <redacted:secret> end');
    expect(whole).not.toContain('abc12345');
  });
});

describe('the reason of a failure', () => {
  it('that is one line of many is masked by what the others say', async () => {
    const text = `password: |\n  ${SENTENCE}\n`;
    const both = await asRequest(undefined, () => [
      buildRenetExitError(1, text, ''),
      renetFailureReason(text) ?? '',
    ]);
    expect(both.join()).not.toContain('quiet boats');
  });

  it('is found behind JSON that was left out', async () => {
    const text = `it went wrong\n  "a": "b"\n}\n`;
    expect(await asRequest(undefined, () => buildRenetExitError(1, text, ''))).toBe(
      'renet exited with code 1: it went wrong'
    );
  });
});

describe('the last lines of a job', () => {
  it('hold no part of a value, wherever a line is cut', async () => {
    const stderr = await asRequest(CONFIG, () => {
      const output = createJobOutputCollector();
      for (let at = 0; at < 19; at++) {
        const msg = `${words(290 - at * 3)} ${SENTENCE} ${words(300)}`;
        output.consume({ type: 'log', level: 'info', msg });
      }
      return jobStatusToExecuteResult({ job_id: 'j', state: 'failed' } as never, 1, output).stderr;
    });
    expect(hasPartOf(stderr ?? '', SENTENCE)).toBe(false);
  });

  it('stay as many as they were, a line inside a value empty', async () => {
    const lines = ['one', ...KEY, 'two'];
    const clean = await asRequest(undefined, () => maskedLines(lines));
    expect(clean).toHaveLength(lines.length);
    expect(clean.filter((line) => line !== '')).toEqual([
      'one',
      expect.stringMatching(/^⟦/),
      'two',
    ]);
  });
});

describe('outside of a request', () => {
  it('the values of the config of this invocation are known once it is read', () => {
    const text = `${words(280)} ${SENTENCE} ${words(300)}`;
    maskValuesOf(CONFIG);
    expect(hasPartOf(beginningOf(text, WIDTH), SENTENCE)).toBe(false);
    maskValuesOf(null);
    expect(hasPartOf(beginningOf(text, WIDTH), SENTENCE)).toBe(true);
  });
});
