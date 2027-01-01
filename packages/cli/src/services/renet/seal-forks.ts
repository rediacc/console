/**
 * What a new renet cannot know by itself: which repositories of the machine `rdc repo fork` made. An older record marks
 * a fork and a restored app in the same way, and renet limits only the ones it is certain about. So right after an
 * upload this names every fork of the config to it, and every restored app the config knows as an original. The forks
 * on that machine are sealed at once, the apps lose the mark, and the answer names those that are still marked and that
 * nobody can prove: they keep running open until a person says what they are. It also names the forks that waited for
 * nobody's word: one that somebody lived on stays open, and the others were limited without anybody being asked.
 */

import { t } from '../../i18n/index.js';
import type { SFTPClient } from '../../remote/sftp/index.js';
import { withRepoNames } from '../../utils/repo-names-in-text.js';
import { shellQuote } from '../../utils/shell-quote.js';
import { configService } from '../config/config-resources.js';
import { isMadeByFork, isRestoredOriginal } from '../config/grand-tag.js';
import { outputService } from '../core/output.js';
import { areNamesHidden } from '../core/request-context.js';
import { parseCapturedJson } from '../executor/renet-output.js';

interface MarkedFork {
  guid: string;
  grand: string;
}

/** The answer of `renet repository policy forks`. An older renet leaves out what it does not know. */
interface SealAnswer {
  sealed: string[];
  failed: Record<string, string>;
  unproven: MarkedFork[];
  /** Forks that no person has ruled on; `open` for one that was found in use. */
  unruled?: (MarkedFork & { open: boolean; old_copy?: boolean })[];
  /** Forks that have run in the place of their app since a promote up to version 4.0.1. */
  serving?: (MarkedFork & { since?: string })[];
  /** Called forks by the config, and apps by what the machine knows better. */
  contradicting?: MarkedFork[];
}

export function buildSealCommand(
  remoteRenetPath: string,
  forks: readonly { guid: string; grand: string }[],
  originals: readonly string[]
): string {
  const flags = forks.map((f) => ` --fork ${shellQuote(`${f.guid}:${f.grand}`)}`).join('');
  const apps = originals.map((guid) => ` --original ${shellQuote(guid)}`).join('');
  return `sudo ${shellQuote(remoteRenetPath)} repository policy forks${flags}${apps}`;
}

/** Names the forks that wait for a person's word, and the apps whose old copy runs in their place. */
function sayOpenQuestions(answer: SealAnswer, nameOf: (guid: string) => string): void {
  // What was sealed just now has its line already.
  const unruled = (answer.unruled ?? []).filter(({ guid }) => !answer.sealed.includes(guid));
  for (const { guid, grand, open, old_copy: oldCopy } of unruled) {
    const vars = { name: nameOf(guid), parent: nameOf(grand) };
    if (oldCopy) outputService.warn(t('commands.repo.list.unruledOldCopy', vars));
    else if (open) outputService.info(t('commands.repo.list.unruledOpen', vars));
    else outputService.info(t('commands.repo.list.unruledSealed', vars));
  }
  for (const { guid, grand, since } of answer.serving ?? []) {
    const vars = { name: nameOf(grand), copy: nameOf(guid), since: since ?? '-' };
    outputService.warn(t('commands.repo.list.oldCopyServes', vars));
  }
}

/** Says what became of each repository that the answer names. */
function sayAnswer(answer: SealAnswer, nameOf: (guid: string) => string): void {
  if (answer.sealed.length > 0) {
    const list = answer.sealed.map(nameOf).join(', ');
    outputService.info(t('commands.repo.list.forksSealed', { names: list }));
  }
  for (const [guid, error] of Object.entries(answer.failed)) {
    outputService.warn(
      t('commands.repo.list.forkNotSealed', {
        name: nameOf(guid),
        error: areNamesHidden() ? error : withRepoNames(error, nameOf, nameOf),
      })
    );
  }
  for (const { guid, grand } of answer.unproven) {
    const vars = { name: nameOf(guid), parent: nameOf(grand) };
    outputService.warn(t('commands.repo.list.unprovenUnchanged', vars));
  }
  for (const { guid } of answer.contradicting ?? []) {
    outputService.warn(t('commands.repo.list.lineageContradicted', { name: nameOf(guid) }));
  }
  sayOpenQuestions(answer, nameOf);
}

/** Never fails the operation the upload was made for: what did not work is a warning. */
export async function sealForksAfterUpload(
  sftp: Pick<SFTPClient, 'exec'>,
  remoteRenetPath: string,
  machineName: string
): Promise<void> {
  try {
    const repos = await configService.listRepositories();
    const forks = repos
      .filter((r) => isMadeByFork(r.config))
      .map((r) => ({ guid: r.config.repositoryGuid, grand: r.config.grandGuid ?? '' }));
    const originals = repos
      .filter((r) => isRestoredOriginal(r.config))
      .map((r) => r.config.repositoryGuid);
    const stdout = await sftp.exec(buildSealCommand(remoteRenetPath, forks, originals));
    const names = new Map(repos.map((r) => [r.config.repositoryGuid, r.name]));
    sayAnswer(parseCapturedJson<SealAnswer>(stdout), (guid) => names.get(guid) ?? guid);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    outputService.warn(
      t('commands.repo.list.forksNotChecked', { machine: machineName, error: reason })
    );
  }
}
