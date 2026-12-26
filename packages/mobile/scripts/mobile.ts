/**
 * `npx tsx packages/mobile/scripts/mobile.ts <platform> <action> [flags]`: builds and tests the store app (packages/mobile).
 *
 *   android debug              debug APK  -> android/app/build/outputs/apk/debug/app-debug.apk
 *   android bundle --unsigned  unsigned AAB -> android/app/build/outputs/bundle/release/app-release.aab
 *   android test               JVM unit tests of the native code (the app and the test credential provider)
 *   android e2e [--keep]       debug APK + test provider APK, then the Maestro flows on this host's emulator
 *                              (scripts/android-e2e.ts); --keep leaves the emulator and servers up until Ctrl-C
 *   ios sim                    simulator .app -> ios/build/sim/App.app (macOS)
 *   ios archive --unsigned     unsigned .xcarchive -> ios/build/App.xcarchive (macOS)
 *
 * Every Android step runs on the pinned toolchain (`.devcontainer/toolchain.env`, installed by
 * `MOBILE_TOOLCHAIN=1 ./run.sh setup`); its exports come from `rediacc_ci.setup.mobile_toolchain env`, so nothing
 * here names a version. Signing is never done here: release signing keys are the operator's.
 */

import { type SpawnSyncOptions, spawnSync } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runAndroidE2e } from './android-e2e.js';

export const PKG = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const REPO = resolve(PKG, '..', '..');

export const OUTPUTS = {
  apk: join(PKG, 'android/app/build/outputs/apk/debug/app-debug.apk'),
  aab: join(PKG, 'android/app/build/outputs/bundle/release/app-release.aab'),
  providerApk: join(PKG, 'android/test-provider/build/outputs/apk/debug/test-provider-debug.apk'),
  iosApp: join(PKG, 'ios/build/sim/App.app'),
  iosArchive: join(PKG, 'ios/build/App.xcarchive'),
} as const;

const USAGE = `usage: npx tsx packages/mobile/scripts/mobile.ts android debug|bundle --unsigned|test|e2e
       npx tsx packages/mobile/scripts/mobile.ts ios sim|archive --unsigned`;

export class MobileError extends Error {}

export function run(cmd: string, args: string[], opts: SpawnSyncOptions = {}): void {
  const res = spawnSync(cmd, args, { stdio: 'inherit', ...opts });
  if (res.error) throw new MobileError(`${cmd}: ${res.error.message}`);
  if (res.status !== 0)
    throw new MobileError(`${cmd} ${args.join(' ')} exited ${res.status ?? res.signal}`);
}

/** The pinned toolchain's environment: the `export K=V` lines of mobile_toolchain env, with $PATH expanded. */
export function toolchainEnv(): NodeJS.ProcessEnv {
  const res = spawnSync('python3', ['-m', 'rediacc_ci.setup.mobile_toolchain', 'env'], {
    cwd: REPO,
    env: { ...process.env, PYTHONPATH: join(REPO, '.ci') },
    encoding: 'utf8',
  });
  if (res.status !== 0) {
    throw new MobileError(
      `the mobile toolchain is not installed (run MOBILE_TOOLCHAIN=1 ./run.sh setup): ${res.stderr.trim()}`
    );
  }
  return parseExports(res.stdout, process.env);
}

export function parseExports(text: string, base: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base };
  for (const line of text.split('\n')) {
    const m = /^export ([A-Z_][A-Z0-9_]*)=(.*)$/.exec(line.trim());
    if (!m) continue;
    const [, key, value] = m as unknown as [string, string, string];
    env[key] = shellValue(value, base.PATH ?? '');
  }
  return env;
}

/** One shell word as `shlex.quote` and `"$PATH"` spell it: single quotes are literal, $PATH expands everywhere else. */
function shellValue(word: string, path: string): string {
  return word.replace(/'([^']*)'|"([^"]*)"|([^'"]+)/g, (_all, single, double, bare) =>
    single === undefined ? (double ?? bare).replaceAll('$PATH', () => path) : single
  );
}

function buildWeb(platform: 'android' | 'ios'): void {
  run('node', ['scripts/build-www.mjs'], { cwd: PKG });
  run('npx', ['cap', 'sync', platform], { cwd: PKG });
}

function gradle(env: NodeJS.ProcessEnv, tasks: string[]): void {
  run('gradle', ['--no-daemon', '--console=plain', '-p', join(PKG, 'android'), ...tasks], { env });
}

export function requireOutput(path: string): void {
  if (!existsSync(path)) throw new MobileError(`expected build output is missing: ${path}`);
  const st = statSync(path);
  if (st.isFile() && st.size === 0) throw new MobileError(`build output is empty: ${path}`);
  console.log(`built ${path}`);
}

function android(action: string | undefined, flags: string[]): Promise<number> | number {
  const env = toolchainEnv();
  switch (action) {
    case 'debug':
      buildWeb('android');
      gradle(env, [':app:assembleDebug']);
      requireOutput(OUTPUTS.apk);
      return 0;
    case 'bundle':
      if (!flags.includes('--unsigned')) {
        throw new MobileError(
          'only `android bundle --unsigned` exists here: signing keys stay with the operator'
        );
      }
      buildWeb('android');
      gradle(env, [':app:bundleRelease']);
      requireOutput(OUTPUTS.aab);
      return 0;
    case 'test':
      // `cap sync` writes the git-ignored capacitor-cordova-android-plugins project that every Gradle task configures.
      buildWeb('android');
      gradle(env, [':app:testDebugUnitTest', ':test-provider:testDebugUnitTest']);
      return 0;
    case 'e2e':
      buildWeb('android');
      gradle(env, [':app:assembleDebug', ':test-provider:assembleDebug']);
      requireOutput(OUTPUTS.apk);
      requireOutput(OUTPUTS.providerApk);
      return runAndroidE2e({
        repo: REPO,
        pkg: PKG,
        env,
        appApk: OUTPUTS.apk,
        providerApk: OUTPUTS.providerApk,
        keep: flags.includes('--keep'),
      });
    default:
      throw new MobileError(USAGE);
  }
}

function ios(action: string | undefined, flags: string[]): void {
  if (process.platform !== 'darwin')
    throw new MobileError('iOS builds need macOS and Xcode (ci-mobile-ios.yml)');
  const project = join(PKG, 'ios/App/App.xcodeproj');
  const common = ['-project', project, '-scheme', 'App', '-configuration'];
  switch (action) {
    case 'sim':
      buildWeb('ios');
      run('xcodebuild', [
        ...common,
        'Debug',
        '-sdk',
        'iphonesimulator',
        '-destination',
        'generic/platform=iOS Simulator',
        '-derivedDataPath',
        join(PKG, 'ios/build/derived'),
        `CONFIGURATION_BUILD_DIR=${join(PKG, 'ios/build/sim')}`,
        'CODE_SIGNING_ALLOWED=NO',
        'build',
      ]);
      requireOutput(OUTPUTS.iosApp);
      return;
    case 'archive':
      if (!flags.includes('--unsigned')) {
        throw new MobileError(
          'only `ios archive --unsigned` exists here: signing identities stay with the operator'
        );
      }
      buildWeb('ios');
      run('xcodebuild', [
        ...common,
        'Release',
        '-sdk',
        'iphoneos',
        '-destination',
        'generic/platform=iOS',
        '-archivePath',
        OUTPUTS.iosArchive,
        '-derivedDataPath',
        join(PKG, 'ios/build/derived'),
        'CODE_SIGNING_ALLOWED=NO',
        'CODE_SIGNING_REQUIRED=NO',
        'CODE_SIGN_IDENTITY=',
        'archive',
      ]);
      requireOutput(OUTPUTS.iosArchive);
      return;
    default:
      throw new MobileError(USAGE);
  }
}

export async function main(argv: string[]): Promise<number> {
  const [platform, action, ...flags] = argv;
  try {
    if (platform === 'android') return await android(action, flags);
    if (platform === 'ios') {
      ios(action, flags);
      return 0;
    }
    throw new MobileError(USAGE);
  } catch (err) {
    console.error(err instanceof MobileError ? err.message : err);
    return 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  void main(process.argv.slice(2)).then((code) => process.exit(code));
}
