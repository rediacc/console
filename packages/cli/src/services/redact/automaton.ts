/**
 * One Aho-Corasick automaton over every spelling of every known value, so a 4 MiB output is
 * scanned once whatever the number of values. Matching is over UTF-16 code units, exact and
 * case-sensitive.
 *
 * Only the first {@link ANCHOR} units of a pattern are in it, and where they stand in the text the rest is compared
 * there. With each unit of each spelling in it, a config with a hundred private keys took 2.5 seconds and 870 MB, for
 * each message of a chat (measured 2026-12-29).
 */

/** So much of a pattern is searched for; long enough that hardly a text has it by chance. */
const ANCHOR = 16;

interface Node {
  next: Map<number, number>;
  fail: number;
  /** The patterns whose beginning ends at this node. */
  out: number[];
  /** The nearest node on the fail chain with patterns, or -1. */
  dict: number;
}

/** A match of pattern `pattern` over `[start, end)`. */
export interface AutomatonMatch {
  start: number;
  end: number;
  pattern: number;
}

const newNode = (): Node => ({ next: new Map(), fail: 0, out: [], dict: -1 });

export class Automaton {
  private readonly nodes: Node[] = [newNode()];

  constructor(private readonly patterns: readonly string[]) {
    patterns.forEach((pattern, index) => this.insert(pattern, index));
    this.link();
  }

  /** The number of its nodes. */
  get size(): number {
    return this.nodes.length;
  }

  private insert(pattern: string, index: number): void {
    if (pattern === '') return;
    let state = 0;
    for (let i = 0; i < Math.min(pattern.length, ANCHOR); i++) {
      const code = pattern.charCodeAt(i);
      let child = this.nodes[state]!.next.get(code);
      if (child === undefined) {
        child = this.nodes.length;
        this.nodes.push(newNode());
        this.nodes[state]!.next.set(code, child);
      }
      state = child;
    }
    this.nodes[state]!.out.push(index);
  }

  private link(): void {
    const queue: number[] = [...this.nodes[0]!.next.values()];
    // The array iterator reads the length on every step, so children pushed below are visited.
    for (const state of queue) {
      const node = this.nodes[state]!;
      for (const [code, child] of node.next) {
        this.linkChild(node, code, child);
        queue.push(child);
      }
    }
  }

  /** Set the fail and dictionary links of `child`, reached from `node` by `code`. */
  private linkChild(node: Node, code: number, child: number): void {
    let fail = node.fail;
    while (fail !== 0 && !this.nodes[fail]!.next.has(code)) fail = this.nodes[fail]!.fail;
    const target = this.nodes[fail]!.next.get(code);
    const childNode = this.nodes[child]!;
    childNode.fail = target !== undefined && target !== child ? target : 0;
    const failNode = this.nodes[childNode.fail]!;
    childNode.dict = failNode.out.length === 0 ? failNode.dict : childNode.fail;
  }

  /** Every pattern at every place it stands, one that lies inside another included. */
  scan(text: string): AutomatonMatch[] {
    const matches: AutomatonMatch[] = [];
    if (this.nodes.length === 1) return matches;
    let state = 0;
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i);
      while (state !== 0 && !this.nodes[state]!.next.has(code)) state = this.nodes[state]!.fail;
      state = this.nodes[state]!.next.get(code) ?? 0;
      for (let hit = state; hit > 0; hit = this.nodes[hit]!.dict) {
        this.take(text, i + 1, this.nodes[hit]!.out, matches);
      }
    }
    return matches;
  }

  /** The patterns of `begun`, whose beginnings end at `at`, that stand there whole. */
  private take(
    text: string,
    at: number,
    begun: readonly number[],
    matches: AutomatonMatch[]
  ): void {
    for (const index of begun) {
      const pattern = this.patterns[index]!;
      const start = at - Math.min(pattern.length, ANCHOR);
      if (pattern.length > ANCHOR && !text.startsWith(pattern, start)) continue;
      matches.push({ start, end: start + pattern.length, pattern: index });
    }
  }
}
