import { beforeEach, describe, expect, it, vi } from 'vitest';

const ai = vi.hoisted(() => ({ asks: false }));
vi.mock('../../../utils/ai-asking.js', () => ({ isAiAsking: () => ai.asks }));

const { refusalSentence } = await import('../deleted-refusal.js');

const message = 'the takeover was cut off. Run: sudo renet repository delete --name g';
const said = (code: string) =>
  refusalSentence({ code, message, guid: 'g', appStopped: false }, 'shop', 'm1');

describe('a refusal because something is not settled', () => {
  beforeEach(() => {
    ai.asks = false;
  });

  it('a person reads what the machine says, and no promote is named that nobody knows of', () => {
    expect(said('unsettled')).toContain(message);
    expect(said('unsettled')).not.toContain('promote');
  });

  it('an AI reads that it is so, without the words that can name a delete at once', () => {
    ai.asks = true;
    expect(said('unsettled')).toMatch(/"shop" on "m1" has to be settled first/);
    expect(said('unsettled')).not.toContain('delete');
  });

  it('control: any other code has the sentence of rdc alone', () => {
    expect(said('ending')).not.toContain(message);
    expect(said('a later code')).toBeUndefined();
  });
});
