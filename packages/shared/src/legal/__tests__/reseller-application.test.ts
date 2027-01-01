import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { WK_CONTACT_EMAIL } from '../../config/well-known.generated.js';
import { KEEP_MONTHS, RESELLER_NOTICE, RESELLER_NOTICE_VERSION } from '../reseller-application.js';

/** Each published version with the hash of its words. A changed word is a new line here and a new version in the file. */
const VERSIONS: Record<string, string> = {
  '2026-12-24.1': 'caf18d8c7753ffd2b29b00bd7961de0a1a01575d7e7c75459966d13f955a888d',
  '2026-12-25': '52f2d7dd7e6408a814290bbbc5c192c5ea0219dbf40c5f191775af80dd9fc8ff',
  '2026-12-25.1': 'ba1115b6c17ffa8c078eed75d2bdecd988b745406dec682f11ab9df8464acc63',
};

describe('the text about the data of a reseller application', () => {
  it('keeps its words as long as it keeps its version', () => {
    const hash = createHash('sha256').update(JSON.stringify(RESELLER_NOTICE)).digest('hex');
    expect(hash).toBe(VERSIONS[RESELLER_NOTICE_VERSION]);
  });

  it.each(Object.keys(RESELLER_NOTICE))(
    'has every part in %s, with our address and the times that the server deletes by',
    (lang) => {
      const { en } = RESELLER_NOTICE;
      const notice = RESELLER_NOTICE[lang];
      expect(Object.keys(notice)).toEqual(Object.keys(en));
      for (const text of Object.values(notice)) expect(text.trim()).not.toBe('');
      expect((notice.kept.match(/\d+/g) ?? []).map(Number)).toEqual([
        KEEP_MONTHS.undecided,
        KEEP_MONTHS.declined,
        KEEP_MONTHS.invited,
      ]);
      expect(notice.who).toContain(WK_CONTACT_EMAIL);
      expect(notice.object).toContain(WK_CONTACT_EMAIL);
    }
  );
});
