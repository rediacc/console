/** A call with a field its tool does not have: refused, and the refusal names what was meant and what exists. */
import { listProxyTools } from '@rediacc/shared/mcp/registry';
import { expect, it } from 'vitest';
import { prepareCall } from '../tools/request.js';

function refusalOf(tool: string, input: Record<string, unknown>): string {
  const spec = listProxyTools().find((entry) => entry.name === tool);
  if (!spec) throw new Error(`no tool ${tool}`);
  const answer = prepareCall(spec, input, undefined);
  if (!('status' in answer) || answer.status !== 'refused') throw new Error('not refused');
  return answer.reason;
}

it('names the field that was meant when only its spelling differs', () => {
  expect(refusalOf('repo_cat', { ref: 'shop', 'remote-file': '/a' })).toMatch(
    /^The repo_cat tool has no remote-file field; its name is remote_file\.$/
  );
});

it.each(['repo_down', 'repo_fork', 'repo_migrate', 'repo_push'])(
  'refuses a call of %s that names checkpoint, which stays with a person in a terminal',
  (tool) => {
    expect(refusalOf(tool, { ref: 'shop:test', checkpoint: true })).toContain(
      `The ${tool} tool has no checkpoint field`
    );
  }
);

it('names the fields there are, without the one only the MCP servers take', () => {
  const reason = refusalOf('repo_delete', { repository: 'shop:test' });
  expect(reason).toMatch(/^The repo_delete tool has no repository field; (its|did you mean)/);
  expect(reason).toMatch(/\bref\b/);
  expect(reason).not.toContain('confirm');
  // Control: the tool does declare it.
  const spec = listProxyTools().find((entry) => entry.name === 'repo_delete');
  expect(Object.keys(spec?.inputSchema.properties ?? {})).toContain('confirm');
});
