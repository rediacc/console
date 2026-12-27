const STOP_WORDS = new Set(
  'a an the and or of to in on for is are be with by it this that as at from your you i my me do does how what can which when where why not no'.split(
    ' '
  )
);

/** Stems that mean the same: the commands say `repo` where people and the docs say `repository`. */
const SAME_WORD: ReadonlyMap<string, string> = new Map([['repository', 'repo']]);

/** The words of a text as BM25 counts them: lower case, stop words and single characters dropped. */
export function tokens(text: string): string[] {
  return (text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])
    .filter((word) => word.length > 1 && !STOP_WORDS.has(word))
    .map(stem)
    .map((word) => SAME_WORD.get(word) ?? word);
}

/** Folds plural and verb endings, so `repos` meets `repo` and `upgrading` meets `upgrade`. */
function stem(word: string): string {
  if (word.length > 5 && word.endsWith('ing')) return word.slice(0, -3);
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (word.length > 4 && word.endsWith('ed')) return word.slice(0, -2);
  const singular =
    word.length > 3 && word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word;
  return singular.length > 4 && singular.endsWith('e') ? singular.slice(0, -1) : singular;
}

const K1 = 1.2;
const B = 0.75;

/** BM25 over a fixed list of texts. */
export class Bm25 {
  private readonly documentsWith = new Map<string, number>();
  private readonly counts: Map<string, number>[] = [];
  private readonly lengths: number[] = [];
  private readonly averageLength: number;

  constructor(texts: readonly string[]) {
    let total = 0;
    for (const text of texts) {
      const words = tokens(text);
      const count = new Map<string, number>();
      for (const word of words) count.set(word, (count.get(word) ?? 0) + 1);
      for (const word of count.keys())
        this.documentsWith.set(word, (this.documentsWith.get(word) ?? 0) + 1);
      this.counts.push(count);
      this.lengths.push(words.length);
      total += words.length;
    }
    this.averageLength = total / Math.max(1, texts.length) || 1;
  }

  /** The score of every text for a query, in the order of the list. */
  scores(query: string): number[] {
    const words = [...new Set(tokens(query))];
    return this.counts.map((count, at) => this.score(words, count, this.lengths[at] ?? 0));
  }

  /** The positions of the texts that share a word with the query, best first; a tie keeps the list order. */
  rank(query: string): number[] {
    const words = [...new Set(tokens(query))];
    return this.counts
      .map((count, at) => ({ at, score: this.score(words, count, this.lengths[at] ?? 0) }))
      .filter((hit) => hit.score > 0)
      .sort((a, b) => b.score - a.score || a.at - b.at)
      .map((hit) => hit.at);
  }

  /** The share of the query's words the text at `at` holds, from 0 to 1. */
  coverage(query: string, at: number): number {
    const words = [...new Set(tokens(query))];
    const held = words.filter((word) => this.counts[at]?.has(word)).length;
    return words.length === 0 ? 0 : held / words.length;
  }

  private score(words: string[], count: Map<string, number>, length: number): number {
    let score = 0;
    for (const word of words) {
      const times = count.get(word);
      if (times === undefined) continue;
      const having = this.documentsWith.get(word) ?? 0;
      const rarity = Math.log(1 + (this.counts.length - having + 0.5) / (having + 0.5));
      const norm = K1 * (1 - B + (B * length) / this.averageLength);
      score += (rarity * times * (K1 + 1)) / (times + norm);
    }
    return score;
  }
}
