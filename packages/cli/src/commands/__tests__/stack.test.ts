/**
 * `rdc stack propose` (stack.ts): the exit-1 contract when a container could not be read, and the
 * table and JSON branches of the printed proposal, driven through the command's own deps seam.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ContainerRuntime, ExecOutcome } from '../../services/advisory/probe-engine.js';

const mocks = vi.hoisted(() => ({
  setExitCode: vi.fn(),
  print: vi.fn(),
  info: vi.fn(),
  warn: vi.fn(),
  format: { current: 'table' as 'table' | 'json' },
}));

vi.mock('../../services/core/request-context.js', () => ({ setExitCode: mocks.setExitCode }));
vi.mock('../../services/core/output.js', () => ({
  outputService: { print: mocks.print, info: mocks.info, warn: mocks.warn },
}));
vi.mock('../../utils/errors.js', () => ({
  getOutputFormat: () => mocks.format.current,
  handleError: (error: unknown) => {
    throw error;
  },
}));
vi.mock('../../i18n/index.js', () => ({
  t: (key: string, params?: Record<string, string>) =>
    params ? `${key}:${JSON.stringify(params)}` : key,
}));

import { runStackPropose } from '../stack.js';

const OK: ExecOutcome = { ok: true, exitCode: 0, output: 'nginx\n' };
const FAILED: ExecOutcome = { ok: false, exitCode: 127, output: 'not found' };

/** A runtime with one container per entry; `readable` false makes every exec of it fail. */
function runtimeOf(containers: Record<string, boolean>): ContainerRuntime {
  return {
    listContainers: () =>
      Promise.resolve(Object.keys(containers).map((name) => ({ name, image: 'nginx:1.27' }))),
    inspect: () => Promise.resolve(null),
    exec: (container) => Promise.resolve(containers[container] ? OK : FAILED),
  };
}

const depsOf = (containers: Record<string, boolean>) => ({
  runtime: () => Promise.resolve({ repo: 'shop', runtime: runtimeOf(containers) }),
});

describe('runStackPropose', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.format.current = 'table';
  });

  it('exits 1 and warns when a container could not be read', async () => {
    await runStackPropose('shop', depsOf({ web: true, broken: false }));
    expect(mocks.setExitCode).toHaveBeenCalledWith(1);
    expect(mocks.warn.mock.calls.map((c) => String(c[0])).join('\n')).toContain('broken');
  });

  it('control: leaves the exit code alone when every container is read', async () => {
    await runStackPropose('shop', depsOf({ web: true }));
    expect(mocks.setExitCode).not.toHaveBeenCalled();
    expect(mocks.warn).not.toHaveBeenCalled();
  });

  it('prints the whole result as data in JSON, and exits 1 for an unreadable container there too', async () => {
    mocks.format.current = 'json';
    await runStackPropose('shop', depsOf({ broken: false }));
    expect(mocks.print).toHaveBeenCalledWith(
      expect.objectContaining({ repo: 'shop', unreadable: ['broken'] }),
      'json'
    );
    expect(mocks.setExitCode).toHaveBeenCalledWith(1);
  });
});
