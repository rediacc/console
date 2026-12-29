/** The settings for a start, as makers write them into their files. */
import { type ImageRef, parseImageRef } from '@rediacc/shared/app-lookup';
import { describe, expect, it } from 'vitest';
import { readSample } from '../sample-file.js';
import { startSettings } from '../sample-start.js';

const IMAGE = parseImageRef('maker/app') as ImageRef;
const read = (environment: string[], database = 'postgres:18', settings?: string) => {
  const reading = readSample(
    `services:
  app:
    image: maker/app:1.2
    environment:
${environment.map((line) => `      - ${line}`).join('\n')}
  db:
    image: ${database}
    environment:
      - POSTGRES_USER=app
      - POSTGRES_PASSWORD=change-me
      - POSTGRES_DB=appdb
`,
    { image: IMAGE, file: 'docker-compose.yml', ...(settings ? { settings } : {}) }
  );
  if (reading.state !== 'read' && reading.state !== 'partly') throw new Error(reading.state);
  return reading;
};
const DB = ['DB_HOST=db', 'DB_USER=app', 'DB_PASSWORD=change-me', 'DB_NAME=appdb'] as const;

describe('the settings for a start', () => {
  it('are the kind and the port of the database, in the words of the maker', () => {
    const { state, answers } = read([...DB, 'DB_TYPE=pgsql', 'DB_PORT=5432']);
    expect(answers.start).toEqual({
      kind: { name: 'DB_TYPE', word: 'pgsql' },
      port: { name: 'DB_PORT' },
    });
    expect(state).toBe('read');
  });

  it('are the switch for the tables and the form of the whole connection', () => {
    const { answers } = read([
      'DATABASE_URL=postgres://app:change-me@db/appdb?sslmode=disable',
      'RUN_MIGRATIONS=1',
    ]);
    expect(answers.start).toEqual({
      tables: { name: 'RUN_MIGRATIONS', word: '1' },
      line: { name: 'DATABASE_URL', scheme: 'postgres', tail: '?sslmode=disable' },
    });
    expect(JSON.stringify(answers)).not.toContain('change-me');
  });

  it('are found in the example of the settings beside the file', () => {
    const { answers } = read(['DB=$KIND', ...DB], 'postgres:18', 'KIND=postgres');
    expect(answers.start).toEqual({ kind: { name: 'DB', word: 'postgres' } });
  });

  it('are absent where the file does not name them, and a setting not given is still told', () => {
    const { state, answers, leftOut } = read([...DB, 'THEME=dark']);
    expect(answers.start).toBeUndefined();
    expect({ state, leftOut }).toEqual({ state: 'partly', leftOut: ['settings'] });
  });
});

describe('a word', () => {
  it.each([
    ['of another database', { DB_TYPE: 'mysql' }],
    ['that is none', { DB_TYPE: 'postgres; rm -rf /' }],
    ['given twice', { DB_TYPE: 'postgres', CACHE_DRIVER: 'postgres' }],
    ['of a setting that is no kind', { DB_USER: 'postgres' }],
    ['that switches the tables off', { RUN_MIGRATIONS: '0' }],
  ])('%s is not taken', (_what, environment) => {
    expect(startSettings(environment as Record<string, string>, 'postgresql')).toEqual({});
  });

  it('of the connection is taken only in the form of one', () => {
    const line = (value: string) => startSettings({ URL: value }, 'postgresql', 'URL').line;
    expect(line('postgres://a:b@db/x')).toEqual({ name: 'URL', scheme: 'postgres', tail: '' });
    expect(line('postgres://a:b@db/x?a=$(id)')).toBeUndefined();
  });
});
