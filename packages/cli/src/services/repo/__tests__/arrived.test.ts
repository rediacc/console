import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ warned: [] as string[], isAi: false }));
vi.mock('../../core/output.js', () => ({
  outputService: { warn: (text: string) => void h.warned.push(text) },
}));
vi.mock('../../../utils/ai-asking.js', () => ({ isAiAsking: () => h.isAi }));

import { sayArrived, sayLimitsNotCopied } from '../arrived.js';

const text = 'shop:test arrived with no network and its workers held';
const command = 'sudo renet repository policy set --name x --egress registry';
const arrived = { network: 'none', shells: 'bound', workersHeld: true, kept: false, text, command };

beforeEach(() => {
  h.warned = [];
  h.isAi = false;
});

describe('what the machine says of a copy that it got', () => {
  it('names the sentence, the machine and the command', () => {
    sayArrived({ arrived }, 'web-2');
    expect(h.warned).toEqual([`${text}. On web-2: ${command}`]);
  });

  it('says the limits that did not go along as well', () => {
    const limitsNotSent = { options: null, text: 'the limits of shop do not go along.', command };
    sayArrived({ arrived: { ...arrived, text: null, command: null }, limitsNotSent }, 'web-2');
    expect(h.warned).toEqual([`the limits of shop do not go along. On web-2: ${command}`]);
  });

  it('an AI hears the sentence, not the command of a person', () => {
    h.isAi = true;
    sayArrived({ arrived }, 'web-2');
    expect(h.warned).toEqual([text]);
  });

  it.each([
    ['an older renet', {}],
    ['no answer', undefined],
    ['a machine that did not say it', { arrived: { ...arrived, network: null, text: null } }],
  ])('claims nothing for %s', (_, answer) => {
    sayArrived(answer, 'web-2');
    expect(h.warned).toEqual([]);
  });
});

describe('the limits that a fork did not get', () => {
  it('are read from the answer between the log lines', () => {
    const said =
      'shop:test runs without the limits of shop: rdc repo policy set shop:test --memory-max 1G';
    sayLimitsNotCopied(
      `[repository_fork] creating\n[repository_fork] ${JSON.stringify({ fork: 'x', limits_not_copied: said })}\n`
    );
    expect(h.warned).toEqual([said]);
  });

  it.each(['', undefined, '{"fork":"x"}', '{"limits_not_copied":'])('nothing in %j', (output) => {
    sayLimitsNotCopied(output);
    expect(h.warned).toEqual([]);
  });
});
