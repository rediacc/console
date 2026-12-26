/**
 * The two answers to the language question (components/LanguageSuggestion.astro). Whether it is asked, and in which language,
 * is settled before the first paint: utils/language-question.ts. The Yes is a plain link, so it works before this runs.
 */
import type { Language } from '../i18n/types';
import {
  keepLanguageAnswer,
  LANGUAGE_COOKIE_NAME,
  setLanguageCookie,
} from '../utils/language-cookie';

/** Takes the line away. What the reader sees further down stays where it is. */
function close(line: HTMLElement): void {
  const root = document.documentElement;
  const height = line.offsetHeight;
  const scrolled = window.scrollY;
  root.style.overflowAnchor = 'none';
  line.remove();
  root.style.setProperty('--language-line-height', '0px');
  if (scrolled > 0) window.scrollTo({ top: Math.max(0, scrolled - height), behavior: 'instant' });
  requestAnimationFrame(() => root.style.removeProperty('overflow-anchor'));
}

export function listenForAnswer(line: HTMLElement): void {
  line.querySelector('a')?.addEventListener('click', () => {
    const { page = '' } = line.dataset;
    setLanguageCookie(line.lang as Language);
    window.plausible?.('language_change', { props: { from: page, to: line.lang } });
  });
  line.querySelector('button')?.addEventListener('click', () => {
    keepLanguageAnswer();
    close(line);
  });
  // A page that comes back from the cache of the browser still shows the line that was answered on it.
  window.addEventListener('pageshow', (event) => {
    if (event.persisted && document.cookie.includes(LANGUAGE_COOKIE_NAME)) close(line);
  });
}

const line = typeof document === 'undefined' ? null : document.getElementById('language-line');
if (line) listenForAnswer(line);
