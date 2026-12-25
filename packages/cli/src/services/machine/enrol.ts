/**
 * First-contact enrolment of a machine (agent/plans/PLAN-machine-access-approvals.md, MA15, ruling R10).
 *
 * One command logs in once with a password, installs the org's trust line through renet
 * (`renet sshca install --notice-file -`, the signed notice on stdin), records the host key, and
 * forgets the password. The password is a sensitive field: it arrives through a take-once seam (the
 * command's environment variable or hidden prompt; a second take yields nothing and the command runs nothing), it is held in one
 * local for the length of the login, and it never reaches a log line, an error message or the result.
 *
 * The command is for owners and admins. Anyone else raises an approval and the run ends pending.
 *
 * Every effect is a dependency, so the flow is testable without a machine.
 */

import { requireMemberPasses } from '@rediacc/shared/ssh-ca';

/** Roles that may enrol directly. */
const DIRECT_ROLES: ReadonlySet<string> = new Set(['owner', 'admin']);

/** Roles that raise an approval instead. */
const APPROVAL_ROLES: ReadonlySet<string> = new Set(['member']);

/** The message of the refusal for a role that neither enrols nor raises. */
export const ENROL_NOT_ALLOWED = 'enrolling a machine is for owners and admins';

export type EnrolRole = 'owner' | 'admin' | 'member';

export interface EnrolInput {
  machine: string;
  host: string;
  port: number;
  /** The first-contact login, `root` by ruling R10. */
  user: string;
  role: EnrolRole;
}

/** A password taken once (environment variable or prompt), or the refusal of the take. */
export type PasswordTake = { ok: true; value: string } | { ok: false; message: string };

export interface EnrolSession {
  exec(command: string, stdin?: string): Promise<{ code: number; stdout: string; stderr: string }>;
  close(): void;
}

export interface EnrolDeps {
  /** Take the password handle once. */
  takePassword(): PasswordTake;
  /** Read the machine's host key lines (known_hosts form). */
  scanHostKey(host: string, port: number): Promise<string>;
  /** Pin the host key lines on the machine's config entry. */
  recordHostKey(machine: string, lines: string): Promise<void>;
  /** The org's signed notice, as the renet installer reads it. */
  fetchNotice(): Promise<string>;
  /** Open the one password login. */
  connect(
    target: { host: string; port: number; user: string },
    password: string
  ): Promise<EnrolSession>;
  /** Raise the approval a non-admin needs. */
  raiseApproval(input: EnrolInput): Promise<{ requestId: string }>;
  log(line: string): void;
}

export type EnrolResult =
  { status: 'enrolled'; machine: string } | { status: 'pending'; requestId: string };

/** The remote command: the installer reads the signed notice from stdin. */
export function renetTrustInstallCommand(): string {
  return 'sudo renet sshca install --notice-file -';
}

/** A message with every occurrence of the password removed. */
function scrub(message: string, password: string): string {
  return password === '' ? message : message.split(password).join('[redacted]');
}

async function install(
  deps: EnrolDeps,
  input: EnrolInput,
  password: string,
  notice: string
): Promise<void> {
  const session = await deps.connect(
    { host: input.host, port: input.port, user: input.user },
    password
  );
  try {
    const result = await session.exec(renetTrustInstallCommand(), notice);
    if (result.code !== 0) {
      throw new Error(
        `renet sshca install exited ${result.code}: ${result.stderr.trim() || result.stdout.trim()}`
      );
    }
  } finally {
    session.close();
  }
}

/** Enrol one machine; see the file header. */
export async function enrolMachine(deps: EnrolDeps, input: EnrolInput): Promise<EnrolResult> {
  // Before the password is asked for and before an approval is raised: there is no trust line to install.
  requireMemberPasses();
  if (APPROVAL_ROLES.has(input.role)) {
    const { requestId } = await deps.raiseApproval(input);
    deps.log(`enrolling ${input.machine} needs an approval; request ${requestId} is pending`);
    return { status: 'pending', requestId };
  }
  if (!DIRECT_ROLES.has(input.role)) throw new Error(ENROL_NOT_ALLOWED);

  const taken = deps.takePassword();
  if (!taken.ok) throw new Error(taken.message);
  let password: string | undefined = taken.value;
  try {
    const hostKey = await deps.scanHostKey(input.host, input.port);
    const notice = await deps.fetchNotice();
    await install(deps, input, password, notice);
    await deps.recordHostKey(input.machine, hostKey);
    deps.log(`enrolled ${input.machine}`);
    return { status: 'enrolled', machine: input.machine };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(scrub(message, password ?? ''));
  } finally {
    password = undefined;
  }
}
