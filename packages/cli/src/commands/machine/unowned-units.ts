/** The services of the host that no app can be told for and that have an open address, as `machine health` says them. */

import { t } from '../../i18n/index.js';
import { isAiAsking } from '../../utils/ai-asking.js';

/** A connection with limits has the count alone. */
export interface UnownedUnits {
  count: number;
  names?: string[];
  /** What the machine says of them: a line for each, with the commands for a person. */
  text?: string[];
}

export const unownedUnitsIn = (
  names: unknown,
  text: unknown
): { unownedUnits?: UnownedUnits & { names: string[] } } =>
  Array.isArray(names) && names.length > 0
    ? {
        unownedUnits: {
          count: names.length,
          names: names.map(String),
          ...(Array.isArray(text) && text.length > 0 && { text: text.map(String) }),
        },
      }
    : {};

/** For a structured output. The machine's lines have commands for a person in them, so an AI gets the names. */
export const unownedUnitsFields = ({ count, names, text }: UnownedUnits): object => ({
  unowned_units: count,
  ...(names && { unowned_unit_names: names }),
  ...(text && !isAiAsking() && { unowned_units_text: text }),
});

/** The lines about them. They change no verdict: no app has a fault. */
export function unownedUnitsLines({ count, names, text }: UnownedUnits): string[] {
  if (text && !isAiAsking()) return text;
  const line = t('commands.machine.health.unownedUnits', { count });
  return [names ? `${line}: ${names.join(', ')}` : line];
}
