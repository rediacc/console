import { describe, expect, it } from 'vitest';
import {
  CALENDAR_CODES,
  type CalendarFile,
  isWorkingDay,
  loadCalendar,
  parseCalendar,
  resolveHolidays,
} from '../calendars/index.js';

describe('holiday calendars', () => {
  it('carries the 30 EEA states, each dated and sourced', () => {
    expect(CALENDAR_CODES).toHaveLength(30);
    for (const cc of CALENDAR_CODES) {
      const cal = loadCalendar(cc);
      expect(cal.country).toBe(cc);
      expect(cal.source.url).toMatch(/^https:\/\//);
      expect(cal.retrievedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(Object.keys(cal.years)).toEqual(['2026', '2027']);
      for (const y of ['2026', '2027']) expect(cal.years[y]?.length).toBeGreaterThan(5);
    }
  });

  it('refuses a file without source or date', () => {
    const good = JSON.parse(JSON.stringify(loadCalendar('DE'))) as CalendarFile;
    expect(() => parseCalendar({ ...good, retrievedAt: undefined })).toThrow();
    expect(() => parseCalendar({ ...good, source: { name: 'x' } })).toThrow();
    expect(() => parseCalendar({ ...good, retrievedAt: 'yesterday' })).toThrow();
  });

  it('an override adds and removes a date', () => {
    const base = resolveHolidays('DE', 2026);
    expect(base.weekendsOnly).toBe(false);
    expect(base.dates.has('2026-12-25')).toBe(true);
    const o = resolveHolidays('DE', 2026, { add: ['2026-06-10'], remove: ['2026-12-25'] });
    expect(o.dates.has('2026-06-10')).toBe(true);
    expect(o.dates.has('2026-12-25')).toBe(false);
    expect(isWorkingDay('2026-12-25', 'DE')).toBe(false);
    expect(isWorkingDay('2026-12-25', 'DE', { remove: ['2026-12-25'] })).toBe(true);
    expect(isWorkingDay('2026-06-10', 'DE', { add: ['2026-06-10'] })).toBe(false);
  });

  it('a missing year reports weekends-only', () => {
    const r = resolveHolidays('DE', 2031);
    expect(r.weekendsOnly).toBe(true);
    expect(r.dates.size).toBe(0);
    expect(isWorkingDay('2031-01-01', 'DE')).toBe(true);
    expect(isWorkingDay('2031-01-04', 'DE')).toBe(false);
  });
});
