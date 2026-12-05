import { type ChildProcess, execFile, spawn } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { getRenetBinaryPath } from "./renetPath";

const execFileAsync = promisify(execFile);

/**
 * Resolve the dev renet binary the CLI should deploy to the fleet, robustly.
 * The pin MUST land or the CLI resolves the host's production /usr/bin/renet
 * and deploys it fleet-wide, stripping the bridge surfaces (functions/kube/
 * ops) the very suite then queries — a bug that hid behind three different
 * failed resolution attempts (__dirname under Playwright's transform, a PATH
 * prepend the spawned CLI never honored, and the provisioning resolver's
 * fallback which points one directory too shallow). So try every channel and
 * verify the file exists:
 *   1. the harness's own resolver (correct when its singleton is initialized);
 *   2. an explicit RENET_BINARY_PATH (rdc.sh / CI export);
 *   3. walk up from cwd AND __dirname to <root>/private/renet/bin/renet.
 * Returns undefined only when none exist (CI / SEA), where the pin is moot.
 */
function resolveDevRenet(): string | undefined {
  const candidates: string[] = [];
  try {
    candidates.push(getRenetBinaryPath());
  } catch {
    // resolver not initialized in this process — fall through
  }
  if (process.env.RENET_BINARY_PATH)
    candidates.push(process.env.RENET_BINARY_PATH);
  for (const start of [process.cwd(), __dirname]) {
    let dir = start;
    for (let i = 0; i < 8; i++) {
      candidates.push(path.join(dir, "private", "renet", "bin", "renet"));
      const parent = path.dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }
  return candidates.find((c) => c && existsSync(c));
}

/**
 * CliRunner — the e2e harness's FIRST rdc-driving surface.
 *
 * Every existing suite goes through RenetFunctionsTestRunner (SSH → `sudo renet …`). The
 * two-VM `repo migrate` routing family, however, is CLI logic (config placement
 * rewrite, `config reconcile`) that renet-side tests structurally cannot cover
 * (07 §1-9). CliRunner shells the real `rdc` binary so suite 23 can drive it; it
 * is also the interface point the future examples program (07 §1-5) reuses.
 *
 * Config isolation (07 §2, the verified footgun): every invocation carries
 * `--config e2e-cli` so nothing ever touches the developer's real default config
 * (`config init` WITHOUT a name merges into ~/.config/rediacc/rediacc.json).
 */
export interface CliResult {
  code: number;
  stdout: string;
  stderr: string;
}

/** The isolated e2e config namespace — NEVER the user's default config. */
const E2E_CLI_CONFIG = "e2e-cli";

/** Knobs a suite may need. Every default reproduces the original behaviour. */
export interface CliRunnerOptions {
  /**
   * Config namespace, default `e2e-cli`. A second suite running against the
   * same fleet needs its OWN namespace: the config records machine placement
   * and host keys, and two suites sharing one file interleave their
   * mutations.
   */
  readonly configName?: string;
  /** Extra environment for the spawned CLI (e.g. REDIACC_ALLOW_CLUSTER_OPS). */
  readonly env?: NodeJS.ProcessEnv;
}

export class CliRunner {
  private constructor(
    private readonly bin: string,
    private readonly binPrefixArgs: string[],
    private readonly env: NodeJS.ProcessEnv,
    /** Absolute dev renet to pin into the config (undefined in CI / SEA). */
    private readonly devRenetPath?: string,
    private readonly configName: string = E2E_CLI_CONFIG,
  ) {}

  /** Path of an isolated e2e config file. */
  private static configFilePath(configName: string = E2E_CLI_CONFIG): string {
    return path.join(os.homedir(), ".config", "rediacc", `${configName}.json`);
  }

  /**
   * Resolve the CLI. CI installs it globally (rediacc_ci.setup.install_cli_global runs in
   * every e2e job), so prefer `rdc` on PATH there (GITHUB_ACTIONS); anywhere else use the
   * built bundle via node. `E2E_CLI_BIN` overrides both.
   */
  static create(options: CliRunnerOptions = {}): CliRunner {
    const configName = options.configName ?? E2E_CLI_CONFIG;
    const env: NodeJS.ProcessEnv = {
      ...process.env,
      // Non-interactive: never prompt for confirmation or the master password.
      REDIACC_YES: "1",
      REDIACC_MASTER_PASSWORD:
        process.env.REDIACC_MASTER_PASSWORD ?? "e2e-cli-master",
      // A development build (0.0.0-dev: the checkout's bundle, the usual e2e CLI) holds the machine's renet unless REDIACC_NO_PROVISION=0 (renet-upload-decision.ts renetHold). A release build (an `E2E_CLI_BIN` or PATH `rdc` that is not 0.0.0-dev) has no development hold, so '0' only overrides an inherited REDIACC_NO_PROVISION=1 for it. The harness setup deploys this run's renet (a per-run licence key) to the fleet, and a CLI that kept an older machine renet failed LICENSE_REQUIRED against the rebuilt one; '0' lets the CLI converge the machine on the renet it was pinned to below.
      REDIACC_NO_PROVISION: "0",
      ...options.env,
    };

    if (process.env.E2E_CLI_BIN) {
      return new CliRunner(
        process.env.E2E_CLI_BIN,
        [],
        env,
        undefined,
        configName,
      );
    }

    // Pin the DEV renet for the CLI's REMOTE provisioning (REDIACC_NO_PROVISION=0 above is what lets a development build provision at all). The CLI resolves its local renet from config.renetPath (default the bare name `renet`, a PATH lookup). On a dev box PATH finds /usr/bin/renet — the HOST'S installed PRODUCTION build — and the CLI's first machine connection DEPLOYS that into the fleet's install slot, silently replacing the dev renet the harness setup put
    // there and breaking every bridge surface the production build lacks (found live: `functions` vanished fleet-wide right after
    // suite 23's own preflight; both binaries report 0.0.0-dev so the version
    // guard never rejects the downgrade). The pin is an ABSOLUTE config.renetPath (written by initConfig): resolveRenetPath uses an
    // absolute existing path DIRECTLY, no PATH lookup to lose; the PATH prepend
    // is belt-and-suspenders.
    //
    // Resolved BEFORE the CI branch on purpose: the harness sets CI=true in
    // .env to make Playwright behave CI-like locally, which used to route into the CI branch WITHOUT the pin — so a local run kept deploying the host's production renet. resolveDevRenet returns undefined when no dev binary exists (real CI / SEA), making the pin a safe no-op there.
    const devRenetPath = resolveDevRenet();
    if (devRenetPath) {
      env.PATH = `${path.dirname(devRenetPath)}${path.delimiter}${env.PATH ?? ""}`;
    }

    // GITHUB_ACTIONS, not CI: the generated .env carries CI=true for every local run too (create_e2e_env), and keying on it sent a local run to whatever stale `rdc` the PATH held (a 1.3.12 without `--at`) instead of this checkout's bundle. Only a runner that ran install_cli_global has a PATH `rdc` built from this commit.
    if (process.env.GITHUB_ACTIONS === "true") {
      return new CliRunner("rdc", [], env, devRenetPath, configName);
    }
    // packages/e2e-tests/src/utils -> packages/cli/dist/cli-bundle.cjs
    const bundle = path.resolve(__dirname, "../../../cli/dist/cli-bundle.cjs");
    return new CliRunner(
      process.execPath,
      [bundle],
      env,
      devRenetPath,
      configName,
    );
  }

  /** Spawn the CLI with the given argv verbatim (no --config injected). */
  private async exec(args: string[]): Promise<CliResult> {
    try {
      const { stdout, stderr } = await execFileAsync(
        this.bin,
        [...this.binPrefixArgs, ...args],
        {
          env: this.env,
          maxBuffer: 32 * 1024 * 1024,
        },
      );
      return { code: 0, stdout, stderr };
    } catch (err) {
      const e = err as { code?: number; stdout?: string; stderr?: string };
      return {
        code: typeof e.code === "number" ? e.code : 1,
        stdout: e.stdout ?? "",
        stderr: e.stderr ?? "",
      };
    }
  }

  /**
   * Start `rdc --config <namespace> <args>` and hand back the live process, for a command that
   * must keep running (an `rdc serve` executor) where run() waits for exit. Same binary, prefix and
   * environment as run(); an `undefined` value in envOverrides removes that variable.
   */
  spawn(args: string[], envOverrides: NodeJS.ProcessEnv = {}): ChildProcess {
    const env: NodeJS.ProcessEnv = { ...this.env, ...envOverrides };
    for (const [key, value] of Object.entries(env))
      if (value === undefined) delete env[key];
    return spawn(
      this.bin,
      [...this.binPrefixArgs, "--config", this.configName, ...args],
      {
        env,
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
  }

  /** Run `rdc --config <namespace> <args>`. */
  run(args: string[]): Promise<CliResult> {
    return this.exec(["--config", this.configName, ...args]);
  }

  /**
   * Run `rdc --config <namespace> <args>` with `input` on its stdin, for a value that must not ride
   * argv (a private key: argv shows in the local and remote process lists, stdin does not).
   */
  runWithInput(args: string[], input: string): Promise<CliResult> {
    return new Promise((resolve) => {
      const child = spawn(
        this.bin,
        [...this.binPrefixArgs, "--config", this.configName, ...args],
        {
          env: this.env,
          stdio: ["pipe", "pipe", "pipe"],
        },
      );
      let stdout = "";
      let stderr = "";
      child.stdout.on("data", (d: Buffer) => {
        stdout += d.toString();
      });
      child.stderr.on("data", (d: Buffer) => {
        stderr += d.toString();
      });
      child.on("error", (err) =>
        resolve({ code: 1, stdout, stderr: `${stderr}${err.message}` }),
      );
      child.on("close", (code) => resolve({ code: code ?? 1, stdout, stderr }));
      // A child that exits before reading its stdin (a bad machine name) breaks the pipe: EPIPE lands here, and the 'close' above carries the exit code.
      child.stdin.on("error", (err: NodeJS.ErrnoException) => {
        if (err.code !== "EPIPE") {
          // Settle first (the later 'close' is then ignored), then stop the child so it does not outlive the run.
          resolve({ code: 1, stdout, stderr: `${stderr}${err.message}` });
          child.kill();
        }
      });
      child.stdin.end(input);
    });
  }

  /** The config namespace this runner drives (for messages and file reads). */
  get config(): string {
    return this.configName;
  }

  /** Absolute path of this runner's config file. */
  get configPath(): string {
    return CliRunner.configFilePath(this.configName);
  }

  /** Run with the global `-o json` output format and JSON.parse stdout. */
  async runJson<T = unknown>(
    args: string[],
  ): Promise<{ result: CliResult; json: T | undefined }> {
    const result = await this.run(["-o", "json", ...args]);
    let json: T | undefined;
    try {
      json = JSON.parse(result.stdout.trim()) as T;
    } catch {
      json = undefined;
    }
    return { result, json };
  }

  /**
   * Delete the isolated e2e-cli config file. The config is FLEET-scoped, not
   * immortal: machine entries record the fleet's SSH host keys at add time, and
   * an `ops down`/`ops up` re-mints them — a config surviving the reset makes
   * every later connection fail host-key verification (found live: suite 23's
   * preflight red while the bridge-side probes were green). Callers recreate
   * from scratch each run; registration is cheap.
   */
  static async resetConfig(configName: string = E2E_CLI_CONFIG): Promise<void> {
    await rm(CliRunner.configFilePath(configName), { force: true });
  }

  /**
   * Create the isolated e2e-cli config (positional name — `config init` takes a
   * positional, NOT --name). Callers run resetConfig() first: a config outliving
   * the fleet is stale, not reusable, so an existing name is a failure here.
   *
   * Throws unless `config init` exits 0, with its stderr tail: a refused init
   * writes nothing, and the renetPath pin below then died with a bare ENOENT on
   * the config file (vm:check 2026-11-27, item #e7bba8d5: POLICY_UNJUDGED).
   */
  async initConfig(sshKeyPath: string): Promise<CliResult> {
    const result = await this.exec([
      "--config",
      this.configName,
      "config",
      "init",
      this.configName,
      "--ssh-key",
      sshKeyPath,
    ]);
    if (result.code !== 0) {
      throw new Error(
        `rdc config init ${this.configName} exited ${result.code}: ${result.stderr.slice(-800)}`,
      );
    }
    // Pin the dev renet as an ABSOLUTE top-level renetPath (host-local field, unencrypted per config sensitivity rules) so the CLI never PATH-guesses and downgrades the fleet to the host's production binary. See create().
    if (this.devRenetPath) {
      const file = CliRunner.configFilePath(this.configName);
      const cfg = JSON.parse(readFileSync(file, "utf8")) as {
        renetPath?: string;
      };
      cfg.renetPath = this.devRenetPath;
      writeFileSync(file, `${JSON.stringify(cfg, null, 2)}\n`);
    }
    return result;
  }

  /** Register a machine in the e2e-cli config (`machine add <name> --ip --user`). */
  addMachine(
    name: string,
    ip: string,
    user: string,
    port = "22",
  ): Promise<CliResult> {
    return this.run([
      "machine",
      "add",
      name,
      "--ip",
      ip,
      "--user",
      user,
      "--port",
      port,
    ]);
  }
}
