/** The name of a country from the browser's own list, alone in a module: the button of the location menu stands on every page. */
export function countryName(lang: string, code: string): string {
  // The long names of these three are the names of an administration.
  const style = ['HK', 'MO', 'PS'].includes(code) ? 'short' : 'long';
  return new Intl.DisplayNames([lang], { type: 'region', style }).of(code) ?? code;
}
