import { describe, expect, it } from 'vitest';
import { SUPPORTED_LANGUAGES } from '../../i18n/types.js';
import { documentVersions } from '../index.js';
import {
  SUBPROCESSOR_LISTS,
  type SubprocessorLists,
  subprocessorChanges,
} from '../subprocessors.js';

const LISTS: SubprocessorLists = {
  versions: {
    '2026-01-01': ['Alpha, Inc. (US): hosting', 'Beta (EU): mail'],
    '2026-02-01': ['Alpha, Inc. (US): hosting and containers', 'Gamma (IE): answers'],
  },
  latest: {
    en: ['Alpha, Inc. (US): hosting and containers', 'Gamma (IE): answers'],
    de: ['Alpha, Inc. (USA): Hosting und Container', 'Gamma (Irland): Antworten'],
  },
};

describe('subprocessorChanges', () => {
  it('names what is new, what changed and what is gone since a version, in the language of the reader', () => {
    expect(subprocessorChanges('2026-01-01', '2026-02-01', 'de', LISTS)).toEqual({
      added: ['Gamma (Irland): Antworten'],
      changed: ['Alpha, Inc. (USA): Hosting und Container'],
      removed: ['Beta'],
    });
  });

  it('is empty when the list did not change', () => {
    expect(subprocessorChanges('2026-02-01', '2026-02-01', 'en', LISTS)).toEqual({
      added: [],
      changed: [],
      removed: [],
    });
  });

  it('stops at the version asked for: a later draft is not told, and what it reworded is English', () => {
    const lists: SubprocessorLists = {
      versions: {
        ...LISTS.versions,
        '2026-03-01': ['Alpha, Inc. (US): hosting', 'Gamma (IE): answers', 'Delta (FR): sums'],
      },
      latest: {
        de: ['Alpha, Inc. (USA): Hosting', 'Gamma (Irland): Antworten', 'Delta (FR): Summen'],
      },
    };
    expect(subprocessorChanges('2026-01-01', '2026-02-01', 'de', lists)).toEqual({
      added: ['Gamma (Irland): Antworten'],
      changed: ['Alpha, Inc. (US): hosting and containers'],
      removed: ['Beta'],
    });
  });

  it('refuses a version whose list is unknown, and never answers that nothing changed', () => {
    expect(() => subprocessorChanges('2025-01-01', '2026-02-01', 'en', LISTS)).toThrow(
      '2025-01-01'
    );
    expect(() => subprocessorChanges('2026-01-01', '2025-01-01', 'en', LISTS)).toThrow(
      '2025-01-01'
    );
  });

  it('the generated lists cover every version of the agreement and every language', () => {
    expect(Object.keys(SUBPROCESSOR_LISTS.versions)).toEqual(
      documentVersions('data-processing-agreement').map((v) => v.version)
    );
    const latest = Object.values(SUBPROCESSOR_LISTS.versions).at(-1) ?? [];
    expect(latest.length).toBeGreaterThan(0);
    expect(SUBPROCESSOR_LISTS.latest.en).toEqual(latest);
    for (const language of SUPPORTED_LANGUAGES) {
      expect(SUBPROCESSOR_LISTS.latest[language], language).toHaveLength(latest.length);
    }
  });
});
