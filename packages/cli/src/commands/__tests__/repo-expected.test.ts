import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ person: true, askConfirm: vi.fn() }));
vi.mock('../../i18n/index.js', () => ({
  t: (key: string, vars?: object) => `${key} ${JSON.stringify(vars)}`,
}));
vi.mock('../../utils/prompt.js', () => ({ askConfirm: m.askConfirm }));
vi.mock('../repo-policy-lineage.js', () => ({ isPersonAtTerminal: () => m.person }));

const { expectedOf, isSameDataByOtherName } = await import('../repo-expected.js');

const refusal = {
  success: false,
  stderr: `log line\n${JSON.stringify({ code: 'kept_as_another_name', app: 'a', kept_as: 'shop:pre-promote-1', at: 'T' })}\n`,
};
const nameOf = (guid: string) => (guid === 'a' ? 'shop' : undefined);

beforeEach(() => {
  vi.resetAllMocks();
  m.person = true;
});

describe('what a config believes a repository to be', () => {
  it.each([
    [
      { repositoryGuid: 'f', grandGuid: 'a', parentGuid: 'a' },
      { lineage: 'fork', grand: 'a' },
    ],
    [{ repositoryGuid: 'a' }, { lineage: 'original' }],
    [{ repositoryGuid: 'r', grandGuid: 'a' }, {}],
  ])('says of %j no more than it knows', (record, says) => {
    expect(JSON.parse(expectedOf('x', record))).toEqual({ name: 'x', ...says });
    expect(JSON.parse(expectedOf('x', record, true))).toMatchObject({ by: 'person' });
  });
});

describe('data that the machine keeps under another name', () => {
  it.each([true, false])('go by the word of a person: %s', async (yes) => {
    m.askConfirm.mockResolvedValue(yes);
    expect(await isSameDataByOtherName(refusal, 'shop:x', nameOf)).toBe(yes);
    const [question] = m.askConfirm.mock.calls[0];
    for (const shown of ['"name":"shop:x"', '"app":"shop"', '"keptAs":"shop:pre-promote-1"']) {
      expect(question).toContain(shown);
    }
  });

  it('stay refused with nobody to ask, and nothing is asked about another failure', async () => {
    expect(await isSameDataByOtherName({ success: false, error: 'gone' }, 'x', nameOf)).toBe(false);
    const coded = { success: false, stderr: JSON.stringify({ code: 'not_as_expected', app: 'a' }) };
    expect(await isSameDataByOtherName(coded, 'x', nameOf)).toBe(false);
    expect(await isSameDataByOtherName({ success: true }, 'x', nameOf)).toBe(false);
    m.person = false;
    expect(await isSameDataByOtherName(refusal, 'x', nameOf)).toBe(false);
    expect(m.askConfirm).not.toHaveBeenCalled();
  });
});
