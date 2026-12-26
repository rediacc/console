import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import matter from 'gray-matter';
import { resolveEntityTokens } from '../src/plugins/entity-token-values.mjs';
import { englishAnchorsFor, scanHeadings } from '../src/plugins/heading-anchors.mjs';
import { resolvePlanLimits } from '../src/plugins/plan-limit-values.mjs';
import { hasTranslationKeys, replaceTranslationKeys } from '../src/plugins/translation-keys.mjs';
import { indexFiles, indexSources } from './lib/index-sources.js';
import { stripProofComments } from './lib/proof-comment.js';
import { sameDirectory } from './lib/same-directory.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const projectRoot = path.join(__dirname, '..');

/** Locale an index entry belongs to when it carries none (the flat, pre-i18n layout). */
const DEFAULT_LANG = 'en';

/** The files this generator owns in its output directory: `search-index.json` and `search-index-<lang>.json`. */
const INDEX_FILE = /^search-index(-[a-z]{2}(-[A-Z][a-z]{3})?)?\.json$/;

/**
 * The first of `value` / `fallback` that actually has content.
 *
 * Deliberately NOT `??`: a frontmatter field that is present but empty
 * (`description: ""`) means "nothing here", so it has to fall back exactly like
 * an absent one, and a stripped markdown section body is routinely `''`.
 *
 * @param {unknown} value
 * @param {string} fallback
 * @returns {unknown}
 */
/**
 * Resolve `{{t:...}}` and `{{limit:...}}` placeholders, skipping the work when there are none.
 *
 * The guard is not just speed: `replaceTranslationKeys` warns per unresolved key, and
 * running it over every one of a thousand docs files that contain no placeholder at all
 * would be a thousand pointless catalog probes.
 *
 * @param {string} text
 * @param {string} lang
 * @param {string} filePath
 * @returns {string}
 */
function resolveKeys(text, lang, filePath) {
  const keyed = hasTranslationKeys(text) ? replaceTranslationKeys(text, lang, filePath) : text;
  return resolveEntityTokens(resolvePlanLimits(keyed));
}

function withContent(value, fallback) {
  return value === undefined || value === null || value === '' ? fallback : value;
}

/**
 * Generate searchable index from en.json and markdown collections (blog, docs)
 * Recursively extracts all text content and auto-categorizes it
 */

/**
 * @param {string} outDir An existing directory; every `search-index*.json` in it is rewritten.
 * @returns {boolean}
 */
function generateSearchIndex(outDir) {
  try {
    const searchIndex = [];
    let idCounter = 0;

    // Translations are deliberately NOT indexed: indexing them buried the blog and docs hits under hundreds of UI-string matches.

    // Part 2: Index blog posts
    console.log('📝 Indexing blog posts...');
    indexCollectionType(
      searchIndex,
      idCounter,
      path.join(projectRoot, 'src/content/blog'),
      'Blog',
      'blog'
    );
    idCounter = searchIndex.length;

    // Part 3: Index documentation
    console.log('📚 Indexing documentation...');
    indexCollectionType(
      searchIndex,
      idCounter,
      path.join(projectRoot, 'src/content/docs'),
      'Documentation',
      'docs'
    );

    // Group entries by language, one JSON per locale. The runtime fetches /search-index-<lang>.json so visitors only download their own locale (~10x smaller than the combined file).
    const byLang = new Map();
    for (const entry of searchIndex) {
      const lang = entry.language ?? DEFAULT_LANG;
      if (!byLang.has(lang)) byLang.set(lang, []);
      byLang.get(lang).push(entry);
    }

    const langs = [...byLang.keys()].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const files = new Map();
    for (const lang of langs) {
      const entries = byLang.get(lang);
      files.set(`search-index-${lang}.json`, `${JSON.stringify(entries, null, 2)}\n`);
      console.log(`  ${lang}: ${entries.length} items`);
    }
    // Backward-compat fallback, byte-identical to the English file: any consumer that hardcoded the legacy URL gets English content rather than a 404. With no English content indexed (src/content/docs/en/ gone) it is an empty array, so the runtime fetch still succeeds.
    files.set(
      'search-index.json',
      files.get('search-index-en.json') ?? `${JSON.stringify([], null, 2)}\n`
    );

    // A locale that stopped being generated leaves a stale file behind, which would ship and confuse the freshness check. Only those are removed; every other file is overwritten in place, so a dev server reading the directory never sees it without an index.
    for (const file of fs.readdirSync(outDir)) {
      if (INDEX_FILE.test(file) && !files.has(file)) {
        // tree-write: mode --write-public only --write-public names the tracked public/ copies; --out writes the caller's directory
        fs.unlinkSync(path.join(outDir, file));
      }
    }
    for (const [file, text] of files) {
      const outPath = path.join(outDir, file);
      // tree-write: mode --write-public only --write-public names the tracked public/ copies; --out writes the caller's directory
      fs.writeFileSync(outPath, text);
      console.log(`  → ${outPath}`);
    }

    console.log(
      `✓ Search index generated: ${searchIndex.length} items across ${langs.length} locales`
    );
    return true;
  } catch (error) {
    console.error('✗ Failed to generate search index:', error.message);
    return false;
  }
}

/**
 * Index markdown files from a collection directory (supports language subdirectories)
 */
function indexCollectionType(searchIndex, startingId, collectionDir, category, urlPrefix) {
  try {
    if (!fs.existsSync(collectionDir)) {
      console.log(`  (${category} directory not found, skipping)`);
      return;
    }

    let idCounter = startingId;
    const sources = indexSources(path.basename(collectionDir));
    let totalFiles = 0;

    // Check if this is a language-based structure (en/, es/, etc.) or flat structure
    const hasLanguageDirs = sources.some(({ folder }) =>
      fs.existsSync(path.join(collectionDir, folder))
    );

    if (hasLanguageDirs) {
      // Language-based structure: blog/en/, blog/es/, etc.
      const filesIn = (name) => {
        const dir = path.join(collectionDir, name);
        return fs.existsSync(dir) ? fs.readdirSync(dir) : [];
      };
      // Only a help page stands in for a missing one; the posts of a language are its own.
      const isHelp = urlPrefix === 'docs';
      sources.forEach((source) => {
        const { language: langDir } = source;
        const files = indexFiles(source, filesIn, isHelp ? undefined : () => false);
        files.forEach(({ folder, file }) => {
          const langPath = path.join(collectionDir, folder);
          if (!file.endsWith('.md') && !file.endsWith('.mdx')) return;

          totalFiles++;
          const filePath = path.join(langPath, file);
          const fileContent = fs.readFileSync(filePath, 'utf-8');
          const { data: frontmatter, content: rawContent } = matter(fileContent);

          // Resolve `{{t:...}}` exactly as the rendered page does. This generator reads
          // the markdown itself rather than going through Astro's remark pipeline, so without this the index shipped the raw placeholders: 2,122 per locale, and a
          // docs search returned titles that were raw slots.
          // The built HTML was clean the whole time, which is why nobody saw it.
          const content = resolveKeys(rawContent, folder, filePath);
          if (typeof frontmatter.title === 'string')
            frontmatter.title = resolveKeys(frontmatter.title, folder, filePath);
          if (typeof frontmatter.description === 'string')
            frontmatter.description = resolveKeys(frontmatter.description, folder, filePath);

          // Index frontmatter title
          if (frontmatter.title) {
            const slug = file.replace(/\.mdx?$/, '');
            searchIndex.push({
              id: `search-${idCounter++}`,
              content: frontmatter.title,
              excerpt: withContent(frontmatter.description, truncateExcerpt(content, 150)),
              category,
              page: `/${langDir}/${urlPrefix}/${slug}`,
              path: `${urlPrefix}.${slug}.title`,
              priority: 1,
              language: langDir,
            });
          }

          // Index frontmatter description
          if (frontmatter.description) {
            const slug = file.replace(/\.mdx?$/, '');
            searchIndex.push({
              id: `search-${idCounter++}`,
              content: frontmatter.description,
              excerpt: truncateExcerpt(frontmatter.description, 150),
              category,
              page: `/${langDir}/${urlPrefix}/${slug}`,
              path: `${urlPrefix}.${slug}.description`,
              priority: 2,
              language: langDir,
            });
          }

          // Index tags/keywords
          if (frontmatter.tags && Array.isArray(frontmatter.tags)) {
            const slug = file.replace(/\.mdx?$/, '');
            frontmatter.tags.forEach((tag) => {
              searchIndex.push({
                id: `search-${idCounter++}`,
                content: tag,
                excerpt: `Tag: ${tag}`,
                category,
                page: `/${langDir}/${urlPrefix}/${slug}`,
                path: `${urlPrefix}.${slug}.tags`,
                priority: 3,
                language: langDir,
              });
            });
          }

          // Walk the markdown body section by section (split on H2/H3). Each section produces ONE index entry whose `body` is the full stripped section text — that's what makes buried terms searchable. Every section also carries the stable English fragment its heading renders with (see src/plugins/heading-anchors.mjs), so a result can land ON the matching section instead of the
          // top of the page.
          const slug = file.replace(/\.mdx?$/, '');
          const collection = path.basename(collectionDir);
          const sectionAnchors = englishAnchorsFor(collection, file).filter(
            (h) => h.depth === 2 || h.depth === 3
          );
          const sectionHeadings = scanHeadings(content).filter(
            (h) => h.depth === 2 || h.depth === 3
          );
          if (sectionHeadings.length !== sectionAnchors.length) {
            // The build enforces full heading alignment with the English source (rehype-stable-heading-ids); a mismatch here means THIS script's sectioning drifted from that contract, and a silently wrong fragment is worse than a loud failure.
            throw new Error(
              `${collection}/${folder}/${file}: ${sectionHeadings.length} H2/H3 section(s) ` +
                `but ${sectionAnchors.length} English anchor(s); cannot assign search fragments`
            );
          }
          const sections = splitIntoSections(
            content,
            withContent(frontmatter.title, slug),
            sectionHeadings.map((h, i) => ({ line: h.line, fragment: sectionAnchors[i].id }))
          );

          for (const section of sections) {
            const body = stripMarkdown(section.body);
            if (!section.heading && !body) continue;

            searchIndex.push({
              id: `search-${idCounter++}`,
              content: section.heading,
              body,
              excerpt: truncateExcerpt(withContent(body, section.heading), 150),
              category,
              page: `/${langDir}/${urlPrefix}/${slug}`,
              ...(section.fragment ? { fragment: section.fragment } : {}),
              path: `${urlPrefix}.${slug}.content`,
              priority: 2,
              language: langDir,
            });
          }
        });
      });
    } else {
      // Flat structure (backward compatibility)
      const files = fs.readdirSync(collectionDir);
      files.forEach((file) => {
        if (!file.endsWith('.md') && !file.endsWith('.mdx')) return;

        totalFiles++;
        const filePath = path.join(collectionDir, file);
        const fileContent = fs.readFileSync(filePath, 'utf-8');
        const { data: frontmatter, content: rawContent } = matter(fileContent);
        const content = resolveKeys(rawContent, DEFAULT_LANG, filePath);
        if (typeof frontmatter.title === 'string')
          frontmatter.title = resolveKeys(frontmatter.title, DEFAULT_LANG, filePath);
        if (typeof frontmatter.description === 'string')
          frontmatter.description = resolveKeys(frontmatter.description, DEFAULT_LANG, filePath);

        // Index frontmatter title
        if (frontmatter.title) {
          const slug = file.replace(/\.mdx?$/, '');
          searchIndex.push({
            id: `search-${idCounter++}`,
            content: frontmatter.title,
            excerpt: withContent(frontmatter.description, truncateExcerpt(content, 150)),
            category,
            page: `/${urlPrefix}/${slug}`,
            path: `${urlPrefix}.${slug}.title`,
            priority: 1,
          });
        }

        // Index other fields same as above... (keep existing indexing logic)
      });
    }

    console.log(`  ✓ Indexed ${totalFiles} ${category.toLowerCase()} files`);
  } catch (error) {
    // Swallowing this used to ship a build with a silently truncated index: the generator deletes the previous files before writing (see the sweep above), so a half-indexed run is strictly worse than a loud failure.
    console.error(`✗ Failed to index ${category}:`, error.message);
    throw error;
  }
}

/**
 * Truncate text to excerpt length with ellipsis
 */
function truncateExcerpt(text, maxLength = 150) {
  if (text.length <= maxLength) return text;
  return text.substring(0, maxLength).trim() + '...';
}

/**
 * Split a markdown body into sections at H2 and H3 boundaries. Content that
 * appears before the first heading becomes an "intro" section labeled with
 * the doc's frontmatter title.
 */
function splitIntoSections(markdown, fallbackHeading, boundaries) {
  const lines = markdown.split('\n');
  const sections = [];
  // Boundary lines come from the SAME fence-aware scan that assigns heading ids (heading-anchors.mjs), so section count and fragment count cannot disagree the way two independent regexes once could.
  const boundaryByLine = new Map(boundaries.map((b) => [b.line, b]));
  let currentHeading = fallbackHeading;
  let currentFragment; // the intro section lands at the top of the page
  let currentBody = [];
  let inFence = false;

  const flush = () => {
    const body = currentBody.join('\n').trim();
    if (currentHeading || body) {
      sections.push({ heading: currentHeading, body, fragment: currentFragment });
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.startsWith('```')) {
      inFence = !inFence;
      currentBody.push(line);
      continue;
    }
    // Drop MDX ESM imports/exports at the source so they never appear in any section body — defence in depth alongside stripMarkdown's later pass.
    if (!inFence && /^\s*(?:import|export)\s+/.test(line)) {
      continue;
    }
    const boundary = boundaryByLine.get(i);
    if (boundary) {
      flush();
      currentHeading = line
        .replace(/^\s*#{2,3}\s+/, '')
        .replace(/\s*#*\s*$/, '')
        .trim();
      currentFragment = boundary.fragment;
      currentBody = [];
    } else {
      currentBody.push(line);
    }
  }
  flush();

  return sections;
}

/**
 * Strip markdown syntax while preserving identifier text. Code-block contents
 * are kept (env vars and CLI snippets often live there); only the fences,
 * link/image syntax, and emphasis markers are removed.
 */
function stripMarkdown(text) {
  if (!text) return '';
  return (
    stripProofComments(text)
      .replaceAll(/<!--[\s\S]*?-->/g, ' ')
      // MDX: strip top-of-file ESM imports/exports so they do not pollute the search index with module paths and identifiers.
      .replaceAll(/^\s*import\s+[\s\S]*?from\s+['"][^'"]+['"];?\s*$/gm, ' ')
      .replaceAll(/^\s*export\s+(?:default\s+)?[\s\S]*?;?\s*$/gm, ' ')
      // MDX: strip JSX components (capitalised tag names) so component names and prop values do not leak into search results.
      .replaceAll(/<[A-Z][A-Za-z0-9]*\b[^>]*\/>/g, ' ')
      .replaceAll(/<[A-Z][A-Za-z0-9]*\b[^>]*>[\s\S]*?<\/[A-Z][A-Za-z0-9]*>/g, ' ')
      .replaceAll(/^```.*$/gm, ' ')
      .replaceAll(/`([^`]+)`/g, '$1')
      .replaceAll(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replaceAll(/\[([^\]]+)\]\([^)]*\)/g, '$1')
      .replaceAll(/^\s*>\s?/gm, '')
      .replaceAll(/^\s*[-*+]\s+/gm, '')
      .replaceAll(/^\s*\d+\.\s+/gm, '')
      .replaceAll(/\*\*([^*\n]+)\*\*/g, '$1')
      .replaceAll(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, '$1')
      .replaceAll(/~~([^~\n]+)~~/g, '$1')
      .replaceAll(/\s+/g, ' ')
      .trim()
  );
}

// WHERE THE INDEX GOES IS THE CALLER'S CHOICE, and exactly one choice is required. The build passes its outDir from `astro:build:done` (astro.config.mjs) and the freshness gate a temp directory, so neither touches a tracked file; only `--write-public`, the step that refreshes the committed copies `npm run dev` serves, rewrites packages/www/public. Until 2026-10-14 every build
// rewrote those 14 tracked files in place, because this script had no other destination.
const USAGE =
  'usage: node scripts/generate-search-index.js --out <existing dir>   (the build, the freshness gate)\n' +
  '       node scripts/generate-search-index.js --write-public       (refresh the committed public/ copies)';
const argv = process.argv.slice(2);
const writePublic = argv.includes('--write-public');
const outAt = argv.indexOf('--out');
const outArg = outAt === -1 ? undefined : argv[outAt + 1];
if (writePublic === (outAt !== -1) || (outAt !== -1 && !outArg)) {
  console.error(`✗ name exactly one destination.\n${USAGE}`);
  process.exit(2);
}
const outDir = writePublic ? path.join(projectRoot, 'public') : path.resolve(outArg);
if (!fs.statSync(outDir, { throwIfNoEntry: false })?.isDirectory()) {
  console.error(`✗ ${outDir} is not an existing directory.\n${USAGE}`);
  process.exit(2);
}

// The tracked copies are written only under --write-public, which the tree-write pragmas above declare; --out naming that same directory would write them past the declaration.
if (!writePublic && sameDirectory(outDir, path.join(projectRoot, 'public'))) {
  console.error(
    `✗ --out must not name the tracked public/ directory; use --write-public.\n${USAGE}`
  );
  process.exit(2);
}

// The boolean is the verdict; exiting 0 on failure made a lost index invisible to both the CLI caller and the build integration.
process.exit(generateSearchIndex(outDir) ? 0 : 1);
