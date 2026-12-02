import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { alertClass, CONFIG } from '../config';
import type { Env } from '../env';
import { dailyDigestSubject, emergencyFrom, emergencySubject, mailerState, sendSes } from '../mail';
import type { DueItem } from '../state';
import { SES_ENV } from './helpers';

describe('ops-health sender', () => {
  it('sends from OPS_MAIL_FROM', async () => {
    let from = '';
    const fetchFn = ((_url: RequestInfo | URL, init?: RequestInit) => {
      from = JSON.parse(String(init?.body)).FromEmailAddress;
      return Promise.resolve(Response.json({ MessageId: 'msg-1' }));
    }) as typeof fetch;
    const result = await sendSes(SES_ENV as unknown as Env, fetchFn, { subject: 's', text: 't' });
    expect(result.ok).toBe(true);
    expect(from).toBe('alerts@example.test');
  });

  it('names OPS_MAIL_FROM when it is missing', () => {
    const rest: Record<string, unknown> = { ...SES_ENV };
    delete rest.OPS_MAIL_FROM;
    expect(mailerState(rest as unknown as Env)).toEqual({
      state: 'unknown',
      detail: 'missing OPS_MAIL_FROM',
    });
  });

  it('deploys ai@notify.rediacc.cloud, apart from the product noreply@ sender', () => {
    const toml = readFileSync(join(__dirname, '..', '..', 'wrangler.toml'), 'utf8');
    expect(toml).toMatch(/^OPS_MAIL_FROM = "ai@notify\.rediacc\.cloud"$/m);
  });

  it('sends from an explicit `from` over OPS_MAIL_FROM', async () => {
    let from = '';
    const fetchFn = ((_url: RequestInfo | URL, init?: RequestInit) => {
      from = JSON.parse(String(init?.body)).FromEmailAddress;
      return Promise.resolve(Response.json({ MessageId: 'msg-2' }));
    }) as typeof fetch;
    const mail = { subject: 's', text: 't', from: 'emergency@example.test' };
    await sendSes(SES_ENV as unknown as Env, fetchFn, mail);
    expect(from).toBe('emergency@example.test');
  });

  it('picks OPS_MAIL_FROM_EMERGENCY, and the routine sender while it is unset or blank', () => {
    const env = SES_ENV as unknown as Env;
    expect(emergencyFrom({ ...env, OPS_MAIL_FROM_EMERGENCY: 'e@example.test' })).toBe(
      'e@example.test'
    );
    expect(emergencyFrom({ ...env, OPS_MAIL_FROM_EMERGENCY: ' ' })).toBe('alerts@example.test');
    expect(emergencyFrom(env)).toBe('alerts@example.test');
  });
});

const item = (reason: DueItem['reason']): DueItem => ({
  origin: 'probe',
  id: 'x',
  class: 'routine',
  state: reason === 'recovered' ? 'green' : 'red',
  reason,
  detail: '',
});

describe('ops-health alert classes', () => {
  it('prefixes [EMERGENCY] while any item is red, and not a recovery-only mail', () => {
    expect(emergencySubject([item('red'), item('recovered')])).toBe(
      '[EMERGENCY] 1 red, 1 recovered'
    );
    expect(emergencySubject([item('recovered')])).toBe('[rediacc ops] emergency recovered: 1');
    expect(dailyDigestSubject([item('red'), item('still-red')])).toBe(
      '[rediacc ops] daily digest: 2 red, 0 recovered'
    );
  });

  it('classes the customer-facing ids emergency and everything else routine', () => {
    for (const id of [
      'health:account-eu',
      'health:proxy-asia',
      'release-smoke',
      'local-ci-presence',
    ]) {
      expect(alertClass(id, CONFIG)).toBe('emergency');
    }
    for (const id of [
      'local-machine-hostinger',
      'local-root-grants',
      'drift',
      'dmarc',
      'targets',
    ]) {
      expect(alertClass(id, CONFIG)).toBe('routine');
    }
  });

  it('emergencyFrom falls back to OPS_MAIL_FROM for a blank or whitespace-only emergency sender', () => {
    const base = { OPS_MAIL_FROM: 'alerts@example.test' };
    expect(emergencyFrom({ ...base, OPS_MAIL_FROM_EMERGENCY: '   ' } as unknown as Env)).toBe(
      'alerts@example.test'
    );
    expect(emergencyFrom({ ...base, OPS_MAIL_FROM_EMERGENCY: '' } as unknown as Env)).toBe(
      'alerts@example.test'
    );
    expect(
      emergencyFrom({ ...base, OPS_MAIL_FROM_EMERGENCY: ' e@example.test ' } as unknown as Env)
    ).toBe('e@example.test');
  });
});
