// Steps of ci-windows.yml about who set an override. `chain` and `judge` belong to one step, `window` to the other; `open` and `inside` are started by `window`.
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const CLI = 'packages/cli/dist/cli-bundle.cjs';
const OVERRIDE = 'REDIACC_ALLOW_GRAND_REPO';
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

function run(command, args, more = {}) {
  const env = { ...process.env, ...more };
  const { status, stdout, stderr } = spawnSync(command, args, {
    encoding: 'utf8',
    timeout: 90000,
    env,
  });
  return { status, text: `${stdout}${stderr}` };
}
const chain = () =>
  run('renet', [
    'process-ancestry',
    '--pid',
    String(process.pid),
    '--keys',
    `REDIACC_AGENT,${OVERRIDE}`,
  ]).text;

/** Ends the step with every problem that was found. */
function finish(checks) {
  const problems = checks.filter(([ok]) => !ok).map(([, problem]) => problem);
  for (const problem of problems) console.error(problem);
  process.exitCode = problems.length > 0 ? 1 : 0; // no exit(): a pipe on Windows is written later
}

const steps = {
  chain: () => process.stdout.write(chain()),

  // NESTED is the chain of a nested call that carries the override, OUT the answer of rdc to such a call.
  judge: () => {
    const { NESTED = '', OUT = '' } = process.env;
    console.log(`${NESTED}\n${OUT}`);
    const plain = OUT.replaceAll('\\', '');
    finish([
      [
        JSON.parse(NESTED).ancestors[0]?.env[OVERRIDE] === '*',
        'the nested call does not show the override',
      ],
      [plain.includes('Direct machine access to "guard-probe"'), 'no machine-access refusal'],
      // Both refusals (a verified origin and one that cannot be verified) say that the override does not count.
      [
        /not accepted|origin could not be verified/.test(OUT),
        'the refusal does not reject the override',
      ],
    ]);
  },

  // The opener starts the window without waiting and ends, so the window has no opener any more.
  open: () =>
    spawn(process.execPath, [import.meta.filename, 'inside'], {
      detached: true,
      stdio: 'ignore',
      env: { ...process.env, [OVERRIDE]: '*' },
    }).unref(),

  inside: async () => {
    await pause(3000); // the opener has ended by then
    const connect = [
      CLI,
      '--config',
      'winwindow',
      'term',
      'connect',
      'closed-port',
      '-c',
      'echo reached',
    ];
    const answer = {
      chain: chain(),
      agent: run(process.execPath, connect, { REDIACC_AGENT: '1' }).text,
      person: run(process.execPath, connect).text,
    };
    writeFileSync('window.part', JSON.stringify(answer));
    writeFileSync('window-done.txt', 'done');
  },

  window: async () => {
    const setup = [
      ['config', 'init', 'winwindow'],
      [
        ...['--config', 'winwindow', 'machine', 'add', 'closed-port'],
        ...['--ip', '127.0.0.1', '--user', 'probe', '--port', '1'],
      ],
    ].map((args) => run(process.execPath, [CLI, ...args]));
    run(process.execPath, [import.meta.filename, 'open']);
    for (let i = 0; i < 100 && !existsSync('window-done.txt'); i++) await pause(2000);
    if (!existsSync('window-done.txt')) return finish([[false, 'the window did not answer']]);
    const answer = JSON.parse(readFileSync('window.part', 'utf8'));
    console.log(`${answer.chain}\n--- agent\n${answer.agent}\n--- person\n${answer.person}`);
    const { end, ancestors } = JSON.parse(answer.chain);
    finish([
      ...setup.map(({ status, text }) => [status === 0, text]),
      [end === 'parent_gone' && ancestors.length === 1, 'the opener is still there'],
      [
        answer.agent.includes('open a new terminal and set it there'),
        'the agent is not told what to do',
      ],
      [answer.person.trim() !== '', 'the person got no answer'],
      [!answer.person.includes('Direct machine access'), 'a person without an agent is refused'],
    ]);
  },
};
await steps[process.argv[2]]();
