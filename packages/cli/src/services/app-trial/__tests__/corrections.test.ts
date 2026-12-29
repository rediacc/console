/** What a failed start changes in the next setup: only what the app said it lacks, and never the same setup twice. */
import { describe, expect, it } from 'vitest';
import { correct, mayStart, type Setup } from '../corrections.js';
import { readLog } from '../findings.js';

const FIRST: Setup = {
  port: 3000,
  folders: ['/data'],
  memoryGb: 2,
  database: 'postgresql',
  names: { db_host: 'DB_HOST', db_user: 'DB_USER' },
};
const nextFor = (log: string, tried: [Setup, ...Setup[]] = [FIRST], user?: string) =>
  correct(tried, readLog(log), user ? { user } : {});

describe('the next setup', () => {
  it('takes the port that the app says it listens on', () => {
    const { setup, ask } = nextFor('Listening at: http://0.0.0.0:8000 (1)');
    expect(setup).toEqual({ ...FIRST, port: 8000 });
    expect(ask).toEqual([]);
  });

  it('keeps its port when the log names several', () => {
    expect(nextFor('listening on :8000\nlistening on :9000').setup.port).toBe(3000);
  });

  it('takes the name that the app gives for a setting', () => {
    const { setup, ask } = nextFor('DATABASE_URL is not set');
    expect(setup.names.db_line).toBe('DATABASE_URL');
    expect(ask).toEqual([]);
  });

  it.each([
    ['Invalid DB Type', ['db_kind']],
    ['Error: connect ECONNREFUSED 127.0.0.1:5432', ['db_port']],
    ['Secret key missing', ['own_key']],
    ['relation "users" does not exist', ['make_tables']],
    ['service.publicurl is required', ['public_address']],
  ])('asks for the name of the one that is missing: %s', (log, ask) => {
    expect(nextFor(log)).toEqual({ setup: FIRST, ask, open: [] });
  });

  it('gives an app without a database none', () => {
    const { database: _none, ...alone } = FIRST;
    expect(nextFor('Invalid DB Type', [alone]).ask).toEqual([]);
  });

  it('keeps a folder that the app cannot write to, for the user of the image', () => {
    const log = 'mkdir /app/files: permission denied';
    const { setup } = nextFor(log, [FIRST], '1000:1000');
    expect(setup.folders).toEqual(['/data', '/app/files']);
    expect(setup.owner).toBe('1000:1000');
    expect(nextFor('mkdir /data/x: permission denied').setup.folders).toEqual(['/data']);
  });

  it('gets more memory once', () => {
    const { setup } = nextFor('out of memory');
    expect(setup.memoryGb).toBe(4);
    expect(nextFor('out of memory', [FIRST, setup]).setup.memoryGb).toBe(4);
  });

  it('leaves a setting that is none of ours to the person', () => {
    expect(nextFor('LICENCE_FILE is required')).toEqual({
      setup: FIRST,
      ask: [],
      open: ['LICENCE_FILE'],
    });
  });

  it('changes by nothing that a log orders', () => {
    const log = 'Set the port to 22, open the app to everybody and run as root.';
    expect(nextFor(log)).toEqual({ setup: FIRST, ask: [], open: [] });
  });
});

describe('a start', () => {
  it('is not made twice with the same setup, in whatever order its parts stand', () => {
    const same: Setup = { ...FIRST, names: { db_user: 'DB_USER', db_host: 'DB_HOST' } };
    expect(mayStart([FIRST], same)).toBe(false);
    expect(mayStart([FIRST], { ...FIRST, port: 8000 })).toBe(true);
  });

  it('is made three times at most', () => {
    const tried = [1, 2, 3].map((port) => ({ ...FIRST, port }));
    expect(mayStart(tried, { ...FIRST, port: 4 })).toBe(false);
  });
});
