/**
 * Controls for the lease record (lease-client.ts leaseRecord, onDegrade; run with `npx tsx`): the kind and note a run saves in its run-start event and receipt, and the event a mid-run degrade appends.
 *
 * Cases: a broker lease records its kind and note with degraded null; a broker that dies mid-run calls onDegrade once with the reason and the record then carries it; a run with no lease records `none` plainly (control); a lease that never was a broker records its kind and note with no degrade.
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import process from "node:process";
import { leaseRecord, openLease } from "../lease-client";

let failed = 0;
function check(name: string, ok: boolean): void {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) failed++;
}

const none = leaseRecord(undefined);
check(
  "CONTROL: a run with no lease records kind none, a note naming it, and no degrade",
  none.kind === "none" && /NONE/.test(none.note) && none.degraded === null,
);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ci-runner-lease-record-"));
try {
  // A broker that answers the handshake and the first free, then exits, so the next request fails.
  const fake = path.join(dir, "broker.py");
  fs.writeFileSync(
    fake,
    [
      "import json, sys",
      "n = 0",
      "for line in sys.stdin:",
      "    req = json.loads(line); n += 1",
      '    sys.stdout.write(json.dumps({"free": 4, "total": 4, "runs": 1}) + "\\n"); sys.stdout.flush()',
      "    if n >= 2: sys.exit(0)",
      "",
    ].join("\n"),
  );
  const env = { PATH: process.env.PATH ?? "" };
  const degrades: string[] = [];
  const lease = await openLease({
    root: dir,
    env,
    command: ["python3", fake],
    onDegrade: (why) => degrades.push(why),
    warn: () => {},
    requestMs: 2000,
  });
  const before = leaseRecord(lease);
  check(
    "a broker lease records its kind and note, with degraded null",
    before.kind === "broker" &&
      /machine-wide broker/.test(before.note) &&
      before.degraded === null,
  );
  check(
    "no degrade is reported while the broker answers",
    degrades.length === 0,
  );
  await lease.available(0);
  await lease.available(0);
  await lease.available(0);
  check(
    `a mid-run degrade calls onDegrade exactly once with the reason, got ${JSON.stringify(degrades)}`,
    degrades.length === 1 && degrades[0].length > 0,
  );
  const after = leaseRecord(lease);
  check(
    "the record after a degrade carries the reason",
    after.kind === "broker" && after.degraded === degrades[0],
  );
  lease.close();

  const bare = await openLease({
    root: dir,
    env,
    command: ["python3", "-c", "print(1)"],
  });
  const bareRecord = leaseRecord(bare);
  check(
    `a lease that is no broker records its kind and note, with no degrade, got ${JSON.stringify(bareRecord)}`,
    bareRecord.kind === "whole-machine" &&
      bareRecord.note.length > 0 &&
      bareRecord.degraded === null,
  );
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}

process.exit(failed === 0 ? 0 : 1);
