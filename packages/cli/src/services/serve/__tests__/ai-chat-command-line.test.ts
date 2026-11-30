/** The command line a tool card shows (operator order 2026-11-30): the contract path and its argv, not the registry tool name. */
import { describe, expect, it } from 'vitest';
import { commandLineOf } from '../ai-chat-tools.js';

describe('commandLineOf', () => {
  it('spells a machine status view with its switch and a list with its flag', () => {
    expect(commandLineOf('machine_repos', { name: 'hostinger' })).toBe(
      'rdc machine status hostinger --repositories'
    );
    expect(commandLineOf('repo_list', { machine: 'hostinger' })).toBe(
      'rdc repo list --machine hostinger'
    );
  });

  it('names no line for a tool outside the registry', () => {
    expect(commandLineOf('result_query', { handle: 'r1' })).toBeUndefined();
  });
});
