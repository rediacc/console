/**
 * The links to our docs in a reply, as it streams. A model makes up addresses that look right
 * (`/en/docs/repo-thaw`), and every page there is stands in the search index, so a link to any other one is
 * known to be wrong before it is shown. Such a link keeps its words and loses its address; a bare address
 * becomes the docs start page. Only our own docs are judged, never another address.
 */
import { WK_SITE_ORIGIN } from '@rediacc/shared/config/well-known.generated';

/** A Markdown link, or a bare web address without the punctuation that ends its sentence. */
const LINK = /\[([^\]\n]*)\]\(([^)\s]*)\)|https?:\/\/[^\s)\]>"'`]*[^\s)\]>"'`.,;:!?]/g;

/** The end of a text that may be the start of such a link, so it waits for the rest. */
const BEGUN =
  /(?:\[[^\]\n]{0,200}(?:\](?:\([^)\s]{0,400})?)?|h(?:t(?:t(?:p(?:s?|s?:\/{0,2}|s?:\/\/[^\s)\]>"'`]{0,400}))?)?)?)$/;

const DOCS_PATH = /^\/[a-z]{2}(?:-[a-z]{2,4})?\/docs(?:\/([^/?#]*))?/i;
const DOCS_HOME = `${WK_SITE_ORIGIN}/en/docs`;
const SITE_HOST = new URL(WK_SITE_ORIGIN).host;
/** A host models invent for our docs; there is none. */
const NO_HOST = `docs.${SITE_HOST.replace(/^www\./, '')}`;

/** The passage of a reply's text, piece by piece; `pages` holds the name of every docs page there is. */
export class DocsLinks {
  private waiting = '';

  constructor(private readonly pages: ReadonlySet<string>) {}

  /** The next piece in, and out what can be shown already. */
  push(text: string): string {
    const all = this.waiting + text;
    const at = BEGUN.exec(all)?.index ?? all.length;
    this.waiting = all.slice(at);
    return this.checked(all.slice(0, at));
  }

  /** What still waited, once no more text follows it. */
  flush(): string {
    const rest = this.waiting;
    this.waiting = '';
    return this.checked(rest);
  }

  private checked(text: string): string {
    return text.replace(LINK, (link: string, words?: string, address?: string) => {
      if (this.exists(address ?? link)) return link;
      return words ?? DOCS_HOME;
    });
  }

  private exists(address: string): boolean {
    let url: URL;
    try {
      url = new URL(address, WK_SITE_ORIGIN);
    } catch {
      return true;
    }
    if (url.host === NO_HOST) return false;
    if (url.host !== SITE_HOST) return true;
    const page = DOCS_PATH.exec(url.pathname)?.[1];
    return !page || this.pages.has(page);
  }
}
