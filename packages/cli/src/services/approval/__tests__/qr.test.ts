/**
 * The approve address as a QR code (PLAN-machine-access-approvals MA10): the modules are the ones the
 * `qrcode` package draws for the same text, and the terminal lines are drawn only where a person reads them.
 */

import { WK_ACCOUNT_DEFAULT_ORIGIN } from '@rediacc/shared/config/well-known.generated';
import { describe, expect, it } from 'vitest';
import { qrLines, qrLinesFor, qrModules } from '../qr.js';

/** Made by `qrcode` 1.5.4 (byte mode, correction M): the text, the modules per side, and each row as a base-36 number. */
const GOLDEN: [string, number, string][] = [
  [
    `${WK_ACCOUNT_DEFAULT_ORIGIN}/account/approve/1b4e28ba-2fa1-11d2-883f-0016d3cca427`,
    37,
    '1qnqiydb w29vfpd 1a2o28gt 1a30rhp9 1a2jq3x9 w6vimv5 1qt5f2wv 5x14hs 1ax6czgc 17uwgqaq q9gqwnn f7j3gsp 1ev5illj jr0iie8 ha7em7v 685ji29 7o8g35j 8cta80a 162xznqn npnqho9 1k7vcjtg 1dclxami 1g03ylbt zqv7g1c 1dywv9sl 12ruaglo y9wcskr 11tejxmr 101ukiri 64zjtk 1qosv713 waoeejf 1a2nyx9x 1a17h6u1 1a1cv827 w6ba4b5 1qvr7xzz',
  ],
  [
    'https://rediacc.internal.a-long-company-name.example.com:8443/account/approve/1b4e28ba-2fa1-11d2-883f-0016d3cca427?x=1234567890123456789',
    49,
    '5ia0ibyo3j 2tnstq5jcx 41mn7zf7ml 41iiul9jz1 41m7vamnvh 2tutslekht 5iicojrr7j rpx4n7y8 44ftccq8ho 2y11tfau7k 2lhio14xvl 58g4g6nuhn nfjaqvh9o 1wp4pym3bi 21zdlzbodn 1budxzhtjt 4ukbculjhg iu30xmk4i 16z0qarmt7 4z6a5gx1wy 4q6uz55t52 2pyn72ltv8 1q1i8tcsfn 5dsd1ig6xc 4dxu35o40v 3zzory38d2 22ise14f07 1hxybaqglk 3jspl9zw8m 2grfnj0d38 kwknju3wz 54fret94sp 2k6zatdq5w 4g7y5eaz5u 10xt667zh5 ml75e6fb6 2tq7p60cyf 4ml99vnu3q 1in0wtz373 2gats3za4i 4xbbaae58e o1jcf6zc 5i3zx4gksz 2tyjnm7dar 41jk41co3h 41ojif9xmh 41dlowysrk 2tfouon9l5 5ieoyguv0n',
  ],
];

const rowsOf = (modules: boolean[][]) =>
  modules.map((row) => BigInt(`0b${row.map(Number).join('')}`).toString(36)).join(' ');

const ADDRESS = GOLDEN[0][0];

describe('qrModules', () => {
  it.each(GOLDEN)('draws %s as the qrcode package does', (text, size, rows) => {
    const modules = qrModules(text) ?? [];
    expect(modules).toHaveLength(size);
    expect(rowsOf(modules)).toBe(rows);
  });

  it('answers no code for a text past version 10', () => {
    expect(qrModules('x'.repeat(213))).toHaveLength(57);
    expect(qrModules('x'.repeat(214))).toBeNull();
  });
});

describe('the lines of a terminal', () => {
  /** The modules a terminal shows: each cell is two of them. */
  const shown = (lines: string[]) =>
    lines.flatMap((line) => {
      const cells = [...line.slice('\u001b[30;107m'.length, -'\u001b[0m'.length)];
      return [cells.map((c) => '█▀'.includes(c)), cells.map((c) => '█▄'.includes(c))];
    });

  it('show the symbol inside a light border of two modules', () => {
    const modules = qrModules(ADDRESS) ?? [];
    const grid = shown(qrLines(ADDRESS, 80));
    const inner = grid.slice(2, 2 + modules.length).map((row) => row.slice(2, -2));
    expect(inner).toEqual(modules);
    const border = [...grid.slice(0, 2), ...grid.slice(2 + modules.length)].flat();
    expect(border).not.toContain(true);
  });

  it('are none on a terminal too narrow, on a pipe, and with colours turned off', () => {
    expect(qrLines(ADDRESS, 40)).toEqual([]);
    expect(qrLinesFor(ADDRESS, { isTTY: false, columns: 80 }, {})).toEqual([]);
    expect(qrLinesFor(ADDRESS, { isTTY: true, columns: 80 }, { NO_COLOR: '1' })).toEqual([]);
    expect(qrLinesFor(ADDRESS, { isTTY: true, columns: 80 }, {})).toHaveLength(21);
  });
});
