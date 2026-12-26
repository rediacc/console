/**
 * The server-side chunk check behind `backup verify --store` and `backup repair`. It lives apart from
 * backup-storage.ts, the Commander registration file, so repair can import it without a cycle.
 */

import { assertHostedBackupAccount } from '../services/account/free-license.js';
import { runAccountBackupJob } from '../services/backup/account-backup-job.js';

/** The part of a `store-verify` job this command reads (POST /backups/verify, level `chunks`). */
interface StoreVerifyJob {
  verify: { checked: number };
  /** The pages that found bad chunks, from the first step after the poll's `after` query. */
  findings: { step: number; missing: string[]; corrupt: string[] }[];
}

/** The `backup verify --store` verdict: every referenced chunk of the lineage, re-hashed by the server. */
export interface StoreVerifyVerdict {
  lineageGuid: string;
  checked: number;
  missing: string[];
  corrupt: string[];
}

/**
 * Have the server re-hash every chunk of one lineage, a background job there, and gather the bad
 * hashes as it hands them over, page by page.
 */
export async function runStoreVerify(lineageGuid: string): Promise<StoreVerifyVerdict> {
  assertHostedBackupAccount();
  const verdict: StoreVerifyVerdict = { lineageGuid, checked: 0, missing: [], corrupt: [] };
  let lastStep: number | undefined;
  await runAccountBackupJob<StoreVerifyJob>(
    '/account/api/v1/backups/verify',
    { lineageGuid, level: 'chunks' },
    {
      take: (job) => {
        verdict.checked = job.verify.checked;
        for (const page of job.findings) {
          verdict.missing.push(...page.missing);
          verdict.corrupt.push(...page.corrupt);
          lastStep = page.step;
        }
      },
      query: () => (lastStep === undefined ? '' : `?after=${lastStep}`),
    }
  );
  return verdict;
}
