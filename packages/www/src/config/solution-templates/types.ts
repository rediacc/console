import type { SectionType, SolutionTemplate } from '../solution-pages';

/** What a group file sets for one page: the template and the sections it keeps. */
export interface SolutionTemplateOverride {
  template: SolutionTemplate;
  sections: readonly SectionType[];
}
