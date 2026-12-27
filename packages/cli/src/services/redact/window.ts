/**
 * A piece of a file for an assistant starts and ends at whole lines: half a value, or a value without the name before
 * it, is recognised by no rule.
 */
export function pieceFor(
  pathKey: string,
  params: Readonly<Record<string, unknown>>,
  text: string
): string {
  return pathKey === 'repo cat' ? wholeLines(text, params) : text;
}

/** `text` without the line that `offset` or a byte limit cut. */
export function wholeLines(text: string, params: Readonly<Record<string, unknown>>): string {
  const offset = Number(params.offset ?? 0);
  const max = Number(params['max-bytes'] ?? params.maxBytes ?? 0);
  let piece = text;
  if (max > 0 && Buffer.byteLength(text, 'utf8') >= max) {
    piece = piece.slice(0, piece.lastIndexOf('\n') + 1);
  }
  if (offset > 0) {
    const first = piece.indexOf('\n');
    piece = first === -1 ? '' : piece.slice(first + 1);
  }
  return piece;
}
