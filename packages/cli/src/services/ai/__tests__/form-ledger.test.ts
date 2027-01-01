/**
 * The form ledger (AF2 of agent/plans/PLAN-ai-ask-form.md, D2 and D5): form tokens are single use and
 * bound to the principal, the conversation and the tool call; a secret handle is taken once, under
 * the masked argv it was minted for, by the principal, conversation, tool call, command and field it
 * was minted for, before its TTL runs out. Anything else answers `AI_FORM_HANDLE_SPENT`.
 */

import { AI_FORM_ANSWERED, AI_FORM_HANDLE_SPENT, type AskFormInput } from '@rediacc/shared/ai/form';
import { MASKED } from '@rediacc/shared/cli-contract/mask';
import { describe, expect, it } from 'vitest';
import type { SessionPrincipal } from '../../serve/sessions.js';
import { APPROVAL_TTL_MS } from '../approval-time.js';
import { AI_FORM_UNKNOWN, AiFormLedger, type FormHandleBinding } from '../form-ledger.js';

const ALICE: SessionPrincipal = {
  orgId: 'org-1',
  teamId: null,
  userId: 'alice',
  userEmail: 'alice@example.com',
  orgRole: 'owner',
};
const BOB: SessionPrincipal = { ...ALICE, userId: 'bob', userEmail: 'bob@example.com' };

const FORM: AskFormInput = {
  title: 'Set the DNS token',
  commands: [{ pathKey: 'machine infra set', values: { machine: 'm1' } }],
};

const ARGV = {
  pathKey: 'machine infra set',
  params: { 'cf-dns-token': MASKED },
  positionals: { machine: 'm1' },
};

const BINDING: FormHandleBinding = {
  principal: ALICE,
  conversationId: 'c1',
  toolCallId: 'f1',
  command: 0,
  field: 'cf-dns-token',
  argv: ARGV,
};

function clock() {
  let now = 1_000_000;
  return { now: () => now, advance: (ms: number) => (now += ms) };
}

describe('form tokens', () => {
  const answer = (ledger: AiFormLedger, formToken: string, over: Record<string, unknown> = {}) =>
    ledger.redeemForm({
      principal: ALICE,
      conversationId: 'c1',
      toolCallId: 'f1',
      formToken,
      ...over,
    });

  it('redeem once to the form they were issued for', () => {
    const ledger = new AiFormLedger();
    const token = ledger.issueForm(ALICE, 'c1', 'f1', FORM);
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(answer(ledger, token)).toEqual({ ok: true, form: FORM });
    expect(answer(ledger, token)).toMatchObject({ ok: false, status: 409, code: AI_FORM_ANSWERED });
  });

  it('answer the same unknown for another principal, conversation or tool call, and stay pending', () => {
    const ledger = new AiFormLedger();
    const token = ledger.issueForm(ALICE, 'c1', 'f1', FORM);
    for (const over of [{ principal: BOB }, { conversationId: 'c2' }, { toolCallId: 'f2' }]) {
      expect(answer(ledger, token, over)).toMatchObject({
        ok: false,
        status: 404,
        code: AI_FORM_UNKNOWN,
      });
    }
    expect(answer(ledger, 'forged')).toMatchObject({ ok: false, code: AI_FORM_UNKNOWN });
    expect(answer(ledger, token)).toMatchObject({ ok: true });
  });

  it('get their whole time again when the page asks for them, and only by their own bindings', () => {
    const time = clock();
    const ledger = new AiFormLedger(time.now);
    const token = ledger.issueForm(ALICE, 'c1', 'f1', FORM);
    const ask = (over: Record<string, unknown> = {}) =>
      ledger.renewForm({
        principal: ALICE,
        conversationId: 'c1',
        toolCallId: 'f1',
        formToken: token,
        ...over,
      });
    time.advance(APPROVAL_TTL_MS - 1);
    expect(ask({ principal: BOB })).toBe('unknown');
    expect(ask()).toBe('held');
    time.advance(APPROVAL_TTL_MS - 1);
    expect(ledger.pendingCount()).toBe(1);
    expect(answer(ledger, token)).toMatchObject({ ok: true });
    expect(ask()).toBe('answered');
    time.advance(APPROVAL_TTL_MS + 1);
    expect(ask()).toBe('unknown');
  });

  it('expire after the approval TTL', () => {
    const time = clock();
    const ledger = new AiFormLedger(time.now);
    const token = ledger.issueForm(ALICE, 'c1', 'f1', FORM);
    time.advance(APPROVAL_TTL_MS);
    expect(answer(ledger, token)).toMatchObject({ ok: false, code: AI_FORM_UNKNOWN });
  });
});

describe('secret handles (D5)', () => {
  it('give the secret once, to the argv it was minted for', () => {
    const ledger = new AiFormLedger();
    const handle = ledger.putSecret(BINDING, 'S3NTINEL');
    expect(handle).not.toContain('S3NTINEL');
    expect(ledger.takeSecret(handle, BINDING)).toEqual({ ok: true, value: 'S3NTINEL' });
    expect(ledger.takeSecret(handle, BINDING)).toMatchObject({
      ok: false,
      code: AI_FORM_HANDLE_SPENT,
    });
  });

  it('bind the masked argv: the filled command and the masked one take the same handle', () => {
    const ledger = new AiFormLedger();
    const handle = ledger.putSecret(BINDING, 'S3NTINEL');
    const filled = { ...ARGV, params: { 'cf-dns-token': 'S3NTINEL' } };
    expect(ledger.takeSecret(handle, { ...BINDING, argv: filled })).toEqual({
      ok: true,
      value: 'S3NTINEL',
    });
  });

  it.each([
    ['another argv hash', { argv: { ...ARGV, positionals: { machine: 'm2' } } }],
    ['another principal', { principal: BOB }],
    ['another conversation', { conversationId: 'c2' }],
    ['another tool call', { toolCallId: 'f2' }],
    ['another command of the form', { command: 1 }],
    ['another field', { field: 'public-ipv4' }],
  ])('refuse a take under %s, and keep the handle for its own', (_label, over) => {
    const ledger = new AiFormLedger();
    const handle = ledger.putSecret(BINDING, 'S3NTINEL');
    expect(ledger.takeSecret(handle, { ...BINDING, ...over })).toMatchObject({
      ok: false,
      code: AI_FORM_HANDLE_SPENT,
    });
    expect(ledger.takeSecret(handle, BINDING)).toEqual({ ok: true, value: 'S3NTINEL' });
  });

  it('refuse an expired or forged handle', () => {
    const time = clock();
    const ledger = new AiFormLedger(time.now);
    const handle = ledger.putSecret(BINDING, 'S3NTINEL');
    time.advance(APPROVAL_TTL_MS);
    expect(ledger.takeSecret(handle, BINDING)).toMatchObject({ code: AI_FORM_HANDLE_SPENT });
    expect(ledger.takeSecret('forged', BINDING)).toMatchObject({ code: AI_FORM_HANDLE_SPENT });
  });

  it('never name the secret in a refusal', () => {
    const ledger = new AiFormLedger();
    const handle = ledger.putSecret(BINDING, 'S3NTINEL');
    const refused = ledger.takeSecret(handle, { ...BINDING, field: 'x' });
    expect(JSON.stringify(refused)).not.toContain('S3NTINEL');
  });
});
