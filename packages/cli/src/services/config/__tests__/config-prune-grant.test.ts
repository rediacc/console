/**
 * `config prune` over an agent grant (finding #dc29a962): the grant's document lacks what it was not approved for, so
 * the sweep would drop references to it. The console, whose run names the leaves of the whole document, still prunes.
 */

import type { RdcConfig } from '@rediacc/shared/config-schema';
import { leafPointersOf, wireSections } from '@rediacc/shared/config-slices';
import type { EffectivePolicy } from '@rediacc/shared/policy';
import { describe, expect, it } from 'vitest';
import {
  createOutputState,
  createRequestConfigScope,
  runInRequestContext,
} from '../../core/request-context.js';
import { SliceIntentRecorder } from '../../serve/sliced-config.js';
import { analyzeConfigPrune, applyConfigPrune } from '../config-prune.js';

const doc = {
  schemaVersion: 3,
  id: '00000000-0000-0000-0000-0000000005c3',
  version: 4,
  resources: {
    machines: { prod: { ip: '10.0.0.1', user: 'rediacc', backupStrategies: ['nightly'] } },
  },
} as unknown as RdcConfig;

/** Run `fn` on `doc` as a run whose slice names `pointers`; a grant's document names none. */
async function on<T>(pointers: string[], fn: () => Promise<T>) {
  const recorder = new SliceIntentRecorder(
    structuredClone(doc),
    { storeId: 's', configId: doc.id, teamId: null },
    4,
    {} as EffectivePolicy,
    new Set(pointers)
  );
  const result = await runInRequestContext(
    {
      output: createOutputState(),
      stdout: [],
      stderr: [],
      config: createRequestConfigScope(recorder.config),
    },
    fn
  ).catch((error: Error) => error);
  return { result, intents: recorder.intents() };
}

describe('config prune', () => {
  it('is refused for a grant, dry run included, and changes nothing', async () => {
    for (const run of [analyzeConfigPrune, applyConfigPrune]) {
      const { result, intents } = await on([], () => run({}));
      expect(result).toBeInstanceOf(Error);
      expect((result as Error).message).toContain('agent grant sees only a part of the config');
      expect(intents).toBeUndefined();
    }
  });

  it('control: the console, which holds the whole document, drops the dangling reference', async () => {
    const { result, intents } = await on(leafPointersOf(wireSections(doc)), () =>
      applyConfigPrune({})
    );
    expect(result).toMatchObject({ droppedRefs: [{ value: 'nightly' }] });
    expect(intents?.intents.map((intent) => intent.pointer)).toEqual(['/machines/prod']);
  });
});
