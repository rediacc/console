/**
 * `markersExcusing` drops an excused module from the machine markers (review 88be233f.1): a directory
 * marker expands to its files minus the excused one, and a marker that is itself excused drops out.
 * Before the fix a file marker such as `services/executor/local-executor` stayed in place however it
 * was excused, so the domain still read as machine-touching.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { MACHINE_MARKERS, markersExcusing } from '../../../scripts/lib/plane-rules.js';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');

describe('markersExcusing', () => {
  it('keeps every marker when nothing is excused (control)', () => {
    expect(markersExcusing(SRC, [])).toEqual([...MACHINE_MARKERS]);
  });

  it('drops a file marker that is itself excused', () => {
    const rest = markersExcusing(SRC, ['services/executor/local-executor']);
    expect(rest).not.toContain('services/executor/local-executor');
    expect(rest).toContain('remote/ssh');
  });

  it('expands a directory marker without the excused file', () => {
    const rest = markersExcusing(SRC, ['services/machine/machine-connection']);
    expect(rest).not.toContain('services/machine/machine-connection');
    expect(rest).not.toContain('services/machine/');
    expect(rest.some((m) => m.startsWith('services/machine/'))).toBe(true);
  });
});
