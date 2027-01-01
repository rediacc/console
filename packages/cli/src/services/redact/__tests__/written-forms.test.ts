/** The forms in which programs, settings files and logs write a secret beside its name. All values are invented. */
import { describe, expect, it } from 'vitest';
import { createRedactor } from '../redactor.js';

const VALUE = 'kR7vQ2mZx9Lw4TbN';
const redact = (text: string) => createRedactor().redact(text);

const HIDDEN = [
  ['a PHP array', `'dbpassword' => '${VALUE}',`],
  ['a PHP array in double quotes', `"secret"=>"${VALUE}"`],
  ['a Ruby symbol', `:password => "${VALUE}"`],
  ['a PHP constant', `define( 'DB_PASSWORD', '${VALUE}' );`],
  ['a PHP constant for signing', `define('AUTH_KEY',         '${VALUE}');`],
  ['a PHP constant for salting', `define('NONCE_SALT', '${VALUE}');`],
  ['a setting that salts', `APP_SALT=${VALUE}`],
  ['an entry of a Ruby settings file', `gitlab_rails['db_password'] = '${VALUE}'`],
  ['an entry of a Python settings file', `app.config["SECRET_KEY"] = "${VALUE}"`],
  ['a setting made by a call', `config.set("db.password", "${VALUE}")`],
  ['a Go assignment', `password := "${VALUE}"`],
  ['an XML element', `<password>${VALUE}</password>`],
  ['an XML element with attributes', `<DbPassword type="text">${VALUE}</DbPassword>`],
  ['an XML entry of name and value', `<add key="DbPassword" value="${VALUE}" />`],
  ['name and value on two lines', `- name: DB_PASSWORD\n  value: ${VALUE}`],
  ['name and value in JSON', `{"name": "DB_PASSWORD", "value": "${VALUE}"}`],
  ['name and value in JSON over lines', `{\n  "name": "DB_PASSWORD",\n  "value": "${VALUE}"\n}`],
  ['JSON inside a line of a JSON log', `{"log":"{\\"password\\":\\"${VALUE}\\"}\\n"}`],
  ['a sentence', `created the first user with password ${VALUE}`],
  ['a sentence with "is"', `The admin password is ${VALUE}.`],
  ['a sentence with "set to"', `password for user admin set to ${VALUE}`],
  ['a sentence with quotes', `using password '${VALUE}' for the login`],
  ['SQL', `ALTER USER shop WITH PASSWORD '${VALUE}';`],
  ['SQL of MySQL', `CREATE USER 'shop'@'%' IDENTIFIED BY '${VALUE}';`],
  ['the mysql command', `mysql -u root -p${VALUE} shop`],
  ['the mysqldump command with quotes', `mysqldump --all-databases -p'${VALUE}'`],
  ['sshpass', `sshpass -p ${VALUE} ssh root@example.com`],
  ['curl with a user', `curl -s -u admin:${VALUE} https://example.com`],
  ['redis-cli', `redis-cli -h cache -a ${VALUE} ping`],
] as const;

/** Text that talks about secrets, or looks like one of the forms, and holds none. */
const READABLE = [
  "'dbname' => 'nextcloud',",
  "'dbport' => 3306,",
  "define( 'DB_NAME', 'wordpress' );",
  "define( 'DB_PASSWORD_FILE', '/run/secrets/db' );",
  "gitlab_rails['gitlab_shell_ssh_port'] = 2224",
  'const check = (password) => password.length > 7;',
  '<title>Reset the password</title>',
  '<password></password>',
  '- name: DB_HOST\n  value: database',
  '- name: DB_PASSWORD\n  valueFrom: secret-store',
  'The password must be changed at the first login.',
  'password authentication failed for user "shop"',
  'token expired at 2026-12-27T10:00:00Z',
  'Enter the password again, then press Enter.',
  'mysql -u root -p shop',
  'docker run -p 8080:80 nginx:1.27',
  'curl -u admin https://example.com',
  '<Contents><Key>backups/2026/db.tar</Key><Size>12</Size></Contents>',
  "syntax error near unexpected token 'else'",
  'the workflow does not pass the secret BACKUP_S3_ACCESS',
  'needs a backup:read token (PLAN-e2e-browse)',
] as const;

describe('a secret in the forms of programs, settings files and logs', () => {
  it.each(HIDDEN)('%s', (_, text) => {
    const clean = redact(text);
    expect(clean).not.toContain(VALUE);
    // Neither end of it is left standing, and what it belongs to can still be read.
    expect(clean).not.toContain(VALUE.slice(0, 5));
    expect(clean).not.toContain(VALUE.slice(-5));
    expect(clean.slice(0, 4)).toBe(text.slice(0, 4));
    expect(redact(clean)).toBe(clean);
  });

  it.each(READABLE)('stays as it is: %s', (text) => {
    expect(redact(text)).toBe(text);
  });

  it('a value with quotes and backslashes in it goes as a whole', () => {
    expect(redact(`'dbpassword' => 'abc\\'def456\\\\ghi',`)).not.toMatch(/abc|def456|ghi/);
    expect(redact(`{"password": "abc\\"def456"}`)).not.toMatch(/abc|def456/);
    expect(redact(`{"log":"{\\"password\\":\\"abc\\\\\\"def456\\"}"}`)).not.toMatch(/abc|def456/);
  });
});

describe('a known value in further spellings', () => {
  const known = createRedactor({ secrets: [{ value: 'a$b-kR7vQ2mZ', label: 'repo/env' }] });
  const hex = Buffer.from('a$b-kR7vQ2mZ').toString('hex');
  it.each([
    ['hex', hex],
    ['hex in capitals', hex.toUpperCase()],
    ['a doubled dollar sign, as a compose file writes it', 'a$$b-kR7vQ2mZ'],
  ])('%s', (_, text) => {
    expect(known.redact(`x ${text} y`)).not.toContain(text);
  });
});

describe('the time the rules take', () => {
  // Texts built to make a careless pattern try every start against every end.
  it.each([
    ['open tags', '<a '.repeat(60_000)],
    ['backslashes', '\\'.repeat(150_000)],
    ['the word password', 'password '.repeat(20_000)],
    ['names without values', 'name: DB_PASSWORD\n'.repeat(10_000)],
    ['calls', "set('password' ".repeat(12_000)],
    ['commands', 'mysql -u x '.repeat(15_000)],
  ])('%s', (_, text) => {
    const started = performance.now();
    redact(text);
    expect(performance.now() - started).toBeLessThan(3000);
  });
});
