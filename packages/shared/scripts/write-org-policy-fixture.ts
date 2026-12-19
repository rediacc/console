#!/usr/bin/env npx tsx
/**
 * Org-policy TypeScript-signed fixture writer
 *
 * Rewrites the envelope that signed-envelope.test.ts reads as the TypeScript-signed fixture and that renet's Go tests read as `testdata/ts-signed.json` (PLAN-fu-foundation FD14). A test never writes it: the fixture changes only when this script is run on request.
 *
 * Usage:
 *   npx tsx packages/shared/scripts/write-org-policy-fixture.ts [output-path]
 *   cp packages/shared/src/policy/__fixtures__/org-policy-ts-signed.json private/renet/pkg/orgpolicy/testdata/ts-signed.json
 *
 * The key is derived from the label `fixture` the way the Go tests derive it, and the draft matches the Go side's (serial 7), so `signed-envelope.test.ts` still finds the same public key in the file.
 */

import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import { importMldsaSeed } from '../src/config-crypto/mldsa65.js';
import { signOrgPolicy } from '../src/policy/signed-envelope.js';

const NOW = 1_800_000_000;
const ORG = 'org-0123456789abcdef';
const SERIAL = 7;

const here = path.dirname(fileURLToPath(import.meta.url));
const output = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(here, '../src/policy/__fixtures__/org-policy-ts-signed.json');

const seed = createHash('sha256')
  .update('rediacc test org-policy admin key: fixture')
  .digest()
  .toString('base64');
const admin = await importMldsaSeed(seed);

const fixture = {
  publicKey: admin.publicKeyBase64,
  orgId: ORG,
  nowSeconds: NOW,
  serial: SERIAL,
  envelope: await signOrgPolicy(admin, {
    orgId: ORG,
    serial: SERIAL,
    issuedAt: NOW - 3600,
    expiresAt: NOW + 24 * 3600,
    settings: { renetEnforcement: true },
  }),
};

writeFileSync(output, `${JSON.stringify(fixture, null, 2)}\n`);
process.stdout.write(`wrote ${output}\n`);
