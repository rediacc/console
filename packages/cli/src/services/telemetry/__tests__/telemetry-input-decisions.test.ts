/**
 * Every option that takes a value has a recorded decision: its value is sent, or it is masked. A new
 * option fails here until it is added to one of the two lists in telemetry-input-decisions.ts.
 */

import { CLI_CONTRACT, type ContractOption } from '@rediacc/shared/cli-contract';
import { describe, expect, it } from 'vitest';
import { hasClosedValue } from '../command-span-inputs.js';
import { MASKED_OPTION_VALUES, SENT_OPTION_VALUES } from '../telemetry-input-decisions.js';

function undecided(options: readonly ContractOption[]): string[] {
  return options
    .map((o) => o.long)
    .filter((long) => SENT_OPTION_VALUES.has(long) === MASKED_OPTION_VALUES.has(long));
}

const all = CLI_CONTRACT.commands.flatMap((c) => c.options).filter((o) => o.valueTaking);

describe('the telemetry decision on every option', () => {
  it('reports an option without a decision (the control: the check can fail)', () => {
    const option = { ...all[0], long: 'brand-new-option' };
    expect(undecided([option])).toEqual(['brand-new-option']);
  });

  it('exists for every option that takes a value', () => {
    expect([...new Set(undecided(all))]).toEqual([]);
  });

  it('sends a value only where the contract closes it to choices or a number', () => {
    const open = all.filter((o) => SENT_OPTION_VALUES.has(o.long) && !hasClosedValue(o));
    expect(open.map((o) => o.long)).toEqual([]);
  });

  it('names no option that no longer exists', () => {
    const known = new Set(all.map((o) => o.long));
    const stale = [...SENT_OPTION_VALUES, ...MASKED_OPTION_VALUES].filter((o) => !known.has(o));
    expect(stale).toEqual([]);
  });
});
