import type React from 'react';
import { INDUSTRIES_SEGMENT, liveSectors } from '../config/sectors';

/**
 * The "Industries" column of the "Built for you" menu (PersonaMegaMenu.tsx), beside the four role cards, and the
 * same links for the drawer's own Industries group (Sidebar.tsx). Operator decision N2; round 1 review fix 1: the
 * side menu this replaced opened over the For CTOs and For CEOs cards, so the sectors now have a column of their
 * own, always shown, with the overview first. Its links join the menu's one roving list (arrow keys, Home, End),
 * after the role cards; the popover keeps light-dismiss, Escape and focus return. Nothing opens on hover, so there
 * is no hover-intent timer to get wrong.
 *
 * Only the sectors a build may show (sectors.ts `liveSectors`). The menu mounts this only when INDUSTRIES_LIVE, so
 * while no sector is published the bundle carries none of it.
 */

export interface IndustryLink {
  href: string;
  label: string;
  /** The overview, /<lang>/industries: first in the list, and "current" only on its own path. */
  overview: boolean;
  /** The analytics destination: the sector slug, or the segment for the overview. */
  dest: string;
}

/** The overview first, then each sector a build may show (sectors.ts order). */
export function industryLinks(
  lang: string,
  t: (key: string) => string,
  dev: boolean = import.meta.env.DEV
): IndustryLink[] {
  return [
    {
      href: `/${lang}/${INDUSTRIES_SEGMENT}`,
      label: t('navigation.industries.overview'),
      overview: true,
      dest: INDUSTRIES_SEGMENT,
    },
    ...liveSectors(dev).map(({ slug, key }) => ({
      href: `/${lang}/${INDUSTRIES_SEGMENT}/${slug}`,
      label: t(`navigation.industries.sectors.${key}`),
      overview: false,
      dest: slug,
    })),
  ];
}

interface IndustriesColumnProps {
  lang: string;
  t: (key: string) => string;
  /** Hands each link to the menu's roving focus, after the role cards. */
  itemRef: (index: number, el: HTMLAnchorElement | null) => void;
  /** A link was followed: the menu closes. */
  onNavigate: () => void;
}

const IndustriesColumn: React.FC<IndustriesColumnProps> = ({ lang, t, itemRef, onNavigate }) => (
  <div className="persona-industries" role="group" aria-labelledby="persona-industries-title">
    <span id="persona-industries-title" className="persona-industries-title">
      {t('navigation.industries.label')}
    </span>
    {industryLinks(lang, t).map((item, idx) => (
      <a
        key={item.href}
        ref={(el) => itemRef(idx, el)}
        href={item.href}
        role="menuitem"
        className={`persona-industries-item${item.overview ? ' persona-industries-overview' : ''}`}
        onClick={onNavigate}
        data-track="cta_click"
        data-track-label="industries-item"
        data-track-dest={item.dest}
      >
        {item.label}
      </a>
    ))}
  </div>
);

export default IndustriesColumn;
