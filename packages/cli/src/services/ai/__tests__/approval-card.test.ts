import { AiApprovalCardSchema } from '@rediacc/shared/ai/approval-card';
import { CLI_CONTRACT, getCommand } from '@rediacc/shared/cli-contract';
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { listProxyTools } from '@rediacc/shared/mcp/registry';
import type { DecisionTarget } from '@rediacc/shared/policy';
import { describe, expect, it } from 'vitest';
import { type ApprovalCardInput, approvalCardOf, runsUnasked } from '../approval-card.js';

const guid = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const CONFIG = {
  resources: {
    machines: { m1: {} },
    repositories: {
      shop: {
        grand: 'latest',
        placement: { machine: 'm1' },
        tags: {
          latest: { repositoryGuid: guid(1) },
          test: { repositoryGuid: guid(2), grandGuid: guid(1) },
        },
      },
    },
  },
} as unknown as RdcConfig;

const repo = (state: 'grand' | 'fork' | 'unresolved'): DecisionTarget => ({
  machine: 'm1',
  repo: { name: state === 'fork' ? 'shop:test' : 'shop', state },
  isOpsVm: false,
});

function card(pathKey: string, target: DecisionTarget, over: Partial<ApprovalCardInput> = {}) {
  const entry = getCommand(pathKey);
  if (!entry) throw new Error(`no command ${pathKey}`);
  const command = { pathKey, params: {}, positionals: {} };
  const shown = approvalCardOf({ entry, command, target, config: CONFIG, userTexts: [], ...over });
  expect(AiApprovalCardSchema.parse(shown)).toEqual(shown);
  return shown;
}

describe('the level of a card', () => {
  it('is red for an original that is deleted or overwritten, with its name typed', () => {
    for (const pathKey of ['repo delete', 'repo pull', 'repo merge']) {
      expect(card(pathKey, repo('grand')), pathKey).toMatchObject({
        level: 'red',
        subject: 'original',
        name: 'shop',
        machine: 'm1',
        typedName: 'shop',
      });
    }
  });

  it('counts a repository that does not resolve as an original', () => {
    expect(card('repo delete', repo('unresolved'))).toMatchObject({
      level: 'red',
      subject: 'original',
    });
  });

  it('is orange for a copy, and names the original that stays', () => {
    const shown = card('repo delete', repo('fork'));
    expect(shown).toMatchObject({
      level: 'orange',
      subject: 'copy',
      name: 'shop:test',
      original: 'shop',
    });
    expect(shown.typedName).toBeUndefined();
  });

  it('is plain for what one command brings back, on an original too', () => {
    for (const pathKey of ['repo down', 'repo up', 'repo exec', 'backup run']) {
      expect(card(pathKey, repo('grand')).level, pathKey).toBe('plain');
    }
  });

  it('is red for a machine that is destroyed, orange for one that is only forgotten', () => {
    const target = { isOpsVm: false };
    const command = (pathKey: string) => ({ pathKey, params: {}, positionals: { name: 'm1' } });
    const gone = card('machine deprovision', target, { command: command('machine deprovision') });
    expect(gone).toMatchObject({ level: 'red', subject: 'machine', name: 'm1', typedName: 'm1' });
    const forgotten = card('machine remove', target, { command: command('machine remove') });
    expect(forgotten).toMatchObject({
      level: 'orange',
      loss: 'forgotten',
      typedName: 'm1',
      warnings: ['keeps-running'],
    });
  });

  it('falls to the strict side: every destructive command is a loss unless it is known to come back', () => {
    const plain = CLI_CONTRACT.commands
      .filter((c) => c.severity === 'destructive' && c.reversibility?.aiAccess === 'tool')
      .filter(({ pathKey, preview }) => {
        // A command that only previews by default is asked about its real run.
        const params = preview?.polarity === 'default' ? { [preview.flag]: true } : {};
        const command = { pathKey, params, positionals: {} };
        return card(pathKey, repo('grand'), { command }).level === 'plain';
      })
      .map((c) => c.pathKey);
    expect(plain.sort((a, b) => (a < b ? -1 : 1))).toEqual([
      'config field unset',
      'job cancel',
      'job dismiss',
      'job gc',
      'provider remove',
      'repo down',
    ]);
  });
});

describe('what the person should know', () => {
  const said = 'delete all copies of shop except staging';

  it('quotes their last words on a loss, and only there', () => {
    const userTexts = ['hello', said];
    expect(card('repo delete', repo('grand'), { userTexts }).said).toBe(said);
    expect(card('repo up', repo('grand'), { userTexts }).said).toBeUndefined();
    const long = card('repo delete', repo('grand'), {
      userTexts: [`${'x '.repeat(400)}delete it`],
    });
    expect(long.said).toHaveLength(300);
    expect(long.said?.endsWith('delete it')).toBe(true);
  });

  it('says that a delete makes no room for the restore that is wanted', () => {
    const restoring = new Set(['shop']);
    const wanted = card('repo delete', repo('grand'), { restoring });
    expect(wanted.warnings).toEqual(['no-room-for-restore']);
    expect(card('repo delete', repo('grand')).warnings).toBeUndefined();
    // The name of a copy is free once it is deleted.
    expect(card('repo delete', repo('fork'), { restoring }).warnings).toBeUndefined();
    expect(card('repo up', repo('grand'), { restoring }).warnings).toBeUndefined();
  });

  it('offers not to ask again for a copy only, and never for a loss or a wider door', () => {
    expect(card('repo exec', repo('fork')).dontAskFor).toBe('shop:test');
    for (const [pathKey, state] of [
      ['repo exec', 'grand'],
      ['repo delete', 'fork'],
      ['repo policy set', 'fork'],
      ['repo privilege grant', 'fork'],
    ] as const) {
      expect(card(pathKey, repo(state)).dontAskFor, `${pathKey} ${state}`).toBeUndefined();
    }
  });
});

describe('what runs in a copy without a question', () => {
  const asks = (pathKey: string, target: DecisionTarget) => {
    const entry = getCommand(pathKey);
    if (!entry) throw new Error(`no command ${pathKey}`);
    return !runsUnasked({ entry, command: { pathKey, params: {}, positionals: {} }, target });
  };

  it('is exactly what the signed table frees on a fork, but for shell commands and overwritten data', () => {
    const free = CLI_CONTRACT.commands
      .filter((c) => c.reversibility?.aiAccess === 'tool' && c.severity === 'caution')
      .filter((c) => !asks(c.pathKey, repo('fork')))
      .map((c) => c.pathKey);
    expect(free.sort((a, b) => (a < b ? -1 : 1))).toEqual([
      'backup reconcile',
      'backup repair',
      'backup restore',
      'repo checkout',
      'repo commit',
      'repo create',
      'repo fork',
      'repo migrate',
      'repo push',
      'repo up',
    ]);
  });

  it('is nothing on an original, on a repository that does not resolve, or without one', () => {
    for (const target of [repo('grand'), repo('unresolved'), { isOpsVm: false }]) {
      for (const pathKey of ['repo up', 'repo push', 'repo migrate', 'backup restore']) {
        expect(asks(pathKey, target), pathKey).toBe(true);
      }
    }
  });
});

it('covers by "don\'t ask on this copy" only what is named here, so a new command asks', () => {
  // Every changing tool, named or not: a new one that widens access must not get it by default.
  const covered = listProxyTools()
    .map((tool) => tool.command)
    .filter((pathKey) => card(pathKey, repo('fork')).dontAskFor !== undefined);
  expect(covered.sort((a, b) => a.localeCompare(b))).toEqual([
    'backup reconcile',
    'backup repair',
    'backup restore',
    'backup run',
    'backup snapshot',
    'backup undelete',
    'repo checkout',
    'repo commit',
    'repo create',
    'repo exec',
    'repo fork',
    'repo migrate',
    'repo push',
    'repo replicate',
    'repo trim',
    'repo up',
  ]);
});
