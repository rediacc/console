/** Whose Ctrl-C it is: the one of rdc at a terminal, and not the one of a command service that runs a command. relayed-tap.test.ts has the rest. */

import { describe, expect, it, vi } from 'vitest';
import {
  type CommandRequestContext,
  createOutputState,
  runInRequestContext,
} from '../../core/request-context.js';
import { withdrawnOnInterrupt } from '../interrupt.js';

describe('withdrawnOnInterrupt', () => {
  const listening = async () => process.listenerCount('SIGINT');
  const wait = () => withdrawnOnInterrupt(vi.fn(), listening);

  it('listens for the signal while it waits', async () => {
    const before = process.listenerCount('SIGINT');
    expect(await wait()).toBe(before + 1);
    expect(await listening()).toBe(before);
  });

  it('listens for none inside a command service', async () => {
    const before = process.listenerCount('SIGINT');
    const ctx = { output: createOutputState() } as unknown as CommandRequestContext;
    expect(await runInRequestContext(ctx, wait)).toBe(before);
  });
});
