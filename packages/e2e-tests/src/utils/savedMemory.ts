import { expect } from '@playwright/test';
import { repoDockerHost } from '@rediacc/shared/config/runtime-paths';
import type { RenetFunctionsTestRunner } from './renet-functions/RenetFunctionsTestRunner';
import type { ExecResult } from './renet-functions/types';

/**
 * renet neither saves the memory of containers (CRIU) nor puts it back in this version: put back over a newer disk, it would write over what came since.
 * Every way to it is refused before anything is touched, and each refusal says what was left alone.
 * The texts are those of `private/renet/pkg/i18n/locales/en.go`, in lower case, as `getCombinedOutput` answers.
 */
const REFUSALS = {
  /** `checkpoint create` and `checkpoint restore` (checkpoint_commands.not_in_this_version) */
  checkpoint: [
    'the memory of containers is neither saved nor put back in this version',
    'nothing was changed',
  ],
  /** `backup push --checkpoint` (backup_push.checkpoint_refused) */
  push: ['the memory of the containers cannot go with a copy in this version', 'nothing was sent'],
  /** `repository fork --checkpoint` (repository_fork.checkpoint_refused) */
  fork: ['a fork cannot get the memory of its app in this version', 'nothing was made'],
  /** `repository down --checkpoint` (repository_down.checkpoint_refused) */
  down: ['the memory of the containers cannot be saved in this version', 'nothing was stopped'],
} as const;

/** renet's exit code for LICENSE_REQUIRED: a call that ends there never reached the refusal. */
const LICENSE_REQUIRED = 10;

/** The call failed, with the text that belongs to it, and not for a missing licence or a flag that renet does not know. */
export function expectMemoryRefused(
  runner: RenetFunctionsTestRunner,
  result: ExecResult,
  way: keyof typeof REFUSALS
): void {
  const output = runner.getCombinedOutput(result);
  expect(result.code, output).not.toBe(0);
  expect(result.code, output).not.toBe(LICENSE_REQUIRED);
  expect(runner.hasValidCommandSyntax(result), output).toBe(true);
  for (const text of REFUSALS[way]) expect(output).toContain(text);
}

/** Where memory lies in a volume, and where a start lays aside what an older version has left there. */
export const savedMemoryDirs = (datastorePath: string, repository: string) => {
  const valid = `${datastorePath}/mounts/${repository}/.rediacc/checkpoint`;
  return { valid, aside: `${valid}-not-used` };
};

/** Which of the two are there. The exit code of `ls` for a missing one is no failure of the probe. */
export async function savedMemoryOf(
  runner: RenetFunctionsTestRunner,
  datastorePath: string,
  repository: string
): Promise<string[]> {
  const { valid, aside } = savedMemoryDirs(datastorePath, repository);
  const found = await runner.executeViaBridge(`sudo ls -d "${valid}" "${aside}" 2>/dev/null; true`);
  return found.stdout.split('\n').filter((line) => line.trim() !== '');
}

/** Identity, start time and state of a container: all three stay the same when nobody has touched it. */
export async function containerState(
  runner: RenetFunctionsTestRunner,
  container: string,
  networkId: string | number
): Promise<string> {
  const result = await runner.executeViaBridge(
    `sudo docker -H ${repoDockerHost(networkId)} inspect --format "{{.Id}} {{.State.StartedAt}} {{.State.Status}}" ${container}`
  );
  expect(result.code, runner.getCombinedOutput(result)).toBe(0);
  return result.stdout.trim();
}

/**
 * An app that counts on its disk. It says at each start from which number it goes on, so a start from the disk shows in its log.
 * It carries the label that once let renet save its memory. The number is put in place by a rename, so a copy of the disk never holds half of it.
 */
const counterCompose = (container: string): string => `services:
  counter:
    image: alpine:3.20
    container_name: ${container}
    network_mode: host
    labels:
      - "rediacc.checkpoint=true"
    volumes:
      - ./data:/data
    command: sh -c 'i=$$(cat /data/count 2>/dev/null || echo 0); echo "start=$$i"; while true; do i=$$((i+1)); echo $$i > /data/next && mv /data/next /data/count; sleep 1; done'
`;

const COUNTER_REDIACCFILE = `up() {
    renet compose -- up -d
}

down() {
    renet compose -- down
}
`;

/** The counting app in one repository, on one network. */
export class CounterApp {
  constructor(
    private readonly runner: RenetFunctionsTestRunner,
    private readonly datastorePath: string,
    readonly repository: string,
    readonly container: string,
    readonly networkId: string | number
  ) {}

  /** The same app in a fork: the fork has the files already, and a network of its own. */
  in(repository: string, networkId: string | number): CounterApp {
    return new CounterApp(this.runner, this.datastorePath, repository, this.container, networkId);
  }

  async write(): Promise<void> {
    for (const [file, content] of [
      ['docker-compose.yml', counterCompose(this.container)],
      ['Rediaccfile', COUNTER_REDIACCFILE],
    ] as const) {
      const result = await this.runner.writeFileToRepository(
        this.repository,
        file,
        content,
        this.datastorePath
      );
      expect(result.code, this.runner.getCombinedOutput(result)).toBe(0);
    }
  }

  up(): Promise<ExecResult> {
    return this.runner.repositoryUp(this.repository, this.datastorePath, String(this.networkId));
  }

  down(): Promise<ExecResult> {
    return this.runner.repositoryDown(this.repository, this.datastorePath, String(this.networkId));
  }

  state(): Promise<string> {
    return containerState(this.runner, this.container, this.networkId);
  }

  isRunning(): Promise<boolean> {
    return this.runner.isContainerRunning(this.container, String(this.networkId));
  }

  /** The number on the disk, 0 while there is none. */
  async onDisk(): Promise<number> {
    const result = await this.runner.executeViaBridge(
      `sudo cat "${this.datastorePath}/mounts/${this.repository}/data/count" 2>/dev/null`
    );
    return Number.parseInt(result.stdout.trim(), 10) || 0;
  }

  /** Waits until the number on the disk has reached `least`, and answers it. */
  async waitFor(least: number): Promise<number> {
    await expect
      .poll(() => this.onDisk(), { timeout: 60_000, intervals: [1000] })
      .toBeGreaterThanOrEqual(least);
    return this.onDisk();
  }

  /** From which number each start of the container went on, by its log. */
  async starts(): Promise<number[]> {
    const result = await this.runner.executeViaBridge(
      `sudo docker -H ${repoDockerHost(this.networkId)} logs ${this.container} 2>/dev/null | grep -o "start=[0-9]*"`
    );
    return result.stdout
      .split('\n')
      .filter((line) => line.startsWith('start='))
      .map((line) => Number.parseInt(line.slice('start='.length), 10));
  }

  /** The number from which the last start went on. The log is there a moment after the start has answered. */
  async lastStart(): Promise<number> {
    await expect
      .poll(async () => (await this.starts()).length, { timeout: 30_000, intervals: [1000] })
      .toBeGreaterThan(0);
    return (await this.starts()).at(-1) ?? -1;
  }
}
