/**
 * The shape of one sector page's config (src/config/sector-pages/<slug>.ts, one file per sector so each content
 * writer owns one file). A sector page renders through the same template as the persona pages
 * (SolutionTemplate.astro, via SectorPage.astro), with its own subtree of the catalog, pages.sectorPages.<key>, as
 * `content`: hero, howItWorks, problem, techDiff, mechanism, comparison, references, bottomCta, rows, worry, card
 * and meta, the same shape pages.personaPages.<key> has.
 */
import type { MechanismPicture } from '../../components/solution-pages/mechanism';
import type { SectionType, SolutionRole, SolutionTemplate } from '../solution-pages';

export interface SectorPageConfig {
  /** Translation content key: pages.sectorPages.<contentKey>; the same as the sector's `key` in sectors.ts. */
  contentKey: string;
  /** The solution role the related-solutions map (`exploreSolutions`) focuses on. */
  role: SolutionRole;
  /**
   * Which sections render (the template's order is fixed; this only switches parts on or off). No `video` until
   * the sector has a film; `proof` only with numbers whose method link resolves (solution-proof.test.ts rules).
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
   * The closing band's second, smaller link after the free Community account. Internal hrefs are relative to
   * /{lang}. Public sector and banks may link "Find a partner" (/partners/find), handover D4.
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
