/** What a machine writes reaches a terminal as text: colours of a program may stay, nothing else that a sequence can do. */
import { afterEach, describe, expect, it } from 'vitest';
import { setOutputFormat } from '../../../utils/errors.js';
import { createEventLineReader } from '../../executor/job-client.js';
import {
  passthroughJobRenderer,
  renderJobEvent,
  renderJobEventDebug,
} from '../../executor/job-remote.js';
import { renderEvent } from '../../executor/proxy-command.js';
import { createStdoutHandler } from '../../executor/renet-output.js';
import { createQuietStderrPump } from '../../executor/stderr-pump.js';
import type { ExecuteOptions, RenetEvent } from '../../executor/types.js';
import { plainWords, programLines, programText } from '../foreign-text.js';
import { outputService } from '../output.js';
import { createOutputState, runInRequestContext } from '../request-context.js';

const E = '\u001b';
/** Clears the screen, sets the title, fills the clipboard, asks the terminal and turns the direction. */
const HOSTILE = `a${E}[2J${E}[1;1H${E}]0;title\u0007${E}]52;c;Zm9v${E}\\${E}[6n\u202eb`;
const GREEN = `${E}[32mok${E}[39m`;

async function captured(write: () => void) {
  const context = { output: createOutputState(), stdout: [] as unknown[], stderr: [] as unknown[] };
  await runInRequestContext(context as never, () => {
    write();
    return Promise.resolve();
  });
  const text = (parts: unknown[]) =>
    parts
      .map((p) => (typeof p === 'string' ? p : Buffer.from(p as Uint8Array).toString()))
      .join('');
  return { stdout: text(context.stdout), stderr: text(context.stderr) };
}

afterEach(() => setOutputFormat('table'));

describe('words in a sentence of rdc', () => {
  it('keep the line break and nothing else', () => {
    expect(plainWords(`${E}[31mNo${E}[0m \u009b2Jsuch\u0007 \u202eapp\r\nHere\tnow`)).toBe(
      'No such app\nHere now'
    );
    expect(plainWords(HOSTILE)).toBe('ab');
  });
});

describe('lines of a program', () => {
  it.each([
    [
      'a colour stays and is closed at the end of its line',
      `${GREEN} done\nnext`,
      `${GREEN} done${E}[0m\nnext`,
    ],
    ['everything else goes', HOSTILE, 'ab'],
    ['a link leaves its text', `${E}]8;;http://x${E}\\link${E}]8;;${E}\\`, 'link'],
    [
      'a sequence that never ends hides no line',
      `a${E}]0;Error: disk\nfull`,
      'a0;Error: disk\nfull',
    ],
    ['what was written over is shown', 'bad\rgood\r\nx', 'bad\ngood\nx'],
    ['the colour that hides text goes', `${E}[8mhid${E}[0m`, `hid${E}[0m`],
    [
      'the grey of a palette is no hidden text',
      `${E}[38;5;8mgrey${E}[0m`,
      `${E}[38;5;8mgrey${E}[0m`,
    ],
    ['the one-byte forms are the same sequences', 'a\u009d0;t\u0007c\u009b2Jd', 'acd'],
    ['an empty line stays', 'a\r\n\r\nb', 'a\n\nb'],
  ])('%s', (_name, text, shown) => {
    expect(programLines(text)).toBe(shown);
  });

  it('are read across chunks', () => {
    const show = programText();
    const chunks = [`x${E}`, '[3', '1mred', '\r', '\n', 'y\r', `z${E}]52;c;`, 'abc\u0007!'];
    expect(chunks.map((c) => show(c))).toEqual([
      'x',
      '',
      `${E}[31mred${E}[0m`,
      '',
      '\n',
      'y',
      '\nz',
      '!',
    ]);
  });

  it('keep a character that is cut in the middle', () => {
    const show = programText();
    expect([...Buffer.from('é€')].map((b) => show(Buffer.from([b]))).join('')).toBe('é€');
  });

  it('are not held back without end', () => {
    expect(programText()(`${E}]0;${'x'.repeat(5000)}`)).toContain('x'.repeat(5000));
  });

  it.each([`${E}]`, `${E}[`, '\r', '\u009b1;', `${E}P`, `${E}[1;`])(
    'take no longer for a long row of %j',
    (start) => {
      const began = performance.now();
      programLines(`${start.repeat(30_000)}é`);
      plainWords(`${start.repeat(30_000)}é`);
      expect(performance.now() - began).toBeLessThan(5000);
    }
  );
});

describe('who shows them', () => {
  const output = { type: 'output', msg: `${HOSTILE}${GREEN}` } as RenetEvent;

  it.each<[string, () => void]>([
    ['a job that is followed', () => renderJobEvent(output)],
    ['a job that is followed with --debug', () => renderJobEventDebug(output)],
    [
      'a line of a job that is no event',
      () => createEventLineReader(() => undefined)(Buffer.from(`${HOSTILE}${GREEN}\n`)),
    ],
    ['a run through a proxy', () => renderEvent(output)],
    [
      'a line that is no event',
      () =>
        createStdoutHandler(
          {} as ExecuteOptions,
          { consume: () => undefined } as never
        )(Buffer.from(`${HOSTILE}${GREEN}\n`)),
    ],
    ['stderr of renet', () => createQuietStderrPump().write(`${HOSTILE}${GREEN}\n`)],
  ])('%s keeps the colour alone', async (_name, write) => {
    const { stdout, stderr } = await captured(write);
    expect(`${stdout}${stderr}`.trim()).toBe(`ab${GREEN}${E}[0m`);
  });

  it.each<[string, () => void]>([
    ['repo logs', () => passthroughJobRenderer(true, 'container_logs')(output)],
    ['repo exec through a proxy', () => renderEvent(output, false)],
    ['exec', () => createQuietStderrPump({ isAnswer: true }).write(`${output.msg}\n`)],
  ])('%s changes no byte', async (_name, write) => {
    const { stdout, stderr } = await captured(write);
    expect(`${stdout}${stderr}`).toContain(output.msg);
  });

  it.each<[string, () => void]>([
    ['a sentence', () => outputService.info(HOSTILE)],
    ['a warning', () => outputService.warn(HOSTILE)],
    [
      'the detail of a step',
      () =>
        renderJobEvent({
          type: 'step_done',
          name: 'mount',
          duration_ms: 1,
          detail: HOSTILE,
        } as RenetEvent),
    ],
  ])('%s has the words alone', async (_name, write) => {
    const { stdout, stderr } = await captured(write);
    expect(`${stdout}${stderr}`).toContain('ab');
    expect(`${stdout}${stderr}`).not.toMatch(/\u001b\[2J|\u001b\]|\u001b\[6n|\u202e|\u0007/);
  });

  it('a table has the words of a cell alone', () => {
    expect(outputService.formatTable([{ name: HOSTILE }])).toContain('ab');
    expect(outputService.formatTable([{ name: HOSTILE }])).not.toContain(`${E}[2J`);
  });
});
