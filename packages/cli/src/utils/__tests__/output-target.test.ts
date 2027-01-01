import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ answer: true, asked: [] as string[] }));
vi.mock('../prompt.js', () => ({
  askConfirm: (question: string) => {
    h.asked.push(question);
    return Promise.resolve(h.answer);
  },
}));

const { claimOutput } = await import('../output-target.js');

let dir: string;
const tty = process.stdin.isTTY;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'claim-'));
  Object.assign(h, { answer: true, asked: [] });
  process.stdin.isTTY = true;
  delete process.env.REDIACC_YES;
});
afterEach(() => {
  process.stdin.isTTY = tty;
  delete process.env.REDIACC_YES;
  rmSync(dir, { recursive: true, force: true });
});

const taken = () => {
  const file = join(dir, 'keys.env');
  writeFileSync(file, 'old');
  return file;
};

describe('claimOutput', () => {
  it('lets a new path and an empty directory through without a question', async () => {
    await claimOutput(join(dir, 'new'), {});
    mkdirSync(join(dir, 'empty'));
    await claimOutput(join(dir, 'empty'), {});
    expect(h.asked).toEqual([]);
  });

  it('asks a person, naming the path and its age', async () => {
    const file = taken();
    await claimOutput(file, {});
    expect(h.asked[0]).toContain(file);
    expect(h.asked[0]).toMatch(/\d{4}-\d\d-\d\d \d\d:\d\d UTC/);
  });

  it('a no refuses', async () => {
    h.answer = false;
    await expect(claimOutput(taken(), {})).rejects.toThrow(/--force/);
  });

  it('a directory with files in it is asked about too', async () => {
    taken();
    await claimOutput(dir, {});
    expect(h.asked).toHaveLength(1);
  });

  it('without a terminal refuses and asks nothing', async () => {
    process.stdin.isTTY = false;
    await expect(claimOutput(taken(), {})).rejects.toThrow(/--force/);
    expect(h.asked).toEqual([]);
  });

  it('--yes is no answer to it', async () => {
    process.env.REDIACC_YES = '1';
    await expect(claimOutput(taken(), {})).rejects.toThrow(/--force/);
    expect(h.asked).toEqual([]);
  });

  it('--force goes on without a question', async () => {
    await claimOutput(taken(), { force: true });
    expect(h.asked).toEqual([]);
  });
});
