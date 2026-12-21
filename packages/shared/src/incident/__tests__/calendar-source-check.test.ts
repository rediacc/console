import { describe, expect, it } from 'vitest';

import { build, sourceUrlMismatch } from '../../../scripts/refresh-holiday-calendars.js';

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
});
