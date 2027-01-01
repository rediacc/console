import type React from 'react';
import { getHreflang, getLanguageName, SUPPORTED_LANGUAGES } from '../../i18n/language-utils';
import { languageHref, NO_SCRIPT_ID } from './names';

/** The same page in every language as plain links, for a browser without script and for a menu that did not load. */
export const LanguageList: React.FC<{ page: Parameters<typeof languageHref>[1] }> = ({ page }) => (
  <ul>
    {SUPPORTED_LANGUAGES.map((code) => (
      <li key={code}>
        <a
          href={languageHref(code, page)}
          hrefLang={getHreflang(code)}
          lang={code}
          data-track="cta_click"
          data-track-label="place-language-link"
        >
          {getLanguageName(code)}
        </a>
      </li>
    ))}
  </ul>
);

/** The links without script. The footer renders them on the server only. */
const LanguageLinks: React.FC<{ label: string; path: string }> = ({ label, path }) => (
  <noscript>
    <nav id={NO_SCRIPT_ID} className="place-links" aria-label={label}>
      <LanguageList page={{ pathname: path, search: '', hash: '' }} />
    </nav>
  </noscript>
);

export default LanguageLinks;
