import { getCollection } from 'astro:content';
import type { APIRoute, GetStaticPaths } from 'astro';
import { helpAddresses } from '../../../utils/help-pages';
import { resolveDocBody } from '../../../utils/resolve-doc-body';

export const getStaticPaths: GetStaticPaths = async () => {
  return helpAddresses(await getCollection('docs')).map(({ lang, slug, doc }) => ({
    params: { lang, slug },
    props: { doc },
  }));
};

export const GET: APIRoute = ({ props }) => {
  const { doc } = props as { doc: { id: string; body: string; data: { language: string } } };
  return new Response(resolveDocBody(doc.body, doc.data.language, doc.id), {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  });
};
