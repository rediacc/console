/**
 * Self-test controls of validate-tutorial-cast-output.js, split out to keep that
 * file under the max-lines budget. Driven through `--selftest`; the gate passes in
 * its own detector and the width it records at.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { WK_DATASTORE_PATH } from '../../../shared/src/config/well-known.generated.ts';

/**
 * Prove the detector can both FIRE and STAY QUIET before anyone trusts a green run.
 *
 * The quiet cases are the ones that matter here. Two earlier versions of this
 * check were wrong in opposite directions -- one counted concatenated spinner
 * frames as a 22,562-column line, the other threw away wrapped logrus lines
 * because a later repaint overwrote their last row. Both looked plausible.
 */
export function selftest({ validateCastFile, TUTORIAL_COLS }) {
  const ESC = String.fromCharCode(27);
  const cast = (events) =>
    [JSON.stringify({ version: 2, width: TUTORIAL_COLS, height: 32 })]
      .concat(events.map((e) => JSON.stringify(e)))
      .join('\n');

  const spinner = Array.from(
    { length: 200 },
    () => `${ESC}[2K${ESC}[1G_ Provisioning renet...`
  ).join('');
  const wide = 'x'.repeat(150);
  const cases = [
    [
      'clean output passes',
      cast([
        [1, 'm', 'rdc repo list'],
        [1, 'o', 'NAME   STATUS\nweb    up\n'],
      ]),
      false,
    ],
    [
      '200 spinner frames pass (no phantom width)',
      cast([
        [1, 'm', 'rdc repo up demo'],
        [1, 'o', spinner],
      ]),
      false,
    ],
    [
      'a subscription token in the output FAILS',
      cast([
        [1, 'm', 'rdc repo create my-app -m machine-11 --size 2G'],
        [1, 'o', `token rdt_${'0a'.repeat(32)}\n`],
      ]),
      true,
    ],
    [
      'a token split across two output writes still FAILS',
      cast([
        [1, 'm', 'rdc repo list'],
        [1, 'o', `rdt_${'0a'.repeat(10)}`],
        [1, 'o', `${'0a'.repeat(22)}\n`],
      ]),
      true,
    ],
    [
      'a token on a line that is not JSON still FAILS (review 157f5b9d.1)',
      [
        JSON.stringify({ version: 2, width: TUTORIAL_COLS, height: 32 }),
        JSON.stringify([1, 'm', 'rdc repo list']),
        `[1, "o", "rdt_${'0a'.repeat(32)}"`,
      ].join('\n'),
      true,
    ],
    [
      'a token glued to a preceding word character still FAILS (review 157f5b9d.2)',
      cast([
        [1, 'm', 'rdc repo list'],
        [1, 'o', `X_rdt_${'0a'.repeat(32)}\n`],
      ]),
      true,
    ],
    [
      'an escape sequence split across two writes inside a token still FAILS (review 157f5b9d.3)',
      cast([
        [1, 'm', 'rdc repo list'],
        [1, 'o', `rdt_${'0a'.repeat(10)}${ESC}[3`],
        [1, 'o', `2m${'0a'.repeat(22)}\n`],
      ]),
      true,
    ],
    [
      'a REDIACC_TOKEN assignment in the output FAILS',
      cast([
        [1, 'm', 'rdc repo list'],
        [1, 'o', 'REDIACC_TOKEN=whatever-value\n'],
      ]),
      true,
    ],
    [
      'a 150-column line FAILS',
      cast([
        [1, 'm', 'rdc config show'],
        [1, 'o', `${wide}\n`],
      ]),
      true,
    ],
    [
      // The exemption that lets `rdc vscode connect --browser` through. Pinned so a
      // future widening of it shows up here rather than silently disarming the
      // width check, which is what the first version of it did.
      'a lone over-long URL is EXEMPT (wrapping one makes it uncopyable)',
      cast([
        [1, 'm', 'rdc vscode connect my-app --browser --no-open'],
        [1, 'o', `Open VS Code in your browser: http://localhost:46287/?tkn=${'M'.repeat(140)}\n`],
      ]),
      false,
    ],
    [
      // A long token that is not a URL or a normal path (one 160-column segment) must fail.
      'a lone over-long non-URL token still FAILS',
      cast([
        [1, 'm', 'rdc repo list'],
        [1, 'o', `/var/lib/rediacc/${'p'.repeat(160)}\n`],
      ]),
      true,
    ],
    [
      'a lone over-long absolute path (many normal segments) is EXEMPT',
      cast([
        [1, 'm', 'rdc repo up my-app:test'],
        [
          1,
          'o',
          `${WK_DATASTORE_PATH}/mounts/${'g'.repeat(36)}/.rediacc/compose-tmp/${'r'.repeat(40)}/compose.yml\n`,
        ],
      ]),
      false,
    ],
    [
      'an over-long path with short text beside it still FAILS (it would hard-wrap mid-path)',
      cast([
        [1, 'm', 'rdc repo up my-app:test'],
        [
          1,
          'o',
          `-f ${WK_DATASTORE_PATH}/mounts/${'g'.repeat(36)}/.rediacc/compose-tmp/${'r'.repeat(40)}/compose.yml\n`,
        ],
      ]),
      true,
    ],
    [
      'a lone over-long token with base64 characters and slashes still FAILS',
      cast([
        [1, 'm', 'rdc repo list'],
        [1, 'o', `/${'Ab+/'.repeat(40)}==\n`],
      ]),
      true,
    ],
    [
      'a long line of prose still FAILS',
      cast([
        [1, 'm', 'rdc repo list'],
        [1, 'o', `${'word '.repeat(30)}\n`],
      ]),
      true,
    ],
    [
      'an over-long path plus long other text still FAILS',
      cast([
        [1, 'm', 'rdc repo up my-app:test'],
        [
          1,
          'o',
          `${'word '.repeat(30)}-f ${WK_DATASTORE_PATH}/mounts/${'g'.repeat(36)}/.rediacc/compose-tmp/${'r'.repeat(40)}/compose.yml\n`,
        ],
      ]),
      true,
    ],
    [
      'a level=info relay line FAILS',
      cast([
        [1, 'm', 'rdc repo up demo'],
        [1, 'o', 'time="2026-01-01T00:00:00Z" level=info msg="x"\n'],
      ]),
      true,
    ],
    [
      'a raw JSON dump FAILS',
      cast([
        [1, 'm', 'rdc backup push demo'],
        [1, 'o', '{"push_result":{"repository":"abc","size":2147483648,"method":"rsync"}}\n'],
      ]),
      true,
    ],
  ];

  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'castgate-'));
  let failed = 0;
  let ran = 0;
  for (const [name, body, expectError] of cases) {
    ran++;
    const file = path.join(tmp, 'tutorial-probe.cast');
    fs.writeFileSync(file, body);
    const errs = [];
    validateCastFile(file, errs, []);
    const fired = errs.length > 0;
    if (fired !== expectError) {
      failed++;
      console.error(
        `FAIL  ${name}: expected ${expectError ? 'an error' : 'no error'}, got ${errs.length}`
      );
      for (const e of errs.slice(0, 2)) console.error(`        ${e.message}`);
    } else {
      console.log(`ok    ${name}`);
    }
  }
  // Header width drift is its own case: a cast recorded at another width.
  const drifted = path.join(tmp, 'tutorial-drift.cast');
  fs.writeFileSync(
    drifted,
    [JSON.stringify({ version: 2, width: 100, height: 30 }), JSON.stringify([1, 'o', 'hi\n'])].join(
      '\n'
    )
  );
  const driftErrs = [];
  validateCastFile(drifted, driftErrs, []);
  ran++;
  if (!driftErrs.some((e) => /columns, but the pipeline records/.test(e.message))) {
    failed++;
    console.error('FAIL  a cast recorded at 100 columns must be reported');
  } else {
    console.log('ok    a cast recorded at 100 columns is reported');
  }

  // The failure-demo exemption, pinned in BOTH directions. It is the only place this gate is allowed to stay quiet about a logrus line, so a widening of it has to show up here rather than silently disarming the noise class.
  const demoLabel = 'rdc repo up my-app:test';
  const demoCases = [
    [
      'a failure demo may replay its info-level diagnostic',
      cast([
        [1, 'm', demoLabel],
        [1, 'o', 'time="2026-08-19T21:47:23Z" level=info msg="denied by the sandbox"\n'],
      ]),
      false,
    ],
    [
      'the SAME line outside a failure demo still FAILS',
      cast([
        [1, 'm', 'rdc repo list'],
        [1, 'o', 'time="2026-08-19T21:47:23Z" level=info msg="denied by the sandbox"\n'],
      ]),
      true,
    ],
    [
      'a failure demo is NOT exempt from the width rule',
      cast([
        [1, 'm', demoLabel],
        [1, 'o', `${'w'.repeat(150)}\n`],
      ]),
      true,
    ],
  ];
  for (const [name, body, expectError] of demoCases) {
    ran++;
    const file = path.join(tmp, 'tutorial-demo-probe.cast');
    fs.writeFileSync(file, body);
    const errs = [];
    validateCastFile(file, errs, [
      new RegExp(`^${demoLabel.replaceAll(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`),
    ]);
    const fired = errs.length > 0;
    if (fired !== expectError) {
      failed++;
      console.error(
        `FAIL  ${name}: expected ${expectError ? 'an error' : 'no error'}, got ${errs.length}`
      );
      for (const e of errs.slice(0, 2)) console.error(`        ${e.message}`);
    } else {
      console.log(`ok    ${name}`);
    }
  }

  fs.rmSync(tmp, { recursive: true, force: true });
  if (failed > 0) {
    console.error(`\nselftest: ${failed} control(s) failed. This gate is not trustworthy.`);
    process.exit(1);
  }
  // COUNTED, not hardcoded: the literal said 6 while 8 controls ran, which is a gate quietly misreporting its own coverage.
  console.log(
    `\nselftest: ${ran} controls passed -- fires on width, noise, JSON and drift; quiet on clean output and spinners.`
  );
  process.exit(0);
}
