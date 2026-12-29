/**
 * The line of a command that a person is shown, and says yes to, is the line that runs: a shell reads the same words from
 * it, each whole.
 */
import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { commandLineOf } from '../ai-chat-tools.js';

/** The words that a shell makes of a line. */
function wordsOf(line: string): string[] {
  const { stdout, status } = spawnSync('sh', ['-c', `printf '%s\\0' ${line}`], {
    encoding: 'utf8',
  });
  expect(status).toBe(0);
  return stdout.split('\0').slice(0, -1);
}

describe('the line that is shown', () => {
  it.each([
    'ls -l; id',
    "echo 'a  b' && cat /etc/hosts | wc -l",
    'echo "$HOME" `id` $(id)',
    'cd /tmp\nrm -rf data',
    "it's  two  spaces",
    '# no comment > /dev/null &',
  ])('holds the command for the app as one word: %j', (cmd) => {
    const line = commandLineOf('repo_exec', { ref: 'demo:trial', cmd }) ?? '';
    expect(wordsOf(line)).toEqual(['rdc', 'repo', 'exec', 'demo:trial', cmd]);
  });

  it('stays readable where nothing needs a quote', () => {
    expect(commandLineOf('repo_up', { ref: 'shop' })).toBe('rdc repo up shop');
  });
});
