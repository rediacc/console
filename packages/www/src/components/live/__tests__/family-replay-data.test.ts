import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { WireEvent } from '@rediacc/shared/cli-contract/wire';
import { describe, expect, it } from 'vitest';
import { sampleChats } from '../../../data/sample-chats';
import {
  fixtureFileOf,
  inventRunData,
  isReplayFamily,
  paceOf,
  pickConsoleStrings,
  pickScenario,
  pickStepLabels,
  stepLabelKey,
  stepNamesOf,
} from '../family-replay-data';
import { firstCallIdOf } from '../live-sequence';

const FIXTURES = fileURLToPath(
  new URL(
    '../../../../../../private/account/ui/src/run-animations/families/fixtures/',
    import.meta.url
  )
);

const plan: WireEvent = { type: 'run_planned', steps: ['ssh_connect', 'cow_reflink'] };

describe('pickScenario', () => {
  const all = ['pending', 'active', 'succeeded', 'cancelled'];
  const withEvents = (s: string) => s !== 'cancelled';

  it('keeps the scenario asked for when it has events', () => {
    expect(pickScenario(all, 'active', withEvents)).toBe('active');
  });

  it('falls back to succeeded, then default, for a missing or frame-only scenario', () => {
    expect(pickScenario(all, 'cancelled', withEvents)).toBe('succeeded');
    expect(pickScenario(['default'], 'succeeded', () => true)).toBe('default');
  });

  it('takes any scenario with events, and none when no scenario has any', () => {
    expect(pickScenario(['odd'], 'succeeded', () => true)).toBe('odd');
    expect(pickScenario(['odd'], 'succeeded', () => false)).toBeUndefined();
  });
});

describe('step names and labels', () => {
  it('lists planned and started steps once, in first-seen order', () => {
    const events: WireEvent[] = [
      plan,
      { type: 'step_start', name: 'ssh_connect' },
      { type: 'step_start', name: 'preseed', parent: 'transfer' },
      { type: 'result', data: { ok: true } },
    ];
    expect(stepNamesOf(events)).toEqual(['ssh_connect', 'cow_reflink', 'preseed']);
  });

  it('uses the console catalog key convention', () => {
    expect(stepLabelKey('ssh_connect')).toBe('stepLabelSshConnect');
    expect(stepLabelKey('backup-push')).toBe('stepLabelBackupPush');
  });

  it('picks only the labels of the given steps that exist', () => {
    const catalog = { stepLabelSshConnect: 'SSH connect', stepLabelOther: 'Other', title: 'x' };
    expect(pickStepLabels(catalog, ['ssh_connect', 'cow_reflink'])).toEqual({
      ssh_connect: 'SSH connect',
    });
  });
});

describe('pickConsoleStrings', () => {
  const catalog = {
    'animations.cowClone.source': 'Source',
    'animations.transfer.source': 'Source',
    'animations.cmd.repo-fork.end.succeeded': 'Forked',
    runStateSucceeded: 'Succeeded',
    runStateRunning: 'Running',
    runLeftBehind: 'Left behind',
    runAnimationSteps_other: '{{count}} steps',
    stepLabelSshConnect: 'SSH connect',
    stepList: { retryFromHere: 'Retry from here', other: 'x' },
    unrelated: 'x',
  };

  it("keeps the family's own keys and the shared host keys, nothing else", () => {
    expect(pickConsoleStrings(catalog, ['cow-clone'])).toEqual({
      'animations.cowClone.source': 'Source',
      runStateSucceeded: 'Succeeded',
      runLeftBehind: 'Left behind',
      runAnimationSteps_other: '{{count}} steps',
      stepList: { retryFromHere: 'Retry from here' },
    });
  });

  it('adds each family asked for', () => {
    const picked = pickConsoleStrings(catalog, ['cow-clone', 'backup-vault', 'transfer']);
    expect(picked['animations.transfer.source']).toBe('Source');
    expect(picked['animations.cmd.repo-fork.end.succeeded']).toBeUndefined();
  });
});

describe('inventRunData', () => {
  const events: WireEvent[] = [
    plan,
    { type: 'run_data', key: 'guid', value: '87fed63a' },
    { type: 'run_data', key: 'parent', value: 'mail' },
    { type: 'run_data', key: 'bytes', value: 3 },
    { type: 'result', data: { state: 'succeeded' } },
  ];

  it('replaces named values, drops unnamed text and keeps numbers', () => {
    const out = inventRunData(events, { parent: 'billing-api' });
    const data = out.filter((e) => e.type === 'run_data').map((e) => [e.key, e.value]);
    expect(data).toEqual([
      ['parent', 'billing-api'],
      ['bytes', 3],
    ]);
  });

  it('reports invented names right after the plan, so labels never change mid-run', () => {
    const late: WireEvent[] = [
      plan,
      { type: 'step_start', name: 'cow_reflink' },
      { type: 'run_data', key: 'fork', value: 'mail:falcon' },
      { type: 'run_data', key: 'bytes', value: 3 },
      { type: 'result', data: { state: 'succeeded' } },
    ];
    const out = inventRunData(late, { fork: 'billing-api:upgrade-test', bytes: 9 });
    expect(out[1]).toEqual({ type: 'run_data', key: 'fork', value: 'billing-api:upgrade-test' });
    expect(out.filter((e) => e.key === 'fork')).toHaveLength(1);
    // An invented number keeps its place: a family may read it as an arrival.
    expect(out[3]).toMatchObject({ type: 'run_data', key: 'bytes', value: 9 });
  });

  it('adds keys the stream never reports right after its plan', () => {
    const out = inventRunData(events, { source: 'fra-1' });
    expect(out[0]).toBe(plan);
    expect(out[1]).toEqual({ type: 'run_data', key: 'source', value: 'fra-1' });
    expect(out.at(-1)?.type).toBe('result');
  });

  it('never lets a fixture name through without data', () => {
    const out = inventRunData(events);
    expect(out.some((e) => typeof e.value === 'string')).toBe(false);
  });
});

describe('paceOf', () => {
  it('fits a stream into the total, inside the bounds', () => {
    expect(paceOf(21, 5000, 250, 900)).toBe(250);
    expect(paceOf(11, 5000, 250, 900)).toBe(500);
    expect(paceOf(3, 5000, 250, 900)).toBe(900);
    expect(paceOf(1, 5000, 250, 900)).toBe(900);
  });
});

describe('sample chats and their runs', () => {
  it('every chat plays a family the site draws, from a fixture file that exists', () => {
    for (const chat of sampleChats) {
      expect(isReplayFamily(chat.family), chat.id).toBe(true);
      const base = `${FIXTURES}${chat.family}/${fixtureFileOf(chat.fixture)}`;
      expect(fs.existsSync(`${base}.json`) || fs.existsSync(`${base}.ts`), base).toBe(true);
    }
  });

  it('the home tabs play fixtures that exist', () => {
    for (const [family, fixture] of [
      ['cow-clone', 'repo-fork.json'],
      ['backup-vault', 'frames.ts'],
      ['transfer', 'succeeded.json'],
    ]) {
      expect(fs.existsSync(`${FIXTURES}${family}/${fixture}`), `${family}/${fixture}`).toBe(true);
    }
  });

  it("finds each chat's first command row", () => {
    const ids = sampleChats.map((chat) => firstCallIdOf(chat.messages));
    expect(ids.every((id) => typeof id === 'string')).toBe(true);
    expect(firstCallIdOf([{ role: 'user', text: 'hi' }])).toBeUndefined();
  });
});
