/**
 * `rdc backup store key set|remove <store>`: the delete key of a backup store of the customer's own.
 *
 * The account server holds a key that adds backups to such a store and can neither delete nor replace
 * one. The key that can delete is saved here, in the config only, and is never sent to the account server
 * (PLAN-own-storage-cleanup Design 1). A person alone gives it and takes it away: an AI is refused, and a
 * served request needs the passkey of a person.
 *
 * The values come from a hidden question or from standard input. The options that name them exist for the
 * sealed request of the web console, and are refused on a command line, which other programs can read.
 */

import type { Command } from 'commander';
import { t } from '../i18n/index.js';
import { accountServerFetch } from '../services/account/account-client.js';
import { assertHostedBackupAccount } from '../services/account/free-license.js';
import { dropStoreKey, holdsStoreKey, saveStoreKey } from '../services/config/backup-store-keys.js';
import { outputService } from '../services/core/output.js';
import { currentRequestContext } from '../services/core/request-context.js';
import { ERROR_CODES } from '../types/errors.js';
import type { BackupStoreDeleteKey } from '../types/index.js';
import { isAgentEnvironment } from '../utils/agent-guard.js';
import { withoutPasskey } from '../utils/approved-run.js';
import { getOutputFormat, handleError, ValidationError } from '../utils/errors.js';
import { personOnlyValue } from '../utils/person-only.js';
import { askConfirm, askPassword } from '../utils/prompt.js';
import { readStdinValue } from '../utils/stdin.js';

/** The part of `GET /backups/stores` this command reads. */
interface ListedStore {
  id: string;
  kind: 'hosted-r2' | 'customer-s3';
  endpoint: string | null;
  bucket: string | null;
  status: 'active' | 'suspended' | 'retired';
}

interface SetOptions {
  stdin?: boolean;
  keyId?: string;
  secret?: string;
  apiToken?: string;
}

/** The host of every R2 bucket, `<account id>[.<jurisdiction>].r2.cloudflarestorage.com`. */
const R2_HOST = '.r2.cloudflarestorage.com';
/** Printable, no blank: a line break or a blank in the value is a slip of the clipboard. */
const VALUE = /^[\x21-\x7e]{1,512}$/;
const FIELDS = ['accessKeyId', 'secretAccessKey', 'apiToken'] as const;

/** Refuse an AI, and a served request that no person has approved with the passkey. */
function assertPerson(): void {
  const request = currentRequestContext();
  const isByPerson = request
    ? request.proof?.approved === true && request.agent !== true
    : !isAgentEnvironment();
  if (isByPerson) return;
  const words = t('commands.backup.store.key.refused.person');
  throw request
    ? withoutPasskey(request, words, ERROR_CODES.VALIDATION_ERROR)
    : personOnlyValue(words);
}

/** The parser of an option that holds a value: only a sealed request carries one. The refusal never quotes it. */
function sealedOnly(value: string): string {
  if (currentRequestContext()?.proof?.sealed !== true) {
    handleError(new ValidationError(t('commands.backup.store.key.refused.onCommandLine')));
  }
  return value;
}

function isR2({ endpoint }: ListedStore): boolean {
  return endpoint !== null && new URL(endpoint).hostname.endsWith(R2_HOST);
}

/** The store as the account server lists it. Every other one is refused before a value is asked for. */
async function ownStore(storeId: string): Promise<ListedStore> {
  assertHostedBackupAccount();
  const { stores } = await accountServerFetch<{ stores: ListedStore[] }>(
    '/account/api/v1/backups/stores'
  );
  const own = stores.filter(({ kind, status }) => kind === 'customer-s3' && status !== 'retired');
  const store = own.find(({ id }) => id === storeId);
  if (store) return store;
  if (stores.some(({ id, kind }) => id === storeId && kind === 'hosted-r2')) {
    throw new ValidationError(t('commands.backup.store.key.refused.hosted', { store: storeId }));
  }
  const names = own.map(({ id }) => id).join(', ');
  throw new ValidationError(
    names
      ? t('commands.backup.store.key.refused.unknown', { store: storeId, names })
      : t('commands.backup.store.key.refused.noStores', { store: storeId })
  );
}

type Values = Partial<Record<(typeof FIELDS)[number], unknown>>;

/** The JSON object on standard input. A parse error is not passed on, since it quotes the text. */
async function fromStdin(): Promise<Values> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(await readStdinValue());
  } catch {
    parsed = undefined;
  }
  const isObject = parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed);
  const known: readonly string[] = FIELDS;
  if (!isObject || Object.keys(parsed as object).some((field) => !known.includes(field))) {
    throw new ValidationError(t('commands.backup.store.key.refused.stdinForm'));
  }
  return parsed as Values;
}

async function asked(needsToken: boolean): Promise<Values> {
  if (process.stdin.isTTY !== true) {
    throw new ValidationError(t('commands.backup.store.key.refused.noTerminal'));
  }
  const accessKeyId = await askPassword(t('commands.backup.store.key.set.askKeyId'));
  const secretAccessKey = await askPassword(t('commands.backup.store.key.set.askSecret'));
  if (!needsToken) return { accessKeyId, secretAccessKey };
  const apiToken = await askPassword(t('commands.backup.store.key.set.askApiToken'));
  return { accessKeyId, secretAccessKey, apiToken };
}

/** The values as they came, read once. Commander keeps the parsed options, so they are taken out of there. */
function valueSource(options: SetOptions): (needsToken: boolean) => Promise<Values> {
  const { keyId, secret, apiToken } = options;
  delete options.keyId;
  delete options.secret;
  delete options.apiToken;
  if (currentRequestContext()) {
    if (options.stdin) {
      throw new ValidationError(t('commands.backup.store.key.refused.stdinServed'));
    }
    return () =>
      Promise.resolve({
        accessKeyId: keyId,
        secretAccessKey: secret,
        ...(apiToken ? { apiToken } : {}),
      });
  }
  return options.stdin ? fromStdin : asked;
}

/** The checked key. A refusal names the value that is wrong by its field, never what it holds. */
function keyFrom(values: Values, store: ListedStore): BackupStoreDeleteKey {
  const take = (field: (typeof FIELDS)[number]): string => {
    const value = values[field];
    const text = typeof value === 'string' ? value.trim() : '';
    if (!VALUE.test(text)) {
      throw new ValidationError(t('commands.backup.store.key.refused.value', { field }));
    }
    return text;
  };
  const pair = { accessKeyId: take('accessKeyId'), secretAccessKey: take('secretAccessKey') };
  if (isR2(store)) {
    if (values.apiToken === undefined) {
      throw new ValidationError(t('commands.backup.store.key.refused.r2Token'));
    }
    return { ...pair, apiToken: take('apiToken') };
  }
  if (values.apiToken !== undefined) {
    throw new ValidationError(
      t('commands.backup.store.key.refused.tokenNotR2', { store: store.id })
    );
  }
  return pair;
}

async function runSet(storeId: string, options: SetOptions): Promise<void> {
  const read = valueSource(options);
  assertPerson();
  const store = await ownStore(storeId);
  const key = keyFrom(await read(isR2(store)), store);
  const replaced = await saveStoreKey(store.id, key);
  const format = getOutputFormat();
  if (format !== 'table') {
    outputService.print({ store: store.id, saved: true, replaced }, format);
    return;
  }
  outputService.success(
    replaced
      ? t('commands.backup.store.key.set.replaced', { store: store.id })
      : t('commands.backup.store.key.set.saved', { store: store.id })
  );
}

async function runRemove(storeId: string): Promise<void> {
  assertPerson();
  if (!(await holdsStoreKey(storeId))) {
    throw new ValidationError(t('commands.backup.store.key.refused.none', { store: storeId }));
  }
  // The passkey on this one request is the answer already.
  const isApproved = currentRequestContext()?.proof?.approved === true;
  const question = t('commands.backup.store.key.remove.confirm', { store: storeId });
  const removed = isApproved || (await askConfirm(question));
  if (removed) await dropStoreKey(storeId);
  const format = getOutputFormat();
  if (format !== 'table') {
    outputService.print({ store: storeId, removed }, format);
    return;
  }
  if (removed) {
    outputService.success(t('commands.backup.store.key.remove.removed', { store: storeId }));
  } else {
    outputService.info(t('commands.backup.store.key.remove.kept', { store: storeId }));
  }
}

/** Register `backup store key {set,remove}`. */
export function registerBackupStoreKey(backup: Command): void {
  const store = backup
    .command('store')
    .summary(t('commands.backup.store.descriptionShort'))
    .description(t('commands.backup.store.description'));
  const key = store
    .command('key')
    .summary(t('commands.backup.store.key.descriptionShort'))
    .description(t('commands.backup.store.key.description'));

  key
    .command('set')
    .argument('<store>', t('commands.backup.store.key.storeArgument'))
    .summary(t('commands.backup.store.key.set.descriptionShort'))
    .description(t('commands.backup.store.key.set.description'))
    .option('--stdin', t('commands.backup.store.key.set.optionStdin'))
    .option('--key-id <value>', t('commands.backup.store.key.set.optionKeyId'), sealedOnly)
    .option('--secret <value>', t('commands.backup.store.key.set.optionSecret'), sealedOnly)
    .option('--api-token <value>', t('commands.backup.store.key.set.optionApiToken'), sealedOnly)
    .action(async (storeId: string, options: SetOptions) => {
      try {
        await runSet(storeId, options);
      } catch (error) {
        handleError(error);
      }
    });

  key
    .command('remove')
    .argument('<store>', t('commands.backup.store.key.storeArgument'))
    .summary(t('commands.backup.store.key.remove.descriptionShort'))
    .description(t('commands.backup.store.key.remove.description'))
    .action(async (storeId: string) => {
      try {
        await runRemove(storeId);
      } catch (error) {
        handleError(error);
      }
    });
}
