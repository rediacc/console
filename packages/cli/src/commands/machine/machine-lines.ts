/** What the machine says of itself in `machine health`, beside its apps. None of it is the fault of an app, so it changes no verdict. */

import { t } from '../../i18n/index.js';
import { isAiAsking } from '../../utils/ai-asking.js';

/** The fields of renet, each a line that is there when something is to be said. */
const SHORT = {
  exposure_text: 'commands.machine.health.exposureMarkLost',
  own_address6_text: 'commands.machine.health.noOwnAddress6',
} as const;

type Field = keyof typeof SHORT;

/** Each field that is there, with its line. */
export interface MachineLines {
  exposure_text?: string;
  own_address6_text?: string;
}

const FIELDS = Object.keys(SHORT) as Field[];

export function machineLinesIn(answer: Partial<Record<Field, unknown>>): {
  machineLines?: MachineLines;
} {
  const said = FIELDS.flatMap((field) => {
    const line = answer[field];
    return typeof line === 'string' && line !== '' ? [[field, line] as const] : [];
  });
  return said.length > 0 ? { machineLines: Object.fromEntries(said) } : {};
}

/** The line of the machine says a person what to do. An AI gets what holds. */
export const machineLinesFields = (lines: MachineLines): MachineLines =>
  isAiAsking()
    ? Object.fromEntries(FIELDS.filter((f) => lines[f]).map((f) => [f, t(SHORT[f])]))
    : lines;
