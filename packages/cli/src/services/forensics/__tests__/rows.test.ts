import { describe, expect, it } from 'vitest';
import type { TimelineRow } from '../client.js';
import { rowLines } from '../rows.js';

const flow = (data: Record<string, unknown>): TimelineRow =>
  ({
    id: 'flow:1',
    ts: '2026-12-01T10:00:00.000Z',
    source: 'forensics',
    basis: 'observed',
    kind: 'flow',
    data: { repoGuid: 'g', process: 'curl', dstAddress: '203.0.113.9', dstPort: 443, ...data },
  }) as TimelineRow;

const read = (rows: TimelineRow[]) => ({
  scope: { kind: 'repo' as const, ref: 'shop:fix' },
  window: { from: '2026-12-01T00:00:00.000Z', to: '2026-12-02T00:00:00.000Z' },
  kind: 'flow' as const,
  rows,
  gaps: 0,
  unreadable: 0,
  truncated: false,
});

describe('rdc repo flows rows', () => {
  it('labels an attempt the egress policy refused instead of printing an empty flow', () => {
    const out = rowLines(read([flow({ bytesOut: 0, bytesIn: 0, denied: true })]));
    expect(out).toContain('denied by the egress policy');
    expect(out).not.toContain('out 0 in 0 bytes');
  });

  it('control: an allowed flow prints its byte counts and no denied label', () => {
    const out = rowLines(read([flow({ bytesOut: 5, bytesIn: 7 })]));
    expect(out).toContain('out 5 in 7 bytes');
    expect(out).not.toContain('denied');
  });
});
