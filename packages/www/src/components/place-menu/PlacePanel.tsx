/** What the menu "Location and language" opens. PlaceMenu.tsx loads this file when somebody reaches for its button. */
import { placeEntry } from '@rediacc/shared/locale/visitor-place';
import type React from 'react';
import { useEffect, useRef } from 'react';
import { getLanguageName, SUPPORTED_LANGUAGES } from '../../i18n/language-utils';
import { useTranslation } from '../../i18n/react';
import type { Language } from '../../i18n/types';
import { setLanguageCookie } from '../../utils/language-cookie';
import { loadOpenLists } from '../../utils/open-lists';
import { type PlaceState, placeStore } from '../../utils/place-store';
import { languageHref, placeName } from './names';
import {
  currencyOptions,
  languageOptions,
  languagesToOffer,
  PLACE_COUNT,
  placeOptions,
  placeToStore,
} from './options';
import PlaceField from './PlaceField';

interface PlaceFieldsProps {
  lang: Language;
  state: PlaceState;
  areaName: (area: string) => string | null;
  onPlace: (place: string) => void;
  onCurrency: (currency: string) => void;
  onLanguage: (language: Language) => void;
}

export const PlaceFields: React.FC<PlaceFieldsProps> = ({
  lang,
  state,
  areaName,
  onPlace,
  onCurrency,
  onLanguage,
}) => {
  const { t } = useTranslation(lang);
  const { place, currency } = state;
  const shared = {
    placeholder: t('pages.availability.choice.placeholder'),
    noMatch: t('placeMenu.noMatch'),
  };
  const currencies = currencyOptions(lang, currency.open);
  const offers = languagesToOffer(place.id, lang);
  const paid = currencies.find(({ value }) => value === currency.currency);

  return (
    <div className="place-fields">
      <PlaceField
        {...shared}
        name="language"
        label={t('placeMenu.language')}
        options={() => languageOptions(lang, place.id)}
        count={SUPPORTED_LANGUAGES.length}
        value={lang}
        shown={getLanguageName(lang)}
        onChoose={(value) => onLanguage(value as Language)}
      />
      <PlaceField
        {...shared}
        name="location"
        label={t('placeMenu.location')}
        options={() => placeOptions(lang, areaName)}
        count={PLACE_COUNT}
        value={placeEntry(place)}
        shown={placeName(place.id, lang, areaName)}
        note={place.source === 'guess' ? t('pages.availability.choice.guessed') : undefined}
        onChoose={onPlace}
      />
      {offers.length > 0 && (
        <div className="place-offers">
          {offers.map((language) => (
            <button
              key={language}
              type="button"
              className="btn btn--secondary btn--sm"
              data-track="cta_click"
              data-track-label="place-offer"
              data-track-dest={language}
              onClick={() => onLanguage(language)}
            >
              {t('placeMenu.continueIn', { language: getLanguageName(language) })}
            </button>
          ))}
        </div>
      )}
      {currencies.length > 1 && (
        <PlaceField
          {...shared}
          name="currency"
          label={t('placeMenu.currency')}
          options={() => currencies}
          count={currencies.length}
          value={currency.currency}
          shown={paid?.label ?? null}
          onChoose={onCurrency}
        />
      )}
      <p className="place-stored">{t('placeMenu.stored')}</p>
    </div>
  );
};

/** Closes the panel for a press outside the menu and for the focus that went on. */
function useDismiss(
  active: boolean,
  menu: React.RefObject<HTMLElement | null>,
  close: () => void
): void {
  const closeRef = useRef(close);
  useEffect(() => {
    closeRef.current = close;
  }, [close]);
  useEffect(() => {
    if (!active) return;
    const onPress = ({ target }: Event) => {
      if (target instanceof Node && !menu.current?.contains(target)) closeRef.current();
    };
    document.addEventListener('pointerdown', onPress);
    document.addEventListener('focusin', onPress);
    return () => {
      document.removeEventListener('pointerdown', onPress);
      document.removeEventListener('focusin', onPress);
    };
  }, [active, menu]);
}

export interface PlacePanelProps {
  id: string;
  lang: Language;
  state: PlaceState;
  areaName: (area: string) => string | null;
  /** Lies over the page. In the drawer it unfolds in place instead. */
  floats: boolean;
  /** The menu with its button: a press in it does not close the panel. */
  menu: React.RefObject<HTMLElement | null>;
  close: () => void;
}

const PlacePanel: React.FC<PlacePanelProps> = ({
  id,
  lang,
  state,
  areaName,
  floats,
  menu,
  close,
}) => {
  const { t } = useTranslation(lang);
  const panelRef = useRef<HTMLDivElement>(null);
  useDismiss(floats, menu, close);

  // The panel itself takes the focus, so that a phone does not open its keyboard over it.
  useEffect(() => {
    if (floats) panelRef.current?.focus({ preventScroll: true });
    else panelRef.current?.scrollIntoView({ block: 'nearest' });
  }, [floats]);

  // The currency is asked for only where more than one price list is open.
  useEffect(() => void loadOpenLists(placeStore()), []);

  const changeLanguage = (next: Language) => {
    if (next === lang) return;
    setLanguageCookie(next);
    window.plausible?.('language_change', { props: { from: lang, to: next } });
    window.location.href = languageHref(next, window.location);
  };

  return (
    <div
      id={id}
      className="place-panel"
      role={floats ? 'dialog' : 'group'}
      aria-labelledby={`${id}-title`}
      tabIndex={-1}
      ref={panelRef}
    >
      <p className={floats ? 'place-title' : 'sr-only'} id={`${id}-title`}>
        {t('placeMenu.title')}
      </p>
      <PlaceFields
        lang={lang}
        state={state}
        areaName={areaName}
        onPlace={(next) => placeStore().choosePlace(placeToStore(next, state.place))}
        onCurrency={(next) => placeStore().chooseCurrency(next)}
        onLanguage={changeLanguage}
      />
    </div>
  );
};

export default PlacePanel;
