#!/usr/bin/env node

/**
 * Control harness for scripts/lib/corrected-box.ts: a plan box corrected by a sanctioned `(corrected ASKED:<minute>Z) <form>` sub-line has its original lines skipped by check:cli-examples, and the corrected form is what gets validated.
 *
 * Run: npx tsx scripts/__tests__/corrected-box.control.ts
 */

import { correctedCommands, findCorrectedBoxes, maskCorrectedBoxes } from '../lib/corrected-box';

let failed = 0;
function check(label: string, ok: boolean): void {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
  if (!ok) failed++;
}

const BAD = 'rdc machine infra tls status hostinger';
const plan = [
  '- [ ] LH [live] On hostinger: `' + BAD + '` answers.',
  '  continuation naming `' + BAD + '` again',
  '  (corrected ASKED:2026-12-02T10:15Z) `rdc machine infra tls status` takes no positional.',
  '- [ ] NEXT [writer] keeps `' + BAD + '` verbatim',
].join('\n');

const masked = maskCorrectedBoxes(plan).split('\n');
check('the corrected box line is blanked', masked[0] === '');
check('its continuation line is blanked', masked[1] === '');
check('the corrected sub-line itself is kept', masked[2].includes('(corrected ASKED:'));
check('line count is unchanged', masked.length === plan.split('\n').length);
check('CONTROL: a box with no correction is left whole', masked[3].includes(BAD));
check(
  'CONTROL: an unsanctioned (corrected ...) tag without ASKED does not mask',
  !maskCorrectedBoxes('- [ ] A names ' + BAD + '\n  (corrected 2026-12-02) fine').startsWith('\n')
);
check(
  'CONTROL: a malformed minute does not mask',
  findCorrectedBoxes(['- [ ] A x', '  (corrected ASKED:2026-12-02) y']).length === 0
);
check(
  'the correction after a tick line still counts',
  findCorrectedBoxes([
    '- [x] A x',
    '    (ticked) t by me: done',
    '  (corrected ASKED:2026-12-02T10:15Z) `rdc repo list`',
  ]).length === 1
);
check(
  'CONTROL: a correction with no rdc form does not mask the box',
  findCorrectedBoxes([
    '- [ ] A names `' + BAD + '`',
    '  (corrected ASKED:2026-12-02T10:15Z) see the docs',
  ]).length === 0 &&
    maskCorrectedBoxes(
      '- [ ] A names `' + BAD + '`\n  (corrected ASKED:2026-12-02T10:15Z) see the docs'
    ).includes(BAD)
);
const betweenPlan = [
  '- [x] B names `' + BAD + '`',
  '  continuation `' + BAD + '`',
  '    (ticked) t by me: done',
  '  sub-line naming `' + BAD + '`',
  '  (corrected ASKED:2026-12-02T10:15Z) `rdc repo list`',
].join('\n');
const betweenMasked = maskCorrectedBoxes(betweenPlan).split('\n');
check(
  'a tick record and sub-line between the box and its correction are masked too',
  betweenMasked.slice(0, 4).every((l) => l === '') && betweenMasked[4].includes('(corrected ASKED:')
);
const laterPlan = [
  '- [ ] C names `' + BAD + '`',
  '  (corrected ASKED:2026-12-02T10:15Z) see the docs',
  '  (corrected ASKED:2026-12-02T10:16Z) `rdc repo list`',
];
check(
  'a later correction with an rdc form still masks after a prose one',
  findCorrectedBoxes(laterPlan).length === 1 && findCorrectedBoxes(laterPlan)[0].correctedLine === 2
);
const box = findCorrectedBoxes(plan.split('\n'))[0];
check(
  'the corrected form is extracted as the command to validate',
  correctedCommands(box.form).join('|') === 'rdc machine infra tls status'
);
check(
  'CONTROL: prose without a command yields none',
  correctedCommands('see the docs').length === 0
);

if (failed > 0) {
  console.error(`corrected-box control: ${failed} case(s) failed`);
  process.exit(1);
}
console.log('corrected-box control: all cases passed');
