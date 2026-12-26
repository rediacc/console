/**
 * The build switch of the application for resellers. Off unless the environment of the build sets
 * PUBLIC_RESELLER_FORM_ENABLED to `true` or `1`; the partner page then keeps its form of today, and no page links to the
 * new one. Set it after the switch `resellers` of the account server, which refuses every application while it is off.
 */
import { careersEnabled as isOn } from './careers-switch';

export const resellerFormOn = (
  value: unknown = import.meta.env.PUBLIC_RESELLER_FORM_ENABLED
): boolean => isOn(value);

/** The section of the partner page with the form; a link to it opens the form. */
export const RESELLER_ANCHOR = 'partner-application';

/** `country`: ISO 3166-1 alpha-2, filled in for the visitor. */
export const resellerHref = (lang: string, country?: string): string =>
  `/${lang}/partners${country ? `?country=${country}` : ''}#${RESELLER_ANCHOR}`;
