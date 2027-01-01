import { describe, expect, it } from 'vitest';
import { parseRdcCommand } from '../cli-reference-catalog.js';

describe('parseRdcCommand: a defined flag after a variadic positional is a flag', () => {
  const lines = [
    'rdc backup download mail@prod --to /mnt/usb',
    'rdc backup download mail --store --to /mnt/usb',
    'rdc backup download mail --store --to /mnt/usb --at 2026-10-01T00:00:00Z',
  ];
  for (const line of lines) {
    it(`accepts ${line}`, () => {
      const r = parseRdcCommand(line);
      expect(r.reason).not.toBe('missing-mandatory-option');
      expect(r.ok).toBe(true);
    });
  }

  it('still reports the mandatory option when --to is really absent', () => {
    const r = parseRdcCommand('rdc backup download mail@prod');
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('missing-mandatory-option');
  });
});

describe('parseRdcCommand: declared option rules and shapes are evaluated', () => {
  it('refuses a restore ref without @place', () => {
    const r = parseRdcCommand('rdc backup restore shop -m prod-1');
    expect(r.ok).toBe(false);
    expect(r.reason).toBe('rule-violation');
    expect(r.rule).toMatchObject({ kind: 'shape', name: 'artifact-ref' });
  });

  it('accepts a restore ref that carries @place', () => {
    expect(parseRdcCommand('rdc backup restore shop@prod-1 -m prod-1').ok).toBe(true);
  });

  it.each(['<repo>', '<repo>:<tag>', '<app>'])(
    'refuses the restore placeholder %s, which names no place',
    (ref) => {
      const r = parseRdcCommand(`rdc backup restore ${ref} -m prod-1`);
      expect(r.reason).toBe('rule-violation');
      expect(r.rule).toMatchObject({ kind: 'shape', name: 'artifact-ref' });
    }
  );

  it.each(['<ref>', '<artifact-ref>', '<repo>@<machine>', '<repo>:<tag>@<target>', '$REF'])(
    'accepts the restore placeholder %s',
    (ref) => {
      expect(parseRdcCommand(`rdc backup restore ${ref} -m prod-1`).ok).toBe(true);
    }
  );

  it('refuses a call that names neither of a required one-of', () => {
    const r = parseRdcCommand('rdc backup restore shop@prod-1');
    expect(r.reason).toBe('rule-violation');
    expect(r.rule).toMatchObject({ kind: 'oneOf' });
  });

  it('refuses an option whose requirement is absent', () => {
    const r = parseRdcCommand('rdc backup restore shop@prod-1 -m prod-1 --to /tmp/x');
    expect(r.reason).toBe('rule-violation');
    expect(r.rule).toMatchObject({ kind: 'requires', name: 'to' });
  });
});
