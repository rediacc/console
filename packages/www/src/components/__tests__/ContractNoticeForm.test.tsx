import type { ReactElement, ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import en from '../../i18n/translations/en.json';
import ContractNoticeForm from '../ContractNoticeForm';

/** Driven as a function, like PartnerApplicationForm.test.tsx: this workspace has no DOM library. */
const hooks = vi.hoisted(() => {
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
      return [value, (update: unknown) => (hooks.slots[i] = update)];
    },
    useRef: (initial: unknown) => hooks.slot(() => ({ current: initial }))[0],
    useMemo: (make: () => unknown) => make(),
  };
  return { ...real, ...fakes, default: { ...real, ...fakes } };
});

type Props = Record<string, unknown> & { children?: ReactNode };
type El = ReactElement<Props> & { ref?: { current: unknown } };
const words = en.pages.contractNotice;

function elements(node: ReactNode, out: El[] = []): El[] {
  if (Array.isArray(node)) for (const child of node) elements(child, out);
  else if (node && typeof node === 'object' && 'props' in node) {
    out.push(node as El);
    elements((node as El).props.children, out);
  }
  return out;
}

let kind: 'cancel' | 'withdraw';
const view = () => {
  hooks.render();
  return elements((ContractNoticeForm as (props: object) => ReactNode)({ kind, lang: 'en' }));
};
const byId = (id: string) => view().find((el) => el.props.id === id);
const text = () =>
  view()
    .flatMap((el) => [el.props.children].flat())
    .filter((child) => typeof child === 'string')
    .join('\n');
function type(id: string, value: string) {
  const el = byId(id);
  ((el?.props.ref ?? el?.ref) as { current: unknown }).current = { value };
}
const pick = (id: string, value: string) =>
  (byId(id)?.props.onChange as (e: unknown) => void)({ target: { value } });
const submit = () =>
  (view().find((el) => el.type === 'form')?.props.onSubmit as (e: unknown) => Promise<void>)({
    preventDefault: () => undefined,
  });

const fetchMock = vi.fn();
const sent = () => JSON.parse((fetchMock.mock.calls[0]?.[1] as { body: string }).body);
const answer = { id: 'abcdef12-0000', receivedAt: '2026-12-23T13:05:33.000Z', mailSent: true };

beforeEach(() => {
  kind = 'cancel';
  hooks.slots.length = 0;
  fetchMock
    .mockReset()
    .mockResolvedValue({ ok: true, status: 201, json: () => Promise.resolve(answer) });
  vi.stubGlobal('fetch', fetchMock);
  vi.stubGlobal('window', { location: { origin: 'https://www.example.test' } });
});
afterEach(() => vi.unstubAllGlobals());

function fill() {
  type('notice-name', ' Kim Example ');
  type('notice-accountEmail', 'kim@example.com');
}

describe('cancelling without a sign-in', () => {
  it('sends what the law names and keeps it on the page with the date and time', async () => {
    fill();
    type('notice-contractRef', 'RDC-EU-2026-0007');
    await submit();
    expect(fetchMock.mock.calls[0]?.[0]).toBe(
      'https://www.example.test/account/api/v1/contract-notices'
    );
    expect(sent()).toEqual({
      kind: 'cancel',
      name: 'Kim Example',
      accountEmail: 'kim@example.com',
      contractRef: 'RDC-EU-2026-0007',
      cause: 'ordinary',
      lang: 'en',
    });
    const shown = text();
    expect(shown).toContain(words.cancel.declaration);
    expect(shown).toContain('December 23, 2026');
    expect(shown).toMatch(/2:05:33/);
    expect(shown).toContain('RDC-EU-2026-0007');
    const save = view().find((el) => el.props.download);
    expect(decodeURIComponent(String(save?.props.href))).toContain('Kim Example');
  });

  it('sends a cause with its reason, and a wished day', async () => {
    fill();
    pick('notice-cause', 'for_cause');
    pick('notice-when', 'day');
    type('notice-reason', 'It does not work.');
    type('notice-day', '2027-01-31');
    await submit();
    expect(sent()).toMatchObject({
      cause: 'for_cause',
      reason: 'It does not work.',
      wantedEnd: '2027-01-31',
    });
  });

  it('asks for the name, the address and a chosen day before it sends', async () => {
    await submit();
    expect(text()).toContain(words.errors.required);
    fill();
    pick('notice-when', 'day');
    await submit();
    expect(text()).toContain(words.errors.day);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('keeps the form when the server is away', async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 500, json: () => Promise.resolve({}) });
    fill();
    await submit();
    expect(text()).toContain(words.errors.failed);
    expect(byId('notice-name')).toBeTruthy();
  });
});

describe('withdrawing', () => {
  it('asks for no reason and no kind of notice', async () => {
    kind = 'withdraw';
    expect(byId('notice-cause')).toBeUndefined();
    expect(byId('notice-when')).toBeUndefined();
    fill();
    await submit();
    expect(sent()).toEqual({
      kind: 'withdraw',
      name: 'Kim Example',
      accountEmail: 'kim@example.com',
      lang: 'en',
    });
    expect(text()).toContain(words.withdraw.declaration);
  });

  it('says so when the mail did not leave', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      status: 201,
      json: () => Promise.resolve({ ...answer, mailSent: false }),
    });
    kind = 'withdraw';
    fill();
    await submit();
    expect(text()).toContain(words.done.noMail);
  });
});
