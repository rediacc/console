/** Whether a run logs in to a new machine with a password, which asks for the passkey wherever it starts. */
import type { ContractCommand } from '../cli-contract/types.js';

/** A value counts as given unless it is plainly absent or off, so a doubtful one fails closed. */
export function optionGiven(value: unknown): boolean {
  return value !== undefined && value !== null && value !== false && value !== '';
}

/**
 * Whether this run logs in to a new machine with a password, to put the config's key there
 * (`machine add --password`). A masked value counts: it stands for a password that was given.
 */
export function logsInWithPassword(pathKey: string, params: Record<string, unknown>): boolean {
  return pathKey === 'machine add' && params.password !== undefined && params.password !== null;
}

/** The contract fields that tell a first login. */
export interface FirstLoginEntry {
  options?: ContractCommand['options'];
  reversibility?: ContractCommand['reversibility'];
}

/**
 * Whether the run logs in with a secret to put the config's public key on a new machine: the row of the command says
 * that a first login is possible, and the run gives the secret. A masked value counts as given.
 */
export function isFirstLogin(entry: FirstLoginEntry, params: Record<string, unknown>): boolean {
  if (entry.reversibility?.permitKind.when?.condition !== 'first-login') return false;
  return (entry.options ?? []).some(
    (option) => option.sensitive === true && optionGiven(params[option.long])
  );
}
