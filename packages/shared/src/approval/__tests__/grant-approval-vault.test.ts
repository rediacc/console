/** Only a person in their own terminal switches the vault off or gives its key away: no connected AI can even ask. */
import { describe, expect, it } from 'vitest';
import { CLI_CONTRACT, getCommand } from '../../cli-contract/index.js';
import { grantMayAsk } from '../grant-approval.js';

const nothing = { params: {}, positionals: {} };

describe('the vault and an outside AI', () => {
  it('no command of the vault that changes something can be put to the person', () => {
    const changing = CLI_CONTRACT.commands.filter(
      ({ pathKey, severity }) => pathKey.startsWith('vault ') && severity !== 'none'
    );
    expect(changing.map(({ pathKey }) => pathKey)).toContain('vault disable');
    const asked = changing.filter((entry) => grantMayAsk(entry, nothing).ok);
    expect(asked.map(({ pathKey }) => pathKey)).toEqual([]);
  });

  it('control: stopping a copy can still be asked for', () => {
    const run = { params: {}, positionals: { ref: 'shop:test' } };
    expect(grantMayAsk(getCommand('repo down'), run)).toEqual({ ok: true });
  });
});
