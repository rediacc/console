import { describe, expect, it } from 'vitest';
import { failureText, trimFailureOutput } from '../chunkCliHarness';

describe('trimFailureOutput', () => {
  it('keeps a short output whole', () => {
    expect(trimFailureOutput('a\nb\nlicense refused')).toBe('a\nb\nlicense refused');
  });

  it('keeps a licence line from the middle of a long output', () => {
    const filler = (tag: string): string => `${tag} progress line\n`.repeat(2000);
    const out = `${filler('head')}renet: license required (exit 10)\n${filler('tail')}`;
    const trimmed = trimFailureOutput(out, 2000);
    expect(trimmed).toContain('renet: license required (exit 10)');
    expect(trimmed).toContain('chars elided');
    expect(trimmed.length).toBeLessThan(out.length / 10);
  });

  it('marks the cut when the diagnostic lines exceed maxChars', () => {
    const errors = Array.from({ length: 200 }, (_, i) => `error number ${i}`).join('\n');
    const out = `${'x'.repeat(500)}\n${errors}\n${'y'.repeat(500)}`;
    const trimmed = trimFailureOutput(out, 400);
    expect(trimmed).toMatch(/\[\.\.\. \d+ more chars of diagnostic lines cut \.\.\.\]/);
    expect(trimmed).toContain('error number 0');
    expect(trimmed).not.toContain('error number 199');
  });

  it('adds no cut marker when every diagnostic line fits', () => {
    const out = `${'x'.repeat(3000)}\nerror: one\n${'y'.repeat(3000)}`;
    const trimmed = trimFailureOutput(out, 2000);
    expect(trimmed).toContain('error: one');
    expect(trimmed).not.toContain('more chars of diagnostic lines cut');
  });

  it('caps one diagnostic line at 600 chars', () => {
    const out = `${'x'.repeat(3000)}\nerror ${'z'.repeat(2000)}\n${'y'.repeat(3000)}`;
    const trimmed = trimFailureOutput(out, 2000);
    expect(trimmed).toContain(`error ${'z'.repeat(594)}...`);
    expect(trimmed).not.toContain('z'.repeat(601));
  });

  it.each([0, 1, 3])('does not repeat the output when maxChars is %i', (maxChars) => {
    const out = 'line one\nline two error\nline three';
    const trimmed = trimFailureOutput(out, maxChars);
    expect(trimmed).toContain('chars elided');
    expect(trimmed).not.toContain(out);
  });

  it.each([
    ['ab', 0],
    ['ab', 1],
  ])('clamps the short output %j to maxChars %i', (out, maxChars) => {
    const trimmed = trimFailureOutput(out, maxChars);
    expect(trimmed).toBe(
      `${out.slice(0, maxChars)}\n[... ${out.length - maxChars} chars elided ...]`
    );
  });
});

describe('failureText', () => {
  const steps = (n: number): string =>
    Array.from({ length: n }, (_, i) => `Step ${i} done (${i}ms)\n`).join('');
  const refused = (over: { errors: unknown }): { stdout: string; stderr: string } => ({
    stdout: JSON.stringify(
      { success: false, command: 'repo delete', data: null, ...over, metrics: { duration_ms: 1 } },
      null,
      2
    ),
    stderr: steps(60),
  });

  it('says every code and message of the answer first, and then how the call ended', () => {
    const out = refused({
      errors: [
        { code: 'STATE_MISMATCH', message: 'the machine is older', next: { summary: 's' } },
        { code: 'SECOND', message: 'and one more' },
      ],
    });
    const text = failureText(out, 100);
    expect(text.split('\n').slice(0, 2)).toEqual([
      'STATE_MISMATCH: the machine is older',
      'SECOND: and one more',
    ]);
    expect(text).toContain('Step 59 done (59ms)');
    expect(text).not.toContain('Step 1 done');
  });

  it('keeps an output whole that is short enough', () => {
    const out = refused({ errors: [{ code: 'A', message: 'b' }] });
    expect(failureText(out, 100_000)).toBe(out.stdout + out.stderr);
  });

  it.each([
    ['an answer without an error', refused({ errors: null })],
    ['no JSON at all', { stdout: `Error: no such disk\n${steps(60)}`, stderr: steps(60) }],
  ])('trims as any other output, the beginning included: %s', (_what, out) => {
    expect(failureText(out, 400)).toBe(trimFailureOutput(out.stdout + out.stderr, 400));
  });
});
