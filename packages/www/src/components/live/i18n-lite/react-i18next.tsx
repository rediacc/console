/**
 * The website's stand-in for `react-i18next` (astro.config.mjs aliases the bare specifier here), paired with
 * ./i18next.ts: the provider the shared UI package's UiI18nProvider renders, the plugin it registers, and the
 * hook its components read. Strings never change while an island lives (one instance per language and
 * resources), so the hook needs no subscription.
 */
import { createContext, createElement, type ReactNode, useContext, useMemo } from 'react';
import { createInstance, type LiteI18n, type TFunction } from './i18next';

const I18nContext = createContext<LiteI18n | null>(null);

/** A key-echoing instance for a component rendered outside any provider, as react-i18next warns and does. */
let orphan: LiteI18n | undefined;

export const initReactI18next = { type: '3rdParty', init: () => undefined };

export function I18nextProvider({ i18n, children }: { i18n: LiteI18n; children?: ReactNode }) {
  return createElement(I18nContext.Provider, { value: i18n }, children);
}

export function useTranslation(ns?: string | readonly string[]) {
  const i18n = useContext(I18nContext) ?? (orphan ??= createInstance().init({}));
  const first = Array.isArray(ns) ? ns[0] : (ns as string | undefined);
  const t: TFunction = useMemo(() => i18n.getFixedT(null, first), [i18n, first]);
  return Object.assign([t, i18n, true] as const, { t, i18n, ready: true });
}
