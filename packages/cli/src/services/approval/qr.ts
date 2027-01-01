/**
 * The QR code of an approve address on a terminal (PLAN-machine-access-approvals MA10, R5): a phone
 * that is not signed in scans it and opens the approve page.
 *
 * The encoder covers what an address needs and nothing more: byte mode, error correction M,
 * versions 1 to 10 (213 bytes). A longer text has no code, and the printed address stands alone.
 * The symbol is ISO/IEC 18004; the test holds it equal to the `qrcode` package's.
 */

import { DEFAULTS } from '@rediacc/shared/config';

/** Per version: error correction codewords of a block, then the data codewords of each block. */
const BLOCKS: readonly (readonly [number, readonly number[]])[] = [
  [10, [16]],
  [16, [28]],
  [26, [44]],
  [18, [32, 32]],
  [24, [43, 43]],
  [16, [27, 27, 27, 27]],
  [18, [31, 31, 31, 31]],
  [22, [38, 38, 39, 39]],
  [22, [36, 36, 36, 37, 37]],
  [26, [43, 43, 43, 43, 44]],
];

/** The centre coordinates of the alignment patterns, per version. */
const ALIGNMENT: readonly (readonly number[])[] = [
  [],
  [6, 18],
  [6, 22],
  [6, 26],
  [6, 30],
  [6, 34],
  [6, 22, 38],
  [6, 24, 42],
  [6, 26, 46],
  [6, 28, 50],
];

const MASKS: readonly ((row: number, col: number) => boolean)[] = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (_r, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

const sum = (values: readonly number[]) => values.reduce((a, b) => a + b, 0);

// ── Data and error correction codewords ─────────────────────────────────────────────────────────

/** Multiplication in GF(256) under the QR polynomial 0x11d. */
function multiply(a: number, b: number): number {
  let product = 0;
  for (let bit = 7; bit >= 0; bit--) {
    product = (product << 1) ^ ((product >>> 7) * 0x11d);
    product ^= ((b >>> bit) & 1) * a;
  }
  return product;
}

/** The generator polynomial of `degree`, its leading 1 left out. */
function generator(degree: number): number[] {
  const poly = [...new Array<number>(degree - 1).fill(0), 1];
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      poly[j] = multiply(poly[j], root) ^ (poly[j + 1] ?? 0);
    }
    root = multiply(root, 2);
  }
  return poly;
}

function errorCorrection(data: readonly number[], divisor: readonly number[]): number[] {
  const rest = new Array<number>(divisor.length).fill(0);
  for (const byte of data) {
    const factor = byte ^ (rest.shift() as number);
    rest.push(0);
    divisor.forEach((coefficient, i) => {
      rest[i] ^= multiply(coefficient, factor);
    });
  }
  return rest;
}

/** The text's bits as data codewords: byte mode, its length, the bytes, a terminator and the fill. */
function dataCodewords(bytes: Uint8Array, version: number, capacity: number): number[] {
  const bits: number[] = [];
  const push = (value: number, width: number) => {
    for (let i = width - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  };
  push(0b0100, 4);
  push(bytes.length, version < 10 ? 8 : 16);
  for (const byte of bytes) push(byte, 8);
  push(0, Math.min(4, capacity * 8 - bits.length));
  while (bits.length % 8 !== 0) bits.push(0);
  const words: number[] = [];
  for (let i = 0; i < bits.length; i += 8) {
    words.push(Number.parseInt(bits.slice(i, i + 8).join(''), 2));
  }
  for (let fill = 0xec; words.length < capacity; fill ^= 0xec ^ 0x11) words.push(fill);
  return words;
}

/** The blocks' codewords in the order they are drawn: interleaved data, then interleaved correction. */
function interleaved(words: readonly number[], version: number): number[] {
  const [degree, sizes] = BLOCKS[version - 1];
  const divisor = generator(degree);
  let at = 0;
  const data = sizes.map((size) => words.slice(at, (at += size)));
  const correction = data.map((block) => errorCorrection(block, divisor));
  const weave = (blocks: number[][]) => {
    const longest = Math.max(...blocks.map((b) => b.length));
    return Array.from({ length: longest }, (_, i) => blocks.flatMap((b) => b[i] ?? [])).flat();
  };
  return [...weave(data), ...weave(correction)];
}

// ── The symbol ──────────────────────────────────────────────────────────────────────────────────

/** Where the format bits run beside the top left finder: the timing line (6) is skipped. */
const FORMAT_TRACK = [0, 1, 2, 3, 4, 5, 7, 8] as const;

/** `value` followed by the remainder of its BCH division, `width` bits of it. */
function withRemainder(value: number, width: number, polynomial: number): number {
  let rest = value;
  for (let i = 0; i < width; i++) rest = (rest << 1) ^ ((rest >>> (width - 1)) * polynomial);
  return (value << width) | rest;
}

/** The cells codewords are drawn in, in order: two-module columns from the right, the timing column skipped. */
function codewordPath(size: number): [number, number][] {
  const pairs = Array.from({ length: (size - 1) / 2 }, (_, i) => size - 1 - 2 * i);
  return pairs.flatMap((nominal, i) => {
    const right = nominal > 6 ? nominal : nominal - 1;
    return Array.from({ length: size }, (_, step) =>
      i % 2 === 0 ? size - 1 - step : step
    ).flatMap((row): [number, number][] => [
      [row, right],
      [row, right - 1],
    ]);
  });
}

class QrSymbol {
  readonly size: number;
  private readonly dark: boolean[][];
  private readonly fixed: boolean[][];

  constructor(private readonly version: number) {
    this.size = version * 4 + 17;
    const grid = () =>
      Array.from({ length: this.size }, () => new Array<boolean>(this.size).fill(false));
    this.dark = grid();
    this.fixed = grid();
    this.drawPatterns();
  }

  private set(row: number, col: number, dark: boolean): void {
    if (row < 0 || col < 0 || row >= this.size || col >= this.size) return;
    this.dark[row][col] = dark;
    this.fixed[row][col] = true;
  }

  /** Concentric squares around a centre: a finder (radius 4, its light border included) or an alignment pattern (2). */
  private square(row: number, col: number, radius: number, light: readonly number[]): void {
    for (let dr = -radius; dr <= radius; dr++) {
      for (let dc = -radius; dc <= radius; dc++) {
        this.set(row + dr, col + dc, !light.includes(Math.max(Math.abs(dr), Math.abs(dc))));
      }
    }
  }

  private drawPatterns(): void {
    const last = this.size - 1;
    for (let i = 0; i < this.size; i++) {
      this.set(6, i, i % 2 === 0);
      this.set(i, 6, i % 2 === 0);
    }
    for (const [row, col] of [
      [3, 3],
      [3, last - 3],
      [last - 3, 3],
    ]) {
      this.square(row, col, 4, [2, 4]);
    }
    const centres = ALIGNMENT[this.version - 1];
    const end = centres.length - 1;
    centres.forEach((row, i) => {
      centres.forEach((col, j) => {
        const onFinder = (i === 0 && (j === 0 || j === end)) || (i === end && j === 0);
        if (!onFinder) this.square(row, col, 2, [1]);
      });
    });
    this.drawFormat(0);
    if (this.version >= 7) this.drawVersion();
  }

  /** The two copies of the version bits, from version 7 on. */
  private drawVersion(): void {
    const bits = withRemainder(this.version, 12, 0x1f25);
    for (let i = 0; i < 18; i++) {
      const bit = ((bits >>> i) & 1) === 1;
      const [near, far] = [Math.floor(i / 3), this.size - 11 + (i % 3)];
      this.set(near, far, bit);
      this.set(far, near, bit);
    }
  }

  /** The two copies of the format bits: error correction M (0) and the mask. */
  drawFormat(mask: number): void {
    const bits = withRemainder(mask, 10, 0x537) ^ 0x5412;
    const last = this.size - 1;
    for (let i = 0; i < 15; i++) {
      const bit = ((bits >>> i) & 1) === 1;
      // Around the top left finder, and split over the other two.
      if (i < 8) {
        this.set(FORMAT_TRACK[i], 8, bit);
        this.set(8, last - i, bit);
      } else {
        this.set(8, FORMAT_TRACK[14 - i], bit);
        this.set(last - 14 + i, 8, bit);
      }
    }
    this.set(last - 7, 8, true);
  }

  /** The codewords in two-module columns, from the right, up and down in turn. */
  drawCodewords(words: readonly number[]): void {
    let bit = 0;
    for (const [row, col] of codewordPath(this.size)) {
      if (this.fixed[row][col]) continue;
      this.dark[row][col] = (((words[bit >>> 3] ?? 0) >>> (7 - (bit & 7))) & 1) === 1;
      bit += 1;
    }
  }

  /** The symbol under a mask; the patterns stay as they are. */
  masked(mask: number): boolean[][] {
    this.drawFormat(mask);
    return this.dark.map((line, r) =>
      line.map((dark, c) => (this.fixed[r][c] ? dark : dark !== MASKS[mask](r, c)))
    );
  }
}

/** One line's penalty: runs of five and more, and sequences that look like a finder. */
function linePenalty(line: readonly boolean[]): number {
  const text = line.map((dark) => (dark ? '1' : '0')).join('');
  const runs = text.match(/0{5,}|1{5,}/g) ?? [];
  const finders = text.match(/(?=10111010000|00001011101)/g) ?? [];
  return sum(runs.map((run) => run.length - 2)) + 40 * finders.length;
}

/** How hard a masked symbol is to read: the four penalty rules of the standard, summed. */
function penalty(symbol: boolean[][]): number {
  const columns = symbol.map((_, i) => symbol.map((line) => line[i]));
  const lines = sum([...symbol, ...columns].map(linePenalty));
  const isBlock = (r: number, c: number) =>
    [symbol[r - 1]?.[c], symbol[r]?.[c - 1], symbol[r - 1]?.[c - 1]].every(
      (dark) => dark === symbol[r][c]
    );
  const blocks = sum(symbol.map((line, r) => line.filter((_, c) => isBlock(r, c)).length));
  const dark = sum(symbol.map((line) => line.filter(Boolean).length));
  const share = (dark * 100) / symbol.length ** 2;
  return lines + 3 * blocks + 10 * Math.floor(Math.abs(share - 50) / 5);
}

/** The modules of a text's QR code, `true` for dark, row 0 on top; null when the text is too long. */
export function qrModules(text: string): boolean[][] | null {
  const bytes = new TextEncoder().encode(text);
  const found = BLOCKS.findIndex(([, sizes], i) => bytes.length + (i < 9 ? 2 : 3) <= sum(sizes));
  if (found < 0) return null;
  const version = found + 1;
  const symbol = new QrSymbol(version);
  const words = dataCodewords(bytes, version, sum(BLOCKS[found][1]));
  symbol.drawCodewords(interleaved(words, version));
  const candidates = MASKS.map((_, mask) => symbol.masked(mask));
  return candidates.reduce((best, next) => (penalty(next) < penalty(best) ? next : best));
}

// ── The terminal ────────────────────────────────────────────────────────────────────────────────

/** The light border a reader needs around the symbol. */
const QUIET = 2;
/** A character cell by its two modules: none, the lower, the upper, both. */
const CELLS = [' ', '▄', '▀', '█'] as const;

/**
 * The code as terminal lines, two modules to a character cell, black on white in any colour theme.
 * Empty when the text has no code or the terminal is narrower than the symbol.
 */
export function qrLines(text: string, columns: number): string[] {
  const modules = qrModules(text);
  if (!modules || modules.length + 2 * QUIET > columns) return [];
  const isDark = (row: number, col: number) => modules[row]?.[col] ?? false;
  const span = (step: number) =>
    Array.from(
      { length: Math.ceil((modules.length + 2 * QUIET) / step) },
      (_, i) => i * step - QUIET
    );
  return span(2).map((row) => {
    const cells = span(1).map(
      (col) => CELLS[Number(isDark(row, col)) * 2 + Number(isDark(row + 1, col))]
    );
    return `\u001b[30;107m${cells.join('')}\u001b[0m`;
  });
}

/** The lines for the stream a person reads: none on a pipe, and none where colours are turned off. */
export function qrLinesFor(
  text: string,
  stream: { isTTY?: boolean; columns?: number },
  env: NodeJS.ProcessEnv = process.env
): string[] {
  if (!stream.isTTY || env.NO_COLOR) return [];
  return qrLines(text, stream.columns ?? DEFAULTS.SSH.TERMINAL_COLS);
}
