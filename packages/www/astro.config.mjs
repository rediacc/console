/* global process */
// @ts-check

import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'astro/config';

// Version is injected by CI via APP_VERSION (resolved from git tags). Local dev shows 0.0.0-dev. No git-describe fallback — version resolution is the caller's job, not the build's.
const version = process.env.APP_VERSION || '0.0.0-dev';

// Astro 7 renders Markdown with Sätteri by default; the site's remark/rehype plugins need the unified processor from this package.
import { unified } from '@astrojs/markdown-remark';
import mdx from '@astrojs/mdx';
import react from '@astrojs/react';
import sitemap, { ChangeFreqEnum } from '@astrojs/sitemap';
import { LOCALE_HREFLANGS, SITE_LOCALES } from '@rediacc/locales';
import { WK_ACCOUNT_DEV_PORT, WK_SITE_ORIGIN } from '../shared/src/config/well-known.generated.ts';
import { careersEnabled, sitemapIncludes } from './src/config/careers-switch.ts';
import assetSizeLimitIntegration from './src/integrations/asset-size-limit.ts';
import consentCspIntegration from './src/integrations/consent-csp.ts';
import jsonGeneratorIntegration from './src/integrations/json-generator.ts';
import minifyPublicScriptsIntegration from './src/integrations/minify-public-scripts.ts';
import routeManifestIntegration from './src/integrations/route-manifest-generator.ts';
import { rehypeStableHeadingIds } from './src/plugins/rehype-stable-heading-ids.mjs';
import { remarkDocsCliLinks } from './src/plugins/remark-docs-cli-links.ts';
import { remarkPlanLimits } from './src/plugins/remark-plan-limits.ts';
import { remarkResolveTranslations } from './src/plugins/remark-resolve-translations.ts';
import { remarkTutorialEmbed } from './src/plugins/remark-tutorial-embed.ts';
import { remarkVideoEmbed } from './src/plugins/remark-video-embed.ts';
import { catalogDigest } from './src/plugins/translation-keys.mjs';
import { growthVideoPlugin } from './src/plugins/vite-growth-video.ts';
import { stripTestIdsPlugin } from './src/plugins/vite-strip-test-ids.ts';
import { isEnglishStandIn } from './src/utils/help-pages.ts';

// Integration that writes a fresh search index into the BUILD OUTPUT, where it overwrites the committed packages/www/public copies Astro has just copied there; the site fetches /search-index-<lang>.json (src/components/SearchModal.tsx). Written on `astro:build:done` into `dir`, beside json-generator and route-manifest-generator, and never into public/: the old `astro:build:start`
// hook rewrote 14 tracked files on every build. A failure fails the BUILD, since swallowing it would ship whatever index public/ happened to hold.
/** @type {import('astro').AstroIntegration} */
const searchIndexIntegration = {
  name: 'search-index-generator',
  hooks: {
    'astro:build:done': ({ dir }) => {
      execFileSync('node', ['scripts/generate-search-index.js', '--out', fileURLToPath(dir)], {
        stdio: 'inherit',
      });
    },
  },
};

// https://astro.build/config
// The highlighter's default theme writes a comment as #6A737D, 3.05:1 on the block's own #24292e. The block is dark in both themes, so a comment takes the muted text colour for dark grounds instead (5.72:1). check:ci-browser-smoke reads the result on a built docs page.
const readableComments = {
  name: 'readable-comments',
  /** @param {{ properties?: Record<string, unknown> }} node */
  span(node) {
    const style = node.properties?.style;
    if (node.properties && typeof style === 'string')
      node.properties.style = style.replace(
        /color:#6A737D/i,
        'color:var(--color-text-on-dark-muted)'
      );
  },
};

/** The homepage of a language. */
const HOMEPAGE = new RegExp(`/(${SITE_LOCALES.join('|')})/?$`);

/** @param {string[]} folders */
const siteFolders = (folders) => folders.map((f) => fileURLToPath(new URL(f, import.meta.url)));

export default defineConfig({
  site: process.env.PUBLIC_SITE_URL || WK_SITE_ORIGIN,
  trailingSlash: 'never',
  integrations: [
    react(),
    mdx(),
    sitemap({
      // Default values (will be overridden by serialize function)
      changefreq: 'weekly',
      priority: 0.7,
      lastmod: new Date(),
      // Pages per file. One file of all 8,502 pages, each with its 31 languages, had 26.9 MiB, and the host takes 25 (asset-size-limit.ts). The index names every part.
      entryLimit: 3000,

      // The careers area is listed only while its build switch is on (src/config/careers-switch.ts).
      filter: (page) =>
        sitemapIncludes(page, careersEnabled(process.env.PUBLIC_CAREERS_ENABLED)) &&
        !isEnglishStandIn(new URL(page).pathname),

      // Internationalization support
      i18n: {
        defaultLocale: 'en',
        locales: LOCALE_HREFLANGS,
      },

      // Optimize XML file size by excluding unused namespaces
      namespaces: {
        news: false, // Not a news site
        video: false, // No video content
        image: true, // Keep for images
        xhtml: true, // Keep for hreflang (i18n)
      },

      // Per-page customization for priority and changefreq
      serialize: (item) => {
        const url = item.url;

        // Homepage - highest priority
        if (HOMEPAGE.test(url)) {
          item.priority = 1.0;
          item.changefreq = ChangeFreqEnum.WEEKLY;
        }
        // Root homepage
        else if (url === `${process.env.PUBLIC_SITE_URL || WK_SITE_ORIGIN}/`) {
          item.priority = 1.0;
          item.changefreq = ChangeFreqEnum.WEEKLY;
        }
        // Solutions and sector pages - high priority (a sector builds only once published, src/config/sectors.ts)
        else if (url.includes('/solutions/') || url.match(/\/industries(\/|$)/)) {
          item.priority = 0.9;
          item.changefreq = ChangeFreqEnum.MONTHLY;
        }
        // Disaster recovery page - high priority
        else if (url.includes('/disaster-recovery')) {
          item.priority = 0.8;
          item.changefreq = ChangeFreqEnum.MONTHLY;
        }
        // Blog listing pages - high priority, frequent updates
        else if (url.match(/\/blog\/?$/)) {
          item.priority = 0.8;
          item.changefreq = ChangeFreqEnum.DAILY;
        }
        // Docs listing pages - high priority
        else if (url.match(/\/docs\/?$/)) {
          item.priority = 0.8;
          item.changefreq = ChangeFreqEnum.WEEKLY;
        }
        // Individual blog posts - medium-high priority, frequent updates
        else if (url.includes('/blog/') && !url.endsWith('/blog/')) {
          item.priority = 0.7;
          item.changefreq = ChangeFreqEnum.DAILY;
        }
        // Individual doc pages - medium-high priority
        else if (url.includes('/docs/') && !url.endsWith('/docs/')) {
          item.priority = 0.7;
          item.changefreq = ChangeFreqEnum.WEEKLY;
        }
        // Company page - medium-high priority
        else if (url.includes('/company')) {
          item.priority = 0.7;
          item.changefreq = ChangeFreqEnum.MONTHLY;
        }
        // Contact page - medium priority
        else if (url.includes('/contact')) {
          item.priority = 0.6;
          item.changefreq = ChangeFreqEnum.MONTHLY;
        }
        // Other pages - lower priority
        else {
          item.priority = 0.5;
          item.changefreq = ChangeFreqEnum.MONTHLY;
        }

        return item;
      },
    }),
    searchIndexIntegration,
    jsonGeneratorIntegration(),
    routeManifestIntegration(),
    // public/scripts/*.js are copied verbatim; this minifies the copies in dist (16.5 KB of every page's eager JavaScript, check:ci-client-bundle-budget).
    minifyPublicScriptsIntegration(),
    // The hosts of the consent tools that are on (src/config/consent-tools.json), into dist/_headers only.
    consentCspIntegration(),
    // Last, over everything the steps above wrote: no file the host would refuse.
    assetSizeLimitIntegration(),
  ],
  output: 'static',
  // Astro 7 defaults to 'jsx', which drops whitespace that spans a line break between inline elements: a 'jsx' build of this site rendered the skip links as "Skip to main contentSkip to navigation" and the docs breadcrumb as "Home/". true keeps the HTML-collapsing behavior the templates were written against.
  compressHTML: true,
  redirects: Object.fromEntries(SITE_LOCALES.map((lang) => [`/${lang}/team`, `/${lang}/company`])),
  build: {
    assets: 'assets',
  },
  vite: {
    define: {
      __APP_VERSION__: JSON.stringify(version),
    },
    // Dev only (`apply: 'serve'`, configureServer and no build hook): serves /assets/videos/solutions/... from the growth pipeline's originals, which are no longer copied into public/.
    // A build never sees it, and check:ci-dist-solution-videos fails one whose HTML names that path. See src/plugins/vite-growth-video.ts.
    plugins: [
      growthVideoPlugin(),
      // Build only: the shared chat's test markers that nothing on the site selects by stay out of what a visitor downloads.
      stripTestIdsPlugin({
        components: siteFolders(['./src', '../../private/account/ui/src']),
        readers: siteFolders([
          './src',
          './public/scripts',
          './public/styles',
          '../../private/account/ui/src',
        ]),
      }),
    ],
    // Dev only: `server.proxy` is read by `astro dev` alone (a build and `astro preview` never see it), so the pricing calculator's same-origin `/account/api/v1` calls reach a local account API.
    // The default is the dev gateway's port (`./run.sh account dev`, GATEWAY_PORT 4800); ACCOUNT_DEV_ORIGIN points it at another local account server.
    server: {
      proxy: {
        '/account/api': {
          target: process.env.ACCOUNT_DEV_ORIGIN || `http://127.0.0.1:${WK_ACCOUNT_DEV_PORT}`,
          changeOrigin: true,
        },
      },
    },
    resolve: {
      // React 19 ships its own compiler runtime. `react-compiler-runtime` is the polyfill Video.js imports (308 `import { c }` sites) so React 17 and 18 can run compiled code; on React 19 its first branch returns `React.__COMPILER_RUNTIME.c`, the same one-line `useMemoCache` call `react/compiler-runtime` exports, and the rest of its 5,465 B is a fallback that can never run.
      // The alias drops that fallback from the click-to-play player chunk (check:ci-client-bundle-budget holds it under a 300,000 B ceiling). A React below 19 has no `react/compiler-runtime`, so this fails the build loudly rather than mis-rendering. Pinned by src/__tests__/react-compiler-runtime-alias.test.ts.
      alias: [
        { find: /^react-compiler-runtime$/, replacement: 'react/compiler-runtime' },
        // UI shared with the account portal (private/account/ui, operator ruling 2026-12-13): source-only, so the
        // alias is the whole link. The www build therefore needs the private/account submodule.
        {
          find: /^@rediacc\/account-ui(\/.*)?$/,
          replacement: `${fileURLToPath(new URL('../../private/account/ui/src', import.meta.url))}$1`,
        },
        // The shared UI's i18next and react-i18next, as the small subset its islands use (src/components/live/i18n-lite,
        // parity pinned key by key against the real library in its test): 55 KB less in the hero player's chunk.
        {
          find: /^i18next$/,
          replacement: fileURLToPath(
            new URL('./src/components/live/i18n-lite/i18next.ts', import.meta.url)
          ),
        },
        {
          find: /^react-i18next$/,
          replacement: fileURLToPath(
            new URL('./src/components/live/i18n-lite/react-i18next.tsx', import.meta.url)
          ),
        },
      ],
      // The shared components import React and i18next from their own folder; dedupe keeps one copy of each, so
      // hooks and the i18n context work across both trees.
      dedupe: ['react', 'react-dom', 'i18next', 'react-i18next'],
    },
  },
  markdown: {
    shikiConfig: { transformers: [readableComments] },
    processor: unified({
      remarkPlugins: [
        remarkVideoEmbed,
        remarkTutorialEmbed,
        remarkPlanLimits,
        remarkDocsCliLinks,
        [remarkResolveTranslations, { catalogDigest: catalogDigest() }],
      ],
      // Runs BEFORE Astro's default rehypeHeadingIds, which respects an existing id, so these ids win and also land in file.data.astro.headings.
      rehypePlugins: [rehypeStableHeadingIds],
    }),
  },
});
