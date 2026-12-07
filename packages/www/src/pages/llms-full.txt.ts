import { getCollection } from 'astro:content';
import type { APIRoute } from 'astro';
import { resolveDocBody } from '../utils/resolve-doc-body';

// Fallback sort order for docs without an explicit order (pushes them to end)
const ORDER_FALLBACK = 99;

export const GET: APIRoute = async () => {
  const docs = await getCollection('docs', (d) => d.data.language === 'en');
  docs.sort((a, b) => (a.data.order ?? ORDER_FALLBACK) - (b.data.order ?? ORDER_FALLBACK));

  let content = '# Rediacc - Full Documentation\n\n';

  for (const doc of docs) {
    content += `## ${doc.data.title}\n\n${resolveDocBody(doc.body ?? '', 'en', doc.id)}\n\n---\n\n`;
  }

  return new Response(content, {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
};
