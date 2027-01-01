/** The hero object a solution page carries: `line` on every redesigned page, `subtitle` on the two older ones. */
export interface CompanionHero {
  title: string;
  line?: string;
  subtitle?: string;
}

/** One sentence under a companion link: the page's `line`, else its older `subtitle`, else nothing. */
export function companionSentence(hero: CompanionHero): string {
  return hero.line ?? hero.subtitle ?? '';
}
