/**
 * The offer form of the calculator (PricingCalculator.astro) at work: the check against robots, the request for a quote and
 * its answer. Most visitors never open the form, so this file is fetched when somebody reaches for its button.
 */

import { dateTag } from '@rediacc/shared/i18n/types';
import { OFFER_CONSENT } from '@rediacc/shared/legal/offer-consent';
import { loadRobotCheck } from '@rediacc/shared/security/robot-check-script';
import type { ListCurrency } from '@rediacc/shared/subscription/price-lists';
import { pricedOnRequest, type QuoteReason } from './quote-reasons';
import { refusalHref, refusalMessage, replyMessage } from './quote-request';

interface TurnstileApi {
  render: (
    el: HTMLElement,
    options: {
      sitekey: string;
      action: string;
      callback: (token: string) => void;
      'expired-callback': () => void;
      'error-callback': () => void;
    }
  ) => string;
  reset: (id?: string) => void;
}

/** The part of an order that the answer names. */
export interface QuotedOrder {
  tier: string;
  floatingLicences: number;
  price: { currency?: ListCurrency };
  reasons: readonly QuoteReason[];
}

interface Offered {
  quoteNumber: string;
  validUntil?: string;
  pdfUrl: string;
  resolution?: QuotedOrder;
  replyFrom?: string | null;
  code?: string;
}

/** An answer that names no currency was calculated with the dollar list. */
const WITHOUT_LIST: ListCurrency = 'usd';

const isOffer = (reply: Partial<Offered> | null): reply is Offered =>
  Boolean(reply?.pdfUrl && reply.quoteNumber);

type QuoteLabels = Parameters<typeof refusalMessage>[1] &
  Record<
    | 'quoteCaptcha'
    | 'quoteCaptchaUnavailable'
    | 'quoteWorking'
    | 'quoteNumber'
    | 'quoteNumberQuoted'
    | 'quoteSeeCountry',
    string
  > & {
    next: Parameters<typeof replyMessage>[1];
  };

interface QuoteFormInput {
  /** The section of the calculator. */
  root: HTMLElement;
  /** Address of the account server. */
  api: string;
  lang: string;
  labels: QuoteLabels;
  partnerCode: string | null;
  /** The answers and the buyer, as the estimate sends them. */
  answers: () => Record<string, unknown>;
  /** The result the visitor sees. */
  shown: () => QuotedOrder | null;
  enterpriseListPrice: (currency: ListCurrency) => string;
}

const fill = (tpl: string, values: Record<string, string>) =>
  tpl.replace(/\{\{(\w+)\}\}/g, (_m, key: string) => values[key] ?? '');

export interface QuoteForm {
  /** The visitor sees the form now. */
  opened: () => void;
}

/** PricingCalculator.astro keeps the browser from sending the form by itself. */
export function quoteForm({
  root,
  api,
  lang,
  labels,
  partnerCode,
  answers,
  shown,
  enterpriseListPrice,
}: QuoteFormInput): QuoteForm {
  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
  const captchaKey = root.dataset.captchaKey ?? '';
  const form = $<HTMLFormElement>('[data-pc-quote]');
  const emailInput = $<HTMLInputElement>('[data-pc-email]');
  const companyInput = $<HTMLInputElement>('[data-pc-company]');
  const shareBox = $<HTMLInputElement>('[data-pc-share]');
  const captchaEl = $('[data-pc-captcha]');
  const statusEl = $('[data-pc-status]');
  const submit = $<HTMLButtonElement>('[data-pc-submit]');
  const done = $('[data-pc-done]');

  let captchaToken: string | null = null;
  let widgetId: string | undefined;
  let captchaAsked = false;
  const turnstile = () => (window as unknown as { turnstile?: TurnstileApi }).turnstile;
  const dropToken = () => {
    captchaToken = null;
  };
  function loadCaptcha(): void {
    if (!captchaKey || captchaAsked) return;
    captchaAsked = true;
    const show = () => {
      const widget = turnstile();
      if (!widget) return;
      widgetId = widget.render(captchaEl, {
        sitekey: captchaKey,
        action: 'pricing_quote',
        callback: (token) => {
          captchaToken = token;
        },
        'expired-callback': dropToken,
        'error-callback': dropToken,
      });
    };
    loadRobotCheck(() => {
      captchaAsked = false;
      statusEl.textContent = labels.quoteCaptchaUnavailable;
    }, show);
  }

  // The partner share needs a company (the server refuses the share without one).
  const askForCompany = () => {
    companyInput.required = shareBox.checked;
  };
  shareBox.addEventListener('change', askForCompany);
  askForCompany();

  /** The request as the server reads it. "Get an offer" asks for the PDF by email; the one box gives the partner share and the contact details together (the server records its versioned text). */
  const request = () => {
    const share = shareBox.checked;
    const text = (el: HTMLInputElement) => el.value.trim() || undefined;
    return {
      ...answers(),
      lang,
      email: text(emailInput),
      company: text(companyInput),
      consents: {
        ...{ emailQuote: true, sharePartner: share, shareContact: share },
        version: OFFER_CONSENT.version,
      },
      referralCode: partnerCode ?? undefined,
      turnstileToken: captchaToken ?? undefined,
    };
  };

  function showDone(reply: Offered): void {
    const validUntil = new Date(reply.validUntil ?? Date.now()).toLocaleDateString(dateTag(lang));
    // The quote's own plan, which a figure changed since the last estimate may move.
    const quoted = reply.resolution ?? shown();
    const onRequest = quoted !== null && pricedOnRequest(quoted);
    $('[data-pc-done-number]').textContent = fill(
      onRequest ? labels.quoteNumberQuoted : labels.quoteNumber,
      {
        number: reply.quoteNumber,
        date: validUntil,
        price: enterpriseListPrice(quoted?.price.currency ?? WITHOUT_LIST),
      }
    );
    $<HTMLAnchorElement>('[data-pc-pdf]').href = reply.pdfUrl;
    $('[data-pc-done-next]').textContent = replyMessage(reply.replyFrom, labels.next);
    statusEl.textContent = '';
    form.hidden = true;
    done.hidden = false;
    done.focus();
    // Heard by scripts/consent.ts, after a yes only.
    document.dispatchEvent(new CustomEvent('rediacc:quote-request'));
  }

  async function send(): Promise<void> {
    const asked = request();
    const res = await fetch(`${api}/pricing/quote`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(asked),
    });
    const reply = (await res.json().catch(() => null)) as Partial<Offered> | null;
    if (res.ok && isOffer(reply)) showDone(reply);
    // The translated message only: the server's own error text never reaches the page.
    else statusEl.textContent = refusalMessage(reply?.code, labels);
    const { country } = asked as { country?: string };
    const href = res.ok ? null : refusalHref(reply?.code, lang, country);
    if (!href) return;
    const link = document.createElement('a');
    link.href = href;
    link.textContent = labels.quoteSeeCountry;
    statusEl.append(' ', link);
  }

  form.addEventListener('submit', async () => {
    if (!form.reportValidity()) return;
    if (captchaKey && !captchaToken) {
      // First the request, then the loader: one that cannot load says so in its place.
      statusEl.textContent = labels.quoteCaptcha;
      loadCaptcha();
      return;
    }
    statusEl.textContent = labels.quoteWorking;
    submit.disabled = true;
    try {
      await send();
    } catch {
      statusEl.textContent = labels.quoteError;
    } finally {
      submit.disabled = false;
      dropToken();
      if (widgetId) turnstile()?.reset(widgetId);
    }
  });

  // The robot check loads when the form is open, never before.
  return { opened: loadCaptcha };
}
