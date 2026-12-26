/**
 * The real rdc entry with stand-ins for a few actions, so closed-output.test.ts runs them as processes with real pipes and
 * no machine. The command tree, the contract, the hooks and the process handlers are the shipped ones.
 */
import { spawn } from 'node:child_process';
import { appendFileSync, writeFileSync } from 'node:fs';
import type { Command } from 'commander';
import { cli } from '../../cli.js';
import { childOutput, passOnOutput } from '../../services/core/child-output.js';
import { writeStderr, writeStdout } from '../../services/core/request-context.js';
import { telemetryService } from '../../services/telemetry/telemetry.js';

/** The file a stand-in writes when its work is done, and the one it logs its unexpected errors in. */
const done = process.env.CLOSED_OUTPUT_DONE as string;

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function standIn(path: string, action: () => Promise<void>): void {
  let command: Command = cli;
  for (const word of path.split(' ')) {
    const next = command.commands.find((candidate) => candidate.name() === word);
    if (!next) throw new Error(`no command ${path}`);
    command = next;
  }
  command.action(action);
}

/** Never ends by itself. */
async function follow(): Promise<void> {
  for (let line = 0; ; line++) {
    writeStdout(`line ${line}\n`);
    await pause(20);
  }
}

standIn('repo list', follow);
standIn('repo logs', follow);

/** Says a lot on both streams, then answers. */
standIn('machine list', async () => {
  for (let line = 0; line < 20; line++) {
    writeStderr(`note ${line}\n`);
    await pause(20);
  }
  writeStdout('the whole answer\n');
});

/** Work that is under way when the reader goes. */
async function slowStep(): Promise<void> {
  for (let line = 0; line < 20; line++) {
    writeStdout(`line ${line}\n`);
    await pause(20);
  }
  writeFileSync(done, 'finished');
}

/** Reading commands with work that must not be left half done: a step, a held config, a spent sign-in token, a job's ticket. */
standIn('repo status', async () => {
  const { uncut } = await import('../../services/core/closed-output.js');
  await uncut(slowStep);
  await follow();
});
/** The same step, and nothing is printed after it. */
standIn('machine status', async () => {
  const { uncut } = await import('../../services/core/closed-output.js');
  await uncut(slowStep);
});
/** The step fails after its reader has gone. */
standIn('backup status', async () => {
  const { uncut } = await import('../../services/core/closed-output.js');
  await uncut(async () => {
    await slowStep();
    throw new Error('the step has failed');
  });
});
/** The step fails and the command takes that for bearable: it would go on for nobody, and print nothing. */
standIn('config list', async () => {
  const { uncut } = await import('../../services/core/closed-output.js');
  const failing = async () => {
    await slowStep();
    throw Object.assign(new Error('the step has failed'), { exitCode: 14 });
  };
  await uncut(failing).catch(() => undefined);
  await pause(1500);
  writeFileSync(done, 'went on');
});
/** A step inside another one fails, and the outer one copes with it. */
standIn('config current', async () => {
  const { uncut } = await import('../../services/core/closed-output.js');
  await uncut(async () => {
    const inner = uncut(async () => {
      await slowStep();
      throw new Error('the inner step has failed');
    });
    await inner.catch(() => writeFileSync(done, 'coped'));
  });
});
standIn('repo health', async () => {
  const { configFileStorage } = await import('../../adapters/config-file-storage.js');
  await configFileStorage.withApiLock('rediacc', slowStep);
  await follow();
});
standIn('machine health', async () => {
  const { remoteTokenStorage } = await import('../../adapters/remote-token-storage.js');
  await remoteTokenStorage.set('rediacc', { token: 'first', wrappedCek: 'x' });
  await remoteTokenStorage.withLease('rediacc', slowStep);
  await follow();
});

standIn('repo diff', async () => {
  const { runJob } = await import('../../services/jobs/run-job.js');
  const { TicketStore } = await import('../../services/jobs/ticket-store.js');
  const store = new TicketStore('rediacc');
  const job = { state: 'succeeded' as const, exitCode: 0 };
  const call = {
    verb: 'repo diff',
    function: 'repo_diff',
    machine: 'm1',
    start: async () => {
      await slowStep();
      return { kind: 'finished' as const, jobId: 'j1', result: undefined, job };
    },
  };
  const nobody = () => Promise.reject(new Error('no machine in this test'));
  const observer = { configId: 'x' } as never;
  await runJob(call, [], { store, steps: { claim: nobody, observer, warn: () => undefined } });
  await follow();
});

/** Changes something: its last step comes long after its first line, and it has its own exit code. */
standIn('machine setup', async () => {
  for (let line = 0; line < 20; line++) {
    writeStdout(`line ${line}\n`);
    writeStderr(`note ${line}\n`);
    await pause(20);
  }
  writeFileSync(done, 'changed');
  process.exitCode = 7;
});

/** Changes something, and work in it that must not be cut fails after its reader has gone. */
async function changeWithFailure(): Promise<void> {
  const { uncut } = await import('../../services/core/closed-output.js');
  const { CliExitError } = await import('../../utils/cli-exit-error.js');
  await uncut(async () => {
    await slowStep();
    throw new CliExitError('INFRA_FAILED', 'the step has failed');
  });
}
standIn('machine infra push', changeWithFailure);
/** The same, and the command copes with it and goes on to its end. */
standIn('machine infra set', async () => {
  await changeWithFailure().catch(() => undefined);
  await pause(200);
  writeFileSync(done, 'went on');
});

/** Changes something and ends the process itself, as a success. */
standIn('machine remove', async () => {
  for (let line = 0; line < 5; line++) {
    writeStdout(`line ${line}\n`);
    await pause(20);
  }
  writeFileSync(done, 'deleted');
  process.exit(0);
});

/** Changes something through a child process that prints as it works. */
standIn('machine repair', async () => {
  const child = spawn(
    'sh',
    [
      '-c',
      'for i in 1 2 3 4 5 6 7 8; do echo "step $i"; sleep 0.1; done; echo changed > "$0"',
      done,
    ],
    { stdio: ['ignore', childOutput('stdout'), childOutput('stderr')] }
  );
  passOnOutput(child);
  process.exitCode = await new Promise<number>((resolve) => {
    child.on('close', (code) => resolve(code ?? 1));
  });
});

/** Asks on stderr for a word, or on stdout for a yes, after a line on each stream has shown who still reads. */
function asker(ask: () => Promise<unknown>): () => Promise<void> {
  return async () => {
    const { handleError } = await import('../../utils/errors.js');
    writeStdout('a line\n');
    writeStderr('a line\n');
    await pause(200);
    try {
      const answer = ask();
      // Typed only once the question is up: before that the terminal still edits lines itself.
      setTimeout(() => writeFileSync(`${done}.asked`, ''), 500);
      writeFileSync(done, String(await answer));
    } catch (error) {
      handleError(error);
    }
  };
}
standIn(
  'config recover',
  asker(async () => (await import('../../utils/prompt.js')).askInput('Which?', /^y$/))
);
standIn(
  'config clear',
  asker(async () => (await import('../../utils/prompt.js')).askConfirm('Really?', false))
);

/** Asks, and does it only after a yes. */
standIn('config delete', async () => {
  const { askConfirm } = await import('../../utils/prompt.js');
  const { handleError } = await import('../../utils/errors.js');
  try {
    if (await askConfirm('Delete it?', true)) writeFileSync(done, 'deleted');
  } catch (error) {
    handleError(error);
  }
});

/** Fails outside every catch, again and again, with a report that never comes to its end. */
standIn('config init', async () => {
  telemetryService.shutdown = () => new Promise(() => undefined);
  telemetryService.trackError = () => {
    appendFileSync(done, 'reported\n');
    throw new Error('the report fails too');
  };
  setInterval(() => {
    throw new Error('nothing catches this');
  }, 20);
  await pause(60_000);
});

/** Rejections nobody handles, with a report that fails: the command itself still ends as it wants. */
standIn('config set', async () => {
  telemetryService.trackError = () => {
    appendFileSync(done, 'reported\n');
    throw new Error('the report fails too');
  };
  void Promise.reject(new Error('nobody handles this'));
  await pause(200);
  writeStdout('still here\n');
});

await import('../../index.js');
