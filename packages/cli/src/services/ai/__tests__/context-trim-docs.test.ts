/**
 * The doc comments of context-trim.ts sit on the functions they describe (review finding
 * ffa7867c.1): a comment moved above the wrong export left `failedReplyNote` undocumented and two
 * comments stacked over `suggestedReplyNote`. Every export carries its own comment directly above
 * it, and no comment is followed by another.
 */

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const SOURCE = readFileSync(new URL('../context-trim.ts', import.meta.url), 'utf8');

/** The names of the exports with no doc comment ending on the line above them. */
function exportsWithoutDoc(lines: readonly string[]): string[] {
  const missing: string[] = [];
  lines.forEach((line, index) => {
    const exported = /^export (?:async )?(?:function|const|class|interface|type) (\w+)/.exec(line);
    if (!exported) return;
    if (lines[index - 1]?.trim().endsWith('*/') !== true) missing.push(exported[1] as string);
  });
  return missing;
}

/** The lines where a doc comment starts right after another one ends. */
function stackedComments(lines: readonly string[]): number[] {
  const stacked: number[] = [];
  lines.forEach((line, index) => {
    if (line.trim().endsWith('*/') && lines[index + 1]?.trim().startsWith('/**')) {
      stacked.push(index + 1);
    }
  });
  return stacked;
}

describe('context-trim.ts doc comments', () => {
  const lines = SOURCE.split('\n');

  it('document every export directly above it', () => {
    expect(exportsWithoutDoc(lines)).toEqual([]);
  });

  it('never stack two comments over one declaration', () => {
    expect(stackedComments(lines)).toEqual([]);
  });

  it('control: the misplaced shape is caught by both checks', () => {
    const broken = [
      '/** The failure note. */',
      '/** The offer note. */',
      'export function suggestedReplyNote() {}',
      '',
      'export function failedReplyNote() {}',
    ];
    expect(exportsWithoutDoc(broken)).toEqual(['failedReplyNote']);
    expect(stackedComments(broken)).toEqual([1]);
  });
});
