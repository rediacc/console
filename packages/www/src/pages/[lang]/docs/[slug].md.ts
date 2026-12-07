import { getCollection } from 'astro:content';
import type { APIRoute, GetStaticPaths } from 'astro';
import { SUPPORTED_LANGUAGES } from '../../../i18n/language-utils';
import { resolveDocBody } from '../../../utils/resolve-doc-body';
import { getBaseSlug } from '../../../utils/slug';

export const getStaticPaths: GetStaticPaths = async () => {
  const docs = await getCollection('docs');

  return docs
    .filter((doc) => SUPPORTED_LANGUAGES.includes(doc.data.language))
    .map((doc) => ({
      params: {
        lang: doc.data.language,
        slug: getBaseSlug(doc.id),
      },
      props: { doc },
    }));
};

export const GET: APIRoute = ({ props }) => {
  const { doc } = props as { doc: { id: string; body: string; data: { language: string } } };
  return new Response(resolveDocBody(doc.body, doc.data.language, doc.id), {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  });
};
