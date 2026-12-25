/**
 * Whether member passes signed by an organization's authority are offered in this version. They are not: no page and
 * no command makes an authority, seals it to another admin or signs a pass, and the account server takes none of the
 * three. An authority that exists stays readable and can be cut off, and passes signed before run to their end.
 *
 * One answer for the portal, the account server and rdc, so that they never differ.
 */
export function memberPassesOffered(): boolean {
  return false;
}

/** The code of a refused write, for a page that was loaded before. */
export const MEMBER_PASSES_UNAVAILABLE = 'ssh_passes_unavailable';

/** Said by the account server and rdc; the portal has it in its languages. */
export const MEMBER_PASSES_UNAVAILABLE_TEXT =
  'SSH passes signed by an organization authority are not available in this version.';

/** Thrown before anything is signed or sealed. */
export class MemberPassesUnavailableError extends Error {
  readonly code = MEMBER_PASSES_UNAVAILABLE;
  constructor() {
    super(MEMBER_PASSES_UNAVAILABLE_TEXT);
    this.name = 'MemberPassesUnavailableError';
  }
}

export function requireMemberPasses(): void {
  if (!memberPassesOffered()) throw new MemberPassesUnavailableError();
}
