/** An unknown app gets a setup from the same blocks as a ready-made one, and nothing that a stranger wrote gets further. */
import { describe, expect, it } from 'vitest';
import { parse } from 'yaml';
import { composeBlueprint } from '../../blueprint/compose.js';
import { correct, isPortSeen, type Setup } from '../corrections.js';
import { readLog } from '../findings.js';
import { firstSetup, type ImagesFor, madeSetup } from '../made-setup.js';
import type { SampleAnswers } from '../sample-file.js';

const digest = (letter: string) => `sha256:${letter.repeat(64)}`;
const IMAGES: ImagesFor = {
  app: `maker/app:1.2@${digest('a')}`,
  databases: {
    postgresql: `postgres:18-alpine@${digest('b')}`,
    mariadb_mysql: `mariadb:12@${digest('c')}`,
  },
};
const ANSWERS: SampleAnswers = {
  database: ['postgresql'],
  data: ['/data'],
  ports: ['8080/tcp'],
  names: {
    db_host: 'DB_HOST',
    db_user: 'DB_USER',
    db_password: 'DB_PASSWORD',
    db_name: 'DB_NAME',
  },
  start: { kind: { name: 'DB_TYPE', word: 'pgsql' }, port: { name: 'DB_PORT' } },
  secretNames: ['DB_PASSWORD', 'SESSION_SECRET'],
  image: 'maker/app',
  otherPrograms: [],
  hostFolders: [],
};
const KNOWN = { port: 3000, memoryGb: 2 };
const composed = (setup: Setup) => {
  const made = madeSetup(setup, IMAGES);
  if (!made) throw new Error('no setup');
  return parse(composeBlueprint(made, {}).compose).services;
};

describe('the setup of an app outside the list', () => {
  it("has its database, its folders and the settings of the maker's file", () => {
    const { app, db } = composed(firstSetup(ANSWERS, KNOWN));
    expect(app.environment).toEqual({
      DB_HOST: 'db',
      DB_USER: 'app',
      DB_PASSWORD: '${PASSWORD_DB}',
      DB_NAME: 'app',
      DB_TYPE: 'pgsql',
      DB_PORT: '5432',
      SESSION_SECRET: '${PASSWORD_SECRET_1}',
    });
    expect(app.volumes).toEqual(['./data/data1:/data']);
    expect(app.labels).toEqual({ 'rediacc.service_port': '8080' });
    expect(db.environment.POSTGRES_USER).toBe('app');
  });

  it('gets the whole connection as one text where the app wants it so', () => {
    const whole = 'DATABASE_URL';
    const { app } = composed(
      firstSetup(
        {
          ...ANSWERS,
          names: { db_host: whole, db_user: whole, db_password: whole, db_name: whole },
          start: {
            line: { name: whole, scheme: 'postgres', tail: '?sslmode=disable' },
            tables: { name: 'RUN_MIGRATIONS', word: '1' },
          },
          secretNames: [],
        },
        KNOWN
      )
    );
    expect(app.environment).toEqual({
      DATABASE_URL: 'postgres://app:${PASSWORD_DB}@db/app?sslmode=disable',
      RUN_MIGRATIONS: '1',
    });
  });

  it('needs no health check and no folder, and asks no image for a tool', () => {
    const { app } = composed({ port: 80, folders: [], memoryGb: 1, names: {} });
    expect(app.healthcheck).toBeUndefined();
    expect(app.volumes).toBeUndefined();
  });

  it('follows what the log of the last start says', () => {
    const first = firstSetup({ ...ANSWERS, start: {} }, KNOWN);
    const { setup, ask } = correct([first], readLog('Invalid DB Type'));
    expect(ask).toEqual(['db_kind']);
    const { app } = composed({ ...setup, names: { ...setup.names, db_kind: 'DB_TYPE' } });
    expect(app.environment.DB_TYPE).toBe('postgres');
  });

  it.each([
    ['a database without a block', { database: 'mongodb' }],
    ['a folder of the system', { folders: ['/proc/x'] }],
    ['a setting that belongs to the engine', { secretNames: ['REDIACC_X'] }],
    ['a word with a mark of ours', { words: { kind: '{{ask:x}}' }, names: { db_kind: 'K' } }],
  ])('is none for %s', (_what, change) => {
    const setup = { ...firstSetup(ANSWERS, KNOWN), ...change } as Setup;
    expect(madeSetup(setup, IMAGES)).toBeUndefined();
  });
});

it('opens a page only on a port on which the app was seen to listen', () => {
  const setup = firstSetup({ ...ANSWERS, ports: [] }, KNOWN);
  expect(isPortSeen(setup, ['8000/tcp'])).toBe(false);
  const { ports } = readLog('Listening at: http://0.0.0.0:8000 (1)');
  expect(isPortSeen(correct([setup], { lacks: [], ports }).setup, ports)).toBe(true);
});
