/** The JSON answer of an rdc that the local MCP server has started holds no value of the config. Every other rdc prints it as it is. */
import type { RdcConfig } from '@rediacc/shared/config-schema';
import { afterEach, expect, it, vi } from 'vitest';
import { configService } from '../../services/config/config-resources.js';
import { filterAnswers, outputService } from '../../services/core/output.js';
import { createOutputState, runInRequestContext } from '../../services/core/request-context.js';
import { maskValuesOf } from '../../services/redact/shortened.js';
import { prepareNames } from '../names-at-hand.js';

const VALUE = 'seven "quiet" boats\nunder the harbour lantern';
const NUMBER = '48151623';
const CONFIG = {
  schemaVersion: 3,
  id: 'cfg-a',
  version: 1,
  resources: {
    repositories: {
      shop: { tags: { latest: { secrets: { MOTTO: { value: VALUE }, PIN: { value: NUMBER } } } } },
    },
  },
} as unknown as RdcConfig;
const DATA = { state: 'running', log: `it says ${VALUE}`, pin: Number(NUMBER) };

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  filterAnswers(undefined);
  maskValuesOf(null);
});

async function answered(): Promise<{ text: string; data: Record<string, unknown> }> {
  vi.spyOn(configService, 'getCurrent').mockResolvedValue(CONFIG);
  await prepareNames();
  const text = outputService.formatJson(DATA);
  return { text, data: JSON.parse(text).data };
}

it('holds no value for the local MCP server, and can still be read', async () => {
  vi.stubEnv('REDIACC_ANSWERS_FOR_AI', '1');
  const { text, data } = await answered();
  expect(text).not.toContain('boats');
  expect(text).not.toContain(NUMBER);
  expect(data.state).toBe('running');
  expect(data.log).toMatch(/^it says ⟦secret:/);
});

it('leaves the answer of a request as it is: the values of this process are not those of the request', async () => {
  filterAnswers(() => 'filtered by this process');
  const request = { output: createOutputState(), stdout: [], stderr: [] };
  const text = await runInRequestContext(request, () =>
    Promise.resolve(outputService.formatJson(DATA))
  );
  expect(JSON.parse(text).data).toEqual(DATA);
  // Control: outside of it the same answer is filtered.
  expect(outputService.formatJson(DATA)).toBe('filtered by this process');
});

it('is as it was for everybody else', async () => {
  vi.stubEnv('REDIACC_ANSWERS_FOR_AI', undefined);
  expect((await answered()).data).toEqual(DATA);
});
