import { expect, it } from 'vitest';
import { CUT_OFF_TEXT, isCutShort } from '../cut-off.js';

it('marks an answer that stops in the middle, and not one that ended or says so itself', () => {
  expect(isCutShort('length', 'First stop the repository, then')).toBe(true);
  expect(isCutShort('stop', 'First stop the repository.')).toBe(false);
  expect(isCutShort('length', `I looked it up.\n\n${CUT_OFF_TEXT}`)).toBe(false);
});
