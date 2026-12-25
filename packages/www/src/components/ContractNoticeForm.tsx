import React, { useRef, useState } from 'react';
// Route-scoped translations: this island hydrates on the two pages below only.
import { useRouteTranslation } from '../i18n/react-route';
import type { Language } from '../i18n/types';
import {
  type ContractNotice,
  type NoticeKind,
  noticeText,
  sendNotice,
} from '../utils/contract-notice';

/**
 * The form of `/cancel-contract` (BGB § 312k) and `/withdraw-contract` (BGB § 356a). It works without a sign-in and
 * without a captcha, asks only for what the law names, and never says whether an account exists. What was sent stays on
 * the page with its date and time and can be saved as a file, also when the mail does not arrive.
 */

type FormState = 'idle' | 'loading' | 'success' | 'error';

interface Props {
  kind: NoticeKind;
  lang: Language;
}

const NS = 'pages.contractNotice';

const valueOf = (
  ref: React.RefObject<HTMLInputElement | HTMLTextAreaElement | null>
): string | undefined => ref.current?.value.trim() || undefined;

/** The long form is gone, so the page jumps to what replaced it. */
const showDone = (element: HTMLElement | null) => element?.focus();

const ContractNoticeForm: React.FC<Props> = ({ kind, lang }) => {
  const { t } = useRouteTranslation(lang);
  const [state, setState] = useState<FormState>('idle');
  const [errorMsg, setErrorMsg] = useState('');
  const [cause, setCause] = useState<'ordinary' | 'for_cause'>('ordinary');
  const [when, setWhen] = useState<'earliest' | 'day'>('earliest');
  const [receipt, setReceipt] = useState<{ text: string; mailSent: boolean } | null>(null);
  const sending = useRef<boolean>(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const contractRef = useRef<HTMLInputElement>(null);
  const receiptRef = useRef<HTMLInputElement>(null);
  const reasonRef = useRef<HTMLTextAreaElement>(null);
  const dayRef = useRef<HTMLInputElement>(null);
  const honeypotRef = useRef<HTMLInputElement>(null);
  const cancelling = kind === 'cancel';

  /** A cancellation also has its kind and its day. */
  const withEnd = (notice: ContractNotice): ContractNotice | null => {
    const reason = cause === 'for_cause' ? valueOf(reasonRef) : undefined;
    if (when === 'earliest') return { ...notice, cause, reason };
    const wantedEnd = valueOf(dayRef);
    return wantedEnd ? { ...notice, cause, reason, wantedEnd } : null;
  };

  const refuse = (textKey: string) => {
    setState('error');
    setErrorMsg(t(textKey));
  };

  /** What the customer entered; null while the day of the end is missing. */
  const read = (name: string, accountEmail: string): ContractNotice | null => {
    const notice: ContractNotice = {
      kind,
      name,
      accountEmail,
      receiptEmail: valueOf(receiptRef),
      contractRef: valueOf(contractRef),
      lang,
    };
    return cancelling ? withEnd(notice) : notice;
  };

  const submit = async (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (sending.current) return;
    const name = nameRef.current?.value.trim() ?? '';
    const accountEmail = emailRef.current?.value.trim() ?? '';
    if (!name || !accountEmail.includes('@')) {
      setState('error');
      setErrorMsg(t(`${NS}.errors.required`));
      return;
    }
    const notice = read(name, accountEmail);
    if (!notice) {
      refuse(`${NS}.errors.day`);
      return;
    }
    await send(notice);
  };

  const send = async (notice: ContractNotice) => {
    sending.current = true;
    setState('loading');
    setErrorMsg('');
    try {
      const answer = await sendNotice({ ...notice, company_url: valueOf(honeypotRef) });
      setReceipt({ text: noticeText(notice, answer, t), mailSent: answer.mailSent });
      setState('success');
    } catch {
      refuse(`${NS}.errors.failed`);
    } finally {
      sending.current = false;
    }
  };

  if (state === 'success' && receipt) {
    return (
      <div className="contract-notice-done" role="status" tabIndex={-1} ref={showDone}>
        <h2>{t(`${NS}.${kind}.doneTitle`)}</h2>
        <p>{t(receipt.mailSent ? `${NS}.done.mail` : `${NS}.done.noMail`)}</p>
        <pre className="contract-notice-text">{receipt.text}</pre>
        <a
          className="btn btn--secondary"
          href={`data:text/plain;charset=utf-8,${encodeURIComponent(receipt.text)}`}
          download={`${kind}-rediacc.txt`}
          data-track="cta_click"
          data-track-label={`${kind}_notice_save`}
        >
          {t(`${NS}.done.save`)}
        </a>
        <p>{t(`${NS}.done.next`)}</p>
      </div>
    );
  }

  const disabled = state === 'loading';
  const field = (
    id: string,
    ref: React.RefObject<HTMLInputElement | null>,
    type: 'text' | 'email',
    options: { required?: boolean; hint?: boolean; autoComplete?: string }
  ) => (
    <div className="form-group">
      <label className="form-label" htmlFor={`notice-${id}`}>
        {t(`${NS}.fields.${id}`)}
      </label>
      <input
        className="form-input"
        id={`notice-${id}`}
        ref={ref}
        type={type}
        // The field styles tell an empty field from a wrong one by its placeholder.
        placeholder=" "
        required={options.required}
        maxLength={200}
        autoComplete={options.autoComplete}
        aria-describedby={options.hint ? `notice-${id}-hint` : undefined}
        disabled={disabled}
      />
      {options.hint && (
        <p className="contract-notice-hint" id={`notice-${id}-hint`}>
          {t(`${NS}.hints.${id}`)}
        </p>
      )}
    </div>
  );

  return (
    <form className="form" onSubmit={submit} noValidate>
      <div className="honeypot" aria-hidden="true">
        <input type="text" name="company_url" ref={honeypotRef} tabIndex={-1} autoComplete="off" />
      </div>
      {field('name', nameRef, 'text', { required: true, autoComplete: 'name' })}
      {field('accountEmail', emailRef, 'email', {
        required: true,
        hint: true,
        autoComplete: 'email',
      })}
      {field('contractRef', contractRef, 'text', { hint: true })}
      {cancelling && (
        <>
          <div className="form-group">
            <label className="form-label" htmlFor="notice-cause">
              {t(`${NS}.fields.cause`)}
            </label>
            <select
              className="form-select"
              id="notice-cause"
              value={cause}
              onChange={(e) => setCause(e.target.value as typeof cause)}
              disabled={disabled}
            >
              <option value="ordinary">{t(`${NS}.cause.ordinary`)}</option>
              <option value="for_cause">{t(`${NS}.cause.forCause`)}</option>
            </select>
          </div>
          {cause === 'for_cause' && (
            <div className="form-group">
              <label className="form-label" htmlFor="notice-reason">
                {t(`${NS}.fields.reason`)}
              </label>
              <textarea
                className="form-textarea"
                id="notice-reason"
                ref={reasonRef}
                rows={4}
                maxLength={2000}
                disabled={disabled}
              />
            </div>
          )}
          <div className="form-group">
            <label className="form-label" htmlFor="notice-when">
              {t(`${NS}.fields.when`)}
            </label>
            <select
              className="form-select"
              id="notice-when"
              value={when}
              onChange={(e) => setWhen(e.target.value as typeof when)}
              disabled={disabled}
            >
              <option value="earliest">{t(`${NS}.when.earliest`)}</option>
              <option value="day">{t(`${NS}.when.day`)}</option>
            </select>
          </div>
          {when === 'day' && (
            <div className="form-group">
              <label className="form-label" htmlFor="notice-day">
                {t(`${NS}.fields.day`)}
              </label>
              <input
                className="form-input"
                id="notice-day"
                ref={dayRef}
                type="date"
                disabled={disabled}
              />
            </div>
          )}
        </>
      )}
      {field('receiptEmail', receiptRef, 'email', { hint: true })}
      {state === 'error' && (
        <p className="form-error" role="alert">
          {errorMsg}
        </p>
      )}
      <button type="submit" className="btn btn--primary" disabled={disabled}>
        {disabled ? t(`${NS}.sending`) : t(`${NS}.${kind}.button`)}
      </button>
    </form>
  );
};

export default ContractNoticeForm;
