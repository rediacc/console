import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { repoDockerHost } from '@rediacc/shared/config/runtime-paths';
import { CliMigrateSuite, DS, failureText, M1, M2 } from '../src/utils/cliMigrateHarness';
import { installRepoLicence } from '../src/utils/licence';
import { VaultBuilder } from '../src/utils/vault/VaultBuilder';

// Suite 23g: what the engine does for one app on one machine. The app is a real database, and the engine installs it from a plan: it
// makes the disk, starts the app without an address, tries a copy of it and starts it again. Every other step looks at this app.
const APP_FIRST = 'e2ecli-port-first';
const APP_SECOND = 'e2ecli-port-second';
const PORT = 5432;
/** Of the two apps for the port of its own. The router opens 10000 to 10010 after a setup without a list of ports. */
const SHARED_PORT = 10_000;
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
      const taken = await s.cli.run(own);
      expect(taken.code).not.toBe(0);
      expect(taken.stdout + taken.stderr, 'the other app has the port').toContain('"in_use"');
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
