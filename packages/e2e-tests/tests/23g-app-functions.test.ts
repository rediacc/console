import { spawn, spawnSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { expect, test } from '@playwright/test';
import { repoDockerHost } from '@rediacc/shared/config/runtime-paths';
import { WK_OPT_DIR } from '@rediacc/shared/config/well-known.generated';
import {
  CliMigrateSuite,
  DS,
  failureText,
  M1,
  M1_IP,
  M2,
  SSH_USER,
} from '../src/utils/cliMigrateHarness';
import { installRepoLicence } from '../src/utils/licence';
import { ensureRouteServer } from '../src/utils/route-server';
import { VaultBuilder } from '../src/utils/vault/VaultBuilder';

// Suite 23g: what the engine does for one app on one machine. The app is a real database, and the engine installs it from a plan: it
// makes the disk, starts the app without an address, tries a copy of it and starts it again. Every other step looks at this app.
const APP_FIRST = 'e2ecli-port-first';
const APP_SECOND = 'e2ecli-port-second';
const PORT = 5432;
/** Of the two apps for the port of its own. The router opens 10000 to 10010 after a setup without a list of ports. */
const SHARED_PORT = 10_000;
/** The file in which a setup lists the ports that the router has open. */
const ROUTER_FILE = `${WK_OPT_DIR}/proxy/docker-compose.yml`;
const APP_NETWORK = 28_800;
const COPY_NETWORK = 28_864;

const compose = (port: number): string => `services:
  db:
    image: postgres:16.14-alpine
    environment:
      POSTGRES_HOST_AUTH_METHOD: trust
      PGPORT: "${port}"
    volumes:
      - ./data/db:/var/lib/postgresql/data
    tmpfs:
      - /var/run/postgresql
    restart: unless-stopped
    labels:
      rediacc.tcp_ports: "${port}"
    healthcheck:
      test: ["CMD", "pg_isready", "-U", "postgres", "-h", "127.0.0.1"]
      interval: 2s
      timeout: 5s
      retries: 10
      start_period: 60s
`;
const REDIACCFILE = `up() {
    mkdir -p data/db && renet compose -- up -d
}

down() {
    renet compose -- down
}
`;
const PLAN = JSON.stringify({
  version: 1,
  files: { 'docker-compose.yml': compose(PORT), Rediaccfile: REDIACCFILE },
  programs: [
    {
      name: 'db',
      mounts: ['/var/lib/postgresql/data'],
      start_seconds: 60,
      has_check: true,
      idle: false,
    },
  ],
  kept: ['db'],
});

/** The answer of a function: the JSON object in the lines that it has printed, each of which stands in a line of the log. */
function answerIn<T>(name: string, log: string): T | undefined {
  const printed = [...log.matchAll(/ level=info msg="((?:[^"\\]|\\.)*)"/g)]
    .map(([, text]) => JSON.parse(`"${text}"`) as string)
    .filter((text) => text.startsWith(`[${name}] `))
    .map((text) => text.slice(name.length + 3))
    .join('\n');
  const start = printed.search(/^\{/m);
  return start < 0
    ? undefined
    : (JSON.parse(printed.slice(start, printed.lastIndexOf('}') + 1)) as T);
}

test.describe
  .serial('what the engine does for one app @cli @landlock', () => {
    test.setTimeout(1_200_000);
    const s = new CliMigrateSuite([APP_FIRST, APP_SECOND]);
    const app: string = randomUUID();
    const copy: string = randomUUID();
    // rdc gives every app one. Without it the engine makes an app that is not encrypted.
    const passphrase = randomUUID();
    let stopRouter = async (): Promise<void> => {};

    const ask = async <T>(
      name: string,
      params: Record<string, string | number | boolean>,
      guid = app
    ): Promise<T> => {
      const vault = new VaultBuilder()
        .withFunction(name)
        .withRepository(guid, guid, APP_NETWORK)
        .withRepositoryCredential(guid, passphrase)
        .withParams({ repository: guid, network_id: APP_NETWORK, datastore: DS, ...params });
      const res = await s.w1.executeWithVault(name, vault, 900_000);
      const said = res.stdout + res.stderr;
      expect(res.code, `${name}: ${said.slice(-1500)}`).toBe(0);
      const answer = answerIn<T>(name, said);
      expect(answer, `${name} has no answer: ${said.slice(-1500)}`).toBeTruthy();
      return answer!;
    };

    test.beforeAll(async () => {
      test.setTimeout(900_000);
      await s.setup();
      for (const guid of [app, copy]) s.extraGuids.add(guid);
    });

    test.afterAll(async () => {
      await stopRouter();
      await s.teardown();
    });

    test('1. repository_install makes an app from a plan and leaves it without an address', async () => {
      const exec = s.w1.executeViaBridge.bind(s.w1);
      for (const request of [
        { repositoryGuid: app, kind: 'grand' as const, size: '1G' },
        { repositoryGuid: copy, grandGuid: app, kind: 'fork' as const, size: '1G' },
      ]) {
        const licence = await installRepoLicence(exec, request);
        expect(licence.code, licence.stderr).toBe(0);
      }
      const answer = await ask<{ installed: boolean; held: boolean; guid: string }>(
        'repository_install',
        { size: '1G', copy_guid: copy, copy_network_id: COPY_NETWORK, plan: PLAN }
      );
      expect(answer).toMatchObject({ installed: true, held: true, guid: app });
      expect(await s.imageExists(s.w1, app), 'the app has no disk').toBe(true);
      expect(await s.imageExists(s.w1, copy), 'the copy is still there').toBe(false);
    });

    test('2. repository_install_status says that the disk of the app is there', async () => {
      expect(await ask('repository_install_status', {})).toMatchObject({ app_disk: 'there' });
    });

    test('3. repository_route_hold is on after an install, and is lifted', async () => {
      expect(await ask('repository_route_hold', { action: 'status' })).toMatchObject({
        held: true,
      });
      await ask('repository_route_hold', { action: 'lift' });
      expect(await ask('repository_route_hold', { action: 'status' })).toMatchObject({
        held: false,
      });
    });

    test('4. repository_exposure closes the addresses of the app and says so', async () => {
      const before = await ask<{ web: { state: string } }>('repository_exposure', {
        action: 'status',
      });
      expect(before.web.state).not.toBe('closed');
      await ask('repository_exposure', { action: 'set', state: 'all=closed' });
      expect(await ask('repository_exposure', { action: 'status' })).toMatchObject({
        web: { state: 'closed' },
      });
    });

    test('5. repository_listens finds the port of the database', async () => {
      const { complete, services } = await ask<{
        complete: boolean;
        services: { service: string; ports: { port: number; proto: string }[] }[];
      }>('repository_listens', {});
      expect(complete).toBe(true);
      const db = services.find(({ service }) => service === 'db');
      expect(db?.ports).toContainEqual(expect.objectContaining({ port: PORT, proto: 'tcp' }));
    });

    test('6. repository_writes names a file that the next start would lose', async () => {
      const kept = JSON.stringify({ db: ['/var/lib/postgresql/data', '/var/run/postgresql'] });
      const lost = async () =>
        (await ask<{ writes: { path: string }[] }>('repository_writes', { kept })).writes.map(
          ({ path }) => path
        );
      expect(await lost()).not.toContain('/opt/lost.txt');
      const wrote = await s.w1.executeViaBridge(
        `D='sudo docker -H ${repoDockerHost(APP_NETWORK)}'; $D exec "$($D ps -q)" sh -c 'echo x > /opt/lost.txt'`
      );
      expect(wrote.code, wrote.stderr).toBe(0);
      expect(await lost()).toContain('/opt/lost.txt');
    });

    test('7. repository_own_port gives an app its own number when the other app is gone', async () => {
      // A worker without a setup of the router has neither its file nor its route server, and then nobody can say whose a number is.
      const file = `services: {rediacc-proxy: {command: ["--entrypoints.tcp-${SHARED_PORT}.address=:${SHARED_PORT}"]}}`;
      const there = await s.w1.executeViaBridge(`sudo test -e ${ROUTER_FILE}`);
      if (there.code !== 0) {
        const made = await s.w1.executeViaBridge(
          `sudo mkdir -p ${dirname(ROUTER_FILE)} && echo '${file}' | sudo tee ${ROUTER_FILE} >/dev/null`
        );
        expect(made.code, made.stderr).toBe(0);
        stopRouter = async () => {
          await s.w1.executeViaBridge(
            `sudo rm -f ${ROUTER_FILE}; sudo rmdir ${dirname(ROUTER_FILE)}`
          );
        };
      }
      const removeFile = stopRouter;
      const stopServer = await ensureRouteServer(
        (command, timeout) => s.w1.executeViaBridge(command, timeout),
        'rediacc-e2e-own-port-router'
      );
      stopRouter = async () => {
        await stopServer();
        await removeFile();
      };
      for (const name of [APP_FIRST, APP_SECOND]) {
        const guid = await s.seedRepo(name, () => '    mkdir -p data/db && renet compose -- up -d');
        const wrote = await s.w1.writeFileToRepository(
          guid,
          'docker-compose.yml',
          compose(SHARED_PORT),
          DS
        );
        expect(wrote.code, wrote.stderr).toBe(0);
        const up = await s.cli.run(['repo', 'up', `${name}@${M1}`]);
        expect(up.code, failureText(up, 800)).toBe(0);
      }
      const own = ['repo', 'own-port', `${APP_SECOND}@${M1}`, '--port', String(SHARED_PORT)];
      // The route server books the numbers when it looks at the apps the next time.
      await expect(async () => {
        const taken = await s.cli.run(own);
        expect(taken.code).not.toBe(0);
        const said = taken.stdout + taken.stderr;
        expect(said.includes('"in_use"'), `the other app has the port: ${said.slice(-1200)}`).toBe(
          true
        );
      }).toPass({ timeout: 60_000, intervals: [3_000] });
      const gone = await s.cli.run(['repo', 'delete', `${APP_FIRST}@${M1}`, '--now', '-y']);
      expect(gone.code, failureText(gone, 600)).toBe(0);
      // The route server gives the number free when it looks at the apps the next time.
      await expect(async () => {
        const given = await s.cli.run(own);
        expect(given.code, failureText(given, 800)).toBe(0);
      }).toPass({ timeout: 90_000, intervals: [5_000] });
    });

    test('8. repository_push_bases lists what a push has kept, and removes it', async () => {
      const guid = s.guids[APP_SECOND]!;
      const pushed = await s.cli.run(['repo', 'push', `${APP_SECOND}@${M1}`, '--to', M2]);
      expect(pushed.code, failureText(pushed, 800)).toBe(0);
      type Bases = { datastores: { bases: { guid: string; app: string }[] }[] };
      const ofApp = async () =>
        (await ask<Bases>('repository_push_bases', {}, guid)).datastores
          .flatMap(({ bases }) => bases)
          .filter((base) => base.app === guid);
      expect(await ofApp()).not.toEqual([]);
      await ask('repository_push_bases', { of: guid }, guid);
      expect(await ofApp()).toEqual([]);
    });
  });

// Tunnels of an app reach the app's own addresses. Each refusal has its control: the same place with a plain line, or the app's own.
test.describe
  .serial("tunnels of an app reach the app's own addresses @cli", () => {
    const OWN = 'e2ecli-key-own';
    const OTHER = 'e2ecli-key-other';
    const KEYS = '~/.ssh/authorized_keys';
    const SOCKET = '/tmp/e2ecli-key.sock';
    const s = new CliMigrateSuite([OWN, OTHER]);
    test.setTimeout(900_000);
    const dir = mkdtempSync(join(tmpdir(), 'e2ecli-key-'));
    const key = join(dir, 'key');
    let own = '';
    let other = '';
    let blob = '';

    const run = async (command: string): Promise<string> => {
      const result = await s.w1.executeViaBridge(command);
      expect(result.code, `${command}\n${result.stderr}`).toBe(0);
      return result.stdout.trim();
    };
    const addressOf = async (guid: string): Promise<string> => {
      const record = JSON.parse(await run(`sudo cat ${DS}/mounts/${guid}/.rediacc.json`));
      const first = 0x7f000000 + Number(record.network_id) + 2;
      return [24, 16, 8, 0].map((bits) => (first >>> bits) & 255).join('.');
    };
    const lineOf = (): Promise<string> => run(`grep -F '${blob}' ${KEYS}`);
    const OPTIONS = [
      ...['-i', key, '-o', 'IdentitiesOnly=yes', '-o', 'IdentityAgent=none', '-o', 'BatchMode=yes'],
      ...['-o', 'StrictHostKeyChecking=no', '-o', 'UserKnownHostsFile=/dev/null'],
      ...['-o', 'LogLevel=INFO', '-o', 'ExitOnForwardFailure=yes'],
    ];
    const ssh = (args: string[], input = Buffer.alloc(0)) => {
      const said = spawnSync('ssh', [...OPTIONS, ...args], { input, timeout: 8_000 });
      return { out: said.stdout.toString('latin1'), error: said.stderr.toString() };
    };
    /** What answers at the place: a database says N to the question for TLS, an SSH service its name. */
    const reach = (place: string): string => {
      const { out, error } = ssh(
        ['-W', place, `${SSH_USER}@${M1_IP}`],
        Buffer.from('0000000804d2162f', 'hex')
      );
      return out ? out.slice(0, 7) : error.trim();
    };
    const CLOSED = /administratively prohibited/;

    /** Whether a connection to a socket of the machine comes through. */
    const reachSocket = async (): Promise<boolean> => {
      const here = join(dir, 'here.sock');
      rmSync(here, { force: true });
      const way = spawn('ssh', [
        ...OPTIONS,
        '-N',
        '-L',
        `${here}:${SOCKET}`,
        `${SSH_USER}@${M1_IP}`,
      ]);
      try {
        for (let i = 0; i < 20; i++) {
          await new Promise((resolve) => setTimeout(resolve, 500));
          const said = spawnSync('curl', ['-s', '-m', '3', '--unix-socket', here, 'http://x/']);
          if (said.stdout.toString().includes('OPEN')) return true;
          // 7 is no socket here yet. Any other answer came from the machine.
          if (said.status !== 7) return false;
        }
        throw new Error('ssh made no socket');
      } finally {
        way.kill();
      }
    };
    /** The line with its command alone. */
    const plainLine = async (): Promise<void> => {
      const file = Buffer.from(await run(`base64 -w0 ${KEYS}`), 'base64').toString();
      const lines = file.split('\n').map((line) => {
        if (!line.includes(blob)) return line;
        const command = /command="[^"]*"/.exec(line)![0];
        return `${command} ${line.slice(line.lastIndexOf(' ssh-') + 1)}`;
      });
      const text = Buffer.from(lines.join('\n')).toString('base64');
      await run(`echo ${text} | base64 -d > ${KEYS}`);
      expect(await lineOf()).toMatch(/^command="/);
    };

    test.beforeAll(async () => {
      await s.setup();
      for (const name of [OWN, OTHER]) {
        const guid = await s.seedRepo(name, () => '    mkdir -p data/db && renet compose -- up -d');
        const wrote = await s.w1.writeFileToRepository(
          guid,
          'docker-compose.yml',
          compose(PORT),
          DS
        );
        expect(wrote.code, wrote.stderr).toBe(0);
        const up = await s.cli.run(['repo', 'up', `${name}@${M1}`]);
        expect(up.code, failureText(up, 800)).toBe(0);
      }
      own = await addressOf(s.guids[OWN]!);
      other = await addressOf(s.guids[OTHER]!);
      blob = / (AAAA\S+)/.exec(await run(`grep -- '--guid ${s.guids[OWN]} ' ${KEYS}`))![1];
      const config = JSON.stringify(await s.readCliConfig());
      const found = [
        ...config.matchAll(
          /-----BEGIN OPENSSH PRIVATE KEY-----[^"]*-----END OPENSSH PRIVATE KEY-----/g
        ),
      ];
      const mine = found.some(([text]) => {
        writeFileSync(key, `${(JSON.parse(`"${text}"`) as string).trim()}\n`, { mode: 0o600 });
        return spawnSync('ssh-keygen', ['-y', '-f', key]).stdout.toString().includes(blob);
      });
      expect(mine, 'the config has no key for the line of the app').toBe(true);
    });

    test.afterAll(async () => {
      rmSync(dir, { recursive: true, force: true });
      await s.w1.executeViaBridge(`sudo systemctl stop e2ecli-key-sock; sudo rm -f ${SOCKET}`);
      await s.teardown();
    });

    test('1. a tunnel reaches the app, and a session runs in it', async () => {
      expect(await lineOf()).toMatch(/^restrict,pty,command="[^"]*",port-forwarding,permitlisten=/);
      await expect.poll(() => reach(`${own}:${PORT}`), { timeout: 60_000 }).toBe('N');
      for (const place of [
        `${other}:${PORT}`,
        '127.0.0.1:22',
        'localhost:22',
        '[::1]:22',
        `${M1_IP}:22`,
      ]) {
        expect(reach(place), place).toMatch(CLOSED);
      }
      const back = ssh(['-N', '-R', '127.0.0.1:39901:127.0.0.1:22', `${SSH_USER}@${M1_IP}`]);
      expect(back.error).toContain('remote port forwarding failed');
      expect(ssh([`${SSH_USER}@${M1_IP}`, 'echo in the app']).out).toContain('in the app');
    });

    test('2. a program of a session in the app is reached at the first address, where the browser editor listens', async () => {
      const first = own.replace(/\d+$/, (last) => String(Number(last) - 1));
      const serve = `timeout 40 python3 -m http.server --bind ${first} --directory /usr/share/doc 9300`;
      const session = spawn('ssh', [...OPTIONS, `${SSH_USER}@${M1_IP}`, serve]);
      try {
        const get = Buffer.from('GET / HTTP/1.0\r\n\r\n');
        await expect
          .poll(() => ssh(['-W', `${first}:9300`, `${SSH_USER}@${M1_IP}`], get).out, {
            timeout: 30_000,
          })
          .toMatch(/^HTTP\/1\.[01] /);
      } finally {
        session.kill();
      }
    });

    test('3. the server of VS Code has ports and a short TMPDIR of its own in the app', async () => {
      const portsOf = async (name: string): Promise<number> => {
        const said = await run(`sudo renet repository app-keys --name ${s.guids[name]}`);
        const { ports } = JSON.parse(said) as { ports: string };
        expect(ports).toMatch(/^6\d{4}-6\d{4}$/);
        return Number(ports.split('-')[0]);
      };
      const [mine, theirs] = [await portsOf(OWN), await portsOf(OTHER)];
      expect(mine).not.toBe(theirs);
      const listen = `timeout 40 python3 -m http.server --bind 127.0.0.1 --directory /usr/share/doc ${mine}`;
      const session = spawn('ssh', [...OPTIONS, `${SSH_USER}@${M1_IP}`, listen]);
      try {
        const get = Buffer.from('GET / HTTP/1.0\r\n\r\n');
        await expect
          .poll(() => ssh(['-W', `127.0.0.1:${mine}`, `${SSH_USER}@${M1_IP}`], get).out, {
            timeout: 30_000,
          })
          .toMatch(/^HTTP\/1\.[01] /);
      } finally {
        session.kill();
      }
      for (const port of [mine - 1, mine + 10, theirs]) {
        expect(reach(`127.0.0.1:${port}`), String(port)).toMatch(CLOSED);
      }
      const make = 'echo "$TMPDIR" && touch "$TMPDIR/e2ecli-mark"';
      const short = ['-o', 'SetEnv=REDIACC_SHORT_TMPDIR=1', `${SSH_USER}@${M1_IP}`, make];
      expect(ssh(short).out.trim()).toBe('/tmp');
      expect(await run('ls /tmp/e2ecli-mark 2>/dev/null || echo none')).toBe('none');
      const usual = ssh([`${SSH_USER}@${M1_IP}`, 'ls "$TMPDIR/e2ecli-mark"']).out;
      expect(usual).toContain(`/${s.guids[OWN]}/tmp/e2ecli-mark`);
    });

    test('4. the machine settles the line of a key without a deployment', async () => {
      await plainLine();
      expect(reach(`${other}:${PORT}`)).toBe('N');
      expect(reach('127.0.0.1:22')).toBe('SSH-2.0');
      await run('sudo renet repository reconcile');
      expect(reach(`${other}:${PORT}`)).toMatch(CLOSED);
      expect(reach('127.0.0.1:22')).toMatch(CLOSED);
      expect(reach(`${own}:${PORT}`)).toBe('N');
    });

    test('5. a tunnel leads to ports and not to sockets, and the health says when a setting differs', async () => {
      const serve = `import socket;s=socket.socket(socket.AF_UNIX);s.bind("${SOCKET}");s.listen()\nwhile 1:\n c=s.accept()[0];c.recv(999);c.sendall(b"HTTP/1.0 200 OK\\r\\n\\r\\nOPEN");c.close()`;
      await run(
        `sudo systemd-run --unit e2ecli-key-sock --uid $(id -u) python3 -c "$(echo ${Buffer.from(serve).toString('base64')} | base64 -d)"`
      );
      const health = async () =>
        (
          JSON.parse(await run('sudo renet repository health --all --strict --json')) as {
            app_keys_text?: string[];
          }
        ).app_keys_text ?? [];
      expect(await health()).toEqual([]);
      expect(await reachSocket()).toBe(false);
      const before = '/etc/ssh/sshd_config.d/00-e2ecli.conf';
      const reload = 'sudo systemctl reload ssh';
      await run(`echo 'AllowStreamLocalForwarding yes' | sudo tee ${before} && ${reload}`);
      try {
        await plainLine();
        expect(await reachSocket()).toBe(true);
        expect((await health()).join()).toContain('AllowStreamLocalForwarding');
      } finally {
        await run(`sudo rm -f ${before} && ${reload} && sudo renet repository reconcile`);
      }
    });

    test('6. rdc repo tunnel reaches the app', async () => {
      const tunnel = s.cli.spawn([
        ...['repo', 'tunnel', `${OWN}@${M1}`, '--port', String(PORT)],
        ...['--local', '45432', '--url-only'],
      ]);
      let said = '';
      tunnel.stdout?.on('data', (data) => (said += data));
      tunnel.stderr?.on('data', (data) => (said += data));
      try {
        await expect.poll(() => said, { timeout: 50_000 }).toContain('45432');
      } finally {
        tunnel.kill();
      }
    });

    test('7. deleting the app takes its line, and settles one of another account at once', async () => {
      const root = '/root/.ssh/authorized_keys';
      const timer = 'rediacc-autostart-reconcile.timer';
      const places = () =>
        run(`sudo grep -F '${blob}' ${root} | grep -o 'permitopen=' | wc -l || true`);
      await run(`sudo systemctl stop ${timer} && sudo mkdir -p -m 700 /root/.ssh`);
      try {
        await run(`grep -F '${blob}' ${KEYS} | sudo tee -a ${root} >/dev/null`);
        await run(`sudo chmod 600 ${root}`);
        expect(await places()).toBe('72');
        const gone = await s.cli.run(['repo', 'delete', `${OWN}@${M1}`, '--now', '-y']);
        expect(gone.code, failureText(gone, 600)).toBe(0);
        expect(await run(`grep -cF '${blob}' ${KEYS} || true`)).toBe('0');
        expect(await run(`sudo grep -cF '${blob}' ${root}`)).toBe('1');
        expect(await places()).toBe('0');
      } finally {
        await run(`sudo sed -i '\\|${blob}|d' ${root}; sudo systemctl start ${timer}`);
      }
    });
  });
