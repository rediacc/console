import { describe, expect, it } from 'vitest';
import { NARROWEST, optionsFor, type Reach, reachOf, widerThan } from '../repo-migrate-width.js';

const at = (egress: string, more: Partial<Reach> = {}): Reach => ({
  egress,
  shellsExempt: false,
  workers: false,
  ...more,
});

describe('whether a repository can do more than before', () => {
  it.each([
    // [now, was]
    ['none', 'none'],
    ['none', 'registry'],
    ['registry', 'registry'],
    ['registry', 'a.example'],
    ['a.example', 'b.example,a.example'],
    ['a.example', 'open'],
    ['open', 'open'],
  ])('network %s after %s is not more', (now, was) => {
    expect(widerThan(at(now), at(was))).toEqual([]);
  });

  it.each([
    ['registry', 'none'],
    ['a.example', 'none'],
    ['open', 'none'],
    ['a.example', 'registry'],
    ['open', 'registry'],
    ['a.example,c.example', 'a.example'],
    ['open', 'a.example'],
  ])('network %s after %s is more', (now, was) => {
    expect(widerThan(at(now), at(was))).toEqual(['network']);
  });

  it('the sessions and the workers count for themselves', () => {
    const all = { shellsExempt: true, workers: true };
    expect(widerThan(at('none', all), at('none'))).toEqual(['shells', 'workers']);
    expect(widerThan(at('none'), at('none', all))).toEqual([]);
    // An open network has bound no session.
    expect(widerThan(at('registry', { shellsExempt: true }), at('open'))).toEqual([]);
  });

  it('nothing is more than the narrowest only when it is the narrowest', () => {
    expect(widerThan(NARROWEST, NARROWEST)).toEqual([]);
    expect(widerThan(at('registry'), NARROWEST)).toEqual(['network']);
  });

  it('the options set what is missing to what it was', () => {
    expect(optionsFor(['network', 'shells', 'workers'], at('a.example,b.example'))).toBe(
      '--egress a.example,b.example --egress-shells bound --workers held'
    );
  });
});

describe('what an answer of a machine says', () => {
  it('is what is in force', () => {
    const egress = { effective: 'none', shells: 'exempt', parked: true };
    expect(reachOf({ egress })).toEqual(at('none', { shellsExempt: true }));
    expect(reachOf({ egress, allowed: { workers: { run: true } } })?.workers).toBe(true);
  });

  it('workers that nothing holds back run', () => {
    expect(reachOf({ egress: { effective: 'open', parked: false } })?.workers).toBe(true);
  });

  it.each([
    ['nothing', {}],
    ['an error', { egress: { error: 'broken' } }],
    ['settings that cannot be read', { egress: { effective: 'none' }, allowed: { error: 'x' } }],
  ])('%s says nothing', (_what, answer) => {
    expect(reachOf(answer)).toBeUndefined();
  });
});
