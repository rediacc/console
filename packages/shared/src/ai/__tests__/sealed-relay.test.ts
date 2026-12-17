import { describe, expect, it } from 'vitest';
import { type DigestStep, keyedStepDigest } from '../../advisory/step-digest.js';
import { contractSlotReadable } from '../../advisory/step-display.js';
import { getCommand } from '../../cli-contract/index.js';
import {
  AI_ACCOUNT_FIELDS,
  AI_SEALED_ROUTES,
  AI_TASK_OPENING,
  aiSummaryOf,
  aiTaskChatBody,
  decodeAiSummary,
  decodeRelayResult,
  encodeAiSummary,
  encodeRelayedBody,
  encodeRelayResult,
  parseRelayedBody,
  type RelayClaims,
  RelayClaimsError,
  sameSummary,
  signRelayClaims,
  verifyRelayClaims,
} from '../sealed-relay.js';

const entryOf = (pathKey: string) => getCommand(pathKey);
/** The config step key the browser and the executor key a command digest under (AP17). */
const KEY = { key: new Uint8Array(32).fill(4), configId: 'cfg-relay', configKeyVersion: 1 };
/** The keyed digest of a step under {@link KEY}, its contract row's readable slots committed in plain. */
const stepDigest = (step: DigestStep) =>
  keyedStepDigest(step, KEY, contractSlotReadable(getCommand(step.pathKey)));
const BEARER = 'rdt_leg_bearer';
const NOW = 1_800_000_000_000;

function card(approver: boolean, picked: string) {
  return {
    toolCallId: 'call-1',
    questions: [
      {
        question: 'Proceed?',
        header: 'Step',
        options: [{ label: 'Yes', proceed: true }, { label: 'No' }],
        ...(approver ? { approver: true, stepDigest: 'a'.repeat(64) } : {}),
      },
    ],
    answers: [{ selected: [picked] }],
  };
}

describe('aiSummaryOf', () => {
  it('summarizes a chat turn by conversation, model choice and card answer', async () => {
    const body = {
      conversationId: 'conv-1',
      profile: 'work',
      model: 'gpt-x',
      messages: [{ role: 'user', content: 'secret words', questionAnswer: card(true, 'Yes') }],
    };
    const summary = await aiSummaryOf(AI_SEALED_ROUTES.chat, body, entryOf, KEY);
    expect(summary).toEqual({
      conversationId: 'conv-1',
      profile: 'work',
      model: 'gpt-x',
      answer: { toolCallId: 'call-1', approver: true, stepDigest: 'a'.repeat(64) },
    });
    // The conversation itself never reaches the summary.
    expect(JSON.stringify(summary)).not.toContain('secret words');
    const declined = await aiSummaryOf(
      AI_SEALED_ROUTES.chat,
      { ...body, messages: [{ role: 'user', content: 'x', questionAnswer: card(true, 'No') }] },
      entryOf,
      KEY
    );
    expect((declined.answer as { stepDigest: unknown }).stepDigest).toBeNull();
  });

  it('summarizes an approval by its command digest, preview and target, never its params', async () => {
    const body = {
      conversationId: 'conv-1',
      toolCallId: 'call-2',
      approvalToken: 'tok',
      decision: 'approve',
      command: { pathKey: 'repo delete', params: {}, positionals: { ref: 'mail' } },
      grand: true,
    };
    const summary = await aiSummaryOf(AI_SEALED_ROUTES.approval, body, entryOf, KEY);
    expect(summary).toMatchObject({
      conversationId: 'conv-1',
      toolCallId: 'call-2',
      decision: 'approve',
      grand: true,
      command: { pathKey: 'repo delete', preview: false, target: { ref: 'mail' } },
    });
    expect(JSON.stringify(summary)).not.toContain('tok');
    const swapped = await aiSummaryOf(
      AI_SEALED_ROUTES.approval,
      { ...body, command: { ...body.command, positionals: { ref: 'other' } } },
      entryOf,
      KEY
    );
    expect(sameSummary(summary, swapped)).toBe(false);
    // AP17: the digest is keyed, so a rotated content key summarizes differently and no key summarizes nothing.
    const otherKey = { ...KEY, key: new Uint8Array(32).fill(5), configKeyVersion: 2 };
    const rekeyed = await aiSummaryOf(AI_SEALED_ROUTES.approval, body, entryOf, otherKey);
    expect(sameSummary(summary, rekeyed)).toBe(false);
    await expect(aiSummaryOf(AI_SEALED_ROUTES.approval, body, entryOf)).rejects.toThrow(
      /names no config key/
    );
    await expect(aiSummaryOf(AI_SEALED_ROUTES.form, { commands: [] }, entryOf)).rejects.toThrow(
      /names no config key/
    );
  });

  it('carries only the known remember fields in clear, and no digest for an unknown command', async () => {
    const base = {
      conversationId: 'conv-1',
      toolCallId: 'call-2',
      decision: 'approve',
      grand: false,
      command: { pathKey: 'repo delete', params: {}, positionals: { ref: 'mail' } },
    };
    const kept = await aiSummaryOf(
      AI_SEALED_ROUTES.approval,
      { ...base, remember: { repos: ['mail'], note: 'browser-added text' } },
      entryOf,
      KEY
    );
    expect(kept.remember).toEqual({ repos: ['mail'] });
    expect(JSON.stringify(kept)).not.toContain('browser-added');
    expect(
      (
        await aiSummaryOf(
          AI_SEALED_ROUTES.approval,
          { ...base, remember: { repos: '*' } },
          entryOf,
          KEY
        )
      ).remember
    ).toEqual({ repos: '*' });
    const bad = await aiSummaryOf(
      AI_SEALED_ROUTES.approval,
      { ...base, remember: { x: 1 } },
      entryOf,
      KEY
    );
    expect(bad).not.toHaveProperty('remember');
  });

  it('forces preview false and an empty target for a pathKey the contract does not hold', async () => {
    const summary = await aiSummaryOf(
      AI_SEALED_ROUTES.approval,
      {
        conversationId: 'c',
        toolCallId: 't',
        decision: 'approve',
        grand: false,
        command: {
          pathKey: 'no such command',
          params: { dryRun: true },
          positionals: { ref: 'x' },
        },
      },
      entryOf,
      KEY
    );
    expect(summary.command).toMatchObject({
      pathKey: 'no such command',
      preview: false,
      target: {},
    });
  });

  it('summarizes a form submit by masked digests, never a secret or its digest', async () => {
    const SECRET = 'S3NTINEL';
    const typed = {
      pathKey: 'machine infra set',
      params: { 'cf-dns-token': SECRET, 'base-domain': 'example.com' },
      positionals: { machine: 'web1' },
    };
    const body = {
      conversationId: 'conv-1',
      toolCallId: 'call-1',
      formToken: 'tok',
      // The page sends the masked command; one that leaks the value into params changes nothing.
      commands: [
        typed,
        { pathKey: 'machine setup', params: {}, positionals: { name: 'web1' }, skipped: true },
      ],
      secrets: [{ command: 0, field: 'cf-dns-token', value: SECRET }],
      grand: [1, 7, 1],
    };
    const summary = await aiSummaryOf(AI_SEALED_ROUTES.form, body, entryOf, KEY);
    const clear = JSON.stringify(summary);
    expect(clear).not.toContain(SECRET);
    expect(clear).not.toContain(await stepDigest(typed));
    for (const salt of [SECRET, { value: SECRET }]) {
      const bytes = new TextEncoder().encode(JSON.stringify(salt));
      const hex = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) =>
        b.toString(16).padStart(2, '0')
      ).join('');
      expect(clear).not.toContain(hex);
    }
    const masked = { ...typed, params: { ...typed.params, 'cf-dns-token': '__redacted__' } };
    expect(summary).toEqual({
      conversationId: 'conv-1',
      toolCallId: 'call-1',
      cancelled: false,
      grand: [1],
      commands: [
        {
          pathKey: 'machine infra set',
          digest: await stepDigest(masked),
          preview: false,
          target: { machine: 'web1' },
          skipped: false,
        },
        {
          pathKey: 'machine setup',
          digest: await stepDigest({ pathKey: 'machine setup', positionals: { name: 'web1' } }),
          preview: false,
          target: { name: 'web1' },
          skipped: true,
        },
      ],
    });
    // The masked body summarizes the same, so the executor's recompute agrees with the page's.
    const recomputed = await aiSummaryOf(
      AI_SEALED_ROUTES.form,
      { ...body, commands: [masked, body.commands[1]], secrets: [] },
      entryOf,
      KEY
    );
    expect(sameSummary(summary, recomputed)).toBe(true);
    expect(AI_ACCOUNT_FIELDS[AI_SEALED_ROUTES.form]).toEqual(['stepUpMethod', 'grand']);
  });

  it('summarizes a mode change and leaves the per-profile routes empty', async () => {
    expect(
      await aiSummaryOf(AI_SEALED_ROUTES.mode, { conversationId: 'c', mode: 'auto' }, entryOf, KEY)
    ).toEqual({ conversationId: 'c', mode: 'auto' });
    expect(await aiSummaryOf(AI_SEALED_ROUTES.test, { profile: 'p' }, entryOf, KEY)).toEqual({});
  });

  it('compares in canonical form and round-trips through its header', () => {
    expect(sameSummary({ a: 1, b: { c: 2 } }, { b: { c: 2 }, a: 1 })).toBe(true);
    expect(sameSummary({ a: 1 }, { a: 2 })).toBe(false);
    const summary = { conversationId: 'c', mode: 'ask' };
    expect(decodeAiSummary(encodeAiSummary(summary))).toEqual(summary);
    expect(decodeAiSummary('garbage!')).toBeNull();
    expect(decodeAiSummary(undefined)).toBeNull();
  });
});

describe('relay claims', () => {
  it('refuses a token that decodes to JSON null as invalid claims, not a TypeError', async () => {
    const token = btoa('null').replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
    await expect(
      verifyRelayClaims(token, BEARER, {
        route: AI_SEALED_ROUTES.chat,
        userId: 'u1',
        orgId: 'o1',
        sessionId: 's1',
        now: NOW,
      })
    ).rejects.toMatchObject({ code: 'AI_RELAY_CLAIMS_INVALID' });
  });

  const claims = {
    route: AI_SEALED_ROUTES.chat,
    userId: 'u1',
    orgId: 'o1',
    sessionId: 's1',
    expiresAt: NOW + 60_000,
    summary: { conversationId: 'conv-1' },
    fields: { allowances: [], author: { userId: 'u1', name: 'Ada' } },
  };
  const expected = {
    route: AI_SEALED_ROUTES.chat,
    userId: 'u1',
    orgId: 'o1',
    sessionId: 's1',
    now: NOW,
  };

  it('verify under the leg bearer and hand back the fields', async () => {
    const token = await signRelayClaims(claims, BEARER);
    await expect(verifyRelayClaims(token, BEARER, expected)).resolves.toMatchObject({
      fields: claims.fields,
    });
  });

  it('refuse another bearer, route, principal, session or an expired token', async () => {
    const token = await signRelayClaims(claims, BEARER);
    const code = (p: Promise<unknown>) =>
      p.then(
        () => 'resolved',
        (e: unknown) => (e instanceof RelayClaimsError ? e.code : String(e))
      );
    expect(await code(verifyRelayClaims(token, 'rdt_member_own', expected))).toBe(
      'AI_RELAY_CLAIMS_INVALID'
    );
    for (const lie of [
      { route: AI_SEALED_ROUTES.tasks },
      { userId: 'u2' },
      { orgId: 'o2' },
      { sessionId: 's2' },
      { now: NOW + 61_000 },
    ]) {
      expect(await code(verifyRelayClaims(token, BEARER, { ...expected, ...lie }))).toBe(
        'AI_RELAY_CLAIMS_INVALID'
      );
    }
  });

  it('refuse claims whose fields were altered after signing', async () => {
    const token = await signRelayClaims(claims, BEARER);
    const decoded = JSON.parse(Buffer.from(token, 'base64url').toString()) as {
      claims: RelayClaims;
      mac: string;
    };
    decoded.claims.fields = { allowances: [{ id: 'forged' }] };
    const forged = Buffer.from(JSON.stringify(decoded)).toString('base64url');
    await expect(verifyRelayClaims(forged, BEARER, expected)).rejects.toMatchObject({
      code: 'AI_RELAY_CLAIMS_INVALID',
    });
    await expect(verifyRelayClaims('not-a-token', BEARER, expected)).rejects.toMatchObject({
      code: 'AI_RELAY_CLAIMS_INVALID',
    });
  });
});

describe('relayed body and relay result', () => {
  it('carry the frame with its claims, and refuse anything else', () => {
    const frame = { v: 1, s: 's1', n: 1, iv: 'aXY=', ct: 'Y3Q=' };
    expect(parseRelayedBody(encodeRelayedBody(frame, 'tok'))).toEqual({ frame, claims: 'tok' });
    expect(() => parseRelayedBody('{"frame":1}')).toThrow(RelayClaimsError);
    expect(() => parseRelayedBody('nope')).toThrow(RelayClaimsError);
  });

  it('round-trip a result object and read a malformed one as empty', () => {
    expect(decodeRelayResult(encodeRelayResult({ allowance: { id: 'a' } }))).toEqual({
      allowance: { id: 'a' },
    });
    expect(decodeRelayResult('###')).toEqual({});
    expect(decodeRelayResult(null)).toEqual({});
  });
});

describe('aiTaskChatBody', () => {
  it('opens with the fixed line and carries the page context as one JSON line', async () => {
    const body = aiTaskChatBody({
      conversationId: 'conv-1',
      context: { kind: 'machine', ref: { machine: 'm1' }, page: 'machine' },
      facts: { failed: 1 },
    });
    const [opening, data] = body.messages[0].content.split('\n');
    expect(opening).toBe(AI_TASK_OPENING);
    expect(JSON.parse(data ?? '')).toEqual({
      context: { kind: 'machine', ref: { machine: 'm1' }, page: 'machine' },
      facts: { failed: 1 },
    });
    expect(await aiSummaryOf(AI_SEALED_ROUTES.tasks, body, entryOf, KEY)).toEqual({
      conversationId: 'conv-1',
    });
  });
});
