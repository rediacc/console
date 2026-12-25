/**
 * A repeated `machine provision` or `cluster create` can plan the replacement of a server that exists (finding
 * #dc29a962). The executor reads the plan first, and applies that one or nothing.
 */

import { existsSync } from 'node:fs';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TofuExecutor } from '../executor.js';

let dir: string;
let before: string | undefined;

/** A stand-in for tofu: it logs its calls, writes the plan file and shows the plan given here. */
async function given(changes: Record<string, string[]>): Promise<void> {
  const plan = {
    resource_changes: Object.entries(changes).map(([address, actions]) => ({
      address,
      change: { actions },
    })),
  };
  await writeFile(join(dir, 'plan.json'), JSON.stringify(plan));
}

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'tofu-apply-'));
  const script = `#!/bin/sh
[ "$1" = version ] && { echo "OpenTofu v1.9.0"; exit 0; }
echo "$*" >> "${dir}/calls"
case "$1" in
  plan) touch "${dir}/rdc.tfplan" ;;
  show) cat "${dir}/plan.json" ;;
esac
`;
  await writeFile(join(dir, 'tofu'), script);
  await chmod(join(dir, 'tofu'), 0o755);
  before = process.env.REDIACC_TOFU;
  process.env.REDIACC_TOFU = join(dir, 'tofu');
  process.env.TF_PLUGIN_CACHE_DIR = dir;
});
afterEach(async () => {
  if (before === undefined) delete process.env.REDIACC_TOFU;
  else process.env.REDIACC_TOFU = before;
  delete process.env.TF_PLUGIN_CACHE_DIR;
  await rm(dir, { recursive: true, force: true });
});

const apply = () => new TofuExecutor(dir).apply((lost) => `would lose ${lost}`);
const calls = () => readFile(join(dir, 'calls'), 'utf8');

describe.skipIf(process.platform === 'win32')('TofuExecutor.apply', () => {
  it.each([
    ['replace', ['delete', 'create']],
    ['replace, new one first', ['create', 'delete']],
    ['delete', ['delete']],
  ])('refuses a plan that would %s a server', async (_what, actions) => {
    await given({ 'linode_instance.machine': actions, 'linode_firewall.machine': ['update'] });
    await expect(apply()).rejects.toMatchObject({
      exitCode: 12,
      message: 'would lose linode_instance.machine',
    });
    expect(await calls()).not.toMatch(/^apply/m);
    expect(existsSync(join(dir, 'rdc.tfplan'))).toBe(false);
  });

  it('control: applies the plan it read when that only adds, updates or keeps', async () => {
    await given({ a: ['create'], b: ['update'], c: ['no-op'], d: ['read'] });
    await apply();
    expect(await calls()).toContain(`apply -auto-approve -input=false ${dir}/rdc.tfplan`);
    expect(existsSync(join(dir, 'rdc.tfplan'))).toBe(false);
  });
});
