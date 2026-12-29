/** A time for a table that a person reads, to the minute: `YYYY-MM-DD HH:MM UTC`. A value that is no date comes back as it was given. */
export function utcMinute(value: string | number): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return `${date.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

/**
 * A time as `YYYY-MM-DDTHH:MM:SSZ` in UTC: the form that rdc prints in a sentence, whatever language and time zone the machine has.
 * A value that is no date comes back as it was given.
 */
export function utcTime(value: string | number): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);
  return `${date.toISOString().slice(0, 19)}Z`;
}
