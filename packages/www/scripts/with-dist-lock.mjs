#!/usr/bin/env node
// Runs a command that writes packages/www/dist while holding one lock per checkout.
// The machine-wide heavy lock lets a second caller from the same checkout bypass, so two
// builds (a land check and an npm run ci) could rewrite dist at once and one copy hit ENOENT.
// Usage: with-dist-lock.mjs [--lock-dir <dir>] -- <command> [args...]
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const argv = process.argv.slice(2);
let lockDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '..',
  'node_modules',
  '.cache'
);
if (argv[0] === '--lock-dir') {
  lockDir = path.resolve(argv[1]);
  argv.splice(0, 2);
}
if (argv[0] === '--') argv.shift();
if (argv.length === 0) {
  console.error('with-dist-lock: a command is required after --');
  process.exit(2);
}

const lockFile = path.join(lockDir, 'www-dist.lock');
fs.mkdirSync(lockDir, { recursive: true });

const alive = (pid) => {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function acquire() {
  let told = false;
  for (;;) {
    try {
      fs.writeFileSync(lockFile, String(process.pid), { flag: 'wx' });
      return;
    } catch (e) {
      if (e.code !== 'EEXIST') throw e;
    }
    let holder = NaN;
    try {
      holder = Number.parseInt(fs.readFileSync(lockFile, 'utf8'), 10);
    } catch {
      continue;
    }
    if (!alive(holder)) {
      // Dead holder: remove only the file that still names it, then retry the exclusive create.
      try {
        if (Number.parseInt(fs.readFileSync(lockFile, 'utf8'), 10) === holder)
          fs.unlinkSync(lockFile);
      } catch {
        /* another waiter took it over first */
      }
      continue;
    }
    if (!told) {
      console.error(`with-dist-lock: waiting for the www dist writer (pid ${holder})`);
      told = true;
    }
    await sleep(200);
  }
}

const release = () => {
  try {
    if (Number.parseInt(fs.readFileSync(lockFile, 'utf8'), 10) === process.pid)
      fs.unlinkSync(lockFile);
  } catch {
    /* already gone */
  }
};

await acquire();
const child = spawn(argv[0], argv.slice(1), { stdio: 'inherit' });
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => child.kill(sig));
child.on('error', (e) => {
  console.error(`with-dist-lock: ${e.message}`);
  release();
  process.exit(127);
});
child.on('exit', (code, signal) => {
  release();
  process.exit(code ?? (signal ? 128 : 1));
});
