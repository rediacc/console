/**
 * One Aho-Corasick automaton over every spelling of every known value, so a 4 MiB output is
 * scanned once whatever the number of values. Matching is over UTF-16 code units, exact and
 * case-sensitive.
 */

interface Node {
  next: Map<number, number>;
  fail: number;
  /** The longest pattern ending at this node, or -1. */
  out: number;
  /** The nearest node on the fail chain that ends a pattern, or -1. */
  dict: number;
}

/** A match of pattern `pattern` over `[start, end)`. */
export interface AutomatonMatch {
  start: number;
  end: number;
  pattern: number;
}

export class Automaton {
  private readonly nodes: Node[] = [{ next: new Map(), fail: 0, out: -1, dict: -1 }];
  private readonly lengths: number[];

  constructor(patterns: readonly string[]) {
    this.lengths = patterns.map((p) => p.length);
    patterns.forEach((pattern, index) => this.insert(pattern, index));
    this.link();
  }

  private insert(pattern: string, index: number): void {
    if (pattern === '') return;
    let state = 0;
    for (let i = 0; i < pattern.length; i++) {
      const code = pattern.charCodeAt(i);
      let child = this.nodes[state]!.next.get(code);
      if (child === undefined) {
        child = this.nodes.length;
        this.nodes.push({ next: new Map(), fail: 0, out: -1, dict: -1 });
        this.nodes[state]!.next.set(code, child);
      }
      state = child;
    }
    const node = this.nodes[state]!;
    if (node.out === -1 || this.lengths[index]! > this.lengths[node.out]!) node.out = index;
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
    childNode.dict = failNode.out === -1 ? failNode.dict : childNode.fail;
  }

  /** The longest match ending at each position; a shorter one ending there lies inside it. */
  scan(text: string): AutomatonMatch[] {
    const matches: AutomatonMatch[] = [];
    if (this.nodes.length === 1) return matches;
    let state = 0;
    for (let i = 0; i < text.length; i++) {
      const code = text.charCodeAt(i);
      while (state !== 0 && !this.nodes[state]!.next.has(code)) state = this.nodes[state]!.fail;
      state = this.nodes[state]!.next.get(code) ?? 0;
      const hit = this.nodes[state]!.out === -1 ? this.nodes[state]!.dict : state;
      if (hit !== -1) {
        const pattern = this.nodes[hit]!.out;
        matches.push({ start: i + 1 - this.lengths[pattern]!, end: i + 1, pattern });
      }
    }
    return matches;
  }
}
