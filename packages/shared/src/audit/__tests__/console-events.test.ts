import { describe, expect, it } from 'vitest';
import type {
  ContractCommand,
  ContractOption,
  ContractPositional,
} from '../../cli-contract/types.js';
import { MAX_RUN_ID_CHARS } from '../../cli-contract/wire.js';
import { FEEDBACK_LIMITS, SHARE_FEEDBACK_FINDINGS } from '../../feedback/schema.js';
import {
  CONSOLE_AUDIT_TYPES,
  ConsoleAuditEventSchema,
  consoleSecretChangedData,
  consoleTargetOf,
  MAX_RECIPE_GRANT_STEPS,
} from '../console-events.js';
import { AuditEventsRequestSchema } from '../event-schema.js';

const base = {
  v: 1,
  id: 'evt-1',
  ts: '2026-11-23T10:00:00.000Z',
  orgId: 'org-1',
  teamId: 'team-1',
  actor: { userId: 'u-1', kind: 'human' },
  target: { ref: 'mail' },
};

const DATA: Record<(typeof CONSOLE_AUDIT_TYPES)[number], Record<string, unknown>> = {
  'console.command.run': {
    requestId: 'req-1',
    pathKey: 'repo delete',
    severity: 'destructive',
    method: 'passkey',
  },
  'console.command.result': {
    requestId: 'req-1',
    exitCode: 0,
    success: true,
    jobId: 'j-1',
  },
  'console.config.saved': { configId: 'c-1', action: 'push', version: 3 },
  'console.policy.saved': { storeId: 's-1', configId: 'c-1', version: 2 },
  'console.stepup': { method: 'totp' },
  'console.reveal': { pathKey: 'repo secret list', method: 'password' },
  'console.ai.approval': { pathKey: 'repo up', decision: 'approved' },
  'console.ai.mode': { mode: 'ask', previous: 'auto', source: 'judge', method: null },
  'console.ai.shared': { conversationId: 'c-1', granteeUserId: 'u-2', access: 'read' },
  'console.ai.share_ended': { conversationId: 'c-1', granteeUserId: 'u-2', by: 'self' },
  'console.recipe_grant': {
    recipeHash: 'a'.repeat(64),
    stepCount: 2,
    pathKeys: ['repo create', 'repo up'],
    expiresAt: '2026-11-23T11:00:00.000Z',
    method: 'passkey',
  },
  'console.feedback.sent': { feedbackId: 'f-1' },
  'console.feedback.declined': { runId: 'run-1', pathKey: 'repo up' },
  'console.forensics.open': {
    investigationId: 'inv-1',
    scopeKind: 'repo',
    expiresAt: '2026-11-23T11:00:00.000Z',
    method: 'passkey',
  },
  'console.forensics.view': {
    investigationId: 'inv-1',
    scopeKind: 'repo',
    from: '2026-11-22T00:00:00.000Z',
    to: '2026-11-23T00:00:00.000Z',
    kinds: ['flow', 'open'],
  },
  'console.forensics.grant': {
    grantId: 'g-1',
    action: 'issued',
    scopeKind: 'machine',
    expiresAt: '2026-11-30T10:00:00.000Z',
  },
  'console.incident.declared': {
    incidentId: 'i-1',
    scopeKind: 'repo',
    from: '2026-11-22T00:00:00.000Z',
    to: '2026-11-23T00:00:00.000Z',
    awareAt: '2026-11-23T09:00:00.000Z',
  },
  'console.incident.contained': { incidentId: 'i-1', scopeKind: 'repo' },
  'console.incident.closed': {
    incidentId: 'i-1',
    scopeKind: 'repo',
    releaseAt: '2026-12-23T10:00:00.000Z',
  },
  'console.secret.changed': {
    repository: 'mail',
    tag: 'latest',
    key: 'DB_PASSWORD',
    action: 'set',
    mode: 'env',
    change: 3,
  },
  'console.machine.report': {
    version: 1,
    kind: 'apply',
    runtime: 'docker',
    repo_guid: '3f2b9c1e-7a4d-4e8b-9c11-0a5d6e7f8091',
    machine_id: 'a1b2c3d4e5f60718293a4b5c6d7e8f90',
    started_at: 1_765_000_000,
    ended_at: 1_765_000_042,
    outcome: 'ok',
    steps: [{ code: 'swap', outcome: 'ok' }],
  },
};

function event(type: string, data: Record<string, unknown>): unknown {
  return { ...base, type, data };
}

describe('ConsoleAuditEventSchema', () => {
  it.each(CONSOLE_AUDIT_TYPES)('parses %s', (type) => {
    expect(ConsoleAuditEventSchema.safeParse(event(type, DATA[type])).success).toBe(true);
  });

  it('admits both reveal shapes and refuses a value or neither shape', () => {
    const editor = {
      configId: 'c-1',
      leafCount: 2,
      revealUntil: '2026-11-22T10:02:00.000Z',
      method: null,
    };
    const parse = (data: Record<string, unknown>) =>
      ConsoleAuditEventSchema.safeParse(event('console.reveal', data)).success;
    expect(parse(editor)).toBe(true);
    expect(parse({ ...editor, value: 's3cret' })).toBe(false);
    expect(parse({ ...DATA['console.reveal'], value: 's3cret' })).toBe(false);
    expect(parse({ ...editor, pathKey: 'repo up' })).toBe(false);
    expect(parse({ method: 'totp' })).toBe(false);
  });

  it('caps configId at 200 characters, like pathKey', () => {
    const at = (n: number) =>
      ConsoleAuditEventSchema.safeParse(
        event('console.config.saved', { configId: 'c'.repeat(n), action: 'push', version: 3 })
      ).success;
    expect(at(200)).toBe(true);
    expect(at(201)).toBe(false);
    const store = (n: number) =>
      ConsoleAuditEventSchema.safeParse(
        event('console.policy.saved', { storeId: 's'.repeat(n), configId: 'c-1', version: 2 })
      ).success;
    expect(store(200)).toBe(true);
    expect(store(201)).toBe(false);
  });

  it('caps every identifier of the envelope and of policy and editor-reveal data (reviews 45ad4375, 68e17d51)', () => {
    const ok = (e: unknown) => ConsoleAuditEventSchema.safeParse(e).success;
    const run = event('console.stepup', DATA['console.stepup']) as Record<string, unknown>;
    const long = (n: number) => 'x'.repeat(n);
    expect(ok({ ...run, actor: { userId: long(200), kind: 'human' } })).toBe(true);
    expect(ok({ ...run, actor: { userId: long(201), kind: 'human' } })).toBe(false);
    expect(ok({ ...run, orgId: long(200) })).toBe(true);
    expect(ok({ ...run, orgId: long(201) })).toBe(false);
    expect(ok({ ...run, teamId: long(200) })).toBe(true);
    expect(ok({ ...run, teamId: long(201) })).toBe(false);
    const policy = (configId: string) =>
      ok(event('console.policy.saved', { storeId: 's-1', configId, version: 2 }));
    expect(policy(long(200))).toBe(true);
    expect(policy(long(201))).toBe(false);
    const reveal = (configId: string) =>
      ok(
        event('console.reveal', {
          configId,
          leafCount: 1,
          revealUntil: '2026-11-22T10:02:00.000Z',
          method: null,
        })
      );
    expect(reveal(long(200))).toBe(true);
    expect(reveal(long(201))).toBe(false);
  });

  it('console.feedback.declined names the run and refuses draft text; sent admits the D6 fields', () => {
    const parse = (type: string, data: Record<string, unknown>) =>
      ConsoleAuditEventSchema.safeParse(event(type, data)).success;
    const declined = DATA['console.feedback.declined'];
    expect(parse('console.feedback.declined', declined)).toBe(true);
    expect(parse('console.feedback.declined', { runId: 'run-1' })).toBe(false);
    expect(parse('console.feedback.declined', { ...declined, message: 'text' })).toBe(false);
    const sent = {
      feedbackId: 'f-1',
      runId: 'run-1',
      pathKey: 'repo up',
      fingerprint: 'abc',
      messageLength: 12,
      digest: 'a'.repeat(64),
    };
    expect(parse('console.feedback.sent', sent)).toBe(true);
    expect(parse('console.feedback.sent', { ...sent, digest: 'xyz' })).toBe(false);
    expect(parse('console.feedback.sent', { ...sent, message: 'text' })).toBe(false);
    const shared = {
      source: 'share',
      feedbackId: 'f-2',
      fingerprint: 'abc',
      digest: 'b'.repeat(64),
      finding: 'feedback.turn-failed',
      messageLength: 40,
    };
    expect(parse('console.feedback.sent', shared)).toBe(true);
    expect(parse('console.feedback.sent', { ...shared, finding: null })).toBe(true);
    expect(parse('console.feedback.sent', { ...shared, message: 'text' })).toBe(false);
    expect(parse('console.feedback.sent', { ...shared, finding: 'advisory-exposed' })).toBe(false);
    // The length is bounded by the 2048-character text the request schema admits.
    expect(
      parse('console.feedback.sent', { ...shared, messageLength: FEEDBACK_LIMITS.message })
    ).toBe(true);
    expect(
      parse('console.feedback.sent', { ...shared, messageLength: FEEDBACK_LIMITS.message + 1 })
    ).toBe(false);
    expect(parse('console.feedback.sent', { ...shared, messageLength: -1 })).toBe(false);
    // The finding list is the request schema's own: every code it admits is audited.
    for (const finding of SHARE_FEEDBACK_FINDINGS) {
      expect(parse('console.feedback.sent', { ...shared, finding })).toBe(true);
    }
  });

  it('console.feedback.declined admits a note decline by source and refuses a mixed or bare one', () => {
    const parse = (data: Record<string, unknown>) =>
      ConsoleAuditEventSchema.safeParse(event('console.feedback.declined', data)).success;
    expect(parse({ source: 'ai-context' })).toBe(true);
    expect(parse({ source: 'ai-context', runId: 'run-1' })).toBe(false);
    expect(parse({ source: 'ai-context', note: 'text' })).toBe(false);
    expect(parse({ source: 'cli' })).toBe(false);
    expect(parse({})).toBe(false);
  });

  it('a feedback event takes the longest run id the run index keeps, and no longer', () => {
    const parse = (type: string, data: Record<string, unknown>) =>
      ConsoleAuditEventSchema.safeParse(event(type, data)).success;
    const longest = 'r'.repeat(MAX_RUN_ID_CHARS);
    expect(parse('console.feedback.declined', { runId: longest, pathKey: 'repo up' })).toBe(true);
    expect(parse('console.feedback.sent', { feedbackId: 'f-1', runId: longest })).toBe(true);
    expect(parse('console.feedback.declined', { runId: `${longest}r`, pathKey: 'repo up' })).toBe(
      false
    );
  });

  it('refuses an unknown type', () => {
    expect(ConsoleAuditEventSchema.safeParse(event('console.unknown', {})).success).toBe(false);
  });

  it('refuses a data field the type does not name', () => {
    const data = {
      ...DATA['console.command.run'],
      params: { password: 'hunter2' },
    };
    expect(ConsoleAuditEventSchema.safeParse(event('console.command.run', data)).success).toBe(
      false
    );
  });

  it('refuses a version other than 1 and a missing actor kind', () => {
    const run = event('console.stepup', DATA['console.stepup']) as Record<string, unknown>;
    expect(ConsoleAuditEventSchema.safeParse({ ...run, v: 2 }).success).toBe(false);
    expect(ConsoleAuditEventSchema.safeParse({ ...run, actor: { userId: 'u-1' } }).success).toBe(
      false
    );
  });

  it('refuses a forensics read that names neither an investigation nor a grant', () => {
    const view = DATA['console.forensics.view'];
    const parse = (data: Record<string, unknown>) =>
      ConsoleAuditEventSchema.safeParse(event('console.forensics.view', data)).success;
    expect(parse({ ...view, investigationId: null })).toBe(false);
    expect(parse({ ...view, investigationId: null, grantId: 'g-1' })).toBe(true);
    expect(parse(view)).toBe(true);
  });

  describe('console.secret.changed (PLAN-fu-secrets FK3, ruling F11)', () => {
    const changed = DATA['console.secret.changed'];
    const parse = (data: Record<string, unknown>) =>
      ConsoleAuditEventSchema.safeParse(event('console.secret.changed', data)).success;

    it('names the key and a change counter, and takes each action', () => {
      expect(parse(changed)).toBe(true);
      expect(parse({ ...changed, action: 'rotate' })).toBe(true);
      expect(parse({ ...changed, action: 'unset', mode: null })).toBe(true);
      expect(parse({ ...changed, change: 1 })).toBe(true);
    });

    it('refuses a value, a digest or a fingerprint in any spelling', () => {
      for (const field of ['value', 'digest', 'fingerprint', 'previousValue', 'hash']) {
        expect(parse({ ...changed, [field]: 's3cret' })).toBe(false);
      }
    });

    it('refuses a counter below 1 or fractional, a key outside UPPER_SNAKE_CASE, and an unknown action', () => {
      expect(parse({ ...changed, change: 0 })).toBe(false);
      expect(parse({ ...changed, change: 1.5 })).toBe(false);
      expect(parse({ ...changed, key: 'db_password' })).toBe(false);
      expect(parse({ ...changed, key: 'A'.repeat(65) })).toBe(false);
      expect(parse({ ...changed, action: 'reveal' })).toBe(false);
      const noCounter: Partial<typeof changed> = { ...changed };
      delete noCounter.change;
      expect(parse(noCounter)).toBe(false);
    });

    it('exports the data schema the CLI builds the event with', () => {
      expect(consoleSecretChangedData.safeParse(changed).success).toBe(true);
      expect(consoleSecretChangedData.safeParse({ ...changed, value: 'x' }).success).toBe(false);
    });
  });

  it('accepts a null team for an org-level event', () => {
    const run = event('console.stepup', DATA['console.stepup']) as Record<string, unknown>;
    expect(ConsoleAuditEventSchema.safeParse({ ...run, teamId: null }).success).toBe(true);
  });
});

function positional(name: string): ContractPositional {
  return {
    name,
    kind: 'repo-ref',
    required: true,
    variadic: false,
    descriptionKey: null,
    label: '',
  };
}

function option(long: string, extra: Partial<ContractOption> = {}): ContractOption {
  return {
    flags: `--${long} <v>`,
    long,
    valueTaking: true,
    variadic: false,
    mandatory: false,
    defaultValue: null,
    tier: 'common',
    descriptionKey: null,
    label: '',
    ...extra,
  };
}

describe('consoleTargetOf', () => {
  const entry = {
    positionals: [positional('ref')],
    options: [
      option('machine', { kinds: ['machine'] }),
      option('token', { kinds: ['machine'], sensitive: true }),
      option('value'),
    ],
  } as unknown as Pick<ContractCommand, 'positionals' | 'options'>;

  it('keeps positionals and kinds-bearing options', () => {
    const target = consoleTargetOf(entry, {
      positionals: { ref: 'mail' },
      params: { machine: 'm1' },
    });
    expect(target).toEqual({ ref: 'mail', machine: 'm1' });
  });

  it('never keeps a sensitive option, even one that bears kinds', () => {
    const target = consoleTargetOf(entry, {
      positionals: { ref: 'mail' },
      params: { token: 's3cret', machine: 'm1' },
    });
    expect(JSON.stringify(target)).not.toContain('s3cret');
    expect(target).not.toHaveProperty('token');
  });

  it('drops an option without kinds and a param the contract does not know', () => {
    const target = consoleTargetOf(entry, {
      positionals: {},
      params: { value: 'hunter2', undeclared: 'x', machine: ['a', 'b'] },
    });
    expect(target).toEqual({ machine: ['a', 'b'] });
  });

  it('drops a free-text positional such as a config value (review d5a94540.1)', () => {
    const setEntry = {
      positionals: [
        { ...positional('key'), kind: 'plain' },
        { ...positional('value'), kind: 'plain' },
        positional('ref'),
      ],
      options: [],
    } as unknown as Pick<ContractCommand, 'positionals' | 'options'>;
    const target = consoleTargetOf(setEntry, {
      positionals: { key: 'k', value: 'hunter2', ref: 'mail' },
      params: {},
    });
    expect(JSON.stringify(target)).not.toContain('hunter2');
    expect(target).toEqual({ ref: 'mail' });
  });

  it('drops a non-string value', () => {
    const target = consoleTargetOf(entry, {
      positionals: { ref: 5 },
      params: { machine: true },
    });
    expect(target).toEqual({});
  });
});

describe('executor event requestId', () => {
  const data = {
    success: true,
    exitCode: 0,
    durationMs: 5,
    cliVersion: '0.0.0-dev',
    commandPath: 'repo up',
    destructive: false,
  };
  const key = '0d6f3a52-8b1e-4c7a-9f2d-5e4b3a2c1d0e';

  it('accepts a requestId and stays valid without one', () => {
    for (const extra of [{ requestId: 'req-1' }, {}]) {
      const parsed = AuditEventsRequestSchema.safeParse({
        events: [
          {
            type: 'cli.command',
            idempotencyKey: key,
            data: { ...data, ...extra },
          },
        ],
      });
      expect(parsed.success).toBe(true);
    }
  });

  it('refuses a malformed requestId', () => {
    const parsed = AuditEventsRequestSchema.safeParse({
      events: [
        {
          type: 'cli.command',
          idempotencyKey: key,
          data: { ...data, requestId: '../x' },
        },
      ],
    });
    expect(parsed.success).toBe(false);
  });
});

describe('the records of a shared chat and an allowed recipe', () => {
  const accepts = (type: keyof typeof DATA, over: Record<string, unknown>) =>
    ConsoleAuditEventSchema.safeParse(event(type, { ...DATA[type], ...over })).success;

  it.each([
    ['console.ai.shared', { access: 'reply' }, { access: 'write' }],
    ['console.ai.shared', {}, { granteeEmail: 'ada@example.com' }],
    ['console.ai.share_ended', { by: 'admin' }, { by: 'system' }],
    ['console.ai.share_ended', {}, { title: 'Disk alerts' }],
    ['console.recipe_grant', {}, { method: 'totp' }],
    ['console.recipe_grant', {}, { params: { name: 'mail' } }],
    // One command for each step: a record cannot count steps it does not name.
    ['console.recipe_grant', { stepCount: 1, pathKeys: ['repo up'] }, { pathKeys: [] }],
    ['console.recipe_grant', {}, { stepCount: 3 }],
  ] as const)('%s takes %j and refuses %j', (type, good, bad) => {
    expect(accepts(type, good)).toBe(true);
    expect(accepts(type, bad)).toBe(false);
  });

  it('a recipe grant covers a bounded number of steps', () => {
    const steps = (stepCount: number) => ({
      stepCount,
      pathKeys: Array(stepCount).fill('repo up'),
    });
    expect(accepts('console.recipe_grant', steps(MAX_RECIPE_GRANT_STEPS))).toBe(true);
    expect(accepts('console.recipe_grant', steps(MAX_RECIPE_GRANT_STEPS + 1))).toBe(false);
  });
});
