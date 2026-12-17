// One import point for the shrink-only baseline trio that the baseline gates all pull in
// together, so their import blocks stop reading as one repeated shape.
export { baselineAdditions, renderRefusal, writeBaselineVerdict } from './shrink-only-baseline.js';

/** The value after `--flag` in an argv list, or undefined when the flag is absent. */
export function flagValue(argv: string[], name: string): string | undefined {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
}
