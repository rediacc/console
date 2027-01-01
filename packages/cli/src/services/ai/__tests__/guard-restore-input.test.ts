import { getCommand } from '@rediacc/shared/cli-contract';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { describe, expect, it } from 'vitest';
import type { GuardCall } from '../guards/pipeline.js';
import { RESTORE_INPUT, restoreInputStop } from '../guards/restore-input.js';

const guid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const repo = (n: number) => ({
  grand: 'latest',
  placement: { machine: 'm1' },
  tags: { latest: { repositoryGuid: guid(n) } },
});
const CONFIG = {
  resources: {
    machines: { m1: {}, m2: {} },
    repositories: {
      nextcloud: repo(1),
      'shop-restored': repo(2),
      shop: repo(3),
      bao: {
        ...repo(4),
        tags: {
          latest: { repositoryGuid: guid(4) },
          work: { repositoryGuid: guid(5), grandGuid: guid(4), parentGuid: guid(4) },
        },
      },
    },
  },
} as unknown as RdcConfig;
const ID = '20261205T030000Z-ae65c04967f9b48e';

function stop(ref: string, params: Record<string, unknown> = {}, pathKey = 'backup restore') {
  const command = { pathKey, params, positionals: { 'artifact-ref': ref } };
  return restoreInputStop({
    entry: getCommand(pathKey),
    command,
    config: CONFIG,
  } as unknown as GuardCall);
}
/** The input a refusal tells the model to send. */
const offered = (answer: ReturnType<typeof stop>) =>
  JSON.parse(/\{.*\}/.exec(String(answer?.reason))?.[0] ?? 'null');

describe('a restore the command would refuse', () => {
  it('gets every change and the whole input at once', () => {
    const answer = stop(`nextcloud:${ID}`, { up: true });
    expect(answer).toMatchObject({ verdict: 'refused', code: RESTORE_INPUT });
    expect(offered(answer)).toEqual({
      'artifact-ref': 'nextcloud@m1',
      at: ID,
      machine: 'm1',
      as: 'nextcloud-restored',
      up: true,
    });
  });

  it.each([
    ['a tag before the id', `nextcloud:latest:${ID}`, 'nextcloud:latest@m1'],
    ['an id after the place', `nextcloud@m1:${ID}`, 'nextcloud@m1'],
    ['no place', 'nextcloud', 'nextcloud@m1'],
    ['an id in the place', `nextcloud@${ID}`, 'nextcloud@m1'],
    ['an id between name and place', `nextcloud@${ID}@m1`, 'nextcloud@m1'],
  ])('reads %s', (_case, ref, artifact) => {
    expect(offered(stop(ref, { machine: 'm2' }))['artifact-ref']).toBe(artifact);
  });

  it('keeps what the model had right, and never offers a name that exists', () => {
    const input = offered(stop('shop@m1', { at: ID, machine: 'm2' }));
    expect(input).toEqual({
      'artifact-ref': 'shop@m1',
      at: ID,
      machine: 'm2',
      as: 'shop-restored-2',
    });
  });

  it('takes what a restore of files cannot have out of the input, which the command accepts then', () => {
    // W7: the refusal offered `as` and `up` beside `path`, and the command refused exactly that input.
    const answer = stop(`nextcloud@${ID}`, { path: 'config/config.php', as: 'rescue', up: true });
    expect(offered(answer)).toEqual({
      'artifact-ref': 'nextcloud@m1',
      at: ID,
      path: 'config/config.php',
    });
    expect(answer?.reason).toMatch(/`as`, `up` .* `path`/);
    expect(answer?.reason).not.toContain('another name');
    const { 'artifact-ref': ref, ...params } = offered(answer);
    expect(stop(ref, params)).toBeNull();
    const datastore = stop('nextcloud@m1', { at: ID, path: 'x', datastore: 'd1' });
    expect(offered(datastore)).not.toHaveProperty('datastore');
  });

  it('accepts the input it offers', () => {
    const { 'artifact-ref': ref, ...params } = offered(stop(`nextcloud:${ID}`));
    expect(stop(ref, params)).toBeNull();
  });
});

it('says to ask on a card when the live repository may be what the user wants replaced', () => {
  const answer = stop('shop@m1', { at: ID, machine: 'm1' });
  expect(answer?.reason).toMatch(/replace the live one.*ask_user/);
  // The live name given as the new one is the same wish; without the hint the model told the user to
  // delete the live one first (q115).
  const same = stop('shop@m1', { at: ID, machine: 'm1', as: 'shop' })?.reason ?? '';
  expect(same).toMatch(/replace the live one.*ask_user/);
  expect(same).toContain('never advise to delete it');
  // Another name was given: there is nothing to replace.
  expect(stop('shop@m1', { at: ID, as: 'copy' })?.reason ?? '').not.toContain('ask_user');
});

describe('which backup a restore takes', () => {
  it.each(['2026-12-05T00:00:00Z', '2026-12-05', 'yesterday'])(
    'is named by its id and not by the time %s, which would pick an earlier one in silence',
    (at) => {
      const answer = stop('shop@m1', { at, machine: 'm1', as: 'copy' });
      expect(answer?.code).toBe('RESTORE_INPUT');
      expect(answer?.reason).toMatch(/snapshot id from backup_manifests, never a time/);
      expect(answer?.reason).toMatch(/say so first when that day has none/);
      expect(answer?.reason).not.toContain(at);
    }
  );

  it('control: the newest one, without `at`, and one by its id pass', () => {
    expect(stop('nextcloud@m1', { machine: 'm1', as: 'copy' })).toBeNull();
    expect(stop('nextcloud@m1', { at: ID, machine: 'm1', as: 'copy' })).toBeNull();
  });
});

describe('a restore that can run', () => {
  it('passes, a restore of files beside the live repo included', () => {
    expect(stop('nextcloud@m1', { at: ID, machine: 'm1', as: 'copy' })).toBeNull();
    expect(stop('nextcloud@m1', { at: ID, path: '/data/x' })).toBeNull();
  });

  it('leaves another command, and a repo the config does not hold, to their own checks', () => {
    expect(stop('nextcloud', {}, 'backup verify')).toBeNull();
    expect(stop('unknown')).toBeNull();
    expect(stop('shop@m9')).toBeNull();
    expect(stop('*')).toBeNull();
  });
});

describe('a fork that should run on another machine', () => {
  it('names the one command for it, and never a new name for a restore', () => {
    const answer = stop('bao:work@m2', { machine: 'm2', as: 'bao-restored', up: true });
    expect(answer).toMatchObject({ verdict: 'refused', code: RESTORE_INPUT });
    expect(offered(answer)).toEqual({ ref: 'bao:work', tag: 'work', to: 'm2', up: true });
    expect(answer?.reason).toContain('repo_fork');
    expect(answer?.reason).not.toContain('-restored');
  });

  it('control: an original, one backup of a day, single files, and the machine it is on stay a restore', () => {
    expect(stop('bao@m1', { machine: 'm2', as: 'bao-two' })).toBeNull();
    expect(stop('bao:work@m1', { machine: 'm2', as: 'bao-two', at: ID })).toBeNull();
    expect(stop('bao:work@m1', { machine: 'm2', path: 'notes.txt' })).toBeNull();
    expect(stop('bao:work@m1', { machine: 'm1', as: 'bao-two' })).toBeNull();
  });
});
