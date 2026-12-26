/** The command line a tool card shows (operator order 2026-11-30): the contract path and its argv, not the registry tool name. */
import { MASKED } from '@rediacc/shared/cli-contract/mask';
import { describe, expect, it, vi } from 'vitest';
import { commandLineOf, turnEffortOf } from '../ai-chat-tools.js';

// One registry tool over a command with a contract-sensitive option (`machine infra set --cf-dns-token`), which the shipped registry does not expose today: the masking must hold the day one is added.
vi.mock('@rediacc/shared/mcp/registry', async (importOriginal) => {
  const original = await importOriginal<typeof import('@rediacc/shared/mcp/registry')>();
  return {
    ...original,
    listProxyTools: () => [
      ...original.listProxyTools(),
      { name: 'machine_infra_set', command: 'machine infra set' } as ReturnType<
        typeof original.listProxyTools
      >[number],
    ],
  };
});

describe('commandLineOf', () => {
  it('spells a machine status view with its switch and a list with its flag', () => {
    expect(commandLineOf('machine_repos', { name: 'hostinger' })).toBe(
      'rdc machine status hostinger --repositories'
    );
    expect(commandLineOf('repo_list', { machine: 'hostinger' })).toBe(
      'rdc repo list --machine hostinger'
    );
  });

  it('shows a contract-sensitive value as the redacted placeholder and keeps a plain one (control)', () => {
    const line = commandLineOf('machine_infra_set', {
      machine: 'hostinger',
      cf_dns_token: 'cf-secret-123',
    });
    expect(line).toBe(`rdc machine infra set hostinger --cf-dns-token ${MASKED}`);
    expect(line).not.toContain('cf-secret-123');
    expect(line).toContain('hostinger');
  });

  it('names no line for a tool outside the registry', () => {
    expect(commandLineOf('result_query', { handle: 'r1' })).toBeUndefined();
  });
});

describe('turnEffortOf', () => {
  it("takes the conversation's choice over the profile default, and asks for none when neither names one", () => {
    expect(turnEffortOf({ effort: 'low' }, { effort: 'high' })).toEqual({ effort: 'low' });
    expect(turnEffortOf({}, { effort: 'high' })).toEqual({ effort: 'high' });
    expect(turnEffortOf({}, {})).toEqual({});
  });

  it('keeps chats on Sonnet 5.6 at the effort they had on Sonnet 5.5, below any choice', () => {
    const sonnet = { format: 'anthropic-messages', model: 'claude-sonnet-5-6' } as const;
    expect(turnEffortOf({}, sonnet)).toEqual({ effort: 'high' });
    expect(turnEffortOf({ effort: 'low' }, sonnet)).toEqual({ effort: 'low' });
    expect(turnEffortOf({}, { ...sonnet, effort: 'medium' })).toEqual({ effort: 'medium' });
    // Every other model, and a gateway that names Sonnet its own way, keeps the provider's default.
    for (const model of ['claude-sonnet-5-5', 'claude-opus-5-6', 'claude-haiku-4-5']) {
      expect(turnEffortOf({}, { ...sonnet, model })).toEqual({});
    }
    expect(
      turnEffortOf({}, { format: 'openai-chat', model: 'anthropic/claude-sonnet-5.6' })
    ).toEqual({});
  });
});
