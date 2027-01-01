import { describe, expect, it } from 'vitest';
import { isSettingsFile, settingsFileOf } from '../settings-files.js';

describe('a file of passwords and keys', () => {
  // The names of TestIsSecretPath in private/renet/pkg/repodiff/content_redact_test.go, which holds the other copy.
  it.each([
    ...['/.env', '/app/.env.production', '/db/prod.env', '/home/.ssh/config', '/certs/server.key'],
    ...['/x/tls.pem', '/id_ed25519', '/app/secrets/db', '/.npmrc', '/.netrc', '/app/../.env'],
    ...['/.ENV', '/data/.pgpass', '/letsencrypt/acme.json', '/run/db_password'],
    ...['/run/db-password.txt', '.env~', '.env-prod', 'prod.env.bak', 'server.key.bak', 'password'],
    ...[
      'passwords.txt',
      'token',
      '.docker/config.json',
      '.vault_pass',
      '.env.old',
      '.env_prod',
      'api_token.txt',
      'secrets',
      '.swp/.env.swp',
    ],
  ])('is %s', (path) => {
    expect(isSettingsFile(path)).toBe(true);
  });

  it.each(['.env', './.env', 'a//.env', 'a/./b/../.env', ' .env ', 'secrets/x/../y', '../.env'])(
    'is one in every spelling: %s',
    (path) => {
      expect(isSettingsFile(path)).toBe(true);
    }
  );

  it.each([
    ...['/app/main.go', '/.env.example', '/README.md', '/docs/environment.md', '/config/app.yaml'],
    ...[
      '/secretary.txt',
      'docker-compose.yml',
      'tokens.ts',
      'password.ts',
      '.env.example.bak',
      'secrets/../notes.txt',
      'Rediaccfile',
      '',
    ],
  ])('is not %s', (path) => {
    expect(isSettingsFile(path)).toBe(false);
  });
});

describe('the settings file a call would print', () => {
  it.each([
    ['repo cat', { 'remote-file': '.env' }, '.env'],
    ['repo cat', { remoteFile: '.env', head: 3 }, '.env'],
    ['repo cat', { remote_file: '.env' }, '.env'],
    ['repo cat', { 'remote-file': '.env', stat: true }, undefined],
    ['repo cat', { 'remote-file': 'compose.yml' }, undefined],
    ['repo diff', { content: '.env' }, undefined],
    ['repo cat', {}, undefined],
  ] as const)('%s %j: %s', (pathKey, params, file) => {
    expect(settingsFileOf(pathKey, params)).toBe(file);
  });
});
