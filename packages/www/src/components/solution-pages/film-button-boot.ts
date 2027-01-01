/**
 * What the film button (SPFilmButton.astro) does with a press. It runs inline, right after the button, since a press can
 * come before the module of the video theater has run: the press is kept until the module says `filmReady`. Where the
 * module fails or takes more than 4 seconds, the link to the film is followed after all.
 *
 * Printed into the page by `bootScript`, so it uses nothing from outside itself.
 */
export type FilmButton = HTMLAnchorElement & { filmReady?: (open: () => void) => void };

export function filmButtonBoot(parent: HTMLElement): void {
  const link = parent.querySelector<FilmButton>('[data-film-button]')!;
  let openFilm: (() => void) | undefined;
  let failed = false;
  let waiting = 0;
  /** Ends the wait. True if there was one. */
  const stopWaiting = () => {
    const pressed = waiting > 0;
    clearTimeout(waiting);
    waiting = 0;
    link.removeAttribute('aria-busy');
    return pressed;
  };
  const follow = () => {
    if (stopWaiting()) location.href = link.href;
  };
  // With JavaScript it opens a dialog, so it is a button, and Space presses a button.
  link.setAttribute('role', 'button');
  link.setAttribute('aria-haspopup', 'dialog');
  link.addEventListener('click', (event) => {
    // A press with a modifier key keeps its meaning: the film in a new tab.
    if (failed || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (openFilm) openFilm();
    else if (!waiting) {
      link.setAttribute('aria-busy', 'true');
      waiting = Number(setTimeout(follow, 4000));
    }
  });
  link.addEventListener('keydown', (event) => {
    if (event.key !== ' ') return;
    event.preventDefault();
    link.click();
  });
  // The module's <script> stands beside the button. Its load error does not bubble, and only it counts.
  parent.addEventListener(
    'error',
    (event) => {
      if ((event.target as HTMLScriptElement).type !== 'module') return;
      failed = true;
      follow();
    },
    true
  );
  link.filmReady = (open) => {
    openFilm = open;
    if (stopWaiting()) open();
  };
}
