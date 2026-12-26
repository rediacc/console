const MINUTE_MS = 60_000;

/** `UTC`, `UTC+1` or `UTC-3:30`. */
function offsetName(minutes: number): string {
  if (minutes === 0) return 'UTC';
  const away = Math.abs(minutes);
  const rest = away % 60;
  const part = rest === 0 ? '' : `:${String(rest).padStart(2, '0')}`;
  return `UTC${minutes > 0 ? '+' : '-'}${Math.floor(away / 60)}${part}`;
}

/**
 * The line that tells the model what day it is for the person. It has no time of day: a turn resumed
 * after an approval then sends the same bytes, and the offset alone says what "2am" means. An offset
 * names a region only roughly; the name of the time zone would say more and help no further.
 */
export function clockLine(now: Date, utcOffsetMinutes = 0): string {
  const local = new Date(now.getTime() + utcOffsetMinutes * MINUTE_MS);
  const weekday = local.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
  return `Today is ${weekday} ${local.toISOString().slice(0, 10)}, ${offsetName(utcOffsetMinutes)}.`;
}
