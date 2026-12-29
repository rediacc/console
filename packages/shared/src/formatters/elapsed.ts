/**
 * How long something took, in the one form that rdc, the portal and the website print: "449 ms", "7.6s", "12s", "3m 05s".
 * The longer it is, the less a person asks for the rest, so each form drops what the next smaller one had.
 */
export function formatElapsed(ms: number): string {
  const whole = Math.max(0, Math.round(ms));
  if (whole < 1000) return `${whole} ms`;
  const tenths = Math.round(whole / 100);
  return tenths < 100
    ? `${(tenths / 10).toFixed(1)}s`
    : formatElapsedSeconds(Math.round(whole / 1000) * 1000);
}

/** The full seconds that have passed, for a time that still runs: a tenth that never stands still says nothing. */
export function formatElapsedSeconds(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  if (seconds < 60) return `${seconds}s`;
  return `${Math.floor(seconds / 60)}m ${String(seconds % 60).padStart(2, '0')}s`;
}
