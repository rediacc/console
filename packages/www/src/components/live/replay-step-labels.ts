/** Server side only: the plain names of the steps that a replay shows, so that the island ships them and not the table. */
import { stepNameOf } from '@rediacc/account-ui/run-animations/step-names';

/** The names of the given steps from the `stepNames` of a catalog; a step that has none is left out, and the island writes its own out. */
export function pickStepLabels(
  { stepNames = {} }: { stepNames?: unknown },
  steps: readonly string[]
): Record<string, string> {
  const words = stepNames as Readonly<Record<string, unknown>>;
  return Object.fromEntries(
    steps.flatMap((step): [string, string][] => {
      const name = stepNameOf(step);
      const label = words[name];
      return name !== 'other' && typeof label === 'string' ? [[step, label]] : [];
    })
  );
}
