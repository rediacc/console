/** The rule for ready-made apps is in the prompt and names what exists, and the form it leads to keeps what is no target. */
import { listProxyTools } from '@rediacc/shared/mcp/registry';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SessionPrincipal } from '../../serve/sessions.js';
import { BLUEPRINT_RULE } from '../blueprint-guidance.js';
import { formBlueprints } from '../form-blueprints.js';
import { ASK_FORM_TOOL, buildFormTool } from '../form-tool.js';
import { SYSTEM_PROMPT } from '../loop.js';

afterEach(() => vi.restoreAllMocks());

describe('the rule for ready-made apps', () => {
  it('stands in the prompt, names a tool of the chat, and forbids setup files of its own', () => {
    expect(SYSTEM_PROMPT).toContain(BLUEPRINT_RULE);
    expect(listProxyTools().map(({ name }) => name)).toContain('blueprint_list');
    expect(BLUEPRINT_RULE).toMatch(/Never write a compose file, Dockerfile or docker command/);
  });
});

describe('the form of an install', () => {
  it('empties a machine that the person did not name, and keeps the name of the new repository', async () => {
    vi.spyOn(formBlueprints, 'offered').mockReturnValue(['wordpress']);
    vi.spyOn(formBlueprints, 'asksOf').mockImplementation((app) =>
      app === 'wordpress' ? [] : undefined
    );
    const defaults = { commands: { allow: ['*'] }, allowGrandRepos: true };
    const { execute } = buildFormTool({
      principal: { orgId: 'o', teamId: null, userId: 'u', orgRole: 'owner' } as SessionPrincipal,
      config: {
        ...{ schemaVersion: 3, id: 'c', version: 1, state: {}, encryption: { mode: 'plaintext' } },
        resources: { machines: { m1: { ip: '10.0.0.1', user: 'root', port: 22 } } },
        policy: { version: 1, defaults },
      },
      ...{ askForOriginals: true, knowsAsks: true },
    })[ASK_FORM_TOOL];
    const values = { app: 'wordpress', machine: 'm1', repo: 'my-blog' };
    const form = { title: 'Blog', commands: [{ pathKey: 'blueprint install', values }] };
    expect(await execute?.(form as never, {} as never)).toMatchObject({
      status: 'form_shown',
      emptied: [{ command: 0, field: 'machine' }],
    });
  });
});
