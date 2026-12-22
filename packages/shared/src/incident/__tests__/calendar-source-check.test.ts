import { describe, expect, it } from 'vitest';

import {
  build,
  checkCalendar,
  sourceUrlMismatch,
} from '../../../scripts/refresh-holiday-calendars.js';

describe('refresh-holiday-calendars source.url check', () => {
  it('passes a calendar whose source.url is the one its rule expects', () => {
    expect(sourceUrlMismatch('DE', build('DE', [2026], '2026-01-01').source)).toBeNull();
  });

  it('names the mismatch for a tampered source.url', () => {
    const cal = build('DE', [2026], '2026-01-01');
    const msg = sourceUrlMismatch('DE', { ...cal.source, url: 'https://evil.example/holidays' });
    expect(msg).toContain('DE');
    expect(msg).toContain('source.url');
    expect(msg).toContain('https://evil.example/holidays');
  });

  it('--check refuses a calendar read from disk whose source.url was tampered', () => {
    const cal = build('DE', [2026], '2026-01-01');
    expect(checkCalendar('DE', cal)).toEqual([]);
    const bad = checkCalendar('DE', {
      ...cal,
      source: { ...cal.source, url: 'https://evil.example/holidays' },
    });
    expect(bad).toHaveLength(1);
    expect(bad[0]).toContain('https://evil.example/holidays');
  });
});
