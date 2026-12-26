/**
 * The form of a company that wants to be a reseller. It is fetched when somebody opens it (ResellerApplication.tsx), and
 * asks then where we work today: a closed country is refused before anything is typed, and one that says "not yet" waits
 * for a person and gets no promise.
 */
import { RESELLER_PAY_WAYS } from '@rediacc/shared/legal/reseller-application';
import { PLACES_OF_THEIR_OWN } from '@rediacc/shared/locale/visitor-place';
import type React from 'react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { captchaMessage, useCaptchaGuard } from '../../hooks/useCaptchaGuard';
import type { Language } from '../../i18n/types';
import { type AvailabilityRow, REGION_COUNTRIES } from '../../utils/availability';
import { fetchAvailability } from '../../utils/availability-today';
import CaptchaField from '../CaptchaField';
import { placeName } from '../place-menu/names';
import { applicantPlace } from './applicant-place';
import {
  type Draft,
  EMPTY_DRAFT,
  FIELDS,
  type Field,
  LANGUAGE_OPTIONS,
  LIMITS,
  type Problem,
  problemsOf,
  type Refusal,
  type ResellerWords,
  sendApplication,
} from './application';
import { DataNotice, noticeFor } from './DataNotice';
import { type FieldProps, GroupField, idOf, inputProps, LanguagesInput, TextField } from './fields';
import '../../styles/partner-form.css';
import '../../styles/reseller-form.css';

const siteKey = import.meta.env.PUBLIC_TURNSTILE_SITE_KEY ?? '';
const ciMode = ['true', '1'].includes(String(import.meta.env.PUBLIC_CI_MODE ?? '').toLowerCase());
const captchaEnabled = Boolean(siteKey) && !ciMode;

export interface ResellerFormProps {
  lang: string;
  words: ResellerWords;
  mail: string;
  /** ISO 3166-1 alpha-2 or `CY-north`: the one of the link, else the location of the visitor. */
  country?: string;
}

const ResellerForm: React.FC<ResellerFormProps> = ({ lang, words, mail, country = '' }) => {
  const say = words.form;
  const [draft, setDraft] = useState<Draft>({
    ...EMPTY_DRAFT,
    ...{ country, companyCountry: country },
    languages: LANGUAGE_OPTIONS.includes(lang) ? [lang] : [],
  });
  /** Until the applicant chose the seat of the company, it follows the country of the sale. */
  const [isSeatChosen, setSeatChosen] = useState(false);
  const [rows, setRows] = useState<readonly AvailabilityRow[] | null>(null);
  /** From the first try to send on. */
  const [areErrorsShown, setErrorsShown] = useState(false);
  const [refused, setRefused] = useState<Refusal | null>(null);
  const [captchaMissing, setCaptchaMissing] = useState(false);
  const [state, setState] = useState<'open' | 'sending' | 'sent'>('open');
  const captcha = useCaptchaGuard();
  const honeypot = useRef<HTMLInputElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  /** `disabled` counts from the next render only. */
  const isSending = useRef<boolean>(false);

  useEffect(() => {
    let live = true;
    void fetchAvailability(location.origin).then((today) => {
      if (live && today) setRows(today.countries);
    });
    return () => {
      live = false;
    };
  }, []);

  // The form came in the place of a button, and the thanks in the place of the form: whoever reads by ear is told.
  const isSent = state === 'sent';
  useEffect(() => {
    title.current?.focus({ preventScroll: !isSent });
  }, [isSent]);

  const countries = useMemo(
    () =>
      [...Object.values(REGION_COUNTRIES).flat(), ...PLACES_OF_THEIR_OWN]
        .map((code) => ({
          code,
          name: placeName(code, lang as Language, (area) => words.areas[area] ?? null) ?? code,
        }))
        .sort((a, b) => a.name.localeCompare(b.name, lang)),
    [lang, words.areas]
  );
  const languages = useMemo(() => {
    const names = new Intl.DisplayNames([lang], { type: 'language' });
    return LANGUAGE_OPTIONS.map((tag) => ({ tag, name: names.of(tag) ?? tag })).sort((a, b) =>
      a.name.localeCompare(b.name, lang)
    );
  }, [lang]);

  const problems = problemsOf(draft, rows);
  const problemText = (problem: Problem, field: Field): string => {
    if (problem === 'closed') return say.closed;
    return problem === 'required' && field === 'payWay' ? say.choose : say.errors[problem];
  };
  /** A closed country is said at once, everything else after the first try. */
  const problemAt = (field: Field): string | undefined => {
    const problem = problems[field];
    return problem && (areErrorsShown || problem === 'closed')
      ? problemText(problem, field)
      : undefined;
  };
  const refusalText = (why: Refusal): string => {
    if (why === 'closed') return say.closed;
    if (why === 'captcha') return say.captcha;
    if (why === 'generic') return say.generic;
    return say.errors[why].replace('{{email}}', mail);
  };

  const set = (change: Partial<Draft>) => {
    setRefused(null);
    setDraft((before) => ({ ...before, ...change }));
  };
  const setCountry = (next: string) =>
    set({ country: next, ...(isSeatChosen ? {} : { companyCountry: next }) });

  const submit = async (event: React.SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (isSending.current) return;
    setRefused(null);
    const first = FIELDS.map((field) => ({ field, value: problems[field] })).find((at) => at.value);
    if (first) {
      setErrorsShown(true);
      document.getElementById(idOf(first.field))?.focus();
      return;
    }
    const isBlocked = captchaEnabled && !captcha.token;
    setCaptchaMissing(isBlocked);
    if (isBlocked) return;
    await send();
  };

  const send = async () => {
    isSending.current = true;
    setState('sending');
    const sent = { lang, token: captcha.token, honeypot: honeypot.current?.value };
    const why = await sendApplication(draft, sent);
    isSending.current = false;
    setRefused(why);
    setState(why ? 'open' : 'sent');
    if (why) return captcha.retry();
    window.plausible?.('reseller_apply_submit', { props: { source: 'partners-page' } });
  };

  if (isSent) {
    return (
      <div className="partner-form-success">
        <h3 ref={title} tabIndex={-1} className="reseller-title">
          {say.success.title}
        </h3>
        <p>{say.success.body}</p>
      </div>
    );
  }

  const isBusy = state === 'sending';
  const { notice, attrs } = noticeFor(lang);
  const fieldOf = (field: Field, label: string, more: Partial<FieldProps> = {}): FieldProps => ({
    ...{ field, label, problem: problemAt(field) },
    ...more,
  });
  const typed = (field: Exclude<Field, 'languages' | 'payWay'>, props: FieldProps) => ({
    ...inputProps(props),
    value: draft[field],
    disabled: isBusy,
    onChange: (event: { target: { value: string } }) => set({ [field]: event.target.value }),
  });
  const countryOptions = (
    <>
      <option value="">{say.choose}</option>
      {countries.map(({ code, name }) => (
        <option key={code} value={code}>
          {name}
        </option>
      ))}
    </>
  );

  const company = fieldOf('company', say.company);
  const website = fieldOf('website', say.website, { optional: say.optional });
  const sale = fieldOf('country', say.country, {
    hint: applicantPlace(rows, draft.country) === 'not_yet' ? say.notYet : undefined,
  });
  const seat = fieldOf('companyCountry', say.companyCountry);
  const contactName = fieldOf('contactName', say.contactName);
  const email = fieldOf('email', say.email);
  const sells = fieldOf('sells', say.sells);
  const customers = fieldOf('customers', say.customers, {
    hint: <span {...attrs}>{notice.others}</span>,
  });
  const spoken = fieldOf('languages', say.languages);
  const payWay = fieldOf('payWay', say.payWay);
  const payNote = fieldOf('payNote', say.payNote, { optional: say.optional });
  const hasProblems = areErrorsShown && Object.keys(problems).length > 0;

  return (
    <form className="partner-form" onSubmit={submit} noValidate>
      <h3 ref={title} tabIndex={-1} className="reseller-title">
        {say.title}
      </h3>
      <div className="partner-form-honeypot" aria-hidden="true">
        <input type="text" name="company_url" ref={honeypot} tabIndex={-1} autoComplete="off" />
      </div>

      <h4 className="reseller-part">{say.parts.company}</h4>
      <div className="partner-form-row">
        <TextField {...company}>
          <input
            {...typed('company', company)}
            type="text"
            autoComplete="organization"
            maxLength={LIMITS.company}
            required
          />
        </TextField>
        <TextField {...website}>
          <input
            {...typed('website', website)}
            type="url"
            dir="ltr"
            autoComplete="url"
            maxLength={LIMITS.website}
          />
        </TextField>
      </div>
      <div className="partner-form-row">
        <TextField {...sale}>
          <select
            {...typed('country', sale)}
            onChange={(event) => setCountry(event.target.value)}
            required
          >
            {countryOptions}
          </select>
        </TextField>
        <TextField {...seat}>
          <select
            {...typed('companyCountry', seat)}
            onChange={(event) => {
              setSeatChosen(true);
              set({ companyCountry: event.target.value });
            }}
            required
          >
            {countryOptions}
          </select>
        </TextField>
      </div>
      <div className="partner-form-row">
        <TextField {...contactName}>
          <input
            {...typed('contactName', contactName)}
            type="text"
            autoComplete="name"
            maxLength={LIMITS.contactName}
            required
          />
        </TextField>
        <TextField {...email}>
          <input
            {...typed('email', email)}
            type="email"
            dir="ltr"
            autoComplete="email"
            maxLength={LIMITS.email}
            required
          />
        </TextField>
      </div>

      <h4 className="reseller-part">{say.parts.business}</h4>
      <TextField {...sells}>
        <textarea {...typed('sells', sells)} rows={3} maxLength={LIMITS.sells} required />
      </TextField>
      <TextField {...customers}>
        <textarea
          {...typed('customers', customers)}
          rows={3}
          maxLength={LIMITS.customers}
          required
        />
      </TextField>
      <GroupField {...spoken}>
        <LanguagesInput
          words={say}
          options={languages}
          chosen={draft.languages}
          most={LIMITS.languages}
          input={inputProps(spoken)}
          disabled={isBusy}
          onChange={(next) => set({ languages: next })}
        />
      </GroupField>

      <h4 className="reseller-part">{say.parts.payment}</h4>
      <GroupField {...payWay}>
        <div className="reseller-ways">
          {RESELLER_PAY_WAYS.map((way, i) => (
            <label key={way} className="partner-form-checkbox">
              <input
                type="radio"
                name="payWay"
                id={i === 0 ? idOf('payWay') : undefined}
                value={way}
                checked={draft.payWay === way}
                disabled={isBusy}
                onChange={() => set({ payWay: way })}
              />
              <span>{say.payWays[way]}</span>
            </label>
          ))}
        </div>
      </GroupField>
      <TextField {...payNote}>
        <textarea {...typed('payNote', payNote)} rows={2} maxLength={LIMITS.payNote} />
      </TextField>

      <DataNotice lang={lang} words={say} />

      <CaptchaField
        captcha={captcha}
        enabled={captchaEnabled}
        siteKey={siteKey}
        options={{ action: 'reseller_apply' }}
        unavailableText={say.captchaUnavailable}
        retryText={say.captchaRetry}
      />
      <div role="alert">
        {hasProblems && <p className="partner-form-error">{say.errors.summary}</p>}
        {!hasProblems && refused && <p className="partner-form-error">{refusalText(refused)}</p>}
        {!hasProblems && captchaMissing && !captcha.token && (
          <p className="partner-form-error">
            {captchaMessage(captcha, say.captchaUnavailable, say.captcha)}
          </p>
        )}
      </div>
      <button type="submit" className="btn btn--primary reseller-send" disabled={isBusy}>
        {isBusy ? say.sending : say.submit}
      </button>
    </form>
  );
};

export default ResellerForm;
