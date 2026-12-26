/**
 * "Location and language": two choices that do not depend on each other, and the currency as a third one where more than
 * one price list is open. The location counts at once; another language is another address, so that one opens the page
 * again. The location, the currency and what may be stored: utils/place-store.ts.
 *
 * Three places, one island each: a small button in the bar, a row of the drawer that unfolds, a button in the footer.
 * Without script the footer holds plain links to the page in every language (place-menu/LanguageLinks.tsx), and the bar a
 * link to them.
 *
 * Every page carries the button, and most visits never open it: what it opens (place-menu/PlacePanel.tsx, with the lists
 * and the search) is fetched when somebody reaches for it.
 */
import React, { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { getLanguageName } from '../i18n/language-utils';
import { useTranslation } from '../i18n/react';
import type { Language } from '../i18n/types';
import { type PlaceState, placeStore, UNKNOWN_PLACE } from '../utils/place-store';
import { LanguageList } from './place-menu/LanguageLinks';
import { NO_SCRIPT_ID, placeName } from './place-menu/names';
import type { PlacePanelProps } from './place-menu/PlacePanel';
import '../styles/place-menu.css';

type Panel = React.ComponentType<PlacePanelProps>;

let request: Promise<Panel> | undefined;

/** One request for all menus of the page. A failed one is forgotten, so the next press asks again. */
function loadPanel(): Promise<Panel> {
  request ??= import('./place-menu/PlacePanel').then(
    (module) => module.default,
    (error: unknown) => {
      request = undefined;
      throw error;
    }
  );
  return request;
}

/** The pointer or the focus on the button: the panel is there before the press. */
const reachForPanel = () => void loadPanel().catch(() => {});

function usePlace(): PlaceState {
  const state = useSyncExternalStore(
    (listener) => placeStore().subscribe(() => listener()),
    () => placeStore().state(),
    () => UNKNOWN_PLACE
  );
  useEffect(() => void placeStore().ready(), []);
  return state;
}

/** The parts of countries with a name of their own (`pages.availability.areas`). */
function useAreaName(lang: Language): (area: string) => string | null {
  const { to } = useTranslation(lang);
  const names = to('pages.availability.areas') as Record<string, string> | undefined;
  return (area) => names?.[area] ?? null;
}

const GlobeIcon: React.FC = () => (
  <svg
    className="place-globe"
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    aria-hidden="true"
  >
    <circle cx="12" cy="12" r="9" />
    <path d="M12 3c-2.5 3-2.5 15 0 18M12 3c2.5 3 2.5 15 0 18" />
    <path d="M3 12h18" />
  </svg>
);

interface WaitingPanelProps {
  id: string;
  lang: Language;
  failed: boolean;
}

/** Stands where the panel will be while it loads, and stays with plain links when it does not come. */
export const WaitingPanel: React.FC<WaitingPanelProps> = ({ id, lang, failed }) => {
  const { t } = useTranslation(lang);
  return (
    <div id={id} className="place-panel" aria-busy={!failed}>
      <p className="place-wait" role="status">
        {t(failed ? 'placeMenu.failed' : 'placeMenu.loading')}
      </p>
      {failed && (
        <nav className="place-links" aria-label={t('placeMenu.language')}>
          <LanguageList page={window.location} />
        </nav>
      )}
    </div>
  );
};

interface PlaceMenuProps {
  lang: Language;
  variant: 'bar' | 'drawer' | 'footer';
}

const PlaceMenu: React.FC<PlaceMenuProps> = ({ lang, variant }) => {
  const { t } = useTranslation(lang);
  const areaName = useAreaName(lang);
  const state = usePlace();
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState<{ Panel: Panel } | null>(null);
  const [failed, setFailed] = useState(false);
  const id = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  // The drawer covers the page and unfolds the fields in place: nothing lies over anything there.
  const floats = variant !== 'drawer';

  const toggle = () => {
    setOpen(!open);
    if (open || loaded) return;
    setFailed(false);
    loadPanel().then(
      (Panel) => setLoaded({ Panel }),
      () => setFailed(true)
    );
  };

  // An open list has taken the key before (PlaceField), and what is left goes on to the header, which closes its drawer.
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key !== 'Escape' || !open || !floats) return;
    event.stopPropagation();
    setOpen(false);
    buttonRef.current?.focus();
  };

  const { place } = state;
  const country = variant === 'bar' ? place.country : placeName(place.id, lang, areaName);

  return (
    <div className={`place-menu place-menu--${variant}`} ref={rootRef} onKeyDown={onKeyDown}>
      <button
        type="button"
        ref={buttonRef}
        className={`place-trigger${variant === 'drawer' ? ' nav-drawer-row' : ''}`}
        aria-expanded={open}
        aria-controls={`${id}-panel`}
        onPointerEnter={reachForPanel}
        onFocus={reachForPanel}
        onClick={toggle}
        data-track="cta_click"
        data-track-label="place-trigger"
      >
        <GlobeIcon />
        <span className="sr-only">{`${t('placeMenu.title')}: `}</span>
        <span className="place-shown">
          {country && (
            <>
              <span className="place-country">{country}</span>
              <span className="place-dot" aria-hidden="true" />{' '}
            </>
          )}
          <span className="place-language">{getLanguageName(lang)}</span>
        </span>
        <svg
          className="place-trigger-chevron"
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          aria-hidden="true"
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>
      {variant === 'bar' && (
        <noscript>
          <a
            className="place-trigger"
            href={`#${NO_SCRIPT_ID}`}
            data-track="cta_click"
            data-track-label="place-no-script"
          >
            {getLanguageName(lang)}
          </a>
        </noscript>
      )}
      {open && !loaded && <WaitingPanel id={`${id}-panel`} lang={lang} failed={failed} />}
      {open && loaded && (
        <loaded.Panel
          id={`${id}-panel`}
          lang={lang}
          state={state}
          areaName={areaName}
          floats={floats}
          menu={rootRef}
          close={() => setOpen(false)}
        />
      )}
    </div>
  );
};

export default PlaceMenu;
