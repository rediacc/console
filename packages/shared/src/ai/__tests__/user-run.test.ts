/**
 * The user-run shape (agent/plans/PLAN-console-dock-prompt.md Design 5, box DP5): trimming, the
 * request schema, and the sealed body that keeps the reference without output.
 */
import { describe, expect, it } from 'vitest';
import { AiMessageBodySchema } from '../seal.js';
import {
  AI_USER_RUN_OUTPUT_MAX,
  AI_USER_RUNS_MAX,
  AiUserRunRefSchema,
  AiUserRunSchema,
  trimUserRunOutput,
  userRunRefOf,
} from '../user-run.js';

const run = { commandLine: 'rdc machine list', ok: true, exitCode: 0, output: 'NAME\nhostinger' };

describe('trimUserRunOutput', () => {
  it('keeps a short output as it is, without escape sequences', () => {
    const esc = String.fromCharCode(27);
    expect(trimUserRunOutput(`${esc}[32mok${esc}[0m done`)).toBe('ok done');
  });

  it('removes OSC sequences ended by BEL or ST, an OSC 8 link included, and keeps stray ones', () => {
    const esc = String.fromCharCode(27);
    const bel = String.fromCharCode(7);
    expect(trimUserRunOutput(`${esc}]0;title${bel}shown`)).toBe('shown');
    expect(
      trimUserRunOutput(`${esc}]8;;https://example.test${esc}\\link${esc}]8;;${esc}\\ ok`)
    ).toBe('link ok');
    // A stray ESC ] with no terminator on its line keeps the text up to a later BEL.
    expect(trimUserRunOutput(`a${esc}]b\nc${bel}d`)).toBe(`a${esc}]b\nc${bel}d`);
  });

  it('keeps head and tail of a long output under the bound', () => {
    const long = `HEAD${'x'.repeat(20_000)}TAIL`;
    const trimmed = trimUserRunOutput(long);
    expect(trimmed.startsWith('HEAD')).toBe(true);
    expect(trimmed.endsWith('TAIL')).toBe(true);
    expect(trimmed).toContain('characters left out');
    expect(AiUserRunSchema.safeParse({ ...run, output: trimmed }).success).toBe(true);
    expect(trimmed.length).toBeLessThan(AI_USER_RUN_OUTPUT_MAX + 80);
  });
});

describe('AiUserRunSchema', () => {
  it('admits a run with or without output', () => {
    expect(AiUserRunSchema.safeParse(run).success).toBe(true);
    expect(AiUserRunSchema.safeParse(userRunRefOf(run)).success).toBe(true);
  });

  it('refuses an untrimmed output and an unknown field', () => {
    expect(AiUserRunSchema.safeParse({ ...run, output: 'x'.repeat(10_000) }).success).toBe(false);
    expect(AiUserRunSchema.safeParse({ ...run, stdout: 'x' }).success).toBe(false);
  });

  it('a reference never carries output', () => {
    expect(userRunRefOf(run)).toEqual({ commandLine: 'rdc machine list', ok: true, exitCode: 0 });
    expect(AiUserRunRefSchema.safeParse(run).success).toBe(false);
  });
});

describe('the sealed body', () => {
  const ref = userRunRefOf(run);

  it('keeps the references on a user message', () => {
    const body = { role: 'user', text: 'what did that show?', userRuns: [ref] };
    expect(AiMessageBodySchema.parse(body)).toEqual(body);
  });

  it('refuses output in a stored reference', () => {
    const body = { role: 'user', text: 'x', userRuns: [run] };
    expect(AiMessageBodySchema.safeParse(body).success).toBe(false);
  });

  it('refuses user runs on an assistant message and more than the maximum', () => {
    expect(
      AiMessageBodySchema.safeParse({ role: 'assistant', text: 'x', userRuns: [ref] }).success
    ).toBe(false);
    const many = Array.from({ length: AI_USER_RUNS_MAX + 1 }, () => ref);
    expect(AiMessageBodySchema.safeParse({ role: 'user', text: 'x', userRuns: many }).success).toBe(
      false
    );
  });
});
