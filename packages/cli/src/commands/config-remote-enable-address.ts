/**
 * The addressing half of `vault enable`: which store entry an enable attaches to or seeds, the
 * list and name lookups behind that choice, and the pull that proves it (the flow and its contract
 * are in config-remote-enable.ts, which re-exports `seed` and `PendingRemoteConfig`).
 */

import {
  ConfigLabelError,
  normaliseConfigName,
  openConfigLabel,
} from '@rediacc/shared/config-crypto';
import {
  type RemoteConfigAdapter,
  type RemoteConfigEntry,
  RemoteConfigExistsForTeamError,
  RemoteConfigNameTakenError,
} from '../adapters/remote-config-adapter.js';
import type { PullResult } from '../adapters/remote-config-types.js';
import { t } from '../i18n/index.js';
import { assertStoredKeyConsent } from '../services/config/stored-key-consent.js';
import { outputService } from '../services/core/output.js';
import { type RdcConfig, type RemoteConfig } from '../types/index.js';
import { ValidationError } from '../utils/errors.js';
import { omitKey } from '../utils/omit-key.js';
import { askChoice, askConfirm } from '../utils/prompt.js';

/**
 * A remote pointer whose configId may still be unminted. Fresh-store handoffs
 * carry no configId; `finalizeEnable` mints one from the local config's id
 * before anything is written.
 */
export type PendingRemoteConfig = Omit<RemoteConfig, 'configId'> & {
  configId?: string;
};

type Pulled = Pick<PullResult, 'config' | 'version' | 'policy'>;

/** The store's copy, or null for a 404 (which by itself proves nothing about the store being empty). */
async function pullOrNull(adapter: RemoteConfigAdapter): Promise<Pulled | null> {
  try {
    return await adapter.pull();
  } catch (error) {
    const { ConfigServerError } = await import('../services/config/config-server-client.js');
    if (error instanceof ConfigServerError && error.status === 404) return null;
    throw error;
  }
}

/** Seed a store proven empty from the local config, pulled back as round-trip proof before anything is written locally. */
export async function seed(
  adapter: RemoteConfigAdapter,
  local: RdcConfig,
  labelName?: string
): Promise<Pulled> {
  await assertStoredKeyConsent(local, undefined);
  // The push projection sends the document minus the device-local pointers (`remote` among them); `state` seeds the store with this device's network IDs.
  await (labelName === undefined ? adapter.push(local, 0) : adapter.push(local, 0, { labelName })); // server inserts at version 1
  const pulled = await adapter.pull();
  outputService.success(t('commands.vault.enable.seeded'));
  return pulled;
}

const CREATE_NEW = '__new__';

/**
 * What enable addresses before its first pull: an existing entry (`attach`), a new entry the
 * operator chose beside the listed ones or on a store listed empty (`new`), or the handoff's
 * pointer as-is (`pointer`: no explicit --config-id and no interactive pick, whether or not the
 * handoff named an id), whose 404 is settled by the list later.
 */
type AttachChoice =
  { kind: 'attach'; entry: RemoteConfigEntry } | { kind: 'new' } | { kind: 'pointer' };

/**
 * An explicit `--config-id` must name an entry the caller can see; with none given, an interactive
 * enable against a store that already holds configs asks. A list that cannot be read is refused
 * (never downgraded to minting a new entry) whenever the list is needed.
 */
async function chooseAttachTarget(
  adapter: RemoteConfigAdapter,
  remote: PendingRemoteConfig,
  explicitId: string | undefined
): Promise<AttachChoice> {
  const interactive =
    !remote.configId && process.stdin.isTTY === true && process.env.REDIACC_YES !== '1';
  if (!explicitId && !interactive) return { kind: 'pointer' };

  // An id named, or a prompt about to be shown, needs the list: guessing without it would mint a duplicate entry.
  const entries = await listEntries(adapter, explicitId === undefined);
  if (explicitId) return { kind: 'attach', entry: requireEntry(entries, explicitId) };
  if (!entries || entries.length === 0) return { kind: 'new' };
  const picked = await pickEntry(entries);
  return picked ? { kind: 'attach', entry: picked } : { kind: 'new' };
}

/**
 * The 404 of a pointer nobody chose: the list decides. Empty → seed (null). One visible config and
 * a handoff that named none → attach to it (the server's own machine-enroll rule: exactly one
 * candidate is the target). Anything else is refused naming what is visible, never seeded beside.
 */
async function resolveUnaddressed(
  adapter: RemoteConfigAdapter,
  pointerId: string,
  handoffNamedConfig: boolean
): Promise<RemoteConfigEntry | null> {
  const entries = (await listEntries(adapter, true)) ?? [];
  if (entries.length === 0) return null;
  const [only] = entries;
  if (!handoffNamedConfig && entries.length === 1 && only) return only;
  throw new ValidationError(
    t('commands.vault.enable.configIdNotFound', {
      id: pointerId,
      available: entries.map((e) => e.configId).join(', '),
    })
  );
}

/**
 * The store's entries; a failed list is refused, never downgraded to creating a new entry. The
 * named error suggests `--config-id` only when none was given (`suggestId`); with an id named, the
 * list failure itself is the error, since that remedy was already tried.
 */
async function listEntries(
  adapter: RemoteConfigAdapter,
  suggestId: boolean
): Promise<RemoteConfigEntry[] | undefined> {
  try {
    return await adapter.listConfigs();
  } catch (error) {
    if (!suggestId) throw error;
    throw new ValidationError(
      t('commands.vault.enable.listFailedRefused', {
        error: error instanceof Error ? error.message : String(error),
      })
    );
  }
}

function requireEntry(entries: RemoteConfigEntry[] | undefined, id: string): RemoteConfigEntry {
  const found = entries?.find((e) => e.configId === id);
  if (!found) {
    throw new ValidationError(
      t('commands.vault.enable.configIdNotFound', {
        id,
        available: (entries ?? []).map((e) => e.configId).join(', ') || '-',
      })
    );
  }
  return found;
}

async function pickEntry(entries: RemoteConfigEntry[]): Promise<RemoteConfigEntry | undefined> {
  const picked = await askChoice<string>(t('commands.vault.enable.attachPrompt'), [
    ...entries.map((e) => ({
      name: t('commands.vault.enable.attachEntry', {
        id: e.configId,
        version: String(e.version),
        modified: e.lastModified,
      }),
      value: e.configId,
    })),
    { name: t('commands.vault.enable.attachNew'), value: CREATE_NEW },
  ]);
  return entries.find((e) => e.configId === picked);
}

/**
 * The org allows one config per team and this team already holds `existingId` (409
 * `config_exists_for_team`): on a TTY offer to attach to it, headless refuse naming the id and
 * `--config-id`. The entry comes from the store's list when it shows it.
 */
async function existingForTeam(
  adapter: RemoteConfigAdapter,
  existingId: string
): Promise<RemoteConfigEntry> {
  if (process.stdin.isTTY !== true) {
    throw new ValidationError(t('commands.vault.enable.existsForTeamHeadless', { id: existingId }));
  }
  const attach = await askConfirm(
    t('commands.vault.enable.existsForTeamPrompt', { id: existingId }),
    true
  );
  if (!attach) {
    throw new ValidationError(t('commands.vault.enable.existsForTeamDeclined', { id: existingId }));
  }
  // A failed list is refused like everywhere else here: attaching on a guess would hide the outage.
  const listed = (await listEntries(adapter, true))?.find((e) => e.configId === existingId);
  return listed ?? { configId: existingId, version: 0, lastModified: '' };
}

/**
 * The entry of this pointer's team whose opened label equals `name` once normalised (D6), with the
 * list it came from. A label that does not open (another store or key) never matches; the
 * comparison is local, so the server learns no name.
 */
async function findByName(
  adapter: RemoteConfigAdapter,
  remote: PendingRemoteConfig,
  name: string
): Promise<{ match?: RemoteConfigEntry; entries: RemoteConfigEntry[] }> {
  const wanted = normaliseWantedName(name);
  const entries = (await listEntries(adapter, true)) ?? [];
  const labelled = entries.filter(
    (e) => e.labelSealed && (e.teamId ?? null) === (remote.teamId ?? null)
  );
  if (labelled.length === 0) return { entries };
  const cek = await adapter.unwrapCek();
  for (const entry of labelled) {
    if (await labelEquals(cek, remote, entry, wanted)) return { match: entry, entries };
  }
  return { entries };
}

function normaliseWantedName(name: string): string {
  try {
    return normaliseConfigName(name);
  } catch (error) {
    if (!(error instanceof ConfigLabelError)) throw error;
    throw new ValidationError(t('commands.vault.enable.nameInvalid', { name }));
  }
}

/** The entry's name as its sealed label opens, or null for a label that does not open. */
async function openEntryLabel(
  cek: Awaited<ReturnType<RemoteConfigAdapter['unwrapCek']>>,
  remote: PendingRemoteConfig,
  entry: RemoteConfigEntry
): Promise<string | null> {
  try {
    return await openConfigLabel(
      cek,
      {
        storeId: remote.storeId,
        configId: entry.configId,
        teamId: entry.teamId ?? null,
      },
      entry.labelSealed ?? ''
    );
  } catch (error) {
    if (!(error instanceof ConfigLabelError)) throw error;
    return null;
  }
}

/** True when the entry's sealed label opens to `wanted`; a label that does not open is no match. */
async function labelEquals(
  cek: Awaited<ReturnType<RemoteConfigAdapter['unwrapCek']>>,
  remote: PendingRemoteConfig,
  entry: RemoteConfigEntry,
  wanted: string
): Promise<boolean> {
  const opened = await openEntryLabel(cek, remote, entry);
  return opened !== null && normaliseConfigName(opened) === wanted;
}

/** Re-address a pointer at an existing store entry. */
function pointerFor(pointer: RemoteConfig, entry: RemoteConfigEntry): RemoteConfig {
  // The team is exactly the entry's: a stale team from the handoff would scope the pull to a team the entry is not in.
  const withoutTeam = omitKey(pointer, 'teamId');
  return {
    ...withoutTeam,
    configId: entry.configId,
    ...(entry.teamId ? { teamId: entry.teamId } : {}),
  };
}

interface Addressed {
  pointer: RemoteConfig;
  /** The existing entry attached to, when one was. */
  target?: RemoteConfigEntry;
  pulled: Pulled;
  seeded: boolean;
}

function nameTakenError(name: string, error: RemoteConfigNameTakenError): ValidationError {
  return new ValidationError(
    t('commands.vault.enable.nameTaken', { name, id: error.existingConfigId })
  );
}

/** Say what a name did to the entry it was given to: named, or renamed from `previous`. */
function reportNamed(entry: RemoteConfigEntry, name: string, previous: string | null): void {
  outputService.success(
    previous === null
      ? t('commands.vault.enable.named', { id: entry.configId, name })
      : t('commands.vault.enable.renamed', { id: entry.configId, name, previous })
  );
}

// An attach names an entry that exists; with a `--name` that entry is labelled with it (a push of its own content at its own version), so the name is never dropped.
async function attachEntry(
  buildAdapter: (p: RemoteConfig) => RemoteConfigAdapter,
  minted: RemoteConfig,
  entry: RemoteConfigEntry,
  labelName?: string,
  previousName: string | null = null
): Promise<Addressed> {
  const pointer = pointerFor(minted, entry);
  const adapter = buildAdapter(pointer);
  let pulled = await adapter.pull();
  if (labelName !== undefined) {
    try {
      await adapter.push(pulled.config, pulled.version, { labelName });
    } catch (error) {
      if (error instanceof RemoteConfigNameTakenError) throw nameTakenError(labelName, error);
      throw error;
    }
    reportNamed(entry, labelName, previousName);
    pulled = await adapter.pull();
  }
  return { pointer, target: entry, pulled, seeded: false };
}

async function seedOrAttachEntry(
  mintedAdapter: RemoteConfigAdapter,
  attach: (entry: RemoteConfigEntry, labelName?: string) => Promise<Addressed>,
  minted: RemoteConfig,
  local: RdcConfig,
  name?: string
): Promise<Addressed> {
  try {
    return {
      pointer: minted,
      pulled: await seed(mintedAdapter, local, name),
      seeded: true,
    };
  } catch (error) {
    if (error instanceof RemoteConfigNameTakenError) throw nameTakenError(name ?? '', error);
    if (!(error instanceof RemoteConfigExistsForTeamError)) throw error;
    const existing = await existingForTeam(mintedAdapter, error.existingConfigId);
    // Answering the prompt attaches; it never renames a config that already has a name.
    return attach(existing, existing.labelSealed ? undefined : name);
  }
}

/**
 * The by-name path: attach to the labelled match, else to the entry of the local id (labelling it
 * only when it has no name), else seed a labelled config. A typed name never attaches to an entry
 * named otherwise: when the local id holds one, the new config is seeded under a fresh id.
 */
async function addressByName(
  mintedAdapter: RemoteConfigAdapter,
  remote: PendingRemoteConfig,
  minted: RemoteConfig,
  opts: { name: string; typed: boolean },
  attach: (entry: RemoteConfigEntry, labelName?: string) => Promise<Addressed>,
  seedOrAttach: (name: string) => Promise<Addressed>,
  seedUnderNewId: (name: string) => Promise<Addressed>
): Promise<Addressed> {
  const { name } = opts;
  const found = await findByName(mintedAdapter, remote, name);
  if (found.match) return attach(found.match);
  const own = found.entries.find((e) => e.configId === minted.configId);
  if (!own) return seedOrAttach(name);
  if (opts.typed && own.labelSealed) return seedUnderNewId(name);
  return attach(own, own.labelSealed ? undefined : name);
}

/**
 * Attach to the chosen entry and give it the name typed beside `--config-id`; the default name (the local config's own)
 * never names it. The id decides the config and the name is kept beside it: an entry with no name gets it, one with
 * another name is renamed, one that has it already is left as it is. A name another config of the team holds is refused by the server (`nameTaken`).
 */
async function attachChosen(
  adapter: RemoteConfigAdapter,
  remote: PendingRemoteConfig,
  entry: RemoteConfigEntry,
  opts: { name?: string; nameTyped?: boolean },
  attach: (
    entry: RemoteConfigEntry,
    labelName?: string,
    previousName?: string | null
  ) => Promise<Addressed>
): Promise<Addressed> {
  const { name } = opts;
  if (name === undefined || opts.nameTyped !== true) return attach(entry);
  const wanted = normaliseWantedName(name);
  const previous = entry.labelSealed
    ? await openEntryLabel(await adapter.unwrapCek(), remote, entry)
    : null;
  if (previous === null || normaliseConfigName(previous) !== wanted) {
    return attach(entry, name, previous);
  }
  const addressed = await attach(entry);
  outputService.success(
    t('commands.vault.enable.nameKept', { id: entry.configId, name: previous })
  );
  return addressed;
}

/**
 * Decide which store entry this enable addresses and pull it, seeding only a store whose list is
 * empty (see the module doc).
 */
export async function addressAndPull(
  remote: PendingRemoteConfig,
  local: RdcConfig,
  opts: { configId?: string; name?: string; nameTyped?: boolean },
  buildAdapter: (p: RemoteConfig) => RemoteConfigAdapter
): Promise<Addressed> {
  // Fresh-store handoffs carry no configId: mint one from the local config's own id (already a stable UUID); it is seeded on an empty store, or beside listed configs only when the operator picked "create new" interactively.
  // A typed --name sets aside the config the handoff named (the portal makes the member pick one of several): the name decides.
  const named = opts.nameTyped ? undefined : remote.configId;
  const minted: RemoteConfig = {
    ...remote,
    configId: named ?? local.id,
  };
  const mintedAdapter = buildAdapter(minted);
  const attach = (entry: RemoteConfigEntry, labelName?: string, previousName?: string | null) =>
    attachEntry(buildAdapter, minted, entry, labelName, previousName);
  const seedOrAttach = (name?: string) =>
    seedOrAttachEntry(mintedAdapter, attach, minted, local, name);

  // A name decides by the store's labels (D6), unless --config-id or an untyped handoff pick already named the config: attach to the match with no prompt, else create a labelled config.
  if (opts.name !== undefined && !opts.configId && !named) {
    // The local id and the store entry name one config, so a fresh entry id renames the seeded document too.
    const seedUnderNewId = (name: string) => {
      const id = crypto.randomUUID();
      const pointer: RemoteConfig = { ...minted, configId: id };
      const adapter = buildAdapter(pointer);
      return seedOrAttachEntry(adapter, attach, pointer, { ...local, id }, name);
    };
    return addressByName(
      mintedAdapter,
      remote,
      minted,
      { name: opts.name, typed: opts.nameTyped === true },
      attach,
      seedOrAttach,
      seedUnderNewId
    );
  }

  // Attach to an existing entry of the store (an explicit --config-id, or the operator's pick) instead of creating a new one beside it.
  // An attach names an entry that exists; its 404 propagates, it is not a fresh store to seed.
  const choice = await chooseAttachTarget(mintedAdapter, remote, opts.configId);
  if (choice.kind === 'attach') {
    return attachChosen(mintedAdapter, remote, choice.entry, opts, attach);
  }

  const pulled = await pullOrNull(mintedAdapter);
  if (pulled) return { pointer: minted, pulled, seeded: false };
  // Only the headless pointer still needs the list; `new` was already chosen against it.
  if (choice.kind === 'pointer') {
    const existing = await resolveUnaddressed(
      mintedAdapter,
      minted.configId,
      remote.configId !== undefined
    );
    if (existing) return attach(existing);
  }
  return seedOrAttach();
}
