import { type FC, type KeyboardEvent, useEffect, useRef, useState } from 'react';
import { getLanguageFlag, getLanguageName } from '../i18n/language-utils';
import type { Language } from '../i18n/types';
import '../styles/language-switcher.css';

/**
 * The language of one video. It is no choice for the website: the menu "Location and language" (PlaceMenu) stores that.
 * It loads with the video player and nothing else uses it, so it stays small (check:ci-client-bundle-budget); its two
 * icons are drawn by the stylesheet.
 */
const LanguageMenu: FC<{
  currentLang: Language;
  languages: readonly Language[];
  onLanguageChange?: (lang: Language) => void;
  ariaLabel: string;
}> = ({ currentLang, languages, onLanguageChange, ariaLabel }) => {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  /** The trigger, then the languages of the open menu. */
  const buttons = () => [...(root.current?.querySelectorAll('button') ?? [])];

  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLElement>('.active')?.focus();
    const away = ({ target }: MouseEvent) => {
      if (!root.current?.contains(target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', away);
    return () => document.removeEventListener('mousedown', away);
  }, [open]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (!open) return;
    const [trigger, ...items] = buttons();
    const at = items.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'Escape') {
      setOpen(false);
      trigger.focus();
    }
    const next = { ArrowDown: at + 1, ArrowUp: Math.max(at, 0) - 1, Home: 0, End: -1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    items.at(next % items.length)?.focus();
  };

  const labels = (lang: Language, name: string) => (
    <>
      <span className={`${name}flag`}>{getLanguageFlag(lang)}</span>
      <span className={`${name}name`}>{getLanguageName(lang)}</span>
    </>
  );
  // The name holds the language the button shows, so a voice user can say what they see (WCAG 2.5.3).
  return (
    <div className="language-selector" ref={root} onKeyDown={onKeyDown}>
      <button
        type="button"
        className="language-trigger"
        onClick={() => setOpen(!open)}
        aria-label={`${ariaLabel}: ${getLanguageName(currentLang)}`}
        aria-expanded={open}
        aria-haspopup="menu"
        data-track="cta_click"
        data-track-label="language-trigger"
      >
        {labels(currentLang, 'language-')}
      </button>
      {open && (
        <div className="language-menu top" role="menu" aria-label={ariaLabel}>
          {languages.map((lang) => (
            <button
              key={lang}
              type="button"
              className={`language-option ${lang === currentLang ? 'active' : ''}`}
              onClick={() => {
                onLanguageChange?.(lang);
                setOpen(false);
              }}
              role="menuitem"
              tabIndex={-1}
              aria-current={lang === currentLang || undefined}
              data-track="cta_click"
              data-track-label="language-option"
            >
              {labels(lang, '')}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

export default LanguageMenu;
