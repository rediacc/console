/**
 * The leaves a `config field set` writes that the document does not hold yet.
 *
 * The run gets the whole document, so nothing it lacks is hidden from it. The executor cannot know that: a leaf that
 * is missing from a slice is either not there or was left out. The client holds everything, so it names the new ones
 * absent beside the slice, and the executor refuses to write any other leaf that the slice does not carry.
 */

import { splitLeaves } from '../config-crypto/leaf-keys.js';
import { documentFromSections, wireSections } from './document.js';

/** The value of `--new` as the command reads it: JSON, else the text itself (commands/config/field.ts). */
function parsed(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value.trim());
  } catch {
    return value;
  }
}

function withValue(root: unknown, segments: readonly string[], value: unknown): unknown {
  const [head, ...rest] = segments;
  if (head === undefined) return value;
  const node = root !== null && typeof root === 'object' && !Array.isArray(root) ? root : {};
  const child = (node as Record<string, unknown>)[head];
  return { ...node, [head]: withValue(child, rest, value) };
}

/** Pointers of the leaves in the edited document that are not in `present`; none for a value that makes no document. */
export function writtenLeaves(
  params: Readonly<Record<string, unknown>>,
  sections: Record<string, unknown>,
  present: ReadonlySet<string>
): string[] {
  const { pointer } = params;
  if (typeof pointer !== 'string' || !('new' in params)) return [];
  const segments = pointer
    .split('/')
    .slice(1)
    .map((s) => s.replaceAll('~1', '/').replaceAll('~0', '~'));
  try {
    const document = documentFromSections(structuredClone(sections), { id: '', version: 0 });
    const edited = withValue(document, segments, parsed(params.new));
    if (edited === null || typeof edited !== 'object' || Array.isArray(edited)) return [];
    return splitLeaves(wireSections(edited as typeof document))
      .map((leaf) => leaf.pointer)
      .filter((leaf) => !present.has(leaf));
  } catch {
    // The run refuses such a value itself, in its own words.
    return [];
  }
}
