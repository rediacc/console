import { spawnSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';
import { COLLECT_SCRIPT } from '../collect-script.js';

describe('the collect script', () => {
  it('uses only docker and systemctl verbs that read', () => {
    const docker = [...COLLECT_SCRIPT.matchAll(/\$D (\w+)( \w+)?/g)].map((m) =>
      m[1] === 'image' ? `image${m[2]}` : m[1]
    );
    expect(new Set(docker)).toEqual(new Set(['info', 'ps', 'inspect', 'image inspect']));
    const systemctl = [...COLLECT_SCRIPT.matchAll(/systemctl ([a-z][\w-]*)/g)].map((m) => m[1]);
    expect(new Set(systemctl)).toEqual(new Set(['list-units', 'show']));
  });

  it('writes no file', () => {
    const targets = [...COLLECT_SCRIPT.matchAll(/\d?>{1,2}\s*(\S+)/g)].map((m) => m[1]);
    expect(targets.filter((target) => !/^(\/dev\/null|&1)/.test(target))).toEqual([]);
    expect(COLLECT_SCRIPT).not.toMatch(/\b(rm|mv|cp|tee|mktemp|touch|chmod|chown|mkdir|kill)\b/);
  });

  it.skipIf(process.platform === 'win32')('sends only the names of changed variables', () => {
    const awk = /awk '([^']+)'/.exec(COLLECT_SCRIPT)?.[1] ?? '';
    const input = [
      '"PATH=/bin"',
      '"MODE=prod"',
      '',
      '---',
      '"PATH=/bin"',
      '"MODE=CANARY"',
      '"PEM=x\\nCANARY=\\n"',
      '',
    ];
    const run = spawnSync('awk', [awk], { input: input.join('\n'), encoding: 'utf8' });
    expect(run.stdout.split('\n')).toEqual(['MODE', 'PEM', '']);
    // Every read of the environment ends in that filter.
    const reads = COLLECT_SCRIPT.split('\n').filter((line) => line.includes('.Config.Env'));
    expect(reads).toHaveLength(1);
    expect(reads[0]).toContain('| awk');
  });

  it.skipIf(process.platform === 'win32')('is valid sh', () => {
    const run = spawnSync('sh', ['-n'], { input: COLLECT_SCRIPT, encoding: 'utf8' });
    expect({ status: run.status, stderr: run.stderr }).toEqual({ status: 0, stderr: '' });
  });
});
