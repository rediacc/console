import { baselineAdditions, renderRefusal, writeBaselineVerdict } from './shrink-only-baseline.js';

/** The value after `--flag` in an argv list, or undefined when the flag is absent. */
export function flagValue(argv: string[], name: string): string | undefined {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
}

/**
 * The whole drain-only sequence in one call: what the new set added over the old, the verdict, and the
 * rendered refusal. Returns the refusal text, or null when the new set only shrank. The first-seed flag
 * is never offered here; a gate that has a seed path calls `writeBaselineVerdict` itself.
 */
export const shrinkOnlyRefusal = (
  previous: readonly string[],
  next: readonly string[],
  ctx: { baselineLabel: string; noun: string; baselineExists?: boolean }
): string | null => {
  const verdict = writeBaselineVerdict({
    baselineExists: ctx.baselineExists ?? true,
    firstSeedFlag: false,
    additions: baselineAdditions(previous, next),
  });
  if (verdict === null) return null;
  return renderRefusal(verdict, {
    baselineLabel: ctx.baselineLabel,
    noun: ctx.noun,
    previousCount: previous.length,
    newCount: next.length,
  });
};
