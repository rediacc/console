/** What the machine says of itself in `machine health`, in the words of the catalog. */

import { describe, expect, it, vi } from 'vitest';

vi.mock('../../../services/core/output.js', () => ({ outputService: { info: vi.fn() } }));
vi.mock('../../../services/config/config-resources.js', () => ({ configService: {} }));
const ai = vi.hoisted(() => ({ asks: false }));
vi.mock('../../../utils/ai-asking.js', () => ({ isAiAsking: () => ai.asks }));

const { foldRepoHealthResult } = await import('../health-folds.js');
const { machineLinesFields } = await import('../machine-lines.js');

describe('the lines of the machine about itself', () => {
  it('give a person the line, and an AI what holds', () => {
    const lines = {
      exposure_text: 'The mark on /mnt/data is lost. Set the state',
      own_address6_text: 'No own address: no type data',
    };
    const read = (answer: object) => {
      const stdout = JSON.stringify({ repositories: [], ...answer });
      const fold = foldRepoHealthResult({ success: true, stdout });
      return (fold as Extract<typeof fold, { status: 'ok' }>).machineLines;
    };
    expect(read(lines)).toEqual(lines);
    expect(machineLinesFields(lines)).toEqual(lines);
    expect(read({ exposure_text: '', own_address6_text: 7 })).toBeUndefined();
    const one = { own_address6_text: lines.own_address6_text };
    expect(read(one)).toEqual(one);
    ai.asks = true;
    try {
      const said = machineLinesFields(lines);
      expect(Object.keys(said)).toEqual(Object.keys(lines));
      expect(said.exposure_text).toContain('A person has to look at the machine');
      expect(JSON.stringify(said)).not.toMatch(/mnt|Set the state|type data/);
      expect(Object.keys(machineLinesFields(one))).toEqual(['own_address6_text']);
    } finally {
      ai.asks = false;
    }
  });
});
