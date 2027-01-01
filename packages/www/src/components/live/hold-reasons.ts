/**
 * The reason of a call held for one plain approval click (a caution command on a fork or on no repo, Ask mode:
 * packages/cli/src/services/ai/autonomy.ts cautionHold), as the sample chats write it. Any other hold waits for the
 * passkey. Its own module so the sample chat tests read it without the island.
 */
export const CLICK_REASON = 'Waiting for your approval';
