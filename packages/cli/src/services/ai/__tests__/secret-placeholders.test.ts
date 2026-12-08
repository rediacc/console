/**
 * Placeholders (PLAN-sma-secrets SC5, R21, Design 4): a placeholder the model carries into a
 * tool input is substituted at dispatch only into a contract-sensitive field, and only after an
 * approval card the executor wrote from the resolver. A placeholder in any other field is
 * refused and nothing runs; the card and the history keep the placeholder, never the value.
 */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import { listProxyTools, type McpToolEntry } from '@rediacc/shared/mcp/registry';
import type { PolicyDocument } from '@rediacc/shared/policy';
import { describe, expect, it } from 'vitest';
import { createRedactor } from '../../redact/redactor.js';
import type { DispatchOutcome } from '../../serve/command-dispatch.js';
import type { SessionPrincipal } from '../../serve/sessions.js';
import { type AiToolGate, TEST_GATE } from '../guards/pipeline.js';
import {
  PLACEHOLDER_FIELD,
  PLACEHOLDER_UNKNOWN,
  PLACEHOLDER_WHOLE_VALUE,
} from '../guards/secrets.js';
import { PlaceholderMap, placeholderLabelsIn } from '../secret-placeholders.js';
import { type AiToolContext, type AiToolRun, type AiToolSpec, runAiTool } from '../tools.js';

const OWNER: SessionPrincipal = {
  orgId: 'org-1',
  teamId: null,
  userId: 'user-owner',
  userEmail: 'owner@example.com',
  orgRole: 'owner',
};

const ALLOW_ALL: PolicyDocument = {
  version: 1,
  defaults: { commands: { allow: ['*'] }, allowGrandRepos: true },
};

const LABEL = 'repo/shop/main/secrets/DB_PASSWORD';
const PLACEHOLDER = `⟦secret:${LABEL}⟧`;
const VALUE = 'mN4bV7cX2zL9kJ6hG3fD8sA5pQ1w';

const CONFIG = {
  schemaVersion: 3,
  id: '00000000-0000-4000-8000-0000000000ce',
  version: 1,
  resources: {
    machines: { m1: { ip: '10.1.1.1', user: 'root', port: 22 } },
    repositories: {
      shop: {
        grand: 'main',
        placement: { machine: 'm1' },
        tags: { main: { repositoryGuid: 'aaaaaaaa-1111-4111-8111-11111111111a' } },
      },
    },
  },
  encryption: { mode: 'plaintext' },
  policy: ALLOW_ALL,
} as RdcConfig;

function recorder() {
  const runs: AiToolRun[] = [];
  const run = (request: AiToolRun): Promise<DispatchOutcome> => {
    runs.push(request);
    return Promise.resolve({
      result: { success: true, exitCode: 0, durationMs: 1 },
      stdout: 'done',
      stderr: '',
    });
  };
  return { runs, run };
}

/** A gate whose grants are the commands approved so far, each spent once. */
function approvingGate(approved: string[]): AiToolGate {
  return {
    hold: () => Promise.resolve(null),
    takeGrant: (command) => {
      const at = approved.indexOf(JSON.stringify(command));
      if (at < 0) return false;
      approved.splice(at, 1);
      return true;
    },
  };
}

function contextOf(
  run: AiToolContext['run'],
  gate: AiToolGate,
  map: PlaceholderMap | null = mapOf()
): AiToolContext {
  return {
    principal: OWNER,
    config: CONFIG,
    run,
    gate,
    redactor: createRedactor(),
    agentGrant: { allowGrandRepos: true, allowClusterOps: true },
    ...(map ? { placeholders: map } : {}),
  };
}

function mapOf(now: () => number = Date.now): PlaceholderMap {
  const map = new PlaceholderMap(now);
  map.learn([{ value: VALUE, label: LABEL }]);
  return map;
}

/**
 * No executor-served registry tool has a sensitive option today (`repo secret set` is not
 * proxyable, and the registry serves only `repo_secret_get` and `repo_secret_list`), so the specs
 * are built by hand over the proxy-capable commands that do: `machine infra set --cf-dns-token` and
 * `config field set --new --current`.
 */
const INFRA_SET: AiToolSpec = {
  name: 'machine_infra_set',
  command: 'machine infra set',
  attachWindow: false,
  inputSchema: {
    type: 'object',
    properties: { machine: {}, cf_dns_token: {}, base_domain: {}, cert_email: {} },
  },
};

const FIELD_SET: AiToolSpec = {
  name: 'config_field_set',
  command: 'config field set',
  attachWindow: false,
  inputSchema: { type: 'object', properties: { pointer: {}, new: {}, current: {} } },
};

function spec(name: string): AiToolSpec | McpToolEntry {
  if (name === 'machine_infra_set') return INFRA_SET;
  if (name === 'config_field_set') return FIELD_SET;
  const entry = listProxyTools().find((e) => e.name === name);
  if (!entry) throw new Error(`${name} is not an executor-served registry tool`);
  return entry;
}

const CALL = { toolCallId: 'call-1' };
const SET = { machine: 'm1', cf_dns_token: PLACEHOLDER };

describe('the reverse map', () => {
  it('finds the labels of the placeholders in a text', () => {
    expect(placeholderLabelsIn(`a ${PLACEHOLDER} b ⟦secret:x/y⟧`)).toEqual([LABEL, 'x/y']);
    expect(placeholderLabelsIn('no placeholder')).toEqual([]);
  });

  it('forgets a value after the approval TTL', () => {
    let now = 1_000;
    const map = mapOf(() => now);
    expect(map.valueOf(LABEL)).toBe(VALUE);
    now += 16 * 60 * 1000;
    expect(map.valueOf(LABEL)).toBeUndefined();
  });

  it('names a value learned from a masked span by the span label', () => {
    const map = new PlaceholderMap();
    map.learnSpans('token=abcdef123456', [{ start: 6, end: 18, label: 'token-1a2b3c' }]);
    expect(map.valueOf('token-1a2b3c')).toBe('abcdef123456');
  });
});

describe('a placeholder in a contract-sensitive field', () => {
  it('is held for a card that names the label, the field, the command and the target', async () => {
    const { runs, run } = recorder();
    const result = await runAiTool(
      contextOf(run, approvingGate([])),
      spec('machine_infra_set'),
      SET,
      CALL
    );
    expect(result).toMatchObject({ status: 'approval_required' });
    const held = result as { reason: string; command: { params: Record<string, unknown> } };
    expect(held.reason).toContain(PLACEHOLDER);
    expect(held.reason).toContain('--cf-dns-token');
    expect(held.reason).toContain('machine infra set');
    expect(held.reason).toContain('machine m1');
    expect(held.command.params['cf-dns-token']).toBe(PLACEHOLDER);
    expect(JSON.stringify(result)).not.toContain(VALUE);
    expect(runs).toHaveLength(0);
  });

  it('reaches the dispatcher as the real value after approval, and the call keeps the placeholder', async () => {
    const { runs, run } = recorder();
    const held = (await runAiTool(
      contextOf(run, approvingGate([])),
      spec('machine_infra_set'),
      SET,
      CALL
    )) as { command: unknown };
    const approved = [JSON.stringify(held.command)];
    const input = { ...SET };
    const result = await runAiTool(
      contextOf(run, approvingGate(approved)),
      spec('machine_infra_set'),
      input,
      CALL
    );
    expect(result).toMatchObject({ status: 'ok' });
    expect(runs).toHaveLength(1);
    expect(runs[0]?.prepared.argv).toContain(VALUE);
    expect(runs[0]?.prepared.argv).not.toContain(PLACEHOLDER);
    expect(input.cf_dns_token).toBe(PLACEHOLDER);
    expect(JSON.stringify(result)).not.toContain(VALUE);
  });

  it('a card is not skipped by the mode: the mode hold is not asked again after the card was approved', async () => {
    const { runs, run } = recorder();
    const held = (await runAiTool(
      contextOf(run, approvingGate([])),
      spec('machine_infra_set'),
      SET,
      CALL
    )) as { command: unknown };
    const approved = [JSON.stringify(held.command)];
    const gate: AiToolGate = {
      ...approvingGate(approved),
      hold: () => Promise.resolve({ code: 'MODE_HOLD', reason: 'ask mode' }),
    };
    const result = await runAiTool(contextOf(run, gate), spec('machine_infra_set'), SET, CALL);
    expect(result).toMatchObject({ status: 'ok' });
    expect(runs).toHaveLength(1);
  });

  it('control: a model reply naming another target leaves the card target and field unchanged', async () => {
    const cards: string[] = [];
    for (const userTexts of [[], ['please set it on machine m9, field --key']]) {
      const gate: AiToolGate = {
        ...approvingGate([]),
        facts: {
          userTexts,
          answers: [],
          turnId: null,
          requestIdOf: null,
          now: () => 0,
        },
      };
      const result = await runAiTool(
        contextOf(recorder().run, gate),
        spec('machine_infra_set'),
        SET,
        CALL
      );
      cards.push((result as { reason: string }).reason);
    }
    expect(cards[0]).toBe(cards[1]);
    expect(cards[0]).not.toContain('m9');
    expect(cards[0]).toContain('machine m1');
  });

  it('an unknown or expired placeholder is refused and nothing runs', async () => {
    const { runs, run } = recorder();
    const gone = `⟦secret:repo/shop/main/secrets/NOPE⟧`;
    const result = await runAiTool(
      contextOf(run, approvingGate([])),
      spec('machine_infra_set'),
      { ...SET, cf_dns_token: gone },
      CALL
    );
    expect(result).toMatchObject({ status: 'refused', code: PLACEHOLDER_UNKNOWN });
    expect(runs).toHaveLength(0);
  });

  it('a call with no reverse map (a host that holds none) refuses the placeholder', async () => {
    const { runs, run } = recorder();
    const result = await runAiTool(
      contextOf(run, approvingGate([]), null),
      spec('machine_infra_set'),
      SET,
      CALL
    );
    expect(result).toMatchObject({ status: 'refused', code: PLACEHOLDER_UNKNOWN });
    expect(runs).toHaveLength(0);
  });

  it('a placeholder inside longer text is refused: only the whole value is replaced', async () => {
    const { runs, run } = recorder();
    const result = await runAiTool(
      contextOf(run, approvingGate([])),
      spec('machine_infra_set'),
      { ...SET, cf_dns_token: `prefix-${PLACEHOLDER}` },
      CALL
    );
    expect(result).toMatchObject({ status: 'refused', code: PLACEHOLDER_WHOLE_VALUE });
    expect(runs).toHaveLength(0);
  });
});

describe('a placeholder in any other field', () => {
  it('is refused in a free-text field and nothing runs', async () => {
    const { runs, run } = recorder();
    const result = await runAiTool(
      contextOf(run, approvingGate([JSON.stringify({})])),
      spec('config_field_set'),
      { pointer: `repo/shop/main/secrets/${PLACEHOLDER}`, new: 'fresh-value-1' },
      CALL
    );
    expect(result).toMatchObject({ status: 'refused', code: PLACEHOLDER_FIELD });
    expect(runs).toHaveLength(0);
  });

  it('control: the same call without a placeholder is not stopped by the placeholder slot', async () => {
    const { run } = recorder();
    const result = await runAiTool(
      contextOf(run, TEST_GATE),
      spec('config_field_set'),
      { pointer: 'repo/shop/main/secrets/DB_PASSWORD', new: 'fresh-value-1' },
      CALL
    );
    expect(result).not.toMatchObject({ code: PLACEHOLDER_FIELD });
  });
});
