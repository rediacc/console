/** What the sample chats say (src/data/sample-chats), among the words of the console around it. */
export const ENGLISH_TEXT = [
  '[data-testid="ai-plain-text"]',
  '[data-testid="ai-message"][data-role="user"] > p:last-child',
  '[data-testid="ai-command-reason"]',
  '[data-testid="ai-question-header"]',
  '[data-testid="ai-question-text"]',
  '[data-testid="ai-question-option"] > span:last-child',
].join(', ');

export const ENGLISH = { lang: 'en', dir: 'ltr' } as const;

/**
 * The sample chats are English on every page, while the labels around them are in the page's language. Marked here, a
 * reading voice says them as English, and on a page written from right to left their full stops stay at the end.
 */
export function markEnglish(root: ParentNode | null | undefined): void {
  if (!root) return;
  const mark = (element: Element, english: boolean) => {
    for (const [name, value] of Object.entries(ENGLISH))
      if (english) element.setAttribute(name, value);
      else element.removeAttribute(name);
  };
  for (const element of root.querySelectorAll(ENGLISH_TEXT)) mark(element, true);
  // An empty box shows its placeholder, which is in the page's language.
  for (const box of root.querySelectorAll('textarea')) mark(box, box.value !== '');
}
