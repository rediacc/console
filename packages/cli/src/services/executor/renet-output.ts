/**
 * Reading what a `renet execute` run printed: its step timeline, the failure
 * reason worth surfacing, captured JSON, and the stdout handlers that render
 * it live.
 */

import { getOutputFormat } from '../../utils/errors.js';
import { machineTextForReader } from '../../utils/text-for-ai.js';
import { formatStepDoneLine, getActiveLabel } from '../../utils/timeline.js';
import { plainWords, programLines, programText } from '../core/foreign-text.js';
import { outputService } from '../core/output.js';
import { lineWithinLimits } from '../core/outside-names.js';
import { writeStderr, writeStdout } from '../core/request-context.js';
import { beginningOf, LEFT_OUT, masked } from '../redact/shortened.js';
import { appLineInText } from './app-output.js';
import {
  isRenetFlagUnsupported,
  isRenetFunctionUnknown,
  type JobOutputCollector,
  renetOlderThanCliMessage,
} from './job-client.js';
import { PROBLEM_LINE_MAX_CHARS } from './job-output-collector.js';
import { cleanRelayLine, isLogrusLine, stripRelayPrefix } from './output-lines.js';
import { createLineSplitter } from './stream-lines.js';
import type { ExecuteOptions, RenetEvent } from './types.js';

type StepEntry = { name: string; duration_ms: number; detail?: string };

/** Try to extract steps from a single parsed JSON object. */
function collectStepsFromParsed(parsed: Record<string, unknown>, steps: StepEntry[]): void {
  if (parsed.step_done && typeof parsed.step_done === 'object') {
    const step = parsed.step_done as StepEntry;
    if (step.name && typeof step.duration_ms === 'number') {
      steps.push(step);
    }
  }
  if (Array.isArray(parsed.steps) && parsed.steps.length > 0) {
    steps.push(...(parsed.steps as StepEntry[]));
  }
}

/** Extract step timing from renet's combined stdout+stderr output. */
export function extractStepsFromOutput(output: string): StepEntry[] | undefined {
  const steps: StepEntry[] = [];

  for (const rawLine of output.split('\n')) {
    const line = rawLine.trim();
    const jsonStart = line.indexOf('{');
    if (jsonStart < 0) continue;
    try {
      const parsed = JSON.parse(line.slice(jsonStart)) as Record<string, unknown>;
      collectStepsFromParsed(parsed, steps);
    } catch {
      // Not valid JSON, continue
    }
  }

  return steps.length > 0 ? steps : undefined;
}

// Parser patterns for renet output lines, not user-facing strings.
const COBRA_ERROR_PREFIX = 'Error: ';

/**
 * Build the non-zero-exit error message, including renet's actual failure
 * reason when one is available. With `machineName` given, a cobra
 * `unknown flag` rejection becomes the version-skew answer instead. Without this the operator only sees
 * "renet exited with code 1" while the real cause ("repository X is not
 * mounted") sits unprinted in the captured output. The bridge relays the
 * inner command's streams into stdout (with a `[function] ` prefix) while
 * its own logrus noise lands in stderr, so the cobra "Error: ..." line is
 * searched across BOTH streams before any last-line fallback. `own` is what renet itself has said, where the streams hold the
 * words of an app: only that can tell of an old renet.
 */
export function buildRenetExitError(
  exitCode: number,
  stderr: string,
  stdout: string,
  machineName?: string,
  own = `${stderr}\n${stdout}`
): string {
  // A cobra flag rejection or an unknown function means the remote renet predates what this CLI asks for. It refused before running anything, so the useful answer is the skew and its fix, not the line it printed.
  if (machineName && (isRenetFlagUnsupported(own) || isRenetFunctionUnknown(own))) {
    return renetOlderThanCliMessage(machineName);
  }
  const base = `renet exited with code ${exitCode}`;
  // The whole text is masked, and then one line is picked out of it.
  const [errors, said] = [masked(stderr), masked(stdout)];
  const reason =
    extractErrorLine(errors) ??
    extractErrorLine(said) ??
    lastInformativeLine(errors) ??
    lastInformativeLine(said);
  return reason ? `${base}: ${capReason(reason)}` : base;
}

/**
 * Echo renet's full output to stderr on a non-capture failure, so the operator
 * sees the real reason rather than a bare exit code. Returns whether it echoed,
 * so failure renderers downstream do not repeat what was already printed.
 */
export function echoRenetFailure(
  exitCode: number,
  combined: string,
  options: ExecuteOptions
): boolean {
  if (exitCode === 0 || options.debug || options.captureOutput) return false;
  const output = machineTextForReader(combined.trim());
  if (!output) return false;
  writeStderr(`\n--- renet output (exit code ${exitCode}) ---\n`);
  writeStderr(`${programLines(output)}\n`);
  writeStderr('---\n\n');
  return true;
}

/**
 * Surface renet's WARNINGS on a SUCCESSFUL run.
 *
 * renet's output is otherwise echoed only on failure (above) or under --debug, so a
 * command that succeeded while warning that it had silently skipped half its job said
 * nothing at all to the operator, which is how a datastore could report "attached"
 * while its CSI enablement had been skipped and every future PVC would hang Pending
 * (#86). A warning nobody can see is not a warning.
 *
 * Warnings are rare by construction (a full `cluster create` emits one), so this is not
 * a noise channel: renet uses log.Warn for "the thing is done, and the operator needs to
 * know something", which is exactly what an operator must read.
 */
export function surfaceRenetWarnings(
  exitCode: number,
  combined: string,
  options: ExecuteOptions
): void {
  if (exitCode !== 0 || options.debug) return; // failures echo everything; debug already shows it
  for (const line of combined.split('\n')) {
    if (!isLogrusLine(line) || !line.includes('level=warning')) continue;
    // logrus renders the payload as msg="..."; fall back to the raw line if it does not.
    const msg = /msg="((?:[^"\\]|\\.)*)"/
      .exec(line)?.[1]
      ?.replaceAll('\\"', '"')
      .replaceAll('\\\\', '\\');
    outputService.warn(machineTextForReader(msg ?? line.trim()));
  }
}

/**
 * Parse a JSON payload out of a captured bridge stdout. A renet function that
 * SHELLS OUT to a sub-`renet` command (e.g. datastore_list ->
 * `renet datastore list --json`, ceph_client_config_export ->
 * `renet ceph client config export --json`) has its sub-process stdout RELAYED
 * by `renet functions once` with a `[function] ` line prefix, so the captured
 * `result.stdout` is `[datastore_list] [ ... ]`, not raw JSON, a plain
 * `JSON.parse` dies with `Unexpected token '['/'{'`. Strip the relay prefix per
 * line, then extract the JSON object/array payload (first `{`/`[` to its matching
 * last `}`/`]`), tolerating interleaved logrus lines outside the payload.
 * `cleanOutputLines` cannot be reused here, it deliberately DROPS JSON lines.
 *
 * The prefix strip matches ONLY a bridge-function relay prefix, `[<name>] ` with
 * `<name>` a snake_case identifier, never a JSON array. An earlier `[^\]]+`
 * strip ate a whole single-line array payload `[{...},{...}]` (whose only `]` is
 * the closing bracket), turning a valid `datastore list --json` capture into "no
 * JSON payload"; anchoring to an identifier fixes that (a JSON array's first char
 * after `[` is never an identifier char).
 */
export function parseCapturedJson<T>(stdout: string | undefined): T {
  const stripped = (stdout ?? '')
    .split('\n')
    .map(stripRelayPrefix)
    // Drop renet logrus lines (`time="..." level=... msg="..."`) BEFORE the
    // payload scan: their messages carry stray brackets (e.g. a "[detached]"
    // fork message) that would otherwise be mistaken for the start of a JSON
    // array. The JSON payload itself never matches this shape.
    .filter((line) => !isLogrusLine(line))
    .join('\n');
  const start = stripped.search(/[[{]/);
  if (start === -1) {
    throw new Error(`no JSON payload in captured output: ${beginningOf(stdout ?? '', 160)}`);
  }
  const close = stripped[start] === '{' ? '}' : ']';
  const end = stripped.lastIndexOf(close);
  if (end < start) {
    throw new Error(
      `unterminated JSON payload in captured output: ${beginningOf(stripped.slice(start), 160)}`
    );
  }
  return JSON.parse(stripped.slice(start, end + 1)) as T;
}

/** Strip bridge `[function] ` prefixes and drop empty lines and JSON
 * fragments (multi-line JSON yields lines starting with braces, brackets, or
 * quoted keys). The JSON-fragment drop is specific to failure-message
 * extraction and is why `cleanRelayLine` cannot simply replace this. */
function cleanOutputLines(output: string): string[] {
  return output
    .split('\n')
    .map((line) => stripRelayPrefix(line).trim())
    .filter((line) => line.length > 0 && line !== LEFT_OUT && !/^[{}\][",]/.test(line));
}

/** The last cobra-style "Error: ..." line, without the prefix. */
function extractErrorLine(output: string): string | undefined {
  return cleanOutputLines(output)
    .filter((line) => line.startsWith(COBRA_ERROR_PREFIX))
    .at(-1)
    ?.slice(COBRA_ERROR_PREFIX.length)
    .trim();
}

/** The last line that isn't structured-log noise. */
function lastInformativeLine(output: string): string | undefined {
  return cleanOutputLines(output)
    .filter((line) => !isLogrusLine(line))
    .at(-1);
}

/**
 * The one line of a failed run's stderr that explains it: the last cobra "Error: ..." line, else the last line that is not log noise. `ignore` drops lines a caller knows are not renet's (ssh's own "Connection to ... closed.").
 */
export function renetFailureReason(stderr: string, ignore?: RegExp): string | undefined {
  const clean = masked(stderr);
  const kept = ignore
    ? clean
        .split('\n')
        .filter((line) => !ignore.test(line.trim()))
        .join('\n')
    : clean;
  const reason = extractErrorLine(kept) ?? lastInformativeLine(kept);
  return reason ? capReason(reason) : undefined;
}

export function capReason(reason: string): string {
  return beginningOf(reason, PROBLEM_LINE_MAX_CHARS);
}

/**
 * A stdout sink. `flush` exists because the line-buffered handlers hold a
 * trailing partial line: a stream that ends without a final newline (a killed
 * `--follow`, a command whose last line has no `\n`) would otherwise drop it.
 */
type StdoutHandler = ((data: Buffer) => void) & { flush?: () => void };

/** Handle NDJSON events from renet in events mode. */
function handleEventsStdout(onEvent: (event: RenetEvent) => void): StdoutHandler {
  const splitter = createLineSplitter((line) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    try {
      const event = JSON.parse(trimmed) as RenetEvent;
      onEvent(event);
    } catch {
      writeStdout(`${lineWithinLimits(programLines(line))}\n`);
    }
  });
  return (data: Buffer) => splitter.push(data);
}

/**
 * Render real-time step events from a single parsed JSON object.
 *
 * `write` exists so passthrough commands can send progress to STDERR: for
 * `repo exec`/`repo logs` stdout is the command's data, and a `✔ Provisioning
 * renet (2.0s)` line landing in `$(rdc repo exec …)` is corruption, not progress.
 */
function renderStepEvent(
  parsed: Record<string, unknown>,
  write: (text: string) => void = writeStdout
): void {
  if (parsed.step_start && typeof parsed.step_start === 'object') {
    const s = parsed.step_start as { name?: string };
    if (s.name) write(`⠋ ${getActiveLabel(plainWords(s.name))}...`);
  } else if (parsed.step_done && typeof parsed.step_done === 'object') {
    const s = parsed.step_done as { name?: string; duration_ms?: number; detail?: string };
    if (s.name && s.duration_ms != null) {
      write(formatStepDoneLine(plainWords(s.name), s.duration_ms, plainWords(s.detail ?? '')));
    }
  }
}

/** Handle stdout in non-events, non-capture mode: detect step events and render them. */
function handleStepDetectionStdout(): StdoutHandler {
  const splitter = createLineSplitter((sl) => {
    const trimmed = sl.trim();
    const jsonIdx = trimmed.indexOf('{');
    if (jsonIdx < 0) return;
    try {
      const p = JSON.parse(trimmed.slice(jsonIdx)) as Record<string, unknown>;
      // Under `-o json` stdout is the one envelope, so the step timeline goes to stderr.
      renderStepEvent(p, getOutputFormat() === 'json' ? writeStderr : writeStdout);
    } catch {
      /* not JSON, ignore */
    }
  });
  return (data: Buffer) => splitter.push(data);
}

/**
 * Stream the inner process's own output live, minus renet's relay scaffolding.
 *
 * This is what makes `repo exec`, `repo logs` and `run -f` print anything at
 * all: the default handler below detects step events and DROPS every other
 * line, which is right for `repo up`/`fork`/`push` (renet's chatter is noise
 * there) and exactly wrong for the three verbs whose output is the answer.
 *
 * Line-buffered rather than accumulate-then-print, because `repo logs --follow`
 * must emit each line as it completes. Step-event lines are swallowed, not
 * printed: leaking a `{"step_done":...}` line would poison `$(rdc repo exec …)`.
 * What an app has written is no step, whatever it looks like, and is printed as it is.
 */
function handlePassthroughStdout(renderSteps: boolean, functionName: string): StdoutHandler {
  const emit = (line: string): void => {
    const ofApp = appLineInText(line, functionName);
    if (ofApp !== undefined) {
      writeStdout(`${ofApp}\n`);
      return;
    }
    const trimmed = line.trim();
    const jsonIdx = trimmed.indexOf('{');
    if (jsonIdx >= 0) {
      try {
        const parsed = JSON.parse(trimmed.slice(jsonIdx)) as Record<string, unknown>;
        if (parsed.step_start || parsed.step_done) {
          // Progress to stderr, never stdout: stdout belongs to the command.
          if (renderSteps) renderStepEvent(parsed, writeStderr);
          return;
        }
      } catch {
        /* not a step event, fall through and print it */
      }
    }
    // writeStdout, not process.stdout: inside the MCP/serve dispatch context this output belongs to ONE request's envelope, and writing to the process stream would interleave concurrent tenants' command output.
    const cleaned = cleanRelayLine(line);
    if (cleaned !== undefined) writeStdout(`${cleaned}\n`);
  };

  const splitter = createLineSplitter(emit);
  const handler: StdoutHandler = (data: Buffer) => splitter.push(data);
  handler.flush = () => splitter.flush();
  return handler;
}

/** Create the appropriate stdout handler based on execution options. */
export function createStdoutHandler(
  options: ExecuteOptions,
  collector?: JobOutputCollector
): StdoutHandler {
  if (collector) {
    // Events mode: parse the NDJSON, feed the collector so result.stdout is the reconstructed text (not raw events) that parseCapturedJson expects, and still forward each event to the caller's renderer when it set one.
    const render = options.onEvent;
    return handleEventsStdout((event) => {
      collector.consume(event);
      render?.(event);
    });
  }
  if (options.captureOutput) {
    return () => {};
  }
  if (options.debug) {
    // The output of `repo exec` is the answer itself; anything else is progress.
    const shown = options.passthroughOutput ? (data: Buffer) => data : programText();
    return (data: Buffer) => writeStdout(shown(data));
  }
  // Opt-in, per command: only the verbs whose output IS the answer ask for it, so every other command keeps the step-detection handler unchanged.
  if (options.passthroughOutput) {
    return handlePassthroughStdout(!options.quietSpinners, options.functionName);
  }
  return handleStepDetectionStdout();
}
