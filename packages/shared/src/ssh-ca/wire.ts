/**
 * SSH wire encoding (RFC 4251 section 5): uint32, uint64, string and the packed lists OpenSSH
 * certificates use. Big-endian throughout.
 */

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

/** Builds one SSH wire buffer field by field. */
export class WireWriter {
  private readonly parts: Uint8Array[] = [];

  uint32(value: number): this {
    const out = new Uint8Array(4);
    new DataView(out.buffer).setUint32(0, value >>> 0);
    this.parts.push(out);
    return this;
  }

  uint64(value: bigint): this {
    if (value < 0n || value > 0xffff_ffff_ffff_ffffn) throw new RangeError('uint64 out of range');
    const out = new Uint8Array(8);
    new DataView(out.buffer).setBigUint64(0, value);
    this.parts.push(out);
    return this;
  }

  /** A length-prefixed byte string. */
  bytes(value: Uint8Array): this {
    this.uint32(value.byteLength);
    this.parts.push(value);
    return this;
  }

  /** A length-prefixed UTF-8 string. */
  string(value: string): this {
    return this.bytes(encoder.encode(value));
  }

  /** Raw bytes with no length prefix. */
  raw(value: Uint8Array): this {
    this.parts.push(value);
    return this;
  }

  finish(): Uint8Array {
    const total = this.parts.reduce((n, p) => n + p.byteLength, 0);
    const out = new Uint8Array(total);
    let offset = 0;
    for (const p of this.parts) {
      out.set(p, offset);
      offset += p.byteLength;
    }
    return out;
  }
}

/** Raised for a truncated or malformed wire buffer. */
export class WireFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WireFormatError';
  }
}

/** Reads one SSH wire buffer field by field; every read is bounds-checked. */
export class WireReader {
  private offset = 0;

  constructor(private readonly buf: Uint8Array) {}

  get position(): number {
    return this.offset;
  }

  get remaining(): number {
    return this.buf.byteLength - this.offset;
  }

  private take(n: number): Uint8Array {
    if (n < 0 || this.offset + n > this.buf.byteLength) {
      throw new WireFormatError('SSH wire buffer is truncated');
    }
    const out = this.buf.subarray(this.offset, this.offset + n);
    this.offset += n;
    return out;
  }

  uint32(): number {
    const b = this.take(4);
    return new DataView(b.buffer, b.byteOffset, 4).getUint32(0);
  }

  uint64(): bigint {
    const b = this.take(8);
    return new DataView(b.buffer, b.byteOffset, 8).getBigUint64(0);
  }

  bytes(): Uint8Array {
    return this.take(this.uint32());
  }

  string(): string {
    try {
      return decoder.decode(this.bytes());
    } catch {
      throw new WireFormatError('SSH wire string is not UTF-8');
    }
  }

  end(): void {
    if (this.remaining !== 0) throw new WireFormatError('SSH wire buffer has trailing bytes');
  }
}

/** A packed list of strings (certificate principals). */
export function packStrings(values: readonly string[]): Uint8Array {
  const w = new WireWriter();
  for (const v of values) w.string(v);
  return w.finish();
}

/** Unpack a packed list of strings. */
export function unpackStrings(buf: Uint8Array): string[] {
  const r = new WireReader(buf);
  const out: string[] = [];
  while (r.remaining > 0) out.push(r.string());
  return out;
}

/** Byte order for ASCII names, as OpenSSH sorts options (no locale). */
function compareCodeUnits(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

/**
 * A packed option list (critical options or extensions): name and data pairs sorted by name. A
 * non-empty value is itself wrapped as a string inside the data field, as OpenSSH writes it.
 */
export function packOptions(options: ReadonlyMap<string, string>): Uint8Array {
  const w = new WireWriter();
  for (const name of [...options.keys()].sort(compareCodeUnits)) {
    const value = options.get(name) ?? '';
    w.string(name);
    w.bytes(value === '' ? new Uint8Array(0) : new WireWriter().string(value).finish());
  }
  return w.finish();
}

/** Unpack an option list; refuses names out of order or repeated. */
export function unpackOptions(buf: Uint8Array): Map<string, string> {
  const r = new WireReader(buf);
  const out = new Map<string, string>();
  let last: string | null = null;
  while (r.remaining > 0) {
    const name = r.string();
    if (last !== null && name <= last) {
      throw new WireFormatError('certificate options are not sorted and unique');
    }
    last = name;
    const data = r.bytes();
    if (data.byteLength === 0) {
      out.set(name, '');
    } else {
      const inner = new WireReader(data);
      out.set(name, inner.string());
      inner.end();
    }
  }
  return out;
}
