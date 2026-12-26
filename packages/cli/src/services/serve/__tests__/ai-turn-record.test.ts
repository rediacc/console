import type { AiEvent } from '@rediacc/shared/cli-contract/wire';
import { describe, expect, it } from 'vitest';
import { type RecordedTurn, warnUnrecorded } from '../ai-turn-record.js';

const turnWith = (unrecorded: string[]): RecordedTurn =>
  ({ unrecorded }) as unknown as RecordedTurn;

describe('warnUnrecorded', () => {
  it('tells each reason once across the steps of a resumed task, under distinct card ids', () => {
    const turn = turnWith(['first reason']);
    const events: AiEvent[] = [];
    warnUnrecorded(turn, (event) => events.push(event));
    // A resumed step runs the same turn object again: nothing fresh, nothing emitted.
    warnUnrecorded(turn, (event) => events.push(event));
    expect(events).toHaveLength(1);
    turn.unrecorded.push('second reason');
    warnUnrecorded(turn, (event) => events.push(event));
    const ids = events.map((event) => (event as { toolCallId: string }).toolCallId);
    expect(ids).toHaveLength(2);
    expect(new Set(ids).size).toBe(2);
    expect(JSON.stringify(events[1])).toContain('second reason');
    expect(JSON.stringify(events[1])).not.toContain('first reason');
  });
});
