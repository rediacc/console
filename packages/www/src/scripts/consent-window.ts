/** The consent window of components/ConsentBanner.astro at work. consent.ts fetches this file when the window has to be shown. */
import type { Categories, Decision } from '../utils/consent';

interface Questions {
  /** The answer that counts now. */
  current: () => Decision;
  answer: (choice: Categories) => Promise<void>;
  /** The browser sent a refusal signal. */
  signal: boolean;
}

export interface ConsentWindow {
  /** `from` is the button that asked for the settings; the first question comes without one. */
  open: (from: HTMLElement | null) => void;
}

/** The window itself: open, close, which level shows, and what its buttons answer. */
export function consentWindow(
  root: HTMLElement,
  { current, answer, signal }: Questions
): ConsentWindow {
  const boxes = [...root.querySelectorAll<HTMLInputElement>('input[name]')];
  let opener: HTMLElement | null = null;

  const show = (selector: string, on: boolean) => {
    for (const el of root.querySelectorAll<HTMLElement>(selector)) el.hidden = !on;
  };
  /** Room for the last lines of the page, which the window would cover. */
  const makeRoom = () => {
    const height = root.hidden ? '' : `${root.offsetHeight}px`;
    document.body.style.paddingBlockEnd = height;
    document.documentElement.style.scrollPaddingBlockEnd = height;
  };
  const showDetails = (on: boolean) => {
    show('[data-consent-details], [data-consent="save"]', on);
    show('[data-consent="choose"]', !on);
    makeRoom();
  };
  window.addEventListener('resize', makeRoom);

  /** The first question comes without `from` and leaves the focus where it is. */
  const open = (from: HTMLElement | null) => {
    opener = from;
    for (const box of boxes) box.checked = current()[box.name as keyof Categories];
    root.hidden = false;
    showDetails(from !== null);
    if (from) root.querySelector<HTMLElement>('h2')?.focus();
  };
  const close = () => {
    root.hidden = true;
    makeRoom();
    opener?.focus();
    opener = null;
  };
  /** The categories this build asks about that `counts` lets through. */
  const send = (counts: (box: HTMLInputElement) => boolean) => {
    const on = (name: string) => boxes.some((box) => box.name === name && counts(box));
    const choice = { statistics: on('statistics'), advertising: on('advertising') };
    close();
    void answer(choice);
  };
  const actions: Record<string, () => void> = {
    accept: () => send(() => true),
    reject: () => send(() => false),
    choose: () => {
      showDetails(true);
      boxes[0]?.focus();
    },
    save: () => send((box) => box.checked),
  };

  root.addEventListener('click', (event) => {
    const button = (event.target as Element).closest<HTMLElement>('button[data-consent]');
    if (button) actions[button.dataset.consent ?? '']?.();
  });
  root.addEventListener('keydown', (event) => {
    // Leaving the settings keeps the last answer. The first question has none to keep.
    if (event.key === 'Escape' && !current().ask) close();
  });
  if (signal) show('[data-consent-signal]', true);

  return { open };
}
