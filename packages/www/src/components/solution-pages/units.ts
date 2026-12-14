/**
 * A number and its unit kept on one line: the space between a digit and a unit becomes a no-break space, so
 * "53 to 56 s" never leaves its "s" alone on the next line (pages review r2, kubernetes-cluster-mobility). The
 * copy keeps its plain spaces; the solution page template applies this where it renders copy with figures.
 */
const NUMBER_UNIT = /(\d) (ms|s|min|h|KB|KiB|MB|MiB|GB|GiB|TB|TiB|%)(?![\p{L}\d])/gu;

export function keepUnits(text: string): string;
export function keepUnits(text: string | undefined): string | undefined;
export function keepUnits(text: string | undefined): string | undefined {
  return text?.replace(NUMBER_UNIT, '$1 $2');
}
