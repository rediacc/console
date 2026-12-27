/**
 * OpenSSH in one container of its own, for the first login of a new server: several sshd on several
 * ports, each with the settings of one case, and the users those cases need. Only 127.0.0.1 reaches it.
 *
 * The base image is the one of the CLI's own container (packages/cli/Dockerfile.native), so its pin moves
 * with that file. Passwords are made per run and go in through stdin, never through an argument.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const CLI_DOCKERFILE = fileURLToPath(new URL('../../../../Dockerfile.native', import.meta.url));

/** The cases, each with the sshd settings that make it. */
const SERVERS = {
  /** What a provider hands out: root and a password. */
  plain: ['PasswordAuthentication yes', 'KbdInteractiveAuthentication no', 'UsePAM no'],
  keysOnly: ['PasswordAuthentication no', 'KbdInteractiveAuthentication no', 'UsePAM no'],
  keyboardOnly: ['PasswordAuthentication no', 'KbdInteractiveAuthentication yes', 'UsePAM yes'],
  pam: ['PasswordAuthentication yes', 'KbdInteractiveAuthentication no', 'UsePAM yes'],
  refusesKeys: [
    'PasswordAuthentication yes',
    'KbdInteractiveAuthentication no',
    'UsePAM no',
    'PubkeyAcceptedAlgorithms ecdsa-sha2-nistp521',
  ],
} as const;
export type ServerName = keyof typeof SERVERS;

export const USERS = ['root', 'sudofree', 'sudoasks', 'expired'] as const;
export type UserName = (typeof USERS)[number];

export interface SshdContainer {
  port(server: ServerName): number;
  password: string;
  /** Run a script as root in the container. */
  sh(script: string, stdin?: string): string;
  log(server: ServerName): string;
  remove(): void;
}

const docker = (args: string[], input?: string): string =>
  execFileSync('docker', args, {
    encoding: 'utf8',
    input,
    stdio: ['pipe', 'pipe', 'pipe'],
    timeout: 180_000,
  });

/**
 * The tag is made from the recipe, so an image that is there is the one of this recipe and nothing is asked of a registry.
 * A build asks the registry about the base image each time, also when nothing has changed.
 */
function buildImage(): string {
  const from = /^ARG ALPINE_IMAGE=(alpine:\S+)/m.exec(readFileSync(CLI_DOCKERFILE, 'utf8'))?.[1];
  if (!from) throw new Error(`${CLI_DOCKERFILE} names no alpine image`);
  const recipe = `FROM ${from}\nRUN apk add --no-cache openssh-server-pam openssh-keygen sudo shadow linux-pam\n`;
  const tag = `rdc-first-login-sshd:${createHash('sha256').update(recipe).digest('hex').slice(0, 12)}`;
  const there = spawnSync('docker', ['image', 'inspect', tag], { timeout: 20_000 }).status === 0;
  if (!there) docker(['build', '-q', '-t', tag, '-'], recipe);
  return tag;
}

const SETUP = `set -e
ssh-keygen -q -t ed25519 -N '' -f /etc/ssh/ssh_host_ed25519_key
ssh-keygen -q -t rsa -b 2048 -N '' -f /etc/ssh/ssh_host_rsa_key
IFS= read -r password
for user in sudofree sudoasks expired; do adduser -D -s /bin/sh "$user"; done
for user in root sudofree sudoasks expired; do echo "$user:$password"; done | chpasswd 2>/dev/null
chage -d 0 expired
echo 'sudofree ALL=(ALL) NOPASSWD: ALL' > /etc/sudoers.d/free
echo 'sudoasks ALL=(ALL) ALL' > /etc/sudoers.d/asks
`;

// Without `PerSourcePenalties no` OpenSSH 9.8 and later drops every connection of an address after a few failures, and the cases of this file all come from one address.
const START = Object.entries(SERVERS)
  .map(
    ([name, settings], i) =>
      `printf '%s\\n' 'Port ${2201 + i}' 'PermitRootLogin yes' 'PerSourcePenalties no' 'LogLevel VERBOSE' 'PidFile none' ${settings.map((s) => `'${s}'`).join(' ')} > /etc/ssh/${name}.conf
/usr/sbin/sshd.pam -f /etc/ssh/${name}.conf -E /var/log/${name}.log`
  )
  .join('\n');

export const hasDocker = (): boolean =>
  spawnSync('docker', ['version', '--format', '{{.Server.Version}}'], { timeout: 20_000 })
    .status === 0;

export function startSshdContainer(): SshdContainer {
  const image = buildImage();
  const name = `rdc-first-login-${randomBytes(6).toString('hex')}`;
  const names = Object.keys(SERVERS);
  const publish = names.flatMap((_, i) => ['-p', `127.0.0.1::${2201 + i}`]);
  const sh = (script: string, stdin = '') =>
    docker(['exec', '-i', name, 'sh', '-c', script], stdin);
  const remove = () => void spawnSync('docker', ['rm', '-f', name], { timeout: 60_000 });
  const password = `pw-${randomBytes(12).toString('hex')}`;
  docker(['run', '-d', '--rm', '--name', name, ...publish, image, 'sleep', '1800']);
  try {
    sh(SETUP, `${password}\n`);
    sh(START);
    const ports = Object.fromEntries(
      names.map((server, i) => [
        server,
        Number(
          docker(['port', name, String(2201 + i)])
            .trim()
            .split(':')
            .pop()
        ),
      ])
    );
    return {
      port: (server) => ports[server],
      password,
      sh,
      log: (server) => sh(`cat /var/log/${server}.log`),
      remove,
    };
  } catch (error) {
    remove();
    throw error;
  }
}
