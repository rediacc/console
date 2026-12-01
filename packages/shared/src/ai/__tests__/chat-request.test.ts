/**
 * The one run shape of a console AI chat request (review ad0844b4.1): the account route's strict
 * copy and the executor's lax copy are both built from the same field sets, take the same bodies,
 * and differ only in what they do with a field neither names.
 */

import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  AI_CHAT_REPLY_ERROR_FIELDS,
  AI_CHAT_RUN_FIELDS,
  AiChatReplyErrorSchema,
  AiChatRunSchema,
} from '../chat-request.js';
import { AI_RUN_SUMMARY_MAX } from '../seal.js';

/** The executor's copy (`rdc serve` ai-request-schemas.ts): the same fields, unknown ones dropped. */
const laxRun = z.object(AI_CHAT_RUN_FIELDS);
const laxError = z.object(AI_CHAT_REPLY_ERROR_FIELDS);
const byName = (a: string, b: string) => a.localeCompare(b);

const run = {
  toolCallId: 'c1',
  tool: 'machine_list',
  commandLine: 'rdc machine list',
  ok: true,
  warnings: false,
  rows: 16,
  summary: 'NAME  STATUS\nhostinger  up',
};

describe('the chat run shape', () => {
  it('the strict route copy names exactly the shared fields', () => {
    expect(Object.keys(AiChatRunSchema.shape).sort(byName)).toEqual(
      Object.keys(AI_CHAT_RUN_FIELDS).sort(byName)
    );
    expect(Object.keys(AiChatReplyErrorSchema.shape).sort(byName)).toEqual(
      Object.keys(AI_CHAT_REPLY_ERROR_FIELDS).sort(byName)
    );
  });

  it('both copies take a full run with its summary, and a reply error', () => {
    expect(AiChatRunSchema.parse(run)).toEqual(run);
    expect(laxRun.parse(run)).toEqual(run);
    const error = { code: 'TIMEOUT', message: 'the run timed out' };
    expect(AiChatReplyErrorSchema.parse(error)).toEqual(error);
    expect(laxError.parse(error)).toEqual(error);
  });

  it('the route refuses a field neither names, which the executor drops', () => {
    const extra = { ...run, output: 'raw rows' };
    expect(AiChatRunSchema.safeParse(extra).success).toBe(false);
    expect(laxRun.parse(extra)).toEqual(run);
  });

  it('both copies hold the summary to the sealed bound', () => {
    const at = { ...run, summary: 'x'.repeat(AI_RUN_SUMMARY_MAX) };
    const past = { ...run, summary: 'x'.repeat(AI_RUN_SUMMARY_MAX + 1) };
    expect(AiChatRunSchema.safeParse(at).success).toBe(true);
    expect(AiChatRunSchema.safeParse(past).success).toBe(false);
    expect(laxRun.safeParse(past).success).toBe(false);
  });
});
