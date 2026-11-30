/**
 * A served `repo create` answers with the created repository as data (review a0e54f86.1): the executor runs every
 * command with `--output json`, and before this print the only stdout of a create came from the license scan that
 * follows it. A terminal keeps the human timeline and prints nothing here.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const state = vi.hoisted(() => ({ print: vi.fn(), format: 'json' }));
const { print } = state;
vi.mock('../../services/core/output.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  outputService: { print: state.print },
}));
vi.mock('../../utils/errors.js', async (orig) => ({
  ...(await orig<Record<string, unknown>>()),
  getOutputFormat: () => state.format,
}));

import { printCreateResult } from '../repo-create-delete.js';

beforeEach(() => {
  print.mockClear();
});

describe('printCreateResult', () => {
  it('prints the repository, its guid and machine under a machine-readable format', () => {
    state.format = 'json';
    printCreateResult('shop', 'guid-1', 'hostinger');
    expect(print).toHaveBeenCalledWith(
      { repository: 'shop', repositoryGuid: 'guid-1', machine: 'hostinger' },
      'json'
    );
  });

  it('prints nothing for a terminal (control)', () => {
    state.format = 'table';
    printCreateResult('shop', 'guid-1', 'hostinger');
    expect(print).not.toHaveBeenCalled();
  });
});
