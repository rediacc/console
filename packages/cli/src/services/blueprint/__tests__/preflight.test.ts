/** What stands against an install, all of it at once and before anything is made. */

import { describe, expect, it } from 'vitest';
import { mailSource, webSource } from '../../../../../shared/src/blueprint/__tests__/fixtures.js';
import { type Blueprint, blueprintSchema } from '../../../../../shared/src/blueprint/manifest.js';
import { type PreflightInput, parseSizeGb, preflightFindings } from '../preflight.js';

const GIB = 1024 ** 3;
const web: Blueprint = blueprintSchema.parse(webSource());
const needs = { memoryGb: 4, diskGb: 10, domain: 'none' as const };

const input = (change: Partial<PreflightInput> = {}): PreflightInput => ({
  blueprint: { ...web, needs },
  repo: 'web',
  machine: 'server-1',
  sizeGb: 10,
  planSizeGb: 10,
  name: 'free',
  facts: { memoryBytes: 4 * GIB, diskBytes: 10 * GIB, listeners: [] },
  ...change,
});
const codes = (change?: Partial<PreflightInput>) =>
  preflightFindings(input(change)).map((finding) => finding.code);

describe('preflight', () => {
  it('has nothing to say of a machine that is just large enough', () => {
    expect(preflightFindings(input())).toEqual([]);
  });

  it('stops below the memory and below the space the app needs', () => {
    expect(
      codes({ facts: { memoryBytes: 4 * GIB - 1, diskBytes: 10 * GIB, listeners: [] } })
    ).toEqual(['MEMORY_SHORT']);
    expect(
      codes({ facts: { memoryBytes: 4 * GIB, diskBytes: 10 * GIB - 1, listeners: [] } })
    ).toEqual(['DISK_SHORT']);
  });

  it('does not take an unread fact for a good one', () => {
    expect(codes({ facts: { listeners: [] } })).toEqual(['MEMORY_UNKNOWN', 'DISK_UNKNOWN']);
  });

  it('holds the size against the app and against the plan', () => {
    expect(codes({ sizeGb: 9 })).toEqual(['SIZE_SMALL']);
    expect(codes({ sizeGb: 11 })).toEqual(['SIZE_OVER_PLAN']);
    expect(codes({ sizeGb: 11, planSizeGb: undefined })).toEqual([]);
  });

  it('refuses a name that is taken, and one that cannot be a name', () => {
    expect(codes({ name: 'taken' })).toEqual(['NAME_TAKEN']);
    expect(codes({ name: 'invalid' })).toEqual(['NAME_INVALID']);
  });

  it('names each public port that something else holds, by its protocol', () => {
    const mail = { ...blueprintSchema.parse(mailSource()), needs };
    const tcp = mail.blocks.flatMap((block) =>
      block.use === 'extra_port' && block.public && block.protocol === 'tcp' ? [block.port] : []
    );
    const listeners = [
      { protocol: 'tcp' as const, port: tcp[0] },
      { protocol: 'udp' as const, port: tcp[1] ?? tcp[0] },
      { protocol: 'tcp' as const, port: 22 },
    ];
    const facts = { memoryBytes: 4 * GIB, diskBytes: 10 * GIB, listeners };
    const found = preflightFindings(input({ blueprint: mail, facts }));
    expect(found.map((finding) => finding.code)).toEqual(['PORT_TAKEN']);
    expect(found[0].message).toContain(`${tcp[0]}/tcp`);
    expect(codes({ blueprint: mail, facts: { ...facts, listeners: undefined } })).toEqual([
      'PORTS_UNKNOWN',
    ]);
  });

  it('says everything at once, one plain sentence each', () => {
    const found = preflightFindings(input({ name: 'taken', sizeGb: 1, facts: { listeners: [] } }));
    expect(found).toHaveLength(4);
    for (const { message } of found) expect(message).toMatch(/^[A-Z][^{}]*\.$/);
  });
});

describe('a size', () => {
  it.each([
    ['10G', 10],
    ['10g', 10],
    ['10GB', 10],
    ['2T', 2048],
  ])('reads %s', (text, gb) => expect(parseSizeGb(text)).toBe(gb));
  it.each(['', '10', '0G', '1.5G', '-1G', '10M', '10G; reboot'])('refuses %j', (text) =>
    expect(parseSizeGb(text)).toBeUndefined()
  );
});
