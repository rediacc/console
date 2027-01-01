/**
 * Whether a run that exited non-zero only reports warnings (bench-eu 2026-12-01, worklist
 * 3b7bc3fd): `rdc machine health` of a machine with a warning finding exits 1 and prints
 * `success: false`, and every surface showed the run as a red failure, so the assistant read it as
 * a crash.
 *
 * The verdict reads the structured result, never the command's name: the JSON envelope says
 * `success: false` and its only error is the exit-1 one, the body names at least one finding, and
 * every finding is a warning (or informational). A body that says `healthy: true`, a finding of any
 * other severity, or an error with another exit code keeps the run a failure.
 */

/** The exit code a warnings-only result ends with (the health verdict's "warnings"). */
export const WARNINGS_EXIT_CODE = 1;

/** The exit code and the error code of a command that did its work and left something for a person. */
export const PART_LEFT_EXIT_CODE = 17;
export const PART_LEFT_CODE = 'PART_LEFT';
/** The error code of a check that ran to its end and found something that is not well. What could not be looked at has another one. */
export const PROBLEMS_FOUND_CODE = 'PROBLEMS_FOUND';

/** The finding severities a warnings-only result may carry; at least one must be a warning. */
const WARNING_SEVERITIES: ReadonlySet<string> = new Set(['warning', 'info']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Whether the envelope's errors are absent or only the exit-1 error the warnings raised. */
function onlyWarningExit(errors: unknown): boolean {
  if (errors === null || errors === undefined) return true;
  if (!Array.isArray(errors)) return false;
  return errors.every((error) => isRecord(error) && error.exitCode === WARNINGS_EXIT_CODE);
}

/** Whether `findings` is a non-empty list of warnings (and informational notes) with at least one warning. */
function warningFindings(findings: unknown): boolean {
  if (!Array.isArray(findings) || findings.length === 0) return false;
  let warned = false;
  for (const finding of findings) {
    if (!isRecord(finding) || typeof finding.severity !== 'string') return false;
    if (!WARNING_SEVERITIES.has(finding.severity)) return false;
    if (finding.severity === 'warning') warned = true;
  }
  return warned;
}

/** Whether one parsed `rdc --output json` envelope is a warnings-only result. */
export function isWarningsEnvelope(value: unknown): boolean {
  if (!isRecord(value) || value.success !== false) return false;
  if (!onlyWarningExit(value.errors)) return false;
  const data = value.data;
  if (!isRecord(data)) return false;
  if (data.healthy === true) return false;
  if (typeof data.exitCode === 'number' && data.exitCode !== WARNINGS_EXIT_CODE) return false;
  return warningFindings(data.findings);
}

/**
 * Whether one parsed envelope is of a command that did its work and left something. The error code decides, not the number: the
 * engine ends with the same number when it refuses a network number, and then nothing was done.
 */
export const isPartLeftEnvelope = (value: unknown): boolean =>
  hasOnlyErrorsOf(value, PART_LEFT_CODE);

/** Whether one parsed envelope is of a check that did its work and found problems: the check has not failed, whatever it found. */
export const isProblemsEnvelope = (value: unknown): boolean =>
  hasOnlyErrorsOf(value, PROBLEMS_FOUND_CODE);

/** One error of another code makes the run a failure: something was not done or not looked at. */
function hasOnlyErrorsOf(value: unknown, code: string): boolean {
  if (!isRecord(value) || value.success !== false) return false;
  const { errors } = value;
  if (!Array.isArray(errors) || errors.length === 0) return false;
  return errors.every((error) => isRecord(error) && error.code === code);
}

/** The JSON document of `printed`, or undefined when it is not one. */
function parsedJson(printed: string): unknown {
  const trimmed = printed.trim();
  if (!trimmed.startsWith('{')) return undefined;
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    return undefined;
  }
}

/**
 * Whether a run that exited with `exitCode` and printed `printed` (its stdout) ended with warnings
 * only: the exit code is the warnings one and the printed envelope is {@link isWarningsEnvelope}. A run that did its work and left
 * something ({@link isPartLeftEnvelope}) is one of them: to call it failed would have it repeated. So is a check that found
 * problems ({@link isProblemsEnvelope}), whatever number it ends with.
 */
export function isWarningsOnlyRun(
  printed: string | undefined,
  exitCode: number | undefined
): boolean {
  if (!printed || exitCode === 0) return false;
  if (isProblemsEnvelope(parsedJson(printed))) return true;
  if (exitCode === PART_LEFT_EXIT_CODE) return isPartLeftEnvelope(parsedJson(printed));
  if (exitCode !== WARNINGS_EXIT_CODE) return false;
  return isWarningsEnvelope(parsedJson(printed));
}
