/**
 * The gate of a form's command: who judges it reads no secret, and a yes stays tied to the exact command. If the grant were
 * looked up by the masked text, two commands that differ only in the hidden value would look the same, and the yes for
 * one would run the other.
 */
import { expect, it, vi } from 'vitest';
import type { AiToolGate, GuardCall } from '../../ai/guards/pipeline.js';
import { maskedGate } from '../ai-chat-tools.js';

const SECRET = 'hunter2-hunter2';
const command = {
  pathKey: 'repo exec',
  positionals: { ref: 'shop:test' },
  params: { cmd: `mysql -p${SECRET} -e "select 1"` },
};

it('masks a known value for the hold, and hands the grant the command as it was typed', async () => {
  const seen: unknown[] = [];
  const takeGrant = vi.fn(() => false);
  const hold = vi.fn((call: GuardCall) => {
    seen.push(call.command);
    return Promise.resolve(null);
  });
  const gate = maskedGate({ takeGrant, hold } as unknown as AiToolGate, [SECRET]);
  await gate.hold({ command } as unknown as GuardCall);
  expect(JSON.stringify(seen)).not.toContain(SECRET);
  expect(JSON.stringify(seen)).toContain('mysql -p__redacted__ -e');
  gate.takeGrant(command);
  expect(takeGrant).toHaveBeenCalledWith(command);
});

it.each(['fixHold', 'unasked'] as const)(
  'masks a known value for %s too, and leaves the call out where the gate has none',
  async (name) => {
    const seen = vi.fn((_call: GuardCall) => Promise.resolve(null));
    const takeGrant = () => false;
    const hold = () => Promise.resolve(null);
    const inner = { takeGrant, hold, [name]: seen } as unknown as AiToolGate;
    const gate = maskedGate(inner, [SECRET]);
    await gate[name]?.({ command } as unknown as GuardCall);
    expect(seen).toHaveBeenCalledTimes(1);
    const shown = JSON.stringify(seen.mock.calls[0]?.[0]);
    expect(shown).not.toContain(SECRET);
    expect(shown).toContain('mysql -p__redacted__ -e');
    expect(
      maskedGate({ takeGrant, hold } as unknown as AiToolGate, [SECRET])[name]
    ).toBeUndefined();
  }
);

it('the yes for one password never runs the same command with another', () => {
  const other = 'other-secret-value';
  const twin = { ...command, params: { cmd: command.params.cmd.replace(SECRET, other) } };
  const takeGrant = (asked: typeof command) => asked.params.cmd === command.params.cmd;
  const gate = maskedGate({ takeGrant } as unknown as AiToolGate, [SECRET, other]);
  expect(gate.takeGrant(twin)).toBe(false);
  expect(gate.takeGrant(command)).toBe(true);
});
