// Used by windows-orphan-window.sh: `open` starts this file again without waiting and ends, so the second one has no opener any more.
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, writeFileSync } from 'node:fs';

const [opener] = process.argv.slice(2);
if (opener) {
  const env = { ...process.env, REDIACC_ALLOW_GRAND_REPO: '*' };
  spawn(process.execPath, [import.meta.filename], { detached: true, stdio: 'ignore', env }).unref();
} else {
  await new Promise((done) => setTimeout(done, 3000)); // the opener has ended by then
  const connect = [
    'packages/cli/dist/cli-bundle.cjs',
    '--config',
    'winwindow',
    'term',
    'connect',
    'closed-port',
    '-c',
    'echo reached',
  ];
  const run = (command, args, more) => {
    const { stdout, stderr } = spawnSync(command, args, {
      encoding: 'utf8',
      timeout: 90000,
      env: { ...process.env, ...more },
    });
    return `${stdout}${stderr}`;
  };
  writeFileSync(
    'chain.txt',
    run(
      'renet',
      [
        'process-ancestry',
        '--pid',
        String(process.pid),
        '--keys',
        'REDIACC_AGENT,REDIACC_ALLOW_GRAND_REPO',
      ],
      {}
    )
  );
  writeFileSync('agent.txt', run(process.execPath, connect, { REDIACC_AGENT: '1' }));
  writeFileSync('person.txt', run(process.execPath, connect, {}));
  appendFileSync('window-done.txt', 'done');
}
