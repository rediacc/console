/** Icons only these pages need; every other one comes from solution-pages/icons.ts. Stroke and colour: careers.css. */
import { getIcon } from '../solution-pages/icons';

const OWN: Record<string, string> = {
  person:
    '<svg viewBox="0 0 24 24"><path d="M20 21v-2a4 4 0 00-4-4H8a4 4 0 00-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>',
  wrench:
    '<svg viewBox="0 0 24 24"><path d="M14.7 6.3a1 1 0 000 1.4l1.6 1.6a1 1 0 001.4 0l3.77-3.77a6 6 0 01-7.94 7.94l-6.91 6.91a2.12 2.12 0 01-3-3l6.91-6.91a6 6 0 017.94-7.94l-3.76 3.76z"/></svg>',
  building:
    '<svg viewBox="0 0 24 24"><path d="M5 21V5a2 2 0 012-2h7a2 2 0 012 2v16"/><path d="M16 9h2a2 2 0 012 2v10"/><path d="M3 21h18M9 7h3M9 11h3M9 15h3"/></svg>',
  message:
    '<svg viewBox="0 0 24 24"><path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/></svg>',
};

export const careersIcon = (name: string): string => OWN[name] ?? getIcon(name);
