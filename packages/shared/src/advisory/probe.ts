/**
 * The probe spec (PLAN-ai-security-fixes-mobile Design F8): the data an exposure check runs inside
 * customer containers, with no model call. Five kinds, each a strict object whose every string is
 * an enum, a bounded name or a pattern that is matched, never executed:
 *
 * - `binary-version`: an allowlisted binary with one allowlisted version flag, and a pattern that
 *   extracts the version from its output.
 * - `package-version`: one package read from the dpkg, apk or rpm database.
 * - `image-env`: one image environment variable (distroless images carry the version there).
 * - `config-match`: a pattern searched in one file under an allowlisted root; it decides whether
 *   the vulnerable trigger is configured.
 * - `exposure`: published ports and Traefik routers; it decides whether the container is reachable.
 *
 * No kind can carry a shell command, and a spec holds at most `PROBE_SPEC_MAX` probes.
 */
import { z } from 'zod';

export const PROBE_SPEC_MAX = 16;

export const PROBE_KINDS = [
  'binary-version',
  'package-version',
  'image-env',
  'config-match',
  'exposure',
] as const;
export type ProbeKind = (typeof PROBE_KINDS)[number];

/** Binaries a `binary-version` probe may run; a shell, an interpreter's eval flag or a downloader is not here. */
export const PROBE_BINARIES = [
  'nginx',
  'openssl',
  'php',
  'php-fpm',
  'node',
  'python3',
  'postgres',
  'psql',
  'redis-server',
  'traefik',
  'git',
  'httpd',
  'apache2',
  'mysqld',
  'mariadbd',
  'java',
  'ruby',
  'ldd',
  'dockerd',
  'caddy',
  'haproxy',
  'memcached',
  'mongod',
  'sshd',
] as const;

/** The only arguments a `binary-version` probe may pass: one version flag, or the `version` subcommand. */
export const PROBE_VERSION_ARGS = ['--version', '-version', '-v', '-V', 'version'] as const;

/**
 * The binaries that have a `version` subcommand. An interpreter given a bare `version` runs a script
 * of that name from the working directory (`node version`, `python3 version`, `php version`,
 * `ruby version`) or loads a class of that name (`java version`), so the subcommand form is refused
 * for every binary outside this list (review 3b02c517.1).
 */
export const PROBE_VERSION_SUBCOMMAND_BINARIES = ['traefik', 'caddy', 'git'] as const;

/** Roots a `config-match` probe may read under. */
export const PROBE_CONFIG_ROOTS = [
  '/etc',
  '/usr/local/etc',
  '/opt',
  '/usr/share',
  '/var/www',
] as const;

export const PACKAGE_MANAGERS = ['dpkg', 'apk', 'rpm'] as const;

/** A lowercase slug naming a component of the advisory taxonomy (`nginx`, `openssl`, `docker-engine`). */
export const componentIdSchema = z
  .string()
  .regex(/^[a-z0-9][a-z0-9.+-]{0,63}$/, 'component ids are lowercase slugs');

/** A pattern matched against probe output or file content; it must compile and is never executed. */
const matchPatternSchema = z
  .string()
  .min(1)
  .max(256)
  .refine((p) => {
    try {
      new RegExp(p);
      return true;
    } catch {
      return false;
    }
  }, 'the pattern does not compile');

const probeBase = {
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,31}$/),
  component: componentIdSchema,
};

const binaryVersionProbeSchema = z
  .strictObject({
    ...probeBase,
    kind: z.literal('binary-version'),
    binary: z.enum(PROBE_BINARIES),
    arg: z.enum(PROBE_VERSION_ARGS),
    /** Group 1 of the first match is the version. */
    match: matchPatternSchema,
  })
  .refine(
    (p) =>
      p.arg !== 'version' ||
      (PROBE_VERSION_SUBCOMMAND_BINARIES as readonly string[]).includes(p.binary),
    { path: ['arg'], message: 'the version subcommand is only for binaries that have one' }
  );

const packageVersionProbeSchema = z.strictObject({
  ...probeBase,
  kind: z.literal('package-version'),
  manager: z.enum(PACKAGE_MANAGERS),
  package: z.string().regex(/^[a-z0-9][a-z0-9+._-]{0,127}$/),
});

const imageEnvProbeSchema = z.strictObject({
  ...probeBase,
  kind: z.literal('image-env'),
  variable: z.string().regex(/^[A-Z_][A-Z0-9_]{0,63}$/),
  match: matchPatternSchema,
});

/** A relative path under the root: no leading slash, no `..` segment, no shell metacharacter. */
const relativeConfigPath = z
  .string()
  .regex(/^[A-Za-z0-9._-]+(?:\/[A-Za-z0-9._-]+)*$/)
  .max(256)
  .refine((p) => !p.split('/').some((s) => s === '..' || s === '.'), 'no . or .. segments');

const configMatchProbeSchema = z.strictObject({
  ...probeBase,
  kind: z.literal('config-match'),
  root: z.enum(PROBE_CONFIG_ROOTS),
  path: relativeConfigPath,
  pattern: matchPatternSchema,
});

const exposureProbeSchema = z.strictObject({
  ...probeBase,
  kind: z.literal('exposure'),
  /** Container ports whose publication makes the component reachable; empty means any published port. */
  ports: z.array(z.number().int().min(1).max(65535)).max(16),
  /** Whether a Traefik router on the container counts as reachable. */
  traefik: z.boolean(),
});

export const probeSchema = z.discriminatedUnion('kind', [
  binaryVersionProbeSchema,
  packageVersionProbeSchema,
  imageEnvProbeSchema,
  configMatchProbeSchema,
  exposureProbeSchema,
]);
type Probe = z.infer<typeof probeSchema>;

export type { Probe };

/** The schema of each kind, for tests and for tooling that walks every kind. */
export const PROBE_KIND_SCHEMAS = {
  'binary-version': binaryVersionProbeSchema,
  'package-version': packageVersionProbeSchema,
  'image-env': imageEnvProbeSchema,
  'config-match': configMatchProbeSchema,
  exposure: exposureProbeSchema,
} as const satisfies Record<ProbeKind, z.ZodType>;

export const probeSpecSchema = z
  .strictObject({
    version: z.literal(1),
    probes: z.array(probeSchema).min(1).max(PROBE_SPEC_MAX),
  })
  .refine((s) => new Set(s.probes.map((p) => p.id)).size === s.probes.length, {
    message: 'probe ids are unique within a spec',
    path: ['probes'],
  });
type ProbeSpec = z.infer<typeof probeSpecSchema>;

export type { ProbeSpec };

/** The verdict of one container against one advisory (Design F8); unknown is never shown as safe. */
export const PROBE_VERDICTS = [
  'exposed',
  'vulnerable-unreachable',
  'unaffected',
  'unknown',
] as const;
export type ProbeVerdict = (typeof PROBE_VERDICTS)[number];
