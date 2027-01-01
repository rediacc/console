/**
 * PQ1 known-answer runner: Node 26, in process, native WebCrypto.
 */
import { describe, expect, it } from 'vitest';
import { expectedCaseCount, type ModernSubtle, runKat } from './kat-core.js';
import { assertNodeFloor, loadFixtures, readManifest } from './kat-fixtures.js';

describe('PQ known answers on Node', () => {
  it('opens and verifies every fixture case, refusing every negative', async () => {
    assertNodeFloor();
    const fx = loadFixtures();
    const report = await runKat(crypto.subtle as unknown as ModernSubtle, fx);
    const failed = report.cases.filter((c) => !c.ok);
    expect(failed, JSON.stringify(failed, null, 2)).toEqual([]);
    expect(report.cases.length).toBe(expectedCaseCount(fx));
    expect(report.xwingRevision).toBe(readManifest().platforms.node.xwing);
  });
});
