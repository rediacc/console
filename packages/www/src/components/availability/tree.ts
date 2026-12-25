/** A small tree of elements that the build writes as HTML and the browser as nodes. */
export interface Branch {
  tag: string;
  attrs: Record<string, string>;
  children: Tree[];
}
export type Tree = string | Branch;

export const h = (
  tag: string,
  attrs: Record<string, string>,
  ...children: (Tree | null)[]
): Branch => ({
  tag,
  attrs,
  children: children.filter((child) => child !== null),
});

const escaped = (text: string) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

export function toHtml(tree: Tree): string {
  if (typeof tree === 'string') return escaped(tree);
  const attrs = Object.entries(tree.attrs).map(([name, value]) => ` ${name}="${escaped(value)}"`);
  return `<${tree.tag}${attrs.join('')}>${tree.children.map(toHtml).join('')}</${tree.tag}>`;
}
