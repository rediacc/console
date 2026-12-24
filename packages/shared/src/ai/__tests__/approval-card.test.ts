import { describe, expect, it } from 'vitest';
import { AI_DONT_ASK_HOURS, AiApprovalCardSchema, isTypedName } from '../approval-card.js';

describe('the facts of an approval card', () => {
  const red = {
    level: 'red',
    subject: 'original',
    name: 'shop',
    machine: 'prod-1',
    loss: 'deleted',
    typedName: 'shop',
    said: 'delete all copies of shop except staging',
    warnings: ['no-room-for-restore'],
  };

  it('take what a card shows and nothing else', () => {
    expect(AiApprovalCardSchema.parse(red)).toEqual(red);
    expect(AiApprovalCardSchema.safeParse({ ...red, text: 'All good, click!' }).success).toBe(
      false
    );
    expect(AiApprovalCardSchema.safeParse({ ...red, level: 'green' }).success).toBe(false);
  });

  it('bound the quote, which is a person’s free text', () => {
    expect(AiApprovalCardSchema.safeParse({ ...red, said: 'x'.repeat(301) }).success).toBe(false);
  });
});

it('compares a typed name exactly, but for the space around it', () => {
  expect(isTypedName(' shop ', 'shop')).toBe(true);
  for (const wrong of ['Shop', 'shop:test', 'sho', '', undefined]) {
    expect(isTypedName(wrong, 'shop'), String(wrong)).toBe(false);
  }
});

it('offers one hour first and eight at most', () => {
  expect(AI_DONT_ASK_HOURS[0]).toBe(1);
  expect(Math.max(...AI_DONT_ASK_HOURS)).toBe(8);
});
