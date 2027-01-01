/**
 * The entry of the `Server-Timing` header of a page that names the country the edge saw. The www Worker writes it
 * (workers/www/src/geo.ts), utils/language-question.ts and utils/geo-country.ts read it. No import, so both can share it.
 */
export const PLACE_TIMING = 'place';
