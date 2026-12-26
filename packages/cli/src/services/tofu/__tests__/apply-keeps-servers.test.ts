/**
 * A repeated `machine provision` or `cluster create` can plan the loss of a server that exists (finding #dc29a962): its
 * replacement, or an update the provider makes by installing it anew. The plan is judged, and that plan is applied.
 */

import { readdirSync } from 'node:fs';
import { chmod, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ProviderMapping } from '../../../types/index.js';
import { TofuExecutor } from '../executor.js';
import {
  assertPlanKeepsServers,
  changesOf,
  judgePlan,
  type ResourceChange,
} from '../plan-judge.js';
import providerRegistry from '../provider-registry.json' with { type: 'json' };
import updateRules from '../provider-update-rules.json' with { type: 'json' };

const registry = providerRegistry as unknown as Record<string, ProviderMapping>;
const mappingOf = (source: string): ProviderMapping => ({ ...registry[source], source });

const change = (
  type: string,
  actions: string[],
  before: Record<string, unknown> | null = null,
  after: Record<string, unknown> | null = null,
  later: Record<string, unknown> = {}
): ResourceChange => ({
  address: `${type}.machine`,
  type,
  change: { actions, before, after, after_unknown: later },
});

describe('judgePlan', () => {
  const contabo = mappingOf('contabo/contabo');
  const update = (before: object, after: object, later = {}) =>
    judgePlan(
      [change('contabo_instance', ['update'], { ...before }, { ...after }, later)],
      contabo
    );
  const nothing = { lost: [], unknown: [], asked: [] };

  it.each([
    ['replace', ['delete', 'create']],
    ['replace, the new one first', ['create', 'delete']],
    ['delete', ['delete']],
  ])('calls a server lost that the plan would %s', (_what, actions) => {
    expect(judgePlan([change('contabo_instance', actions)], contabo).lost).toEqual([
      'contabo_instance.machine',
    ]);
  });

  it('calls it lost when an update changes the image, the keys or the first-boot data', () => {
    const lost = (name: string) => [`contabo_instance.machine (${name})`];
    expect(update({ image_id: 'a' }, { image_id: 'b' }).lost).toEqual(lost('image_id'));
    expect(update({ ssh_keys: [1] }, { ssh_keys: [2] }).lost).toEqual(lost('ssh_keys'));
    expect(update({ user_data: null }, { user_data: 'x' }).lost).toEqual(lost('user_data'));
    // A key that is made in the same run: its id is not known yet.
    expect(update({ ssh_keys: [1] }, {}, { ssh_keys: true }).lost).toEqual(lost('ssh_keys'));
  });

  it('asks about any other change of a server, and passes a new name', () => {
    const size = { product_id: 'V45', display_name: 'a' };
    expect(update(size, { ...size, product_id: 'V46' })).toEqual({
      ...nothing,
      asked: ['contabo_instance.machine (product_id)'],
    });
    // Computed attributes are unknown in every update, one of the reinstalling ones too.
    const later = { ip_config: true, user_data: true };
    expect(update(size, { ...size, display_name: 'b' }, later)).toEqual(nothing);
    const secret = change('contabo_secret', ['update'], { v: 1 }, { v: 2 });
    const added = [change('contabo_instance', ['create']), change('x', ['no-op'])];
    expect(judgePlan([secret, ...added], contabo)).toEqual(nothing);
  });

  it('knows of a custom provider only what its config names', () => {
    const custom = { ...contabo, source: 'acme/cloud' };
    const judge = (name: string, type = 'contabo_instance') =>
      judgePlan([change(type, ['update'], { [name]: 'a' }, { [name]: 'b' })], custom);
    const server = (name: string) => [`contabo_instance.machine (${name})`];
    expect(judge('user_data')).toEqual({ ...nothing, unknown: server('user_data') });
    expect(judge('image_id')).toEqual({ ...nothing, lost: server('image_id') });
    expect(judge('ssh_keys')).toEqual({ ...nothing, lost: server('ssh_keys') });
    expect(judge('product_id')).toEqual({ ...nothing, asked: server('product_id') });
    // The only change is a value nobody knows before the apply.
    const later = (values: object, unknown: object) =>
      judgePlan(
        [change('contabo_instance', ['update'], { ...values }, { ...values }, { ...unknown })],
        custom
      );
    expect(later({}, { boot_script_id: true })).toEqual({
      ...nothing,
      unknown: server('boot_script_id'),
    });
    expect(later({}, { image_id: true })).toEqual({ ...nothing, lost: server('image_id') });
    expect(later({}, { ip_config: true })).toEqual(nothing);
    // Controls: a new name, another resource such as the firewall, and an addition.
    expect(judge('display_name')).toEqual(nothing);
    expect(judge('rules', 'acme_firewall')).toEqual(nothing);
    expect(judgePlan([change('contabo_instance', ['create'])], custom)).toEqual(nothing);
  });

  it('tells an unknown the config causes from one the provider computes', () => {
    // As `tofu show -json` prints it: the config of the server sets these attributes, two of them by reference.
    const expressions = {
      display_name: { constant_value: 'b' },
      ssh_keys: { references: ['acme_key.machine.id'] },
      network_id: { references: ['acme_network.machine.id'] },
    };
    const plan = (after: object, later: object) => ({
      resource_changes: [
        change('contabo_instance', ['update'], { display_name: 'a' }, { ...after }, { ...later }),
      ],
      configuration: {
        root_module: { resources: [{ address: 'contabo_instance.machine', expressions }] },
      },
    });
    const computed = { id: true, status: true, created_at: true, ip_config: true };
    for (const source of ['acme/cloud', 'contabo/contabo']) {
      const mapping = { ...contabo, source };
      const judge = (after: object, later: object) =>
        judgePlan(changesOf(plan(after, later)), mapping);
      expect(judge({ display_name: 'b' }, computed), source).toEqual(nothing);
      expect(judge({ display_name: 'a' }, { ...computed, ssh_keys: true }), source).toEqual({
        ...nothing,
        lost: ['contabo_instance.machine (ssh_keys)'],
      });
      const network = judge({ display_name: 'a' }, { ...computed, network_id: true });
      const list = source === 'acme/cloud' ? 'unknown' : 'asked';
      expect(network, source).toEqual({
        ...nothing,
        [list]: ['contabo_instance.machine (network_id)'],
      });
    }
  });

  it('every provider of the table has a row, with its image and its keys in it', () => {
    const rules = updateRules as Record<string, string[]>;
    const sources = Object.keys(registry).filter((source) => source.includes('/'));
    expect(new Set(Object.keys(rules))).toEqual(new Set(sources));
    for (const source of sources) {
      const { imageAttr, sshKey } = registry[source];
      expect(rules[source], source).toContain(imageAttr.split('.')[0]);
      // Scaleway's key attribute in the table names an address, not a key.
      if (source === 'scaleway/scaleway') continue;
      expect(rules[source], source).toContain(sshKey.attr.split('.')[0]);
    }
  });
});

describe('assertPlanKeepsServers', () => {
  const guard = (answer: boolean) => ({
    mapping: mappingOf('linode/linode'),
    lost: (r: string) => `lost ${r}`,
    unknown: (r: string) => `unknown ${r}`,
    ask: vi.fn(() => Promise.resolve(answer)),
    declined: 'declined',
  });
  const resize = [change('linode_instance', ['update'], { type: 'a' }, { type: 'b' })];

  it('asks before a resize, and stops at a no', async () => {
    const no = guard(false);
    await expect(assertPlanKeepsServers(resize, no)).rejects.toMatchObject({
      exitCode: 12,
      message: 'declined',
    });
    expect(no.ask).toHaveBeenCalledWith('linode_instance.machine (type)');
    await expect(assertPlanKeepsServers(resize, guard(true))).resolves.toBeUndefined();
  });

  it('refuses a loss without a question', async () => {
    const yes = guard(true);
    const image = change('linode_instance', ['update'], { image: 'a' }, { image: 'b' });
    await expect(assertPlanKeepsServers([...resize, image], yes)).rejects.toThrow(/^lost .*image/);
    expect(yes.ask).not.toHaveBeenCalled();
  });
});

describe.skipIf(process.platform === 'win32')('TofuExecutor.apply', () => {
  let dir: string;
  let before: string | undefined;

  // A stand-in for tofu: a plan file holds what `plan.json` said when it was made; `show` and `apply` read that file.
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'tofu-apply-'));
    const script = `#!/bin/sh
cd "${dir}"
case "$1" in
  version) echo "OpenTofu v1.9.0" ;;
  plan) cp plan.json "\${3#-out=}" ;;
  show) cat "$3" ;;
  apply) cat "$4" > applied ;;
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
  const planned = (address: string) =>
    writeFile(join(dir, 'plan.json'), JSON.stringify({ resource_changes: [{ address }] }));
  const plans = () => readdirSync(dir).filter((name) => name.endsWith('.tfplan'));

  it('applies nothing when the plan is refused, and leaves no plan behind', async () => {
    await planned('a');
    const refused = new TofuExecutor(dir).apply(() => Promise.reject(new Error('no')));
    await expect(refused).rejects.toThrow('no');
    expect(readdirSync(dir)).not.toContain('applied');
    expect(plans()).toEqual([]);
  });

  it('applies the plan it judged, whatever a second run in the folder plans meanwhile', async () => {
    await planned('first');
    let judged: ResourceChange[] = [];
    await new TofuExecutor(dir).apply(async (changes) => {
      judged = changes;
      await planned('second');
      const other = new TofuExecutor(dir).apply(() => Promise.reject(new Error('stopped')));
      await expect(other).rejects.toThrow('stopped');
    });
    expect(judged[0].address).toBe('first');
    expect(await readFile(join(dir, 'applied'), 'utf8')).toContain('first');
    expect(plans()).toEqual([]);
  });
});
