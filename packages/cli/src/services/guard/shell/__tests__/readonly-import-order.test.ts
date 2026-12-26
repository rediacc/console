import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('readonly.ts', () => {
  it('keeps every import ahead of the first export statement', () => {
    const lines = readFileSync(new URL('../readonly.ts', import.meta.url), 'utf8').split('\n');
    const firstExport = lines.findIndex((l) => l.startsWith('export '));
    const lastImport = lines.reduce((n, l, i) => (l.startsWith('import ') ? i : n), -1);
    expect(lastImport).toBeGreaterThan(-1);
    expect(lastImport).toBeLessThan(firstExport);
  });
});
