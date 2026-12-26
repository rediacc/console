/**
 * The sanctioned `(corrected ASKED:<minute>Z) <form>` sub-line under a plan box (docs/agent-reference/plan-records.md).
 *
 * Box text cannot change once signed, so a box that names a command the CLI no longer takes is corrected by an indented sub-line carrying the form that runs. The command validator skips the superseded box (its line, its continuation lines, and any tick record or sub-line between the box and its correction line) and validates the corrected form instead.
 */

const BOX_LINE = /^- \[[ x>?]\] /;
const CORRECTED = /^\s+\(corrected ASKED:\d{4}-\d{2}-\d{2}T\d{2}:\d{2}Z\)\s*(.*)$/;
const TICKED = /^\s+\(ticked\)/;

/** One superseded box: the lines it spans up to its correction line (0-based, inclusive start, exclusive end) and the corrected sub-line's text after the tag. */
export interface CorrectedBox {
  start: number;
  end: number;
  correctedLine: number;
  form: string;
}

export function findCorrectedBoxes(lines: readonly string[]): CorrectedBox[] {
  const found: CorrectedBox[] = [];
  for (let i = 0; i < lines.length; i++) {
    if (!BOX_LINE.test(lines[i])) continue;
    let j = i + 1;
    // Continuation lines: indented and neither a tick record nor another correction.
    while (
      j < lines.length &&
      /^\s+\S/.test(lines[j]) &&
      !CORRECTED.test(lines[j]) &&
      !TICKED.test(lines[j])
    )
      j++;
    // The correction may follow the box's tick or other sub-lines; take the first one before the next box.
    let k = j;
    while (k < lines.length && !BOX_LINE.test(lines[k]) && /^\s+\S/.test(lines[k])) {
      const m = CORRECTED.exec(lines[k]);
      if (m) {
        // A correction with no rdc form validates nothing, so it must not blank the box it would replace; a later correction may still carry one.
        if (correctedCommands(m[1]).length === 0) {
          k++;
          continue;
        }
        // The masked range runs to the correction line, so a tick record or sub-line between the box and its correction is superseded with it.
        found.push({ start: i, end: k, correctedLine: k, form: m[1] });
        break;
      }
      k++;
    }
  }
  return found;
}

/** The text with every superseded box blanked line for line, so line numbers stay true. */
export function maskCorrectedBoxes(content: string): string {
  const lines = content.split(/\r?\n/);
  for (const box of findCorrectedBoxes(lines))
    for (let i = box.start; i < box.end; i++) lines[i] = '';
  return lines.join('\n');
}

/** The `rdc` commands a corrected sub-line states: each backtick span starting with `rdc`, else the rest of the line when it starts with `rdc`. */
export function correctedCommands(form: string): string[] {
  const spans = [...form.matchAll(/`([^`]+)`/g)].map((m) => m[1].trim());
  const candidates = spans.length > 0 ? spans : [form.trim()];
  return candidates.filter((c) => /^(?:\.\/)?rdc(?:\.sh)?\s/.test(c));
}

/** A signed plan box is a record: its text cannot be edited without changing its signature, so it is not held to the CLI example grammar. */
export function isPlanRecordFile(relPath: string): boolean {
  return /^agent\/plans\/PLAN-[^/]+\.md$/.test(relPath);
}

/** The text with every plan box (the box line plus its indented continuation, tick and correction lines) blanked line for line. Prose between boxes stays. */
export function maskPlanBoxes(content: string): string {
  const lines = content.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    if (!BOX_LINE.test(lines[i])) continue;
    lines[i] = '';
    while (i + 1 < lines.length && /^\s+\S/.test(lines[i + 1])) lines[++i] = '';
  }
  return lines.join('\n');
}
