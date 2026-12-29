/** The maintenance window of a machine, `HH:MM-HH:MM` in UTC. */

const WINDOW_RE = /^([01]\d|2[0-3]):([0-5]\d)-([01]\d|2[0-3]):([0-5]\d)$/;

/** A `HH:MM-HH:MM` window as start and end minutes of the UTC day, or null when it does not parse. */
export function parseMaintenanceWindow(spec: string): { start: number; end: number } | null {
  const m = WINDOW_RE.exec(spec.trim());
  if (!m) return null;
  const start = Number(m[1]) * 60 + Number(m[2]);
  const end = Number(m[3]) * 60 + Number(m[4]);
  return start === end ? null : { start, end };
}

/** Whether `now` falls inside the window (which may wrap midnight); never true without a window. */
export function inMaintenanceWindow(spec: string | undefined, now: Date): boolean {
  if (!spec) return false;
  const w = parseMaintenanceWindow(spec);
  if (!w) return false;
  const minute = now.getUTCHours() * 60 + now.getUTCMinutes();
  return w.start < w.end
    ? minute >= w.start && minute < w.end
    : minute >= w.start || minute < w.end;
}
