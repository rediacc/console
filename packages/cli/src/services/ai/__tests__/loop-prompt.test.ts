/**
 * The system prompt's capability rules (U19 of agent/plans/PLAN-ui-findings-docs-proof.md, R19):
 * the assistant reads the CLI contract with `describe_command` and states a missing capability in
 * its first sentence.
 */
import { describe, expect, it } from 'vitest';
import { DESCRIBE_RULE, SYSTEM_PROMPT } from '../loop.js';

describe('the capability rule of the system prompt', () => {
  it('holds the rule that names the describe_command tool and the first-sentence statement', () => {
    expect(SYSTEM_PROMPT).toContain(DESCRIBE_RULE);
    expect(DESCRIBE_RULE).toContain('describe_command');
    expect(DESCRIBE_RULE).toMatch(/first sentence/);
    expect(DESCRIBE_RULE).toMatch(
      /when no command covers the request, say so in your first sentence/
    );
  });

  it('names a ledger handle only where the stored-results ledger lists one', () => {
    expect(SYSTEM_PROMPT).toMatch(/a handle the stored-results ledger lists/);
    expect(SYSTEM_PROMPT).not.toContain('its ledger handle');
  });

  it('keeps the rule on one line so the byte-identical prompt stays cacheable', () => {
    expect(DESCRIBE_RULE).not.toContain('\n');
  });
});
