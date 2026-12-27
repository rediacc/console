/** The domain of a machine from the chat: a form with the passkey, the token never read by the model, and no way round the form. */
import { runNeedsApproval } from '@rediacc/shared/auth';
import { getCommand } from '@rediacc/shared/cli-contract';
import { listProxyTools } from '@rediacc/shared/mcp/registry';
import { describe, expect, it } from 'vitest';
import { FORM_PERMIT_LIST } from '../form-tool.js';

describe.each(['machine infra set', 'machine infra push'])('%s', (pathKey) => {
  const command = getCommand(pathKey);
  if (!command) throw new Error(`${pathKey} is no command`);

  it('stands on a form, and each run needs the passkey', () => {
    expect(FORM_PERMIT_LIST.has(pathKey)).toBe(true);
    expect(runNeedsApproval(command, { params: {}, positionals: { machine: 'm1' } })).toBe(true);
  });

  it('is no tool, for the chat and for connected programs alike', () => {
    expect(command.mcpExcludeReason).toBeTruthy();
    expect(listProxyTools().map((tool) => tool.command)).not.toContain(pathKey);
  });
});

it('the token is a hidden field, which a form never carries filled in', () => {
  const token = getCommand('machine infra set')?.options.find(
    ({ long }) => long === 'cf-dns-token'
  );
  expect(token?.sensitive).toBe(true);
});
