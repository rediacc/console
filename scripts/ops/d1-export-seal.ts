#!/usr/bin/env -S npx tsx
/**
 * Seal and open D1 exports in the RDX1 format (packages/shared/src/backup/export-seal.ts,
 * agent/plans/PLAN-d1-recovery-readiness.md Design 1-3).
 *
 *   seal        --recipients <json> --db <name> --bookmark <b> --in <file> --out <file.rdx>
 *   open        --key <pem|-> --in <file.rdx> --out <file>
 *   fingerprint --pub <pem>
 *
 * The recipients file is `{"recipients": [{"name": "...", "spki": "<base64 SPKI DER>", "fingerprint": "<16 hex>"}]}`
 * with at least two entries; a fingerprint that does not match its key is refused. `--key -` reads the PKCS#8 PEM
 * from stdin. Both seal and open write a 0600 temp file beside --out and rename it only once complete, so a failed
 * open leaves no plaintext behind.
 *
 * stdout carries one JSON summary line (seal, open) or the fingerprint; key material and plaintext are never
 * printed. Exit codes: 0 done; 1 the sealed file is refused (not RDX1, not a recipient, altered, truncated,
 * reordered or appended); 2 usage or input error (arguments, unreadable files, keys, recipients file); 3 any
 * other failure.
 */

import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import {
  openFile,
  RdxError,
  sealFile,
  x25519Fingerprint,
} from '../../packages/shared/src/backup/export-seal.js';

const EXIT_REFUSED = 1;
const EXIT_INPUT = 2;
const EXIT_OTHER = 3;
const MIN_RECIPIENTS = 2;

class UsageError extends Error {}

const USAGE = `usage:
  d1-export-seal.ts seal --recipients <json> --db <name> --bookmark <b> --in <file> --out <file.rdx>
  d1-export-seal.ts open --key <pem|-> --in <file.rdx> --out <file>
  d1-export-seal.ts fingerprint --pub <pem>`;

function readText(path: string, what: string): string {
  try {
    return path === '-' ? readFileSync(0, 'utf-8') : readFileSync(path, 'utf-8');
  } catch {
    throw new UsageError(`${what} cannot be read`);
  }
}

function required(
  values: Record<string, string | undefined>,
  names: string[]
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const n of names) {
    const v = values[n];
    if (v === undefined || v === '') throw new UsageError(`--${n} is required`);
    out[n] = v;
  }
  return out;
}

function loadRecipients(path: string): Buffer[] {
  let doc: unknown;
  try {
    doc = JSON.parse(readText(path, 'recipients file'));
  } catch (err) {
    if (err instanceof UsageError) throw err;
    throw new UsageError('recipients file is not JSON');
  }
  const list = (doc as { recipients?: unknown }).recipients;
  if (!Array.isArray(list)) throw new UsageError('recipients file has no "recipients" array');
  if (list.length < MIN_RECIPIENTS)
    throw new UsageError(`at least ${MIN_RECIPIENTS} recipients are required`);
  return list.map((entry: unknown, i) => {
    const { spki, fingerprint } = (entry ?? {}) as { spki?: unknown; fingerprint?: unknown };
    if (typeof spki !== 'string' || typeof fingerprint !== 'string') {
      throw new UsageError(`recipient ${i} needs string "spki" and "fingerprint"`);
    }
    const der = Buffer.from(spki, 'base64');
    if (x25519Fingerprint(der) !== fingerprint.toLowerCase()) {
      throw new UsageError(`recipient ${i}: fingerprint does not match its key`);
    }
    return der;
  });
}

async function main(argv: string[]): Promise<number> {
  const [verb, ...rest] = argv;
  const { values } = parseArgs({
    args: rest,
    options: {
      recipients: { type: 'string' },
      db: { type: 'string' },
      bookmark: { type: 'string' },
      in: { type: 'string' },
      out: { type: 'string' },
      key: { type: 'string' },
      pub: { type: 'string' },
    },
    strict: true,
    allowPositionals: false,
  });
  // --bookmark may be empty (a database with no bookmark yet), so it is checked apart from the others.
  if (verb === 'seal') {
    const a = required(values, ['recipients', 'db', 'in', 'out']);
    if (values.bookmark === undefined) throw new UsageError('--bookmark is required');
    const result = await sealFile(a.in!, a.out!, {
      recipients: loadRecipients(a.recipients!),
      database: a.db!,
      bookmark: values.bookmark,
    });
    process.stdout.write(
      `${JSON.stringify({ ...result.header, bytesIn: result.bytesIn, bytesOut: result.bytesOut, sha256: result.sha256 })}\n`
    );
    return 0;
  }
  if (verb === 'open') {
    const a = required(values, ['key', 'in', 'out']);
    const result = await openFile(a.in!, a.out!, { privateKey: readText(a.key!, 'private key') });
    process.stdout.write(`${JSON.stringify({ ...result.header, bytesOut: result.bytesOut })}\n`);
    return 0;
  }
  if (verb === 'fingerprint') {
    const a = required(values, ['pub']);
    process.stdout.write(`${x25519Fingerprint(readText(a.pub!, 'public key'))}\n`);
    return 0;
  }
  throw new UsageError(verb ? `unknown verb ${verb}` : 'a verb is required');
}

main(process.argv.slice(2)).then(
  (rc) => process.exit(rc),
  (err: unknown) => {
    if (err instanceof RdxError) {
      process.stderr.write(`d1-export-seal: ${err.code}: ${err.message}\n`);
      process.exit(err.code === 'input' ? EXIT_INPUT : EXIT_REFUSED);
    }
    if (
      err instanceof UsageError ||
      (err as { code?: string }).code?.startsWith('ERR_PARSE_ARGS')
    ) {
      process.stderr.write(`d1-export-seal: ${(err as Error).message}\n${USAGE}\n`);
      process.exit(EXIT_INPUT);
    }
    // Never echo an unknown error's payload wholesale; its name and code are enough to triage.
    const e = err as { name?: string; code?: string };
    process.stderr.write(
      `d1-export-seal: failed: ${e.name ?? 'Error'}${e.code ? ` ${e.code}` : ''}\n`
    );
    process.exit(EXIT_OTHER);
  }
);
