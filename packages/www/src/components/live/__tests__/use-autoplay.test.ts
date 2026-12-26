import { describe, expect, it } from 'vitest';
import { leadOf } from '../intent';
import { nextAutoplayMode, stepTarget } from '../use-autoplay';

describe('nextAutoplayMode', () => {
  it('a step pauses a playing player', () => {
    expect(nextAutoplayMode('auto', 'step')).toBe('paused');
  });

  it('a step keeps a paused player paused (it does not start playing again)', () => {
    expect(nextAutoplayMode('paused', 'step')).toBe('paused');
  });

  it('the button toggles between playing and paused', () => {
    expect(nextAutoplayMode('auto', 'toggle')).toBe('paused');
    expect(nextAutoplayMode('paused', 'toggle')).toBe('auto');
  });

  it('after a step, play resumes only when the button is pressed', () => {
    const afterStep = nextAutoplayMode('auto', 'step');
    expect(afterStep).toBe('paused');
    expect(nextAutoplayMode(afterStep, 'toggle')).toBe('auto');
  });

  it('a chat picked from the sidebar plays, paused or not', () => {
    expect(nextAutoplayMode('paused', 'resume')).toBe('auto');
    expect(nextAutoplayMode('auto', 'resume')).toBe('auto');
  });
});

describe('the result as the step after the last caption (stepTarget)', () => {
  const finished = { n: 9 };
  const result = (pending: boolean) => ({ pending, final: () => finished, ask: () => {} });

  it('a step inside the chat lands on the state it asked for', () => {
    expect(stepTarget({ n: 3 }, 1, result(true))).toEqual({ state: { n: 3 }, asked: false });
  });

  it('Next past the last caption shows the finished chat with its result, paused, not the first step', () => {
    expect(stepTarget(null, 1, result(true))).toEqual({ state: finished, asked: true });
    // The step paused autoplay, so the result frame holds until play is pressed.
    expect(nextAutoplayMode('auto', 'step')).toBe('paused');
    expect(leadOf({ mode: 'cloud', typing: false, resultShown: true })).toBe('result');
  });

  it('once the result shows, a further Next leaves the chat (the player decides), and Previous never asks', () => {
    expect(stepTarget(null, 1, result(false))).toBeNull();
    expect(stepTarget(null, -1, result(true))).toBeNull();
    expect(stepTarget(null, 1)).toBeNull();
  });
});
