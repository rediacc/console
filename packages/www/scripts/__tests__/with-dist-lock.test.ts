import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('../with-dist-lock.mjs', import.meta.url));

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'dist-lock-'));

describe('with-dist-lock: one www dist writer per checkout (finding 895b5d76)', () => {
  it('serialises two writers of the same dist, with no same-root bypass', async () => {
    const dir = tmp();
    const log = path.join(dir, 'log');
    const job = `fs.appendFileSync(${JSON.stringify(log)},'s');setTimeout(()=>fs.appendFileSync(${JSON.stringify(log)},'e'),400)`;
    const run = () =>
      new Promise<number | null>((resolve) => {
        const child = spawn(
          process.execPath,
          [
            script,
            '--lock-dir',
            dir,
            '--',
            process.execPath,
            '-e',
            `const fs=require('fs');${job}`,
          ],
          { stdio: 'ignore' }
        );
        child.on('exit', resolve);
      });
    const codes = await Promise.all([run(), run()]);
    expect(codes).toEqual([0, 0]);
    expect(fs.readFileSync(log, 'utf8')).toBe('sese');
  });

  it('passes the command exit code through', () => {
    const dir = tmp();
    const r = spawnSync(process.execPath, [
      script,
      '--lock-dir',
      dir,
      '--',
      process.execPath,
      '-e',
      'process.exit(7)',
    ]);
    expect(r.status).toBe(7);
  });

  it('takes over a lock whose holder is dead', () => {
    const dir = tmp();
    fs.writeFileSync(path.join(dir, 'www-dist.lock'), '999999999');
    const r = spawnSync(process.execPath, [
      script,
      '--lock-dir',
      dir,
      '--',
      process.execPath,
      '-e',
      '0',
    ]);
    expect(r.status).toBe(0);
  });
});
