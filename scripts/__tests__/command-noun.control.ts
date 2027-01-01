#!/usr/bin/env node

/**
 * Control harness for scripts/lib/command-path-checker.ts: the English phrase "an rdc command" in a source comment or string is prose, not an invocation with a subcommand called `command`, while a real stale path is still reported.
 *
 * Run: npx tsx scripts/__tests__/command-noun.control.ts
 */

import { scanSourceText } from '../lib/command-path-checker';

let failed = 0;
function check(label: string, ok: boolean): void {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}`);
  if (!ok) failed++;
}

const prose = 'const m = `${p} wraps a read that has a dedicated rdc command; use it`;';
check('prose "dedicated rdc command;" yields no hit', scanSourceText(prose).length === 0);
const line = "const m = 'If a hit does what is asked, give its rdc line, filled in.';";
check('prose "its rdc line," yields no hit', scanSourceText(line).length === 0);

const real = "const m = 'rdc nosuchgroup status';";
check('CONTROL: a stale command path is still reported', scanSourceText(real).length > 0);

if (failed > 0) process.exit(1);
console.log('command-noun control: all cases passed');
