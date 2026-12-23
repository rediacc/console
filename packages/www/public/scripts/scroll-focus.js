/**
 * Lets the keyboard scroll a table or code block that is wider than its place: such a block becomes a tab stop, named
 * after its caption or the heading above it. A block that fits is no tab stop, not even the ones the syntax
 * highlighter marks in the HTML; what an author set by hand stays, but for
 * the tab stop of a code block, which the highlighter always sets and which looks the same. The focus ring is in public/styles/main.css.
 */
(() => {
  // A table may scroll by itself or inside a box of its own; a box that has a role already looks after itself.
  const BLOCKS = 'main :is(pre, table, div:not([role]):has(> table))';

  const nameOf = (block) => {
    const headings = [...document.querySelectorAll('main :is(h1, h2, h3, h4, h5, h6)')];
    const above = headings.filter(
      (h) => h.compareDocumentPosition(block) & Node.DOCUMENT_POSITION_FOLLOWING
    );
    return above.at(-1)?.textContent.trim() ?? '';
  };

  // Only what is missing is added, and `data-scroll-focus` lists it, so a name, a role or a tab stop of the author's own
  // stays as it is. A table keeps its role, and its caption is its name already.
  const mark = (block) => {
    const added = [];
    const add = (name, value) => {
      if (block.hasAttribute(name)) return;
      block.setAttribute(name, value);
      added.push(name);
    };
    add('tabindex', '0');
    if (block.localName !== 'table') add('role', 'group');
    if (!block.hasAttribute('aria-labelledby') && !block.querySelector(':scope > caption'))
      add('aria-label', nameOf(block));
    block.dataset.scrollFocus = added.join(' ');
  };
  const unmark = (block) => {
    for (const name of block.dataset.scrollFocus.split(' ').filter(Boolean))
      block.removeAttribute(name);
    delete block.dataset.scrollFocus;
  };

  const update = (block) => {
    const marked = 'scrollFocus' in block.dataset;
    const scrolls =
      block.scrollWidth > block.clientWidth + 1 &&
      /auto|scroll/.test(getComputedStyle(block).overflowX);
    if (scrolls && !marked) mark(block);
    if (!scrolls && marked) unmark(block);
    // The highlighter makes every code block a tab stop, whether it scrolls or not.
    if (!scrolls && block.matches('pre.astro-code')) block.removeAttribute('tabindex');
  };

  const resized = new ResizeObserver((entries) => {
    for (const entry of entries) update(entry.target);
  });
  // An island may swap its blocks after it starts, as the install page does for the visitor's platform.
  const swapped = new MutationObserver(() => scan());
  const scan = () => {
    for (const block of document.querySelectorAll(BLOCKS)) {
      resized.observe(block);
      update(block);
      const island = block.closest('astro-island');
      if (island) swapped.observe(island, { childList: true, characterData: true, subtree: true });
    }
  };

  document.addEventListener('DOMContentLoaded', scan);
  // The fonts change what fits.
  window.addEventListener('load', () => document.fonts.ready.then(scan));
})();
