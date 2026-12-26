/**
 * The config entry of the data that a `repo promote` has replaced. The machine swaps the two images, so the record of the promoted fork
 * describes the old data afterwards, and it moves to a `pre-promote-<date>` tag of its family. It is the only thing that knows the GUID and
 * the disk key of that data, so it never takes the place of another entry and is never removed.
 *
 * The name is chosen before the job, and the move is a step after it, which can run again or much later. By then another rdc can have taken
 * the name. So the step looks for the GUID and not for the name, and the choice and the move are one edit of the config that is written: it
 * runs inside the file's lock, or again on the fresh copy when another device has pushed first.
 *
 * A promote up to version 4.0.1 could lose that record. {@link addReplacedData} writes it again.
 */

import { forkSecrets, type RdcConfig, type RepoFamily } from '@rediacc/shared/config-schema';
import { parseRepoRef } from '../../utils/config-schema.js';
import { generateSSHKeyPair } from '../../utils/ssh-keygen.js';
import { configService } from './config-resources.js';
import { grandTagFor, PRE_PROMOTE_TAG } from './grand-tag.js';
import { updateSyncedConfig } from './synced-write.js';

const familyIn = (config: RdcConfig, name: string): RepoFamily | undefined =>
  (config.resources?.repositories as Partial<Record<string, RepoFamily>> | undefined)?.[name];

/** The first of `base`, `base-2`, `base-3` that no entry of the family has, archived ones included, since they can come back. */
function freeTag(config: RdcConfig, name: string, base: string): string {
  const taken = new Set(Object.keys(familyIn(config, name)?.tags ?? {}));
  for (const record of config.resources?.deletedRepositories ?? []) {
    if (record.name === name) taken.add(record.tag);
  }
  let tag = base;
  for (let n = 2; taken.has(tag); n += 1) tag = `${base}-${n}`;
  return tag;
}

/** `wanted` when it is free, else the next of its row: a name that has a number already gets no second one. */
function nextTag(config: RdcConfig, name: string, wanted: string): string {
  return freeTag(config, name, wanted) === wanted
    ? wanted
    : freeTag(config, name, wanted.replace(/^(pre-promote-\d{8})-\d+$/, '$1'));
}

const tagOfDay = (now: Date) =>
  `${PRE_PROMOTE_TAG}${now.toISOString().slice(0, 10).replaceAll('-', '')}`;

/** The key for what a promote of `fork` replaces today. A way back on the same day gets a name of its own too. */
export async function choosePrePromoteKey(fork: string, now = new Date()): Promise<string> {
  const { name } = parseRepoRef(fork);
  const config = await configService.getCurrent();
  const base = tagOfDay(now);
  return `${name}:${config ? freeTag(config, name, base) : base}`;
}

/** The tag besides `from` under which the data of this GUID is kept already. */
function keptTag(family: RepoFamily | undefined, from: string, guid: string): string | undefined {
  return Object.entries(family?.tags ?? {}).find(
    ([tag, record]) =>
      tag !== from && tag.startsWith(PRE_PROMOTE_TAG) && record.repositoryGuid === guid
  )?.[0];
}

/** Give the record under `from` the tag `to`, with its runtime. Where `to` has it already, `from` goes and `to` stays as it is. */
function withMovedTag(config: RdcConfig, name: string, from: string, to: string): RdcConfig {
  const family = familyIn(config, name);
  if (!family) return config;
  const { [from]: record, ...others } = family.tags;
  const tags = { [to]: record, ...others };
  const grand = grandTagFor(name, tags, family.grand) ?? to;
  const repos = { ...config.state?.repos };
  if (name in repos && from in repos[name]) {
    const { [from]: runtime, ...rest } = repos[name];
    repos[name] = { [to]: runtime, ...rest };
  }
  return {
    ...config,
    resources: {
      ...config.resources,
      repositories: { ...config.resources?.repositories, [name]: { ...family, grand, tags } },
    },
    ...(config.state && { state: { ...config.state, repos } }),
  };
}

/**
 * Move the record of the promoted fork to `planned`, or to the next free name when that is taken by now. Returns the key it has then.
 * Run again, it finds the record by its GUID and changes nothing. An older rdc wrote the new entry before it removed the old one; where
 * it was stopped in between, both have this GUID, and the old one goes: with two entries, a delete of one takes the data of the other.
 */
export async function keepReplacedData(
  fork: string,
  guid: string,
  planned: string
): Promise<string> {
  const { name, tag: from } = parseRepoRef(fork);
  const { tag: wanted } = parseRepoRef(planned);
  let written = wanted;
  await updateSyncedConfig(configService.getEffectiveConfigName(), (config) => {
    const family = familyIn(config, name);
    const isThere = family?.tags[from]?.repositoryGuid === guid;
    const kept = keptTag(family, from, guid);
    if (!isThere && kept === undefined) {
      throw new Error(`Repository "${fork}" (${guid}) is not in the config`);
    }
    written = kept ?? nextTag(config, name, wanted);
    return isThere ? withMovedTag(config, name, from, written) : config;
  });
  configService.resetResourceView();
  return `${name}:${written}`;
}

/** The key of the entry that has this GUID, in any family. */
function keyOfGuid(config: RdcConfig, guid: string): string | undefined {
  for (const [name, family] of Object.entries(config.resources?.repositories ?? {})) {
    const tag = Object.keys(family.tags).find((t) => family.tags[t].repositoryGuid === guid);
    if (tag !== undefined) return `${name}:${tag}`;
  }
  return undefined;
}

/**
 * Write the entry of replaced data that a promote up to version 4.0.1 has lost from the config, as a fork of the app beside it, and return its
 * key. It has the disk key of the app, which the caller has seen open the image. The SSH key pair of the lost entry is gone: it gets a new one,
 * which the next start brings to the machine, and never that of the app. The network ID stays out: the machine knows it. An entry that has the
 * GUID by now stays as it is.
 */
export async function addReplacedData(
  appKey: string,
  appGuid: string,
  guid: string,
  now = new Date()
): Promise<string> {
  const { name } = parseRepoRef(appKey);
  const { privateKey: sshPrivateKey, publicKey: sshPublicKey } = generateSSHKeyPair();
  let written = '';
  await updateSyncedConfig(configService.getEffectiveConfigName(), (config) => {
    const there = keyOfGuid(config, guid);
    if (there !== undefined) {
      written = there;
      return config;
    }
    const family = familyIn(config, name);
    const app = Object.values(family?.tags ?? {}).find((r) => r.repositoryGuid === appGuid);
    if (!family || !app)
      throw new Error(`Repository "${appKey}" (${appGuid}) is not in the config`);
    const tag = freeTag(config, name, tagOfDay(now));
    const secrets = forkSecrets(app.secrets);
    const record = {
      repositoryGuid: guid,
      ...(app.credential !== undefined && { credential: app.credential }),
      grandGuid: app.grandGuid ?? appGuid,
      parentGuid: appGuid,
      ...(secrets !== undefined && { secrets }),
      sshPrivateKey,
      sshPublicKey,
    };
    written = `${name}:${tag}`;
    const tags = { ...family.tags, [tag]: record };
    return {
      ...config,
      resources: {
        ...config.resources,
        repositories: { ...config.resources?.repositories, [name]: { ...family, tags } },
      },
    };
  });
  configService.resetResourceView();
  return written;
}

/**
 * Forget the network ID of an entry when it is `networkId`, that of its app: a command for the copy has read it from the machine while the copy
 * ran in the place of the app. The next start asks the machine again.
 */
export async function dropNetworkId(key: string, networkId: number): Promise<void> {
  if ((await configService.getRepository(key))?.networkId !== networkId) return;
  const { name, tag } = parseRepoRef(key);
  await updateSyncedConfig(configService.getEffectiveConfigName(), (config) => {
    const family = config.state?.repos?.[name];
    if (family?.[tag]?.networkId !== networkId) return config;
    const runtime = { ...family[tag] };
    delete runtime.networkId;
    const repos = { ...config.state?.repos, [name]: { ...family, [tag]: runtime } };
    return { ...config, state: { ...config.state, repos } };
  });
  configService.resetResourceView();
}
