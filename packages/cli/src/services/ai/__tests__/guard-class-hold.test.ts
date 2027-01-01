/**
 * What the signed table calls irreversible waits for the person in every mode, whatever severity the command has, and
 * nothing that waited before runs because of it.
 */
import { CLI_CONTRACT } from '@rediacc/shared/cli-contract';
import type { DecisionTarget } from '@rediacc/shared/policy';
import { describe, expect, it } from 'vitest';
import { autonomyHold, riskOf } from '../autonomy.js';

const { commands } = CLI_CONTRACT;
const MODES = ['ask', 'auto', 'skip'] as const;
const MACHINE = { subject: 'machine-a' } as DecisionTarget;
const COPY = { repo: { name: 'shop:test', state: 'fork' } } as DecisionTarget;
type Command = (typeof commands)[number];

const held = async (entry: Command, target: DecisionTarget, over: { preview?: boolean } = {}) => {
  const risk = riskOf({ ...entry, preview: over.preview === true, target, params: {} });
  const holds = await Promise.all(
    MODES.map((mode) =>
      // The most a conversation can grant: a permission not to ask, and a judge that allows.
      autonomyHold({
        mode,
        risk,
        pathKey: entry.pathKey,
        allowed: true,
        judge: () => Promise.resolve(true),
      })
    )
  );
  return holds.every((hold) => hold !== null);
};
const irreversible = commands.filter(({ reversibility }) => reversibility?.class === 'X');

describe('a command of class X', () => {
  it('waits in every mode, on a machine and on a copy', async () => {
    expect(irreversible.length).toBeGreaterThan(10);
    for (const entry of irreversible) {
      expect(await held(entry, MACHINE), entry.pathKey).toBe(true);
      expect(await held(entry, COPY), entry.pathKey).toBe(true);
    }
  });

  it('is told by its class, not by its severity: redeeming a code is one, as buying a server is', () => {
    const severityOf = (path: string) => irreversible.find((c) => c.pathKey === path)?.severity;
    expect(severityOf('plan redeem')).toBe('caution');
    expect(severityOf('machine provision')).toBe('destructive');
  });

  it('control: its preview runs, and a change that can be undone follows the mode', async () => {
    const [entry] = irreversible;
    expect(await held(entry as Command, MACHINE, { preview: true })).toBe(false);
    const undoable = commands.find(
      ({ severity, reversibility }) => severity === 'caution' && reversibility?.class === 'U'
    );
    expect(await held(undoable as Command, COPY)).toBe(false);
  });

  it('nothing that waited for its severity runs because of its class', async () => {
    const destructive = commands.filter(({ severity }) => severity === 'destructive');
    for (const entry of destructive) expect(await held(entry, COPY), entry.pathKey).toBe(true);
  });
});
