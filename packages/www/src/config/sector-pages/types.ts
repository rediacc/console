/**
 * The shape of one sector page's config (src/config/sector-pages/<slug>.ts, one file per sector so each content
 * writer owns one file). A sector page renders through the same template as the persona pages
 * (SolutionTemplate.astro, via SectorPage.astro), with its own subtree of the catalog, pages.sectorPages.<key>, as
 * `content`: hero, howItWorks, problem, techDiff, mechanism, comparison, references, bottomCta, rows, worry, card
 * and meta, the same shape pages.personaPages.<key> has.
 *
 * Three more parts only a sector page has (round 1 review, operator decision 2026-12-14; SectorPage.astro). The
 * sector tests refuse to publish a sector without them:
 * - `whatItIs`: one plain sentence under the hero line, what Rediacc does and what it is not.
 * - `proof`: { title?, items: [{ label, text, href? }] }, 3 to 6 items, the first saying plainly that Rediacc holds
 *   no ISO 27001, SOC 2 or C5 certification today (SPSectorProof.astro; not the `proof` section, which is the
 *   measured-number band and stays off sector pages). An `href` is `/{lang}/<page>`, `/<page>` or an https URL.
 * - `bottomCta.contact.label`: the closing band's button, in the sector's words, to /<lang>/contact. The free
 *   Community account (`bottomCta.primaryCta`) follows as the outline button; `bottomCta.pricing.label` (optional,
 *   else the overview's) and `secondary` below are the small links under them.
 */
import type { MechanismPicture } from '../../components/solution-pages/mechanism';
import type { SectionType, SolutionRole, SolutionTemplate } from '../solution-pages';

export interface SectorPageConfig {
  /** Translation content key: pages.sectorPages.<contentKey>; the same as the sector's `key` in sectors.ts. */
  contentKey: string;
  /** The solution role the related-solutions map (`exploreSolutions`) focuses on. */
  role: SolutionRole;
  /**
   * Which sections render (the template's order is fixed; this only switches parts on or off). No `video` here:
   * SectorPage.astro adds it once the sector's film is published in the video manifest (withPublishedVideo in
   * utils/solution-video.ts); `proof` only with numbers whose method link resolves (solution-proof.test.ts rules).
   */
  sections: readonly SectionType[];
  /**
   * The comparison disclosure's competitor columns, in the order of `comparison.features[].values` (the last value
   * is Rediacc's). Only competitors whose every cell one of the page's references backs; empty hides the panel.
   */
  competitors: readonly string[];
  /** The hero's picture: the live product playing the sector's sample chat (src/data/sample-chats/sectors/<slug>.json). */
  template: SolutionTemplate;
  /**
   * The reader's own worry, the talk cloud before the hero chat's question. `key` is
   * pages.sectorPages.<contentKey>.worry, `en` its English (at most WORRY_MAX characters, first person, no
   * statistics, not the chat's own worry).
   */
  worry: { key: string; en: string };
  /**
   * The mechanism disclosure's picture (the role MECHANISM_PICTURES plays for solution and persona pages). Its
   * words are pages.sectorPages.<contentKey>.mechanism.note. Unset: the panel shows the note and techDiff only.
   */
  mechanism?: MechanismPicture;
  /**
   * The closing band's "Find a partner" link, small, beside pricing under the two buttons. Internal hrefs are
   * relative to /{lang}; the partner directory is /partners/find. A link to /contact is replaced by the directory
   * (the band's button already leads to the contact page).
   */
  secondary: { href: string; external?: boolean; labelKey: string; labelEn: string };
}

/** The sections a sector page shows by default: the persona set without the film and the proof band. */
export const SECTOR_SECTIONS = [
  'hero',
  'howItWorks',
  'problem',
  'techDiff',
  'competitorComparison',
  'exploreSolutions',
  'bottomCta',
] as const satisfies readonly SectionType[];
