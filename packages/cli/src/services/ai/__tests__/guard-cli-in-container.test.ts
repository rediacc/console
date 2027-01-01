import { getCommand } from '@rediacc/shared/cli-contract';
import { describe, expect, it } from 'vitest';
import { CLI_IN_CONTAINER, cliInContainerStop } from '../guards/cli-in-container.js';
import type { GuardCall } from '../guards/pipeline.js';
import { targetGuard } from '../guards/target.js';

const call = (cmd: unknown, pathKey = 'repo exec') =>
  ({
    entry: getCommand(pathKey),
    command: { pathKey, params: { cmd }, positionals: { ref: 'shop' } },
    config: { resources: {} },
  }) as unknown as GuardCall;

describe('the CLI inside a container', () => {
  it.each([
    ['rdc repo gpu grant shop --device gpu0', 'rdc repo gpu grant shop --device gpu0'],
    ['cd /app && rdc repo up shop', 'rdc repo up shop'],
    ['sudo rdc machine repair m1; echo done', 'rdc machine repair m1'],
    ['/usr/local/bin/rdc repo freeze shop', 'rdc repo freeze shop'],
    ['A=1 rdc backup run | tee log', 'rdc backup run'],
    ['bash -c "rdc repo resize shop --size 50G"', 'rdc repo resize shop --size 50G'],
    ['echo $(rdc version)', 'rdc version'],
    [['rdc', 'repo', 'thaw', 'shop'], 'rdc repo thaw shop'],
  ])('%j is refused with the line for the terminal', (cmd, line) => {
    const stop = cliInContainerStop(call(cmd));
    expect(stop).toMatchObject({ verdict: 'refused', code: CLI_IN_CONTAINER });
    expect(stop?.reason).toMatch(/^Nothing ran/);
    expect(stop?.reason.endsWith(line)).toBe(true);
  });

  it.each([
    'php artisan migrate:status',
    'cat /etc/rdc.conf',
    'grep rdc /var/log/app.log',
    'echo "ask for rdc access"',
    'ls /srv/rdc/data',
    'node rdc-import.js',
  ])('control: %s runs', (cmd) => {
    expect(cliInContainerStop(call(cmd))).toBeNull();
  });

  it('is checked before the target and the policy, for this command only', async () => {
    expect(await targetGuard.check?.(call('rdc repo up shop'))).toMatchObject({
      code: CLI_IN_CONTAINER,
    });
    expect(cliInContainerStop(call('rdc repo up shop', 'repo up'))).toBeNull();
  });
});
