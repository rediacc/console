import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';
import { LANGUAGES } from './i18n/types';
import { BLOG_CATEGORIES, BLOG_WORDS } from './utils/blog-words';
import { DOC_SUBCATEGORY_VALUES, DOC_TAGS, subcategoriesFor } from './utils/docs-categories';
import { BLOG_LANGUAGES, contentPattern, HELP_LANGUAGES } from './utils/help-pages';

const blogCollection = defineCollection({
  loader: glob({ pattern: contentPattern(BLOG_LANGUAGES), base: './src/content/blog' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    author: z.string(),
    publishedDate: z.date(),
    updatedDate: z.date().optional(),
    // The same English identifiers in every language; the names that a reader sees come from utils/blog-words.ts.
    category: z.enum(BLOG_CATEGORIES),
    tags: z.array(z.enum(BLOG_WORDS)),
    featured: z.boolean().default(false),
    image: z.string().optional(),
    language: z.enum(LANGUAGES).default('en'),
    sourceHash: z.string().optional(),
    // The reader contract (operator 2026-12-17: posts must say what is in it for the reader). Optional HERE so a locale copy that has not caught up still builds; scripts/gates/check-blog-frontmatter.ts (check:ci-blog-frontmatter) requires the three strings on every English post and checks that each proofSource path exists in the repo.
    audience: z.string().min(1).optional(),
    readerProblem: z.string().min(1).optional(),
    benefit: z.string().min(1).optional(),
    proofSource: z.array(z.string().min(1)).optional(),
  }),
});

const docsCollection = defineCollection({
  loader: glob({ pattern: contentPattern(HELP_LANGUAGES), base: './src/content/docs' }),
  schema: z
    .object({
      title: z.string(),
      description: z.string(),
      // The English category vocabulary, in EVERY locale. The category is an identifier (tab routing, sorting, key lookup), not display text; the translated label lives under documentation.categories.* in the locale catalogs. A translated value here once shipped a seventh docs tab whose label appeared twice in Arabic.
      category: z.enum(['Tutorials', 'Guides', 'Concepts', 'Reference', 'Use Cases', 'Legal']),
      // The English TAG vocabulary, in EVERY locale, for the same reason `category` is: a tag is an identifier the browse filter matches on, not display text. The single source is `utils/docs-categories.ts`; the translated label lives under documentation.tags.* in the locale catalogs.
      tags: z.array(z.enum(DOC_TAGS)).default([]),
      // The per-category SHELF, single-valued on purpose (66 of 79 docs carry two tags, so grouping the sidebar on tags would file one doc under two headings). The
      // vocabulary and each category's shelf list live in `utils/docs-categories.ts`;
      // the superRefine below is what makes an illegal (category, subcategory) pair fail the content build instead of silently rendering an unknown heading.
      subcategory: z.enum(DOC_SUBCATEGORY_VALUES).optional(),
      order: z.number().optional(),
      toc: z.boolean().default(true),
      // Render the page as a printable cheat-sheet card grid instead of a regular article (see components/CheatSheetGrid.astro).
      cardGrid: z.boolean().default(false),
      language: z.enum(LANGUAGES).default('en'),
      sourceHash: z.string().optional(),
    })
    .superRefine((doc, ctx) => {
      if (doc.subcategory && !subcategoriesFor(doc.category).includes(doc.subcategory)) {
        ctx.addIssue({
          code: 'custom',
          path: ['subcategory'],
          message: `subcategory '${doc.subcategory}' is not on the '${doc.category}' shelf list; see DOC_SUBCATEGORIES in utils/docs-categories.ts`,
        });
      }
    }),
});

export const collections = {
  blog: blogCollection,
  docs: docsCollection,
};
