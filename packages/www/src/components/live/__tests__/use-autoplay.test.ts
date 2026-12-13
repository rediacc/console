import { describe, expect, it } from 'vitest';
import { nextAutoplayMode } from '../use-autoplay';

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
