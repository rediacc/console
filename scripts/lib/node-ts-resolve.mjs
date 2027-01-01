// Plain node strips TypeScript types but never maps a relative `./x.js` specifier onto the `./x.ts` source beside it, while packages/shared (module NodeNext) requires the `.js` spelling. The commit hook runs `scripts/gen/gen-docs.ts` under plain node with `--import` of this file, so a doc provider that reads a shared source file (the plan-limit table) resolves. Only a relative specifier that ends in `.js` and does not resolve is retried as `.ts`; every other resolution is node's own.
import { register } from 'node:module';

const HOOK = `
export async function resolve(specifier, context, next) {
  try {
    return await next(specifier, context);
  } catch (error) {
    const relative = specifier.startsWith('./') || specifier.startsWith('../');
    if (error && error.code === 'ERR_MODULE_NOT_FOUND' && relative && specifier.endsWith('.js')) {
      return next(specifier.slice(0, -3) + '.ts', context);
    }
    throw error;
  }
}
`;

register(`data:text/javascript,${encodeURIComponent(HOOK)}`);
