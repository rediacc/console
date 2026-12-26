/**
 * "Want to be a reseller?" on the partner page: a button, and the form in its place once somebody opened it. A link to the
 * section (config/reseller-switch.ts) opens it too, with its country filled in. Most visitors never do, so the form with
 * its lists and the check against robots (reseller/ResellerForm.tsx) is fetched only then.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { RESELLER_ANCHOR } from '../config/reseller-switch';
import { placeStore } from '../utils/place-store';
import { countryToFill } from './reseller/applicant-place';
import type { ResellerWords } from './reseller/application';
import type { ResellerFormProps } from './reseller/ResellerForm';
import '../styles/reseller-form.css';

type Form = React.ComponentType<ResellerFormProps>;

let request: Promise<Form> | undefined;

/** A failed request is forgotten, so the next press asks again. */
function loadForm(): Promise<Form> {
  request ??= import('./reseller/ResellerForm').then(
    (module) => module.default,
    (error: unknown) => {
      request = undefined;
      throw error;
    }
  );
  return request;
}

/** The pointer or the focus on the button: the form is there before the press. */
const reachForForm = () => void loadForm().catch(() => {});

/** The edge may be slow or silent; the form does not wait longer for the location. */
const PLACE_MS = 1000;

async function countryOfApplicant(): Promise<string | undefined> {
  const named = countryToFill(location.search, null);
  if (named) return named;
  const late = new Promise<null>((resolve) => setTimeout(resolve, PLACE_MS, null));
  const place = await Promise.race([placeStore().ready(), late]);
  return countryToFill('', place);
}

interface Props {
  lang: string;
  words: ResellerWords;
  /** Where somebody writes when the form does not come. */
  mail: string;
}

const ResellerApplication: React.FC<Props> = ({ lang, words, mail }) => {
  const [state, setState] = useState<'closed' | 'loading' | 'failed'>('closed');
  const [opened, setOpened] = useState<{ Form: Form; country?: string } | null>(null);

  const open = useCallback(() => {
    setState('loading');
    Promise.all([loadForm(), countryOfApplicant()]).then(
      ([Form, country]) => setOpened((before) => before ?? { Form, country }),
      () => setState('failed')
    );
  }, []);

  useEffect(() => {
    if (location.hash === `#${RESELLER_ANCHOR}`) open();
    // A second press on such a link changes no address, so the click counts and not the change of the hash.
    const onClick = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.('a');
      if (link?.hash === `#${RESELLER_ANCHOR}` && link.pathname === location.pathname) open();
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, [open]);

  if (opened) {
    return <opened.Form lang={lang} words={words} mail={mail} country={opened.country} />;
  }
  return (
    <div className="reseller-opener">
      <button
        type="button"
        className="btn btn--primary"
        disabled={state === 'loading'}
        onPointerEnter={reachForForm}
        onFocus={reachForForm}
        onClick={open}
        data-track="cta_click"
        data-track-label="reseller-form-open"
      >
        {state === 'loading' ? words.loading : words.open}
      </button>
      <p role="status">{state === 'failed' && words.loadFailed.replace('{{email}}', mail)}</p>
    </div>
  );
};

export default ResellerApplication;
