/**
 * A positional the contract marks `sensitive` is masked in a call's input even when its name does
 * not look secret (review bd6e9c27.1): the contract command is what carries the flag.
 */
import { MASKED } from '@rediacc/shared/cli-contract/mask';
import { describe, expect, it, vi } from 'vitest';

vi.mock('@rediacc/shared/mcp/registry', () => ({
  listProxyTools: () => [{ name: 'vault_open', command: 'vault open' }],
}));
vi.mock('@rediacc/shared/cli-contract', () => ({
  getCommand: () => ({
    pathKey: 'vault open',
    options: [],
    positionals: [{ name: 'phrase', sensitive: true }],
  }),
}));

import { maskedStepInput } from '../ai-chat-history-runs.js';

describe('maskedStepInput', () => {
  it('masks a positional the contract flags sensitive', () => {
    expect(maskedStepInput('vault_open', { phrase: 'blue-horse' })).toEqual({
      phrase: MASKED,
    });
  });

  it('keeps an ordinary positional (control)', () => {
    expect(maskedStepInput('vault_open', { other: 'x' })).toEqual({
      other: 'x',
    });
  });
});
