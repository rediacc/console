import { Turnstile } from '@marsidev/react-turnstile';
import { portalPageOf } from '@rediacc/shared/config/portal-page';
import { withChoice } from '@rediacc/shared/locale/visitor-place';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { REGIONS, type Region } from '../config/regions';
import { useCaptchaGuard } from '../hooks/useCaptchaGuard';
import { useTranslation } from '../i18n/react';
import type { Language } from '../i18n/types';
import { carryVisitOnLinks, portalHandoffUrl } from '../utils/partner-ref';
import { carryChoiceOnLinks, choiceOnLinks, placeStore } from '../utils/place-store';
import Overlay from './Overlay';
import {
  createPickTracker,
  detectLikelyRegion,
  extractDomain,
  fetchGeoRegion,
  parseLookupHost,
  preselectFromGeo,
} from './region-picker/geo';
import { getStoredRegion, REGION_META, REGION_STORAGE_KEY } from './region-picker/regionStore';
import Sentences from './Sentences';

const DEFAULT_TARGET_PATH = '/account/';
const COUNTDOWN_SECONDS = 5;

const turnstileSiteKey = import.meta.env.PUBLIC_TURNSTILE_SITE_KEY ?? '';
const ciMode =
  String(import.meta.env.PUBLIC_CI_MODE ?? '').toLowerCase() === 'true' ||
  String(import.meta.env.PUBLIC_CI_MODE ?? '') === '1';
const captchaEnabled = !!turnstileSiteKey && !ciMode;

export type PickerMode = 'login' | 'signup';

/**
 * Mode comes from the target path, since every caller passes only a path. A checkout, an
 * upgrade (`upgrade=`, the pricing page's plan buttons, plan-upgrade.ts) or an application
 * (`apply=`, free-professional-apply.ts) deep link and the sign-up routes most often create an
 * account, so the region decides where its data lives and the visitor must choose. Any other
 * /account/* path is a login, unless the caller names the mode (an account link marked
 * `data-account-mode="signup"`, such as "Create free account").
 */
export function modeFromPath(path: string): PickerMode {
  const lower = path.toLowerCase();
  if (
    /[?&](checkout|upgrade|apply)=/.test(lower) ||
    /\/(signup|sign-up|register)(\/|\?|$)/.test(lower)
  ) {
    return 'signup';
  }
  return 'login';
}

export {
  createPickTracker,
  extractDomain,
  parseLookupHost,
  preselectFromGeo,
  regionForCountry,
  regionForTimeZone,
} from './region-picker/geo';

/** Captured utm_* params from the behavioral tracker, if it has any. */
function capturedUtm(): Record<string, string> {
  return window.__pa_get_utm?.() ?? {};
}

/** Cross-origin handoff to a portal host; captured utm_* params, the partner code of the page's address and the chosen location ride along. */
function forwardToHost(host: string, targetPath: string, email?: string): void {
  window.location.href = withChoice(
    portalHandoffUrl(host, targetPath, window.location.search, capturedUtm(), email),
    placeStore().state().choice
  );
}

/** What the lookup form does with one input: the domain to look up, and the address only when the visitor typed one. */
export function lookupTarget(raw: string): { domain: string; email?: string } | null {
  const domain = extractDomain(raw);
  if (!domain) return null;
  const value = raw.trim();
  return value.includes('@') ? { domain, email: value } : { domain };
}

/** Whole seconds left, ticking once a second while `active`; calls `onDone` at zero. */
function useCountdown(active: boolean, onDone: () => void): number {
  const [remaining, setRemaining] = useState(COUNTDOWN_SECONDS);
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  }, [onDone]);

  useEffect(() => {
    if (!active) return;
    let left = COUNTDOWN_SECONDS;
    setRemaining(left);
    const id = setInterval(() => {
      left -= 1;
      setRemaining(left);
      if (left <= 0) {
        clearInterval(id);
        doneRef.current();
      }
    }, 1000);
    return () => clearInterval(id);
  }, [active]);

  return remaining;
}

/** POST the domain (never an address) to the www Worker; the company host, or null for a miss. Throws on a failed request. */
async function lookupCompanyHost(
  domain: string,
  turnstileToken: string | null
): Promise<string | null> {
  const res = await fetch('/api/enterprise-lookup', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ domain, turnstileToken }),
  });
  if (!res.ok) throw new Error(String(res.status));
  return parseLookupHost(await res.json());
}

type Translate = ReturnType<typeof useTranslation>['t'];
type LookupError = 'invalid' | 'captcha' | 'miss' | 'error';

interface LookupFormProps {
  t: Translate;
  lang: Language;
  targetPath: string;
  onBack: () => void;
}

const LOOKUP_MESSAGE_KEY: Record<LookupError, string> = {
  invalid: 'regionPicker.lookup.invalid',
  captcha: 'captchaRequired',
  miss: 'regionPicker.lookup.miss',
  error: 'regionPicker.lookup.error',
};

/** The lookup footer: each sentence of the privacy note is its own `.sentence` line-breaking unit. */
export const LookupPrivacyNote: React.FC<{ text: string; lang: Language }> = ({ text, lang }) => (
  <p className="region-picker-footer-note">
    <Sentences text={text} lang={lang} />
  </p>
);

/** Work-email form. Only the domain is looked up; the answer is a host or a neutral miss, the same for every address at a domain. The address itself only pre-fills the sign-in page, via a URL fragment. */
const LookupForm: React.FC<LookupFormProps> = ({ t, lang, targetPath, onBack }) => {
  const inputRef = useRef<HTMLInputElement>(null);
  const [loading, setLoading] = useState(false);
  const [lookupError, setLookupError] = useState<LookupError | null>(null);
  const captcha = useCaptchaGuard();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const target = lookupTarget(inputRef.current?.value ?? '');
    if (!target) return setLookupError('invalid');
    if (captchaEnabled && !captcha.token) return setLookupError('captcha');
    setLookupError(null);
    setLoading(true);
    try {
      const host = await lookupCompanyHost(target.domain, captcha.token);
      if (host) {
        window.plausible?.('region_selected', {
          props: { region: 'enterprise', source: 'lookup' },
        });
        return forwardToHost(host, targetPath, target.email);
      }
      setLookupError('miss');
    } catch {
      setLookupError('error');
    }
    setLoading(false);
    captcha.reset();
  };

  // A widget that failed to load is told apart from one that is merely unsolved, so the visitor is never asked to complete a captcha that is not on screen.
  const messageKey = lookupError && LOOKUP_MESSAGE_KEY[lookupError];

  return (
    <form className="region-picker-lookup" onSubmit={submit} noValidate>
      <p className="region-picker-subtitle">{t('regionPicker.lookup.description')}</p>
      <label htmlFor="region-picker-domain" className="form-label">
        {t('regionPicker.lookup.label')}
      </label>
      <input
        id="region-picker-domain"
        className="form-input"
        type="email"
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        placeholder={t('regionPicker.lookup.placeholder')}
        ref={inputRef}
        disabled={loading}
      />
      <LookupPrivacyNote text={t('regionPicker.lookup.privacy')} lang={lang} />
      {messageKey && !(lookupError === 'captcha' && captcha.failed) && (
        <p className="form-error" role="alert">
          {t(messageKey)}
        </p>
      )}
      {captchaEnabled && (
        <Turnstile
          key={captcha.nonce}
          siteKey={turnstileSiteKey}
          options={{ action: 'enterprise_lookup' }}
          onSuccess={captcha.onSuccess}
          onExpire={captcha.onExpire}
          onError={captcha.onError}
        />
      )}
      {captchaEnabled && captcha.failed && (
        <p className="form-error" role="alert">
          {t('captchaUnavailable')}{' '}
          <button
            type="button"
            className="form-inline-action"
            onClick={captcha.retry}
            data-track="captcha_retry"
          >
            {t('captchaRetry')}
          </button>
        </p>
      )}
      <div className="region-picker-actions">
        <button type="submit" className="btn btn--primary" disabled={loading}>
          {loading ? t('regionPicker.lookup.checking') : t('regionPicker.lookup.submit')}
        </button>
        <button
          type="button"
          className="btn btn--secondary"
          onClick={onBack}
          data-track="region_lookup_back"
        >
          {t('regionPicker.lookup.back')}
        </button>
      </div>
    </form>
  );
};

interface CountdownBarProps {
  t: Translate;
  lang: Language;
  region: Region;
  remaining: number;
  onCancel: () => void;
  onChange: () => void;
}

/** Visible countdown with Cancel and Change. Screen readers hear one stable message, not a tick per second. */
const CountdownBar: React.FC<CountdownBarProps> = ({
  t,
  lang,
  region,
  remaining,
  onCancel,
  onChange,
}) => (
  <div className="region-picker-countdown">
    <p className="sr-only" role="status" aria-live="polite">
      <Sentences
        text={t('regionPicker.countdownAnnounce', {
          region: region.label,
          seconds: COUNTDOWN_SECONDS,
        })}
        lang={lang}
      />
    </p>
    <p className="region-picker-subtitle" aria-hidden="true">
      {t('regionPicker.countdown', { region: region.label, seconds: remaining })}
    </p>
    <div className="region-picker-actions">
      <button
        type="button"
        className="btn btn--secondary"
        onClick={onCancel}
        data-track="region_countdown_cancel"
      >
        {t('regionPicker.cancel')}
      </button>
      <button
        type="button"
        className="btn btn--primary"
        onClick={onChange}
        data-track="region_countdown_change"
      >
        {t('regionPicker.change')}
      </button>
    </div>
  </div>
);

interface RegionPickerModalProps {
  lang: Language;
}

type Phase = 'resolving' | 'counting' | 'choosing';

/**
 * The phase an open starts in. Sign-up and a forced open (the visitor asked to pick) show the cards and never forward on
 * their own; a login with a stored region goes straight to the countdown, and one without waits on the geo answer.
 */
export function openPhase(mode: PickerMode, hasStoredRegion: boolean, force: boolean): Phase {
  if (mode === 'signup' || force) return 'choosing';
  return hasStoredRegion ? 'counting' : 'resolving';
}

/**
 * Flow. Login: the region comes from a stored choice, else /api/geo, else the time zone,
 * and a visible 5-second countdown (Cancel, Change) runs before the forward. Sign-up:
 * the region is only preselected, because it decides where the account's data lives.
 */
const RegionPickerModal: React.FC<RegionPickerModalProps> = ({ lang }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [targetPath, setTargetPath] = useState(DEFAULT_TARGET_PATH);
  const [mode, setMode] = useState<PickerMode>('login');
  const [phase, setPhase] = useState<Phase>('choosing');
  const [view, setView] = useState<'regions' | 'lookup'>('regions');
  const [selected, setSelected] = useState<string | null>(null);
  const [countdownRegion, setCountdownRegion] = useState<Region | null>(null);
  const { t } = useTranslation(lang);

  const firstCardRef = useRef<HTMLButtonElement>(null);
  // Bumped on every open, close and stop, so a late /api/geo answer cannot restart a countdown the visitor ended.
  const runRef = useRef(0);
  // Set once the visitor points at or focuses a card, so a slow /api/geo answer never moves a highlight they chose.
  const [pickTracker] = useState(() => createPickTracker());
  const pick = useCallback((id: string) => pickTracker.pick(id, setSelected), [pickTracker]);

  const begin = useCallback(
    (path?: string, force = false, mode?: PickerMode) => {
      const target = path ?? DEFAULT_TARGET_PATH;
      const nextMode = mode ?? modeFromPath(target);
      const run = ++runRef.current;
      pickTracker.reset();
      const stored = getStoredRegion();
      const guess = stored ?? detectLikelyRegion(REGIONS);
      setTargetPath(target);
      setMode(nextMode);
      setView('regions');
      setSelected(guess.id);
      setCountdownRegion(null);
      setIsOpen(true);
      window.plausible?.('region_picker_open', {
        props: { source: target.includes('checkout') ? 'checkout' : 'nav', mode: nextMode },
      });
      // A forced open is the visitor asking to pick a region: the cards show, with the stored one preselected, and nothing forwards on its own.
      const phase = openPhase(nextMode, stored !== null, force);
      if (phase === 'choosing') {
        setPhase(phase);
        // No stored region: refine the time-zone guess with /api/geo, preselecting only (no countdown).
        preselectFromGeo(
          stored === null,
          () => runRef.current === run && pickTracker.isFree(),
          setSelected
        );
        return;
      }
      setPhase('resolving');
      const settle = (region: Region) => {
        if (runRef.current !== run) return;
        setSelected(region.id);
        setCountdownRegion(region);
        setPhase('counting');
      };
      if (stored) {
        settle(stored);
        return;
      }
      void fetchGeoRegion(REGIONS).then((geo) => settle(geo ?? guess));
    },
    [pickTracker]
  );

  const close = useCallback(() => {
    runRef.current += 1;
    setIsOpen(false);
  }, []);

  const change = useCallback(() => {
    runRef.current += 1;
    setPhase('choosing');
    requestAnimationFrame(() => firstCardRef.current?.focus());
  }, []);

  const openLookup = useCallback(() => {
    runRef.current += 1;
    setPhase('choosing');
    setView('lookup');
  }, []);

  const finishCountdown = useCallback(() => {
    if (!countdownRegion) return;
    window.plausible?.('region_selected', {
      props: { region: countdownRegion.id, source: 'countdown' },
    });
    forwardToHost(countdownRegion.domain, targetPath);
  }, [countdownRegion, targetPath]);

  const remaining = useCountdown(isOpen && phase === 'counting', finishCountdown);

  const handleSelect = useCallback(
    (region: Region) => {
      runRef.current += 1;
      try {
        window.localStorage.setItem(
          REGION_STORAGE_KEY,
          JSON.stringify({ region: region.id, timestamp: Date.now() })
        );
      } catch {
        /* quota exceeded or private mode */
      }
      window.plausible?.('region_selected', { props: { region: region.id, source: 'card' } });
      forwardToHost(region.domain, targetPath);
    },
    [targetPath]
  );

  // This island is on every page, so the page's own portal links carry a partner code and the chosen location from here.
  useEffect(() => {
    const stops = [
      carryVisitOnLinks(document, () => window.location.search),
      carryChoiceOnLinks(document, choiceOnLinks),
    ];
    return () => stops.forEach((stop) => stop());
  }, []);

  // Expose global functions. the login countdown applies to login only, after the region resolves (a stored region at once, else /api/geo; a stored region forwards after it unless cancelled); sign-up and forceOpenRegionPicker only show the cards.
  useEffect(() => {
    window.openRegionPicker = (path?: string, mode?: PickerMode) => begin(path, false, mode);
    window.forceOpenRegionPicker = (path?: string) => begin(path, true);
    // The gateway sends a portal address opened on the website here. The visitor chooses: nothing forwards on its own.
    const asked = portalPageOf(window.location.hash);
    if (asked !== null) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      begin(asked, true);
    }
    return () => {
      delete window.openRegionPicker;
      delete window.forceOpenRegionPicker;
    };
  }, [begin]);

  const showCountdown = view === 'regions' && phase === 'counting' && countdownRegion;

  return (
    <Overlay
      open={isOpen}
      onClose={close}
      align="center"
      width="wide"
      label={t('regionPicker.title')}
      title={t('regionPicker.title')}
      closeLabel={t('common.close')}
      closeTrackLabel="region_picker_close"
      initialFocusRef={firstCardRef}
    >
      <div className="overlay-body region-picker">
        {view === 'lookup' ? (
          <LookupForm t={t} lang={lang} targetPath={targetPath} onBack={() => setView('regions')} />
        ) : (
          <>
            {showCountdown ? (
              <CountdownBar
                t={t}
                lang={lang}
                region={countdownRegion}
                remaining={remaining}
                onCancel={close}
                onChange={change}
              />
            ) : (
              <p className="region-picker-subtitle">
                {phase === 'resolving' ? t('regionPicker.resolving') : t('regionPicker.subtitle')}
              </p>
            )}
            <p className="region-picker-reassurance">
              <Sentences text={t('regionPicker.reassurance')} lang={lang} />
            </p>

            <div className="region-picker-cards">
              {REGIONS.map((region, index) => (
                <button
                  key={region.id}
                  type="button"
                  ref={index === 0 ? firstCardRef : undefined}
                  className={`card region-picker-card ${selected === region.id ? 'card--raised' : ''}`}
                  onClick={() => handleSelect(region)}
                  onMouseEnter={() => pick(region.id)}
                  onFocus={() => pick(region.id)}
                  data-track="region_select"
                  data-track-label={region.id}
                >
                  <div className="region-picker-card-flag">
                    <img
                      src={REGION_META[region.id]?.flagSrc}
                      alt={REGION_META[region.id]?.flagAlt ?? ''}
                      width="32"
                      height="32"
                    />
                  </div>
                  <div className="region-picker-card-label">{region.label}</div>
                  <div className="region-picker-card-location">
                    {REGION_META[region.id]?.location ?? region.domain}
                  </div>
                </button>
              ))}
            </div>

            <p className="region-picker-footer">{t('regionPicker.footer')}</p>
            {mode === 'signup' && (
              <p className="region-picker-footer-note">{t('regionPicker.footerNote')}</p>
            )}
            <button
              type="button"
              className="btn btn--ghost"
              onClick={openLookup}
              data-track="region_enterprise_lookup"
            >
              {t('regionPicker.enterprise')}
            </button>
          </>
        )}
      </div>
    </Overlay>
  );
};

export default RegionPickerModal;
