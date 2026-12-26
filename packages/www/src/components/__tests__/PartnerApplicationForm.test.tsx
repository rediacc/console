import { WK_ACCOUNT_DEFAULT_ORIGIN } from '@rediacc/shared/config/well-known.generated';
import type { ReactElement, ReactNode } from 'react';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../i18n/translations/en.json';
import { COUNTRIES, partnerJoinUrl } from '../../utils/countries';
import PartnerApplicationForm from '../PartnerApplicationForm';

/**
 * This workspace has no DOM library, so the form is driven as a function: the few hooks it uses keep
 * their values in slots here, each `view()` call is one render, and the handlers on the returned
 * elements are called directly.
 */
const hooks = vi.hoisted(() => {
  // No captcha widget in these tests, whatever a local .env says.
  vi.stubEnv('PUBLIC_CI_MODE', 'true');
  const slots: unknown[] = [];
  let next = 0;
  const slot = <T,>(init: () => T): [T, number] => {
    const i = next++;
    if (i >= slots.length) slots.push(init());
    return [slots[i] as T, i];
  };
  return {
    slots,
    slot,
    render: () => {
      next = 0;
    },
  };
});

vi.mock('react', async (importOriginal) => {
  const real = await importOriginal<typeof import('react')>();
  const fakes = {
    useState: (initial: unknown) => {
      const [value, i] = hooks.slot(() => initial);
      const set = (update: unknown) => {
        hooks.slots[i] =
          typeof update === 'function'
            ? (update as (prev: unknown) => unknown)(hooks.slots[i])
            : update;
      };
      return [value, set];
    },
    useRef: (initial: unknown) => hooks.slot(() => ({ current: initial }))[0],
    useMemo: (make: () => unknown) => make(),
    useCallback: (fn: unknown) => fn,
    useSyncExternalStore: (_subscribe: unknown, snapshot: () => unknown) => snapshot(),
  };
  return { ...real, ...fakes, default: { ...real, ...fakes } };
});

type Props = Record<string, unknown> & { children?: ReactNode };
type El = ReactElement<Props> & { ref?: { current: unknown } };

const form = en.pages.partners.form;

function elements(node: ReactNode, out: El[] = []): El[] {
  if (Array.isArray(node)) for (const child of node) elements(child, out);
  else if (node && typeof node === 'object' && 'props' in node) {
    out.push(node as El);
    elements((node as El).props.children, out);
  }
  return out;
}

function view(): El[] {
  hooks.render();
  return elements((PartnerApplicationForm as (props: { lang: 'en' }) => ReactNode)({ lang: 'en' }));
}

function find(match: (el: El) => boolean): El {
  const el = view().find(match);
  if (!el) throw new Error('element not rendered');
  return el;
}

const byId = (id: string) => find((el) => el.props.id === id);
const text = () =>
  view()
    .flatMap((el) => [el.props.children].flat())
    .filter((child) => typeof child === 'string')
    .join('\n');

function type(id: string, value: string) {
  const el = byId(id);
  const ref = (el.props.ref ?? el.ref) as { current: unknown };
  ref.current = { value };
}

function change(el: El, value: string) {
  (el.props.onChange as (e: unknown) => void)({ target: { value, checked: true } });
}

const checkboxes = () => view().filter((el) => el.props.type === 'checkbox');

function submit(): Promise<void> {
  const el = find((e) => e.type === 'form');
  return (el.props.onSubmit as (e: unknown) => Promise<void>)({ preventDefault: () => undefined });
}

function fill(country = 'Germany') {
  type('partner-contact-name', ' Ada Lovelace ');
  type('partner-email', 'ada@example.com');
  type('partner-company', 'Engines Ltd');
  change(byId('partner-country'), country);
  change(checkboxes()[0] as El, ''); // first partner type: reseller
  change(checkboxes().at(-1) as El, ''); // consent
}

const fetchMock = vi.fn();
const plausible = vi.fn();

const answer = (ok: boolean, body: unknown) => ({ ok, json: () => Promise.resolve(body) });

beforeEach(() => {
  hooks.slots.length = 0;
  fetchMock.mockReset().mockResolvedValue(answer(true, {}));
  plausible.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('window', {
    location: { origin: 'https://www.example.test', pathname: '/en/partners' },
    plausible,
  });
  vi.stubGlobal('document', { addEventListener: () => undefined });
});

afterEach(() => vi.unstubAllGlobals());
afterAll(() => vi.unstubAllEnvs());

const sentBody = () => JSON.parse((fetchMock.mock.calls[0]?.[1] as { body: string }).body);

describe('required fields', () => {
  it.each(['partner-contact-name', 'partner-email', 'partner-company'])(
    'blank %s sends nothing',
    async (id) => {
      fill();
      type(id, '   ');
      await submit();
      expect(fetchMock).not.toHaveBeenCalled();
      expect(text()).toContain(form.errors.requiredFields);
    }
  );

  it('no country sends nothing', async () => {
    fill('');
    await submit();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(text()).toContain(form.errors.requiredFields);
  });

  it('no partner type sends nothing', async () => {
    fill();
    change(checkboxes()[0] as El, ''); // untick
    await submit();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(text()).toContain(form.errors.requiredFields);
  });

  it('no consent sends nothing', async () => {
    fill();
    const consent = checkboxes().at(-1) as El;
    (consent.props.onChange as (e: unknown) => void)({ target: { checked: false } });
    await submit();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(text()).toContain(form.errors.consent);
  });
});

describe('submit', () => {
  it('posts the flat body to the page origin and shows the confirmation', async () => {
    fill();
    await submit();
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'https://www.example.test/account/api/v1/partner/apply'
    );
    expect(sentBody()).toEqual({
      contactName: 'Ada Lovelace',
      email: 'ada@example.com',
      company: 'Engines Ltd',
      country: 'Germany',
      lang: 'en',
      partnerTypes: ['reseller'],
      isDistributor: false,
      consent: true,
    });
    expect(text()).toContain(form.success.title);
    expect(view().some((el) => el.type === 'form')).toBe(false);
    expect(plausible).toHaveBeenCalledWith('partner_apply_submit', {
      props: { source: 'partners-page' },
    });
  });

  it('a server refusal shows its text and keeps the form usable', async () => {
    fetchMock.mockResolvedValue(answer(false, { error: 'Too many applications' }));
    fill();
    await submit();
    expect(text()).toContain('Too many applications');
    expect(byId('partner-email').props.disabled).toBe(false);
    expect(plausible).not.toHaveBeenCalledWith('partner_apply_submit', expect.anything());
    await submit();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('a refusal without a body shows the generic text', async () => {
    fetchMock.mockResolvedValue({ ok: false, json: () => Promise.reject(new Error('html')) });
    fill();
    await submit();
    expect(text()).toContain(form.errors.generic);
  });

  it('a second submit while the first is in flight sends nothing more', async () => {
    let release: (value: unknown) => void = () => undefined;
    fetchMock.mockReturnValue(new Promise((resolve) => (release = resolve)));
    fill();
    const first = submit();
    const button = find((el) => el.props.type === 'submit');
    expect(button.props.disabled).toBe(true);
    const second = submit();
    release(answer(true, {}));
    await Promise.all([first, second]);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(text()).toContain(form.success.title);
  });
});

describe('the shared country list', () => {
  it('feeds the select, and the submitted value stays the English name', () => {
    const values = elements(byId('partner-country').props.children)
      .map((el) => el.props.value)
      .filter(Boolean);
    expect(values).toEqual(COUNTRIES.map((c) => c.name));
    expect(values).toHaveLength(63);
  });

  it('holds one well formed code per name', () => {
    const english = new Intl.DisplayNames(['en'], { type: 'region', fallback: 'none' });
    for (const { code } of COUNTRIES) expect(english.of(code), code).toBeTruthy();
    expect(new Set(COUNTRIES.map((c) => c.code)).size).toBe(COUNTRIES.length);
  });
});

describe('partnerJoinUrl: the region and country chosen', () => {
  it.each(['DE', 'US', 'JP'])('%s still joins in the EU portal, carrying the country', (code) => {
    expect(partnerJoinUrl(code)).toBe(
      `${WK_ACCOUNT_DEFAULT_ORIGIN}/account/partner-program/join?country=${code}`
    );
  });

  it('upper-cases the code', () => {
    expect(partnerJoinUrl(' de ')).toMatch(/\?country=DE$/);
  });

  it('carries no country when none is known', () => {
    expect(partnerJoinUrl()).toBe(`${WK_ACCOUNT_DEFAULT_ORIGIN}/account/partner-program/join`);
  });

  it.each(['', 'Germany', 'ZZ', 'XX', 'T1', 'D&'])('refuses %j', (code) => {
    expect(partnerJoinUrl(code)).toBeNull();
  });
});
