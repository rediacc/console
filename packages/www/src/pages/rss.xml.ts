import { getCollection } from 'astro:content';
import rss from '@astrojs/rss';
import type { APIContext } from 'astro';
import { SITE_URL } from '../config/constants';
import { createTranslator } from '../i18n/utils';
import { makeBlogWord } from '../utils/blog-words';
import { getBaseSlug } from '../utils/slug';

export async function GET(context: APIContext) {
  const blog = await getCollection('blog');
  const { t } = createTranslator('en');
  const nameOf = makeBlogWord(t);

  // Filter for English posts only for the main RSS feed
  const englishPosts = blog
    .filter((post) => post.data.language === 'en')
    // Same-day posts fall back to the entry id, so the order never depends on the content loader's iteration order.
    .sort(
      (a, b) =>
        b.data.publishedDate.valueOf() - a.data.publishedDate.valueOf() || a.id.localeCompare(b.id)
    );

  return rss({
    title: 'Rediacc Blog',
    description: t('pages.blog.subtitle'),
    site: context.site ?? SITE_URL,
    items: englishPosts.map((post) => ({
      title: post.data.title,
      description: post.data.description,
      link: `/en/blog/${getBaseSlug(post.id)}?utm_source=rss&utm_medium=feed&utm_campaign=blog`,
      pubDate: post.data.publishedDate,
      author: post.data.author,
      categories: [...new Set([...post.data.tags, post.data.category])].map(nameOf),
    })),
    customData: '<language>en</language>',
    stylesheet: false,
  });
}
