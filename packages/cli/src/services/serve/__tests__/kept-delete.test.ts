/** What reaches a machine in a delete a person approved for a connected AI: the keeping function, and no other delete. */
import { describe, expect, it, vi } from 'vitest';
import type { ExecuteOptions } from '../../executor/types.js';
import { DELETE_NOT_KEPT, keepingDeletes } from '../kept-delete.js';

const OK = { success: true, exitCode: 0, durationMs: 1 };
const run = async (functionName: string, params: Record<string, unknown> = {}) => {
  const execute = vi.fn(async (_options: ExecuteOptions) => OK);
  const options = { functionName, machineName: 'm1', params } as ExecuteOptions;
  const result = await keepingDeletes({ execute }).execute(options);
  return { result, sent: execute.mock.calls.length };
};

describe('keepingDeletes', () => {
  it.each([
    'repository_delete_keep',
    'repository_deleted_list',
    'repository_delete_check',
    'repository_list',
  ])('sends %s', async (name) => {
    expect(await run(name)).toEqual({ result: OK, sent: 1 });
  });

  it.each<[string, Record<string, unknown>]>([
    ['repository_delete', { repository: 'shop' }],
    ['repository_delete', { repository: 'shop', keep: true }],
    ['repository_delete_end', {}],
    ['repository_delete_keep', { now: true }],
    ['repository_delete_later', {}],
  ])('sends no %s with %j', async (name, params) => {
    const { result, sent } = await run(name, params);
    expect(sent).toBe(0);
    expect(result).toMatchObject({ success: false, errorCode: DELETE_NOT_KEPT });
  });
});
