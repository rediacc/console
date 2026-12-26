import { describe, expect, it } from 'vitest';
import {
  AI_CONTEXT_LIMITS,
  AI_CONTEXT_NO_CONFIG,
  aiContextDeclineRequestSchema,
  aiContextDraftRequestSchema,
  aiContextDraftResponseSchema,
  aiContextNoteSchema,
  aiContextOfferRequestSchema,
  aiContextOfferResponseSchema,
  aiContextReportOf,
  aiContextSendRequestSchema,
  isCommandPathCite,
} from '../ai-context.js';
import { feedbackFingerprint } from '../fingerprint.js';
import { FEEDBACK_LIMITS, feedbackReportSchema, feedbackSettingsSchema } from '../schema.js';

const ENV = { cliVersion: '1.2.3', os: 'linux', arch: 'x64' };
const NOTE = {
  category: 'commands',
  suggestion: 'The repo up description does not say a repo must exist before it starts.',
  cites: ['repo up', 'guides/getting-started'],
} as const;

describe('aiContextNoteSchema', () => {
  it('accepts a note with a command path and a docs slug', () => {
    expect(aiContextNoteSchema.parse(NOTE)).toEqual(NOTE);
  });

  it('refuses an unknown field, an unknown category and a second paragraph', () => {
    expect(aiContextNoteSchema.safeParse({ ...NOTE, machine: 'web' }).success).toBe(false);
    expect(aiContextNoteSchema.safeParse({ ...NOTE, category: 'machines' }).success).toBe(false);
    expect(aiContextNoteSchema.safeParse({ ...NOTE, suggestion: 'one.\n\ntwo.' }).success).toBe(
      false
    );
    expect(aiContextNoteSchema.safeParse({ ...NOTE, suggestion: '   ' }).success).toBe(false);
  });

  it('caps the suggestion and the citations', () => {
    const atCap = 'a'.repeat(AI_CONTEXT_LIMITS.suggestion);
    expect(aiContextNoteSchema.safeParse({ ...NOTE, suggestion: atCap }).success).toBe(true);
    expect(aiContextNoteSchema.safeParse({ ...NOTE, suggestion: `${atCap}a` }).success).toBe(false);
    const cites = Array.from({ length: AI_CONTEXT_LIMITS.cites + 1 }, (_, i) => `doc-${i}`);
    expect(aiContextNoteSchema.safeParse({ ...NOTE, cites }).success).toBe(false);
  });

  it('keeps the joined citations inside the report error message, so a valid note is storable', () => {
    const cite = (i: number) => `${String(i)}${'a'.repeat(AI_CONTEXT_LIMITS.cite - 1)}`;
    const many = (count: number) => Array.from({ length: count }, (_, i) => cite(i));
    // Eight full-length citations join to 1038 characters, past the 1024 of errorMessage.
    expect(many(8).join(', ').length).toBeGreaterThan(FEEDBACK_LIMITS.errorMessage);
    expect(aiContextNoteSchema.safeParse({ ...NOTE, cites: many(8) }).success).toBe(false);
    const seven = aiContextNoteSchema.safeParse({ ...NOTE, cites: many(7) });
    expect(seven.success).toBe(true);
    if (seven.success) {
      expect(feedbackReportSchema.safeParse(aiContextReportOf(seven.data, ENV)).success).toBe(true);
    }
  });

  it('refuses a citation shaped like neither a command path nor a slug', () => {
    for (const cite of ['/etc/passwd', 'Repo Up', 'repo  up', 'docs/../x', 'https://x.io', '']) {
      expect(aiContextNoteSchema.safeParse({ ...NOTE, cites: [cite] }).success, cite).toBe(false);
    }
  });

  it('tells a command-path citation from a slug', () => {
    expect(isCommandPathCite('repo up')).toBe(true);
    expect(isCommandPathCite('guides/backup')).toBe(false);
  });
});

describe('aiContextReportOf', () => {
  it('maps a note onto an ordinary ai-context report body', () => {
    const body = aiContextReportOf(aiContextNoteSchema.parse(NOTE), ENV);
    expect(body).toEqual({
      kind: 'feedback',
      commandPath: 'ai-context/commands',
      argv: '',
      exitCode: 0,
      errorCode: 'commands',
      errorMessage: 'guides/getting-started, repo up',
      message: NOTE.suggestion,
      cliVersion: '1.2.3',
      os: 'linux',
      arch: 'x64',
      configFingerprint: AI_CONTEXT_NO_CONFIG,
      agent: true,
      ci: false,
      source: 'ai-context',
    });
    expect(feedbackReportSchema.parse(body)).toEqual(body);
  });

  it('folds two notes with the same category and citations into one fingerprint', async () => {
    const a = aiContextReportOf(aiContextNoteSchema.parse(NOTE), ENV);
    const b = aiContextReportOf(
      aiContextNoteSchema.parse({
        ...NOTE,
        suggestion: 'Different words.',
        cites: [...NOTE.cites].reverse(),
      }),
      ENV
    );
    const fp = (r: typeof a) =>
      feedbackFingerprint({
        commandPath: r.commandPath,
        exitCode: r.exitCode,
        error: r.errorMessage ?? '',
      });
    expect(await fp(a)).toBe(await fp(b));
  });

  it('omits errorMessage for a note without citations', () => {
    const body = aiContextReportOf(aiContextNoteSchema.parse({ ...NOTE, cites: [] }), ENV);
    expect(body.errorMessage).toBeUndefined();
  });
});

describe('the feedback store stays one store', () => {
  it('still parses an old CLI body without a source as cli', () => {
    const old = {
      kind: 'bug',
      commandPath: 'repo up',
      argv: 'repo up <machine>',
      exitCode: 1,
      cliVersion: '1.0.0',
      os: 'linux',
      arch: 'x64',
      configFingerprint: 'abcdef012345',
      agent: false,
      ci: false,
    };
    expect(feedbackReportSchema.parse(old).source).toBe('cli');
  });

  it('carries offerContextNotes on the settings schema', () => {
    expect(
      feedbackSettingsSchema.parse({ shareWithOrgAdmins: false, offerContextNotes: false })
    ).toEqual({ shareWithOrgAdmins: false, offerContextNotes: false });
    expect(feedbackSettingsSchema.parse({ shareWithOrgAdmins: true })).toEqual({
      shareWithOrgAdmins: true,
    });
  });
});

describe('offer, draft, send and decline schemas', () => {
  const digest = 'a'.repeat(64);

  it('takes run ids and typed refusals from the page, never content', () => {
    const offer = {
      conversationId: 'conv-1',
      runIds: ['conv-1:call-1'],
      refusals: [{ code: 'COMMAND_REJECTED', pathKey: 'repo start' }],
    };
    expect(aiContextOfferRequestSchema.parse(offer)).toEqual(offer);
    expect(aiContextOfferRequestSchema.safeParse({ ...offer, messages: [] }).success).toBe(false);
    expect(
      aiContextOfferRequestSchema.safeParse({ ...offer, refusals: [{ code: 'lower case' }] })
        .success
    ).toBe(false);
  });

  it('forwards run rows without params or output to the executor', () => {
    const run = { runId: 'conv-1:call-1', pathKey: 'repo up', state: 'failed', exitCode: 1 };
    expect(
      aiContextDraftRequestSchema.safeParse({ conversationId: 'conv-1', runs: [run], refusals: [] })
        .success
    ).toBe(true);
    expect(
      aiContextDraftRequestSchema.safeParse({
        conversationId: 'conv-1',
        runs: [{ ...run, params: { ref: 'x' } }],
        refusals: [],
      }).success
    ).toBe(false);
  });

  it('answers a note, nothing or a refusal from the executor', () => {
    expect(aiContextDraftResponseSchema.parse({ outcome: 'note', note: NOTE }).outcome).toBe(
      'note'
    );
    expect(aiContextDraftResponseSchema.parse({ outcome: 'refused', reason: 'r' }).outcome).toBe(
      'refused'
    );
    expect(aiContextDraftResponseSchema.safeParse({ outcome: 'maybe' }).success).toBe(false);
  });

  it('answers the page with the exact staged body and its digest, or no offer', () => {
    const body = aiContextReportOf(aiContextNoteSchema.parse(NOTE), ENV);
    expect(aiContextOfferResponseSchema.parse({ offered: true, body, digest }).offered).toBe(true);
    expect(aiContextOfferResponseSchema.parse({ offered: false, reason: 'none' }).offered).toBe(
      false
    );
  });

  it('sends anonymously or named with the digest, and declines with the box', () => {
    const send = { conversationId: 'conv-1', digest, mode: 'anonymous', dontAskAgain: true };
    expect(aiContextSendRequestSchema.parse(send)).toEqual(send);
    expect(aiContextSendRequestSchema.safeParse({ ...send, mode: 'public' }).success).toBe(false);
    expect(aiContextSendRequestSchema.safeParse({ ...send, digest: 'x' }).success).toBe(false);
    expect(aiContextDeclineRequestSchema.parse({ conversationId: 'conv-1' })).toEqual({
      conversationId: 'conv-1',
    });
  });
});
