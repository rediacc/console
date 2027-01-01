import { WK_DATASTORE_PATH } from '@rediacc/shared/config/well-known.generated';
import { describe, expect, it } from 'vitest';
import { FAILURE_LINES, failureLines } from '../failureLines';

const guid = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d';

describe('failureLines', () => {
  it('has the first and the last lines of a long text, and empty ones do not count', () => {
    const text = Array.from({ length: 40 }, (_, n) => `line ${n}\n`).join('\n');
    const lines = failureLines(text);
    expect(lines).toHaveLength(FAILURE_LINES);
    expect(lines.slice(4, 7)).toEqual(['line 4', '… 26 more', 'line 31']);
    expect(lines.at(-1)).toBe('line 39');
  });

  it('leaves a text that is short enough as it is', () => {
    const lines = Array.from({ length: FAILURE_LINES }, (_, n) => `line ${n}`);
    expect(failureLines(lines.join('\n'))).toEqual(lines);
  });

  it('keeps what tells one failure from another', () => {
    const text = `\u001b[31mrenet at ${WK_DATASTORE_PATH}/mounts/${guid} on 192.168.111.11: exit 1\u001b[39m`;
    expect(failureLines(text)).toEqual([
      `renet at ${WK_DATASTORE_PATH}/mounts/${guid} on 192.168.111.11: exit 1`,
    ]);
  });

  it.each([
    ['a cluster token', `got K10${'ab12'.repeat(16)}::server:0f9e8d7c`, '0f9e8d7c'],
    ['a named value', 'password=hunter-two and more', 'hunter-two'],
    ['the query of an address', 'GET https://app.test/?rdc_vscode=0f9e8d7c', '0f9e8d7c'],
    ['a value with the shape of a key', `got ${'aB3/'.repeat(12)}`, 'aB3/'],
  ])('leaves out %s', (_name, text, secret) => {
    expect(failureLines(text).join('\n')).not.toContain(secret);
  });

  it('leaves out a key over more lines than there is room for', () => {
    const [begin, end] = ['BEGIN', 'END'].map((word) => `-----${word} OPENSSH PRIVATE KEY-----`);
    const text = [begin, ...Array.from({ length: 30 }, () => 'b3BlbnNzaC1r'), end].join('\n');
    expect(failureLines(text).join('\n')).not.toContain('b3BlbnNzaC1r');
  });
});
