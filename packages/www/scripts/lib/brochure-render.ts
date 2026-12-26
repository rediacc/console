/**
 * One brochure (packages/www/brochures/<name>.json) as one HTML document, ready to print on A4.
 *
 * The look follows the website: every `var(--x)` of brochures/brochure.css is taken from the token layer of
 * public/styles/main.css, the fonts and the logo are the site's own files. Nothing is loaded from a network.
 *
 * `sourceStamp` is the hash over everything that decides how the PDF looks. The build writes it behind the end of the
 * PDF, and the check compares it, so a PDF that is older than its text cannot stay unseen.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import * as wellKnown from '../../../shared/src/config/well-known.generated.js';
import { REPO_ROOT, WWW_ROOT } from './repo-root.js';

export const BROCHURE_DIR = path.join(WWW_ROOT, 'brochures');
export const PDF_DIR = path.join(WWW_ROOT, 'public', 'assets');

export interface Source {
  /** The word used in the mark: `[^gdpr]`. */
  id: string;
  title: string;
  publisher: string;
  year: string;
  url: string;
  /** Page, article or section where the statement stands. */
  place?: string;
  /** The day a person or an agent opened the page: YYYY-MM-DD. */
  read: string;
}

export interface ProductFact {
  /** The words with the number, exactly as the brochure has them. */
  text: string;
  /** File in this repository, from its root. */
  place: string;
  /** Words of that file that hold the same number. */
  quote: string;
}

export type Block = { title?: string } & (
  | { type: 'text'; text: string[] }
  | { type: 'list'; items: string[]; intro?: string }
  | { type: 'steps'; items: string[]; intro?: string }
  | { type: 'cards'; items: { title: string; text: string }[]; intro?: string }
  | { type: 'numbers'; items: { value: string; text: string }[]; after?: string }
  | { type: 'table'; caption: string; head: string[]; rows: string[][]; intro?: string }
  | { type: 'commands'; lines: string[]; intro?: string; after?: string }
  | { type: 'note'; text: string }
  | { type: 'picture'; file: string; alt: string; caption?: string }
  | { type: 'questions'; items: { question: string; why: string }[]; intro?: string }
  | { type: 'sources' }
);

export interface Brochure {
  title: string;
  subtitle: string;
  audience: string;
  /** Day of the text: YYYY-MM-DD. It is also the date inside the PDF. */
  date: string;
  language: string;
  cover: { picture?: { file: string; alt: string }; heading: string; points: string[] };
  pages: { title: string; lead?: string; blocks: Block[] }[];
  sources: Source[];
  facts: ProductFact[];
}

export const LEGAL_LINE = 'This brochure is general information and not legal advice.';

export function brochureNames(): string[] {
  return fs
    .readdirSync(BROCHURE_DIR)
    .filter((f) => f.endsWith('.json'))
    .map((f) => f.slice(0, -'.json'.length))
    .sort();
}

/** An address that more than one brochure needs stands as `${WK_NAME}` in the text; its value is in .ci/config/well-known.env. */
function withAddresses(text: string): string {
  const known = new Map(Object.entries(wellKnown));
  return text.replace(/\$\{(\w+)\}/g, (_, name: string) => {
    const value = known.get(name);
    if (typeof value !== 'string') throw new Error(`\${${name}} is not in well-known.env`);
    return value;
  });
}

export function readBrochure(name: string): Brochure {
  const text = fs.readFileSync(path.join(BROCHURE_DIR, `${name}.json`), 'utf8');
  return JSON.parse(withAddresses(text)) as Brochure;
}

const escape = (s: string): string =>
  s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

/** `**bold**`, `` `code` ``, `[text](address)` and the source mark `[^id]`. Nothing else is markup. */
export function inline(text: string, sources: Source[]): string {
  return text
    .split(/(`[^`]+`)/)
    .map((part) => {
      if (part.startsWith('`') && part.endsWith('`') && part.length > 2)
        return `<code>${escape(part.slice(1, -1))}</code>`;
      return escape(part)
        .replace(/\s*\[\^([\w-]+)\]/g, (_, id: string) => {
          const n = sources.findIndex((s) => s.id === id) + 1;
          if (n === 0) throw new Error(`source mark [^${id}] names no source`);
          return `<sup><a href="#source-${n}" aria-label="Source ${n}">${n}</a></sup>`;
        })
        .replace(/\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g, '<a href="$2">$1</a>')
        .replace(/\*\*([^*]+)\*\*/g, '<span class="bold">$1</span>');
    })
    .join('');
}

export const longDate = (day: string): string =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });

function picture(file: string, alt: string): string {
  const svg = fs.readFileSync(path.join(BROCHURE_DIR, 'pictures', file), 'utf8');
  return svg.replace('<svg ', `<svg role="img" aria-label="${escape(alt)}" `);
}

function blockBody(block: Block, sources: Source[]): string {
  const i = (s: string): string => inline(s, sources);
  const p = (s: string | undefined): string => (s ? `<p>${i(s)}</p>` : '');
  switch (block.type) {
    case 'text':
      return block.text.map(p).join('');
    case 'list':
      return `${p(block.intro)}<ul>${block.items.map((x) => `<li>${i(x)}</li>`).join('')}</ul>`;
    case 'steps':
      return `${p(block.intro)}<ol>${block.items.map((x) => `<li>${i(x)}</li>`).join('')}</ol>`;
    case 'cards':
      return `${p(block.intro)}<div class="grid">${block.items
        .map((c) => `<div class="card"><h4>${i(c.title)}</h4><p>${i(c.text)}</p></div>`)
        .join('')}</div>`;
    case 'numbers':
      return `<div class="grid grid-${block.items.length}">${block.items
        .map(
          (n) => `<div class="number"><p class="value">${i(n.value)}</p><p>${i(n.text)}</p></div>`
        )
        .join('')}</div>${p(block.after)}`;
    case 'table':
      return `${p(block.intro)}<table><caption>${i(block.caption)}</caption><thead><tr>${block.head
        .map((h) => `<th scope="col">${i(h)}</th>`)
        .join('')}</tr></thead><tbody>${block.rows
        .map(
          (row) =>
            `<tr>${row
              .map((c, n) => (n === 0 ? `<th scope="row">${i(c)}</th>` : `<td>${i(c)}</td>`))
              .join('')}</tr>`
        )
        .join('')}</tbody></table>`;
    case 'commands':
      return `${p(block.intro)}<pre><code>${block.lines
        .map((l) => (l.startsWith('#') ? `<span class="comment">${escape(l)}</span>` : escape(l)))
        .join('\n')}</code></pre>${p(block.after)}`;
    case 'note':
      return p(block.text);
    case 'picture':
      return `<figure>${picture(block.file, block.alt)}${
        block.caption ? `<figcaption>${i(block.caption)}</figcaption>` : ''
      }</figure>`;
    case 'questions':
      return `${p(block.intro)}<ol class="questions">${block.items
        .map((q) => `<li><span class="bold">${i(q.question)}</span> ${i(q.why)}</li>`)
        .join('')}</ol>`;
    case 'sources':
      return `<ol>${sources
        .map(
          (s, n) =>
            `<li id="source-${n + 1}">${escape(s.title)}. ${escape(s.publisher)}, ${escape(s.year)}${
              s.place ? `, ${escape(s.place)}` : ''
            }. <a href="${escape(s.url)}">${escape(s.url)}</a>. Read on ${longDate(s.read)}.</li>`
        )
        .join('')}</ol><p class="legal">${LEGAL_LINE}</p>`;
  }
}

function renderBlock(block: Block, sources: Source[]): string {
  const heading = block.title ? `<h3>${inline(block.title, sources)}</h3>` : '';
  return `<section class="block block-${block.type}">${heading}${blockBody(block, sources)}</section>`;
}

const LOGO = path.join(WWW_ROOT, 'public', 'assets', 'images', 'icon-rediacc.svg');
const FONTS = [
  ['Geist Sans', path.join(WWW_ROOT, 'public', 'fonts', 'geist', 'Geist-Variable.woff2')],
  ['Geist Mono', path.join(WWW_ROOT, 'public', 'fonts', 'geist', 'GeistMono-Variable.woff2')],
] as const;

/** The tokens that brochure.css uses, with the values of the site's light theme. */
export function siteTokens(css: string): string {
  const main = fs.readFileSync(path.join(WWW_ROOT, 'public', 'styles', 'main.css'), 'utf8');
  const root = /\n:root \{([\s\S]*?)\n\}/.exec(main.slice(main.indexOf('THE TOKEN LAYER')))?.[1];
  if (!root) throw new Error('main.css: the token layer was not found');
  const all = new Map(
    [...root.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [
      m[1],
      m[2].replace(/\s+/g, ' ').trim(),
    ])
  );
  const used = new Map<string, string>();
  const take = (text: string): void => {
    for (const [, name] of text.matchAll(/var\((--[\w-]+)/g)) {
      if (used.has(name)) continue;
      const value = all.get(name);
      if (!value) throw new Error(`brochure.css uses ${name}, which main.css does not have`);
      used.set(name, value);
      take(value);
    }
  };
  take(css);
  return `:root {${[...used]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([k, v]) => `${k}: ${v};`)
    .join(' ')}}`;
}

export function renderHtml(brochure: Brochure): string {
  const css = fs.readFileSync(path.join(BROCHURE_DIR, 'brochure.css'), 'utf8');
  const fonts = FONTS.map(
    ([family, file]) =>
      `@font-face { font-family: '${family}'; font-weight: 100 900; src: url(data:font/woff2;base64,${fs
        .readFileSync(file)
        .toString('base64')}) format('woff2'); }`
  ).join('\n');
  const { sources, cover } = brochure;
  const i = (s: string): string => inline(s, sources);
  const total = brochure.pages.length + 1;
  const logo = fs.readFileSync(LOGO, 'utf8').replace('<svg ', '<svg aria-hidden="true" ');
  const brand = `<span class="brand">${logo}<span>rediacc</span></span>`;
  // The foot is the same on every page, so a screen reader does not have to hear it.
  const foot = (n: number): string =>
    `<footer aria-hidden="true">${brand}<span>${escape(brochure.title)}</span><span>${n} / ${total}</span></footer>`;

  const first = `<div class="page cover"><p class="head">${brand}<span>${escape(
    brochure.audience
  )}</span></p><div class="body"><div class="titles"><h1>${escape(
    brochure.title
  )}</h1><p class="subtitle">${i(brochure.subtitle)}</p></div>${
    cover.picture ? `<figure>${picture(cover.picture.file, cover.picture.alt)}</figure>` : ''
  }<section class="short"><h2>${i(cover.heading)}</h2><ul>${cover.points
    .map((x) => `<li>${i(x)}</li>`)
    .join('')}</ul></section></div><p class="imprint"><span>${longDate(
    brochure.date
  )}</span><a href="${wellKnown.WK_SITE_ORIGIN}">${new URL(wellKnown.WK_SITE_ORIGIN).host}</a></p></div>`;

  const rest = brochure.pages
    .map(
      (page, n) =>
        `<div class="page"><div class="body"><div class="titles"><h2>${i(page.title)}</h2>${
          page.lead ? `<p class="lead">${i(page.lead)}</p>` : ''
        }</div>${page.blocks.map((b) => renderBlock(b, sources)).join('')}</div>${foot(n + 2)}</div>`
    )
    .join('\n');

  return `<!doctype html><html lang="${brochure.language}"><head><meta charset="utf-8"><title>${escape(
    brochure.title
  )}</title><style>${fonts}\n${siteTokens(css)}\n${css}</style></head><body>${first}\n${rest}</body></html>`;
}

/** The hash over the finished HTML: text, template, pictures, fonts, logo and the site's tokens are all in it. */
export function sourceStamp(brochure: Brochure): string {
  return createHash('sha256').update(renderHtml(brochure)).digest('hex');
}

const STAMP = /\n%rediacc-brochure ([0-9a-f]{64})\n$/;
export const stampLine = (stamp: string): string => `\n%rediacc-brochure ${stamp}\n`;

/** What the check needs from a finished PDF. Chromium writes the page objects uncompressed. */
export function readPdf(name: string): { stamp: string | null; pages: number } | null {
  const file = path.join(PDF_DIR, `${name}.pdf`);
  if (!fs.existsSync(file)) return null;
  const raw = fs.readFileSync(file, 'latin1');
  return {
    stamp: STAMP.exec(raw.slice(-200))?.[1] ?? null,
    pages: [...raw.matchAll(/\/Type\s*\/Page\b(?!s)/g)].length,
  };
}

export const fromRoot = (file: string): string => path.join(REPO_ROOT, file);
