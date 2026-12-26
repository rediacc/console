/**
 * What happens to the data of the applicant (GDPR, Article 13), in the version that the application is sent with. Who and
 * why stand open, the rest unfolds, and the right to object stands apart from both (Article 21(4)).
 */
import { RESELLER_NOTICE } from '@rediacc/shared/legal/reseller-application';
import type React from 'react';
import type { ResellerWords } from './application';

/** The text of the page's language, or the English one; `attrs` say so where the two differ. */
export function noticeFor(lang: string) {
  const own = Object.hasOwn(RESELLER_NOTICE, lang) ? RESELLER_NOTICE[lang] : null;
  return own
    ? { notice: own, attrs: {} }
    : { notice: RESELLER_NOTICE.en, attrs: { lang: 'en', dir: 'ltr' } as const };
}

export const DataNotice: React.FC<{ lang: string; words: ResellerWords['form'] }> = ({
  lang,
  words,
}) => {
  const { notice, attrs } = noticeFor(lang);
  return (
    <section className="reseller-data" aria-labelledby="reseller-data-title">
      <div {...attrs}>
        <h4 id="reseller-data-title">{notice.title}</h4>
        <p>{notice.who}</p>
        <p>{notice.why}</p>
      </div>
      <details>
        <summary>{words.moreData}</summary>
        <div {...attrs}>
          <p>{notice.sanctions}</p>
          <p>{notice.decision}</p>
          <p>{notice.readers}</p>
          <p>{notice.kept}</p>
          <p>{notice.needed}</p>
          <p>{notice.rights}</p>
        </div>
      </details>
      <div {...attrs}>
        <h4>{notice.objectTitle}</h4>
        <p>{notice.object}</p>
      </div>
      <p>
        <a href={`/${lang}/privacy-policy`} data-track="cta_click">
          {words.privacy}
        </a>
      </p>
    </section>
  );
};
