/**
 * The tokens of the company record's `facts`: what the legal texts of one seller country name beyond
 * the invoice fields (`seller-texts.ts`), each under its own name.
 *
 * A fact the record does not carry yields no token, so a text that needs it refuses to render
 * instead of printing the placeholder. No import, so the website, the generator and the gate share it.
 */

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** `2030-01-31` as the locale writes a long date. */
function longDate(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(
    new Date(`${iso}T00:00:00Z`)
  );
}

export function sellerTokens(entity: object, locale: string): Record<string, string> {
  const facts = (entity as { facts?: Readonly<Record<string, unknown>> }).facts ?? {};
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(facts)) {
    if (typeof value !== 'string' || value === '') continue;
    out[name] = ISO_DATE.test(value) ? longDate(value, locale) : value;
  }
  return out;
}
