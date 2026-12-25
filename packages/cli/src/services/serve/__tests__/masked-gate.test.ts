/** The gate of a form's command: who judges it reads no secret, and a yes stays tied to the exact command. */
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
  await gate.hold({ command } as GuardCall);
  expect(JSON.stringify(seen)).not.toContain(SECRET);
  expect(JSON.stringify(seen)).toContain('mysql -p__redacted__ -e');
  gate.takeGrant(command);
  expect(takeGrant).toHaveBeenCalledWith(command);
});
