/** The install of an app from a form: what the person answers reaches the install as typed, and a secret never through the command. */
import type { AiApprovalCommand } from '@rediacc/shared/cli-contract/wire';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { formBlueprints } from '../../ai/form-blueprints.js';
import { AiFormLedger } from '../../ai/form-ledger.js';
import { commandToRun, installRefusal, secretAnswers } from '../form-install.js';
import type { SessionPrincipal } from '../sessions.js';

const TYPED = 'winter-Morning-7!';
const ASKS = [
  { id: 'site_title', label: 'What is the title of the site?' },
  { id: 'smtp', label: 'What is the password of the mail account?', secret: true as const },
  { id: 'admin', label: 'What is the first password?', secret: true as const },
];
const { asksOf } = formBlueprints;
beforeEach(() => {
  formBlueprints.asksOf = (app) => ({ wordpress: ASKS, 'uptime-kuma': [] })[app];
});
afterEach(() => {
  formBlueprints.asksOf = asksOf;
});

const asked = { commands: [{ pathKey: 'blueprint install', values: { app: 'wordpress' } }] };
const install = (params: Record<string, string>, app = 'wordpress'): AiApprovalCommand => ({
  ...{ pathKey: 'blueprint install', positionals: { app } },
  params: { machine: 'm1', repo: 'blog', ...params },
});
const none = new Map<string, string>();

describe('a submitted install', () => {
  it('stands with the app it was asked for, and with no other', () => {
    expect(installRefusal(asked, install({}), none)).toBeUndefined();
    expect(installRefusal(asked, install({}, 'uptime-kuma'), none)).toContain('cannot be changed');
    expect(installRefusal(asked, { ...install({}), positionals: {} }, none)).toBeDefined();
  });

  it.each([
    ['too short', 'abc'],
    ['two lines', `${TYPED}\nB=2`],
    ['a control character', `${TYPED}\u0000`],
  ])('is refused for a secret that is %s, without repeating it', (_, value) => {
    const why = installRefusal(asked, install({}), new Map([['secret-smtp', value]]));
    expect(why).toContain('password of the mail account');
    expect(why).not.toContain(value);
  });

  it('leaves every other command alone', () => {
    const other: AiApprovalCommand = {
      ...{ pathKey: 'machine add', positionals: { name: 'web1' } },
      params: { 'answer-x': '1' },
    };
    expect(installRefusal(asked, other, none)).toBeUndefined();
    expect(commandToRun(other)).toBe(other);
    expect(secretAnswers('machine add', new Map([['secret-smtp', TYPED]]))).toBeUndefined();
  });
});

describe('the command that runs', () => {
  it('carries each answer byte for byte, and no trace of a secret field', () => {
    const odd = 'Blog "$1" #b = \'x\' ${HOME}';
    const run = commandToRun(install({ 'answer-site_title': odd, 'secret-smtp': '***' }));
    expect(run.params).toEqual({ machine: 'm1', repo: 'blog', answer: [`site_title=${odd}`] });
    expect(JSON.stringify(run)).not.toMatch(/secret|smtp/);
    expect(run.positionals).toEqual({ app: 'wordpress' });
  });

  it('has no answer option where nothing was asked', () => {
    expect(commandToRun(install({})).params).toEqual({ machine: 'm1', repo: 'blog' });
  });

  it('gets the secrets by the id of their question', () => {
    const values = new Map([
      ['secret-smtp', TYPED],
      ['secret-admin', 'another-one-9'],
    ]);
    expect(secretAnswers('blueprint install', values)).toEqual({
      ...{ smtp: TYPED, admin: 'another-one-9' },
    });
    expect(secretAnswers('blueprint install', none)).toBeUndefined();
  });
});

describe('the handle of a secret', () => {
  const principal = { orgId: 'o', userId: 'u', teamId: null } as unknown as SessionPrincipal;
  const place = (field: string, app = 'wordpress') => ({
    ...{ principal, conversationId: 'c', toolCallId: 't', command: 0, field },
    argv: commandToRun(install({ 'answer-site_title': 'Blog' }, app)),
  });

  it('opens neither another question nor the same question of another app, and once only', () => {
    const forms = new AiFormLedger();
    const handle = () => forms.putSecret(place('secret-smtp'), TYPED);
    expect(forms.takeSecret(handle(), place('secret-admin')).ok).toBe(false);
    expect(forms.takeSecret(handle(), place('secret-smtp', 'uptime-kuma')).ok).toBe(false);
    const good = handle();
    expect(forms.takeSecret(good, place('secret-smtp'))).toMatchObject({ ok: true, value: TYPED });
    expect(forms.takeSecret(good, place('secret-smtp')).ok).toBe(false);
  });
});
