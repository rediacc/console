/**
 * Every field the config calls a secret is one the AI chat masks before text goes to a model. The list was kept by
 * hand and had forgotten the keys of the customer's own AI providers, among others (found 2026-12-25).
 */
import { type RdcConfig, SENSITIVITY_REGISTRY } from '@rediacc/shared/config-schema';
import { describe, expect, it } from 'vitest';
import { createSessionRedactor, secretsOfConfig } from '../ai-redactor.js';

const SECRET_FIELDS = [...SENSITIVITY_REGISTRY]
  .filter(([, meta]) => meta.kind === 'secret' || meta.kind === 'credential')
  .map(([template]) => template);

/** A config with `value` at `template`, every `*` filled with a name. */
function configWith(template: string, value: string): RdcConfig {
  const steps = template
    .slice(1)
    .split('/')
    .map((step) => (step === '*' ? 'one' : step));
  const inside = steps.reduceRight<unknown>((inner, step) => ({ [step]: inner }), value);
  const repo = { resources: { repositories: { one: { tags: {} } } } };
  return (
    template.startsWith('/resources/repositories') ? inside : { ...repo, ...(inside as object) }
  ) as RdcConfig;
}

describe('the secrets the chat masks', () => {
  it('has the fields to try, the keys of AI providers among them', () => {
    expect(SECRET_FIELDS.length).toBeGreaterThan(8);
    expect(SECRET_FIELDS).toContain('/ai/providers/*/key');
    expect(SECRET_FIELDS).toContain('/ai/providers/*/headers/*');
  });

  it.each(SECRET_FIELDS)('masks %s', (template) => {
    const value = 'pq7-Zebra-lantern-0042';
    const config = configWith(template, value);
    expect(secretsOfConfig(config).map((secret) => secret.value)).toContain(value);
    expect(createSessionRedactor({ config }).redact(`it said ${value} here`)).not.toContain(value);
  });

  it('control: a public field of the config stays readable', () => {
    const config = configWith('/ai/providers/*/model', 'claude-sonnet-5-6');
    expect(createSessionRedactor({ config }).redact('model claude-sonnet-5-6')).toBe(
      'model claude-sonnet-5-6'
    );
  });
});
