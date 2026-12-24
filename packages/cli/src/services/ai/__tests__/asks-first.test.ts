/**
 * What the portal and the contracts promise about the assistant: it asks before it changes an original, or
 * deletes a repository or a server, whatever the model writes. Every tool of the chat is tried in every mode,
 * so a new command cannot fall out of the promise unseen. A sentence in the portal may say no more than this.
 */
import { type ContractCommand, getCommand } from '@rediacc/shared/cli-contract';
import { listProxyTools } from '@rediacc/shared/mcp/registry';
import type { DecisionTarget } from '@rediacc/shared/policy';
import { describe, expect, it } from 'vitest';
import type { AiMode } from '../../serve/ai-routes.js';
import { runsUnasked } from '../approval-card.js';
import { autonomyHold, riskOf } from '../autonomy.js';

const MODES: readonly AiMode[] = ['ask', 'auto', 'skip'] as const;
const ON_ORIGINAL: DecisionTarget = {
  repo: { name: 'shop', state: 'grand' },
  machine: 'm1',
  isOpsVm: false,
};
const ON_COPY: DecisionTarget = {
  repo: { name: 'shop:test', state: 'fork' },
  machine: 'm1',
  isOpsVm: false,
};
const ON_MACHINE: DecisionTarget = { machine: 'm1', isOpsVm: false };

/** They only read the original they name: a copy of it, and a snapshot. */
const ONLY_READS = ['backup snapshot', 'repo fork'] as const;

/**
 * Known exceptions: they run with no card and are no pure reads. `backup check` restores one file to prove that
 * a snapshot opens. `machine scan-keys` stores the SSH identity of a server in the config and replaces the one
 * stored before, which a person should decide (reported 2026-12-24).
 * That changes: a replaced key will need a flag and an approval in every mode. Adjust this list with that change. No text may promise more than this list allows.
 */
const NO_CARD_AND_NO_PURE_READ = ['backup check', 'machine scan-keys'] as const;

/** What runs in a copy without a question: it can be undone, and nothing is lost by it. */
const FREE_IN_A_COPY = [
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
] as const;

const changing: ContractCommand[] = listProxyTools()
  .map((tool) => getCommand(tool.command))
  .filter((entry): entry is ContractCommand => entry !== undefined && entry.severity !== 'none');

/** Whether a call waits for the person, with everything that could free it switched on. */
async function asks(entry: ContractCommand, target: DecisionTarget, mode: AiMode) {
  const command = { pathKey: entry.pathKey, params: {}, positionals: {} };
  const risk = riskOf({
    severity: entry.severity,
    preview: false,
    target,
    readsGrandOnly: entry.readsGrandOnly === true,
    params: {},
  });
  const hold = await autonomyHold({
    mode,
    risk,
    pathKey: entry.pathKey,
    allowed: true,
    free: runsUnasked({ entry, command, target }),
    judge: () => Promise.resolve(true),
  });
  return hold !== null;
}

/** The commands of `entries` that run without a question in at least one mode. */
async function unasked(entries: readonly ContractCommand[], target: DecisionTarget) {
  const free = new Set<string>();
  for (const entry of entries) {
    for (const mode of MODES) if (!(await asks(entry, target, mode))) free.add(entry.pathKey);
  }
  return [...free].sort((a, b) => a.localeCompare(b));
}

describe('the assistant asks first', () => {
  it('has changing commands to try', () => {
    expect(changing.length).toBeGreaterThan(30);
  });

  it('before every change of an original, in every mode', async () => {
    expect(await unasked(changing, ON_ORIGINAL)).toEqual(ONLY_READS);
  });

  it('before every destructive command, on a copy and on a server too', async () => {
    const destructive = changing.filter((entry) => entry.severity === 'destructive');
    expect(destructive.map((entry) => entry.pathKey)).toEqual(
      expect.arrayContaining(['repo delete', 'machine deprovision', 'machine remove'])
    );
    expect(await unasked(destructive, ON_COPY)).toEqual([]);
    expect(await unasked(destructive, ON_MACHINE)).toEqual([]);
  });

  it('has a stated class for every tool that changes something, so a new one is judged here', () => {
    const unstated = changing.filter(
      (entry) => !['R', 'U', 'X'].includes(entry.reversibility?.class ?? '')
    );
    expect(unstated.map((entry) => entry.pathKey)).toEqual([]);
    // A tool that says it changes nothing is one the registry marks as a pure read as well.
    const claimed = listProxyTools().filter(
      (tool) => getCommand(tool.command)?.severity === 'none'
    );
    const notRead = claimed.filter((tool) => tool.annotations?.readOnlyHint !== true);
    expect(notRead.map((tool) => tool.command)).toEqual(NO_CARD_AND_NO_PURE_READ);
  });

  it('control: not before every change, so no text may promise that; a new exception is added here', () => {
    const free = changing.filter((entry) =>
      runsUnasked({
        entry,
        command: { pathKey: entry.pathKey, params: {}, positionals: {} },
        target: ON_COPY,
      })
    );
    expect(free.map((entry) => entry.pathKey).sort((a, b) => a.localeCompare(b))).toEqual(
      FREE_IN_A_COPY
    );
  });
});
