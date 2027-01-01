/**
 * `machine add` with a password against OpenSSH in a container of its own (sshd-container.ts): what the
 * flow leaves on the machine, what it answers, and how often the server's own log saw a password.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { CliExitError } from '../../../utils/cli-exit-error.js';
import { fingerprint, parseKnownHosts, scanHostKeys } from '../../../utils/host-keys.js';
import { generateSSHKeyPair } from '../../../utils/ssh-keygen.js';
import {
  type AddWithPasswordDeps,
  AUTHORIZED_KEYS_PATH,
  addMachineWithPassword,
  type ConfigKey,
  configKeyOf,
} from '../add-with-password.js';
import {
  hasDocker,
  type ServerName,
  type SshdContainer,
  startSshdContainer,
  USERS,
  type UserName,
} from './sshd-container.js';

const pair = generateSSHKeyPair('someone@laptop');
const KEY = configKeyOf(pair.privateKey, pair.publicKey) as ConfigKey;
const FOREIGN = generateSSHKeyPair('a colleague').publicKey;

describe.skipIf(process.platform !== 'linux')('machine add with a password, OpenSSH', () => {
  let box: SshdContainer;
  let remove = (): void => undefined;
  let saved: { name: string; knownHosts: string }[];
  let taken: number;

  beforeAll(() => {
    if (!hasDocker()) throw new Error('needs docker: the sshd of this test runs in a container');
    box = startSshdContainer();
    remove = box.remove;
  }, 240_000);
  afterAll(() => remove());
  beforeEach(() => {
    saved = [];
    taken = 0;
    box.sh(`rm -rf /root/.ssh /home/*/.ssh; for log in /var/log/*.log; do : > "$log"; done`);
  });

  const fingerprints = async (server: ServerName) =>
    parseKnownHosts(await scanHostKeys('127.0.0.1', box.port(server)));
  const homeOf = (user: UserName) => (user === 'root' ? '/root' : `/home/${user}`);
  const keysOf = (user: UserName) => box.sh(`cat ${homeOf(user)}/.ssh/authorized_keys`);
  const putKeys = (user: UserName, text: string) =>
    box.sh(
      `d=${homeOf(user)}/.ssh; mkdir -p $d; cat > $d/authorized_keys; chown -R ${user} $d; chmod 700 $d; chmod 600 $d/authorized_keys`,
      text
    );
  const passwordFailures = (server: ServerName) =>
    box.log(server).match(/Failed (?:password|keyboard-interactive\S*)/g)?.length ?? 0;
  const passwordLogins = (server: ServerName) =>
    box.log(server).match(/Accepted (?:password|keyboard-interactive\S*)/g)?.length ?? 0;

  async function add(
    server: ServerName,
    user: UserName,
    extra: Partial<AddWithPasswordDeps> & { hostKey?: string; password?: string } = {}
  ) {
    const { hostKey, password, ...deps } = extra;
    const [first] = await fingerprints(server);
    return addMachineWithPassword(
      {
        name: 'web1',
        ip: '127.0.0.1',
        connectTo: '127.0.0.1',
        user,
        port: box.port(server),
        hostKey: hostKey ?? fingerprint(first.key),
      },
      {
        key: KEY,
        takePassword: () => {
          taken += 1;
          return Promise.resolve(password ?? box.password);
        },
        save: (name, { knownHosts }) => {
          saved.push({ name, knownHosts });
          return Promise.resolve();
        },
        message: (code) => `message of ${code}`,
        ...deps,
      }
    );
  }
  const failure = async (run: Promise<unknown>): Promise<CliExitError> => {
    const error = await run.then(
      () => undefined,
      (e: unknown) => e
    );
    if (!(error instanceof CliExitError)) throw new Error(`no CliExitError: ${String(error)}`);
    return error;
  };

  it.each([
    ['root', 'root'],
    ['sudofree', 'ok'],
    ['sudoasks', 'needs-password'],
  ] as const)('%s: the key goes on the machine and sudo is %s', async (user, sudo) => {
    expect(await add('plain', user)).toEqual({
      name: 'web1',
      ip: '127.0.0.1',
      user,
      keyInstalled: true,
      alreadyHadKey: false,
      hostKeyPinned: true,
      sudo,
      passwordLoginStillOn: true,
    });
    expect(keysOf(user)).toBe(`${KEY.publicKey}\n`);
    const modes = box.sh(
      `stat -c '%a %U' ${homeOf(user)}/.ssh ${homeOf(user)}/.ssh/authorized_keys`
    );
    expect(modes).toBe(`700 ${user}\n600 ${user}\n`);
    expect(taken).toBe(1);
    expect(passwordLogins('plain')).toBe(1);
  });

  it('saves only the confirmed host key, also when it is not the one the server prefers', async () => {
    const keys = await fingerprints('plain');
    expect(keys.length).toBeGreaterThan(1);
    const rsa = keys.find((key) => key.type === 'ssh-rsa');
    await add('plain', 'root', { hostKey: fingerprint(rsa?.key ?? '') });
    expect(saved).toEqual([
      { name: 'web1', knownHosts: `[127.0.0.1]:${box.port('plain')} ssh-rsa ${rsa?.key}` },
    ]);
  });

  it('a server that asks for the password by question gets it once', async () => {
    expect(await add('keyboardOnly', 'root')).toMatchObject({ keyInstalled: true });
    expect(passwordLogins('keyboardOnly')).toBe(1);
  });

  it('a second run uses the key and never takes the password', async () => {
    await add('plain', 'root');
    expect(await add('plain', 'root')).toMatchObject({
      keyInstalled: false,
      alreadyHadKey: true,
      passwordLoginStillOn: null,
    });
    expect(taken).toBe(1);
  });

  it.each(['plain', 'keyboardOnly'] as const)(
    'a wrong password on %s: one attempt in the log of the server',
    async (server) => {
      const error = await failure(add(server, 'root', { password: 'not-the-password' }));
      expect(error).toMatchObject({ code: 'PASSWORD_REFUSED', retryable: false });
      expect(passwordFailures(server)).toBe(1);
      expect(saved).toEqual([]);
      expect(JSON.stringify([error, error.message, error.details])).not.toContain(
        'not-the-password'
      );
    }
  );

  it('password login off: the public key is in the answer', async () => {
    const error = await failure(add('keysOnly', 'root'));
    expect(error).toMatchObject({
      code: 'PASSWORD_LOGIN_OFF',
      data: { publicKey: KEY.publicKey },
    });
    expect(passwordFailures('keysOnly')).toBe(0);
  });

  it.each(['keyboardOnly', 'pam'] as const)('an expired password on %s', async (server) => {
    expect(await failure(add(server, 'expired'))).toMatchObject({ code: 'PASSWORD_EXPIRED' });
    expect(saved).toEqual([]);
  });

  it('a server that refuses the key: the answer names the line that stayed', async () => {
    const error = await failure(add('refusesKeys', 'root'));
    expect(error).toMatchObject({
      code: 'KEY_NOT_ACCEPTED',
      data: { file: AUTHORIZED_KEYS_PATH, comment: 'someone@laptop' },
    });
    expect(keysOf('root')).toContain(KEY.publicKey);
    expect(saved).toEqual([]);
  });

  it('another host key than the confirmed one: no login reaches the server', async () => {
    const error = await failure(add('plain', 'root', { hostKey: `SHA256:${'A'.repeat(43)}` }));
    expect(error.code).toBe('HOST_KEY_CHANGED');
    expect(taken).toBe(0);
    expect(box.log('plain')).not.toMatch(/Failed|Accepted|Postponed/);
  });

  it('keeps a foreign line that has no line end', async () => {
    putKeys('root', FOREIGN);
    await add('plain', 'root');
    expect(keysOf('root')).toBe(`${FOREIGN}\n${KEY.publicKey}\n`);
  });

  it('writes no second line with the same key', async () => {
    // The key stands there and is refused, so the password login runs over a file that has it.
    putKeys('root', `${KEY.publicKey}\n`);
    await failure(add('refusesKeys', 'root'));
    expect(keysOf('root')).toBe(`${KEY.publicKey}\n`);
  });

  it('a commented-out line does not count as the key', async () => {
    putKeys('root', `# ${KEY.publicKey}\n`);
    expect(await add('plain', 'root')).toMatchObject({ keyInstalled: true });
    expect(keysOf('root')).toBe(`# ${KEY.publicKey}\n${KEY.publicKey}\n`);
  });

  it('a failed save says so and names the line; the repeat needs no password', async () => {
    const error = await failure(
      add('plain', 'root', { save: () => Promise.reject(new Error('the store is away')) })
    );
    expect(error).toMatchObject({
      message: 'message of NOT_SAVED',
      data: { file: AUTHORIZED_KEYS_PATH, comment: 'someone@laptop' },
    });
    expect(await add('plain', 'root')).toMatchObject({ alreadyHadKey: true });
    expect(taken).toBe(1);
    expect(saved).toHaveLength(1);
  });

  it('leaves the password in no file, history or process list of the machine', async () => {
    for (const user of USERS.filter((name) => name !== 'expired')) await add('plain', user);
    const found = box.sh(
      `IFS= read -r p; grep -rlF -- "$p" /root /home /tmp /var/log /etc 2>/dev/null; ps -o args | grep -F -- "$p" | grep -v grep; true`,
      `${box.password}\n`
    );
    expect(found).toBe('');
  });
});
