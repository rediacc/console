/**
 * Every place that writes to the terminal without the output service is listed here with what it writes. A new one is entered with
 * its reason: text of a machine goes through `plainWords` or `programLines` (foreign-text.ts) first.
 */
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, it } from 'vitest';

const SRC = path.resolve(import.meta.dirname, '../../..');
const WRITE =
  /process\.std(?:out|err)\.write\(|\bwriteStd(?:out|err)\(|\bwriteNames\(|\bconsole\.(?:log|error|warn|info)\(/g;

const OWN = 'words of rdc alone';
const CLEANED = 'cleaned in this file before it is written';
const MADE_CLEAN = 'made by a function that cleans it';
const ANSWER = 'the bytes that were asked for';
const NAMES =
  'names of files: cleaned on a terminal, and raw for a script, which needs the name of the real file';
const DOCUMENT = 'a document for a program, where JSON writes control characters as escapes';
const LOCAL = 'a program on this computer';
const SELF = 'the place that everything else writes through';

const LISTED: Record<string, [count: number, why: string]> = {
  'adapters/config-file-ops.ts': [1, OWN],
  'commands/backup-cancel-lines.ts': [1, CLEANED],
  'commands/backup-image-deps.ts': [3, OWN],
  'commands/backup-image.ts': [5, OWN],
  'commands/backup-ops-unit-stage.ts': [1, CLEANED],
  'commands/backup-storage.ts': [1, CLEANED],
  'commands/completion.ts': [2, OWN],
  'commands/config/audit.ts': [3, ANSWER],
  'commands/config/edit.ts': [2, ANSWER],
  'commands/connect-gate.ts': [1, OWN],
  'commands/executor-daemon.ts': [8, OWN],
  'commands/machine/status.ts': [9, MADE_CLEAN],
  'commands/mcp/server.ts': [1, OWN],
  'commands/ops/setup.ts': [1, OWN],
  'commands/repo-cat.ts': [1, ANSWER],
  'commands/repo-diff.ts': [8, NAMES],
  'commands/repo-fork-timeline.ts': [1, CLEANED],
  'commands/repo-migrate-lost.ts': [1, OWN],
  'commands/repo-ownership-params.ts': [1, NAMES],
  'commands/repo-sync-display.ts': [3, CLEANED],
  'commands/repo-sync-helpers.ts': [12, MADE_CLEAN],
  'commands/repo-sync.ts': [2, MADE_CLEAN],
  'commands/repo-tunnel.ts': [1, OWN],
  'commands/subscription-proxy-token.ts': [1, ANSWER],
  'commands/term.ts': [5, ANSWER],
  'commands/update.ts': [4, OWN],
  'commands/vscode.ts': [2, OWN],
  'fatal-errors.ts': [1, CLEANED],
  'index.ts': [1, OWN],
  'remote/ssh/connection.ts': [1, OWN],
  'services/account/account-client.ts': [1, OWN],
  'services/account/delete-approval.ts': [1, MADE_CLEAN],
  'services/account/terms-answers.ts': [1, OWN],
  'services/account/terms.ts': [1, OWN],
  'services/account/token-ip-rebind.ts': [3, OWN],
  'services/config/config-resources.ts': [1, OWN],
  'services/config/stored-key-consent.ts': [2, OWN],
  'services/core/names-on-stdout.ts': [2, NAMES],
  'services/core/output.ts': [2, CLEANED],
  'services/core/progress-output.ts': [2, SELF],
  'services/core/request-context.ts': [5, SELF],
  'services/executor/daemon/client.ts': [2, CLEANED],
  'services/executor/detached-execution.ts': [5, CLEANED],
  'services/executor/job-client.ts': [1, CLEANED],
  'services/executor/job-remote.ts': [9, CLEANED],
  'services/executor/job-resume-hint.ts': [1, OWN],
  'services/executor/ops-executor.ts': [3, LOCAL],
  'services/executor/output-lines.ts': [1, CLEANED],
  'services/executor/proxy-command.ts': [7, CLEANED],
  'services/executor/proxy-trace.ts': [1, OWN],
  'services/executor/renet-output.ts': [7, CLEANED],
  'services/executor/stderr-pump.ts': [4, CLEANED],
  'services/feedback/hint.ts': [1, OWN],
  'services/forensics/machine-steps.ts': [2, LOCAL],
  'services/jobs/finished-notice.ts': [1, OWN],
  'services/jobs/remote-deps.ts': [1, OWN],
  'services/jobs/run-job-live.ts': [1, CLEANED],
  'services/preview/deps.ts': [1, OWN],
  'services/renet/machine-bootstrap.ts': [1, CLEANED],
  'services/repo/machine-words.ts': [1, CLEANED],
  'services/repo/repo-key-deployment.ts': [5, CLEANED],
  'services/server/deps.ts': [2, LOCAL],
  'services/telemetry/telemetry-question.ts': [2, OWN],
  'services/update/background-updater.ts': [2, OWN],
  'utils/command-policy.ts': [1, MADE_CLEAN],
  'utils/debug.ts': [1, OWN],
  'utils/errors.ts': [1, DOCUMENT],
  'utils/local-execution-failures.ts': [2, CLEANED],
  'utils/prompt.ts': [1, OWN],
  'utils/relayed-ask.ts': [1, MADE_CLEAN],
  'utils/region-prompt.ts': [1, OWN],
  'utils/server-prompts.ts': [1, OWN],
  'utils/spinner.ts': [2, CLEANED],
  'warmup.ts': [1, DOCUMENT],
};

function sources(): string[] {
  return readdirSync(SRC, { recursive: true, encoding: 'utf-8' })
    .map((file) => file.replaceAll('\\', '/'))
    .filter(
      (file) =>
        file.endsWith('.ts') && !/(?:^|\/)__tests__\/|\.test\.ts$|\.generated\.ts$/.test(file)
    );
}

/** The code alone: a comment that names a write is none. */
const code = (text: string): string => text.replaceAll(/\/\*[\s\S]*?\*\/|^\s*\/\/.*$/gm, '');

it('every direct write to the terminal is listed with its reason', () => {
  const found = Object.fromEntries(
    sources()
      .map(
        (file) =>
          [
            file,
            code(readFileSync(path.join(SRC, file), 'utf-8')).match(WRITE)?.length ?? 0,
          ] as const
      )
      .filter(([, count]) => count > 0)
  );
  expect(found).toEqual(
    Object.fromEntries(Object.entries(LISTED).map(([file, [count]]) => [file, count]))
  );
});

it('a file that says it cleans has the functions for it', () => {
  const without = Object.entries(LISTED)
    .filter(([, [, why]]) => why === CLEANED)
    .map(([file]) => file)
    .filter((file) => !readFileSync(path.join(SRC, file), 'utf-8').includes("/foreign-text.js'"));
  expect(without).toEqual([]);
});
