/**
 * The page-address logic of the FAQ list, kept apart from the Astro script so a test can drive it without a
 * browser. (The pricing page's old `?billing=` links need nothing: every paid plan shows both prices, so the
 * parameter is ignored; size-it.ts sizeItStart reads only `?machines=`, `?people=`, `?size=`, `?apps=` and the
 * `#you`, `#teams` and `#all` hashes.)
 */

/** The element id a link hash points at; a malformed percent-escape yields the raw text, never a throw. */
export function anchorId(hash: string): string {
  const raw = hash.startsWith('#') ? hash.slice(1) : hash;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}
