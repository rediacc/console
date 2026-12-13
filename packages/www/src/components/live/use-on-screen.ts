/**
 * Whether an element is on screen and its tab is shown, for the live islands: their timers run only then.
 * An element inside a `hidden` panel (a closed SystemTabs tab) is not intersecting, so it reads false too.
 */
import { type RefObject, useEffect, useState } from 'react';

export function useOnScreen(ref: RefObject<HTMLElement | null>): boolean {
  const [inView, setInView] = useState(false);
  const [tabShown, setTabShown] = useState(true);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) =>
      setInView(entry?.isIntersecting ?? false)
    );
    observer.observe(el);
    const sync = () => setTabShown(document.visibilityState === 'visible');
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', sync);
    };
  }, [ref]);
  return inView && tabShown;
}
