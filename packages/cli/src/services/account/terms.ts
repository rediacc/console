/**
 * Terms acceptance for the anonymous Free License (PLAN-terms-acceptance Design 5).
 *
 * The acceptance is the CLI's half of the contract: a terminal asks y/N (default N), an unattended
 * run (agent, non-TTY or `--yes`) needs `--accept-terms` or `RDC_ACCEPT_TERMS=1`, and `--yes` alone
 * never accepts. The accepted version is cached in the config's `state.terms` (host-local, never
 * pushed), so later fetches send it without asking until the latest material version changes.
 * The notice texts come from the shared legal module and are never written here.
 */

import {
  CONSENT_NOTICES,
  consentNotice,
  documentVersions,
  isPublished,
  LEGAL_ENTITY,
  LEGAL_URLS,
  satisfies,
  termsAt,
} from '@rediacc/shared/legal';
import { configFileStorage } from '../../adapters/config-file-storage.js';
import { consentText } from '../../i18n/consent.js';
import { t } from '../../i18n/index.js';
import { isAgentEnvironment } from '../../utils/agent-guard.js';
import { ValidationError } from '../../utils/errors.js';
import { askConfirm } from '../../utils/prompt.js';
import { getEffectiveConfigName } from '../config/config-name.js';
import { configService } from '../config/config-resources.js';
import { type ConsentLanguage, consentLanguage } from '../core/context-language.js';
import { writeStderr, yesGiven } from '../core/request-context.js';

/** The two methods the CLI gives an acceptance by. */
type CliTermsMethod = 'cli-prompt' | 'cli-flag-unattended';

/** The acceptance a FREE request carries (`termsAcceptance` in the POST /licenses/free body). */
export interface TermsAcceptance {
  version: string;
  sha256: string;
  locale: string;
  method: CliTermsMethod;
}

/** The cached acceptance, as stored in `state.terms`. */
interface StoredTermsAcceptance {
  version: string;
  sha256: string;
  acceptedAt: string;
  method: CliTermsMethod;
  /** The language the notice was shown in. A record written before this field has none. */
  language?: string;
}

/** Set by the global `--accept-terms` option for this process. */
let acceptTermsFlag = false;
/** The acceptance in force for this process, so one run asks once. */
let processAcceptance: TermsAcceptance | undefined;

/**
 * Record the global `--accept-terms` option. The flag also travels as `RDC_ACCEPT_TERMS=1`, the way
 * `--yes` travels as `REDIACC_YES`: the licence pre-flight of `repo create` runs in the executor
 * daemon, a separate process that never sees this module's state, only the environment it was
 * spawned under (and a client whose environment differs reaches a daemon of its own).
 */
export function setAcceptTermsFlag(value: boolean): void {
  acceptTermsFlag = value;
  if (value) process.env.RDC_ACCEPT_TERMS = '1';
  else restoreInheritedAcceptTerms();
}

/** The value the process was launched with, so a cleared flag leaves the environment as it came. */
const inheritedAcceptTerms = process.env.RDC_ACCEPT_TERMS;

function restoreInheritedAcceptTerms(): void {
  if (inheritedAcceptTerms === undefined) delete process.env.RDC_ACCEPT_TERMS;
  else process.env.RDC_ACCEPT_TERMS = inheritedAcceptTerms;
}

/** Test seam: forget the process-wide flag and acceptance. */
export function resetTermsStateForTests(): void {
  acceptTermsFlag = false;
  processAcceptance = undefined;
  restoreInheritedAcceptTerms();
}

/** Whether `--accept-terms` or `RDC_ACCEPT_TERMS=1` is set. `--yes` is deliberately not consulted. */
function acceptsTermsUnattended(): boolean {
  return acceptTermsFlag || process.env.RDC_ACCEPT_TERMS === '1';
}

/** The newest Terms version: what a FREE request must have accepted. */
function latestTerms() {
  return termsAt(new Date()).latest;
}

function fillTokens(text: string): string {
  return text
    .replaceAll('{{termsUrl}}', LEGAL_URLS.terms)
    .replaceAll('{{privacyUrl}}', LEGAL_URLS.privacy)
    .replaceAll('{{legalName}}', LEGAL_ENTITY.legalName);
}

/** The canonical notice for `method` in the consent language, which is the language the record names, after the statement about the closed places; a catalog without it is a build defect. */
function noticeFor(method: CliTermsMethod): string {
  const text = consentNotice(method, consentLanguage());
  if (!text) throw new Error(`legal: no ${method} consent notice in the shared legal module`);
  return `${consentText('cliPlaceStatement')}\n${fillTokens(text)}`;
}

/** The refusal an unattended run without the flag gets: it names the flag, the env var and the URL. */
function termsRefusalMessage(): string {
  return noticeFor('cli-flag-unattended');
}

/** The language a stored acceptance was given in. A record that names none the notices are written in sends the language of today. An rdc older than the field drops it when it writes the same config, so a config shared with one can reach that case again. */
function languageRead(stored: Pick<StoredTermsAcceptance, 'language'>): ConsentLanguage {
  const { language } = stored;
  return language !== undefined && Object.hasOwn(CONSENT_NOTICES, language)
    ? (language as ConsentLanguage)
    : consentLanguage();
}

/** The four fields the account server takes; the language travels as `locale`, which every server knows. */
function toBody(stored: StoredTermsAcceptance): TermsAcceptance {
  return {
    version: stored.version,
    sha256: stored.sha256,
    locale: languageRead(stored),
    method: stored.method,
  };
}

/** The cached acceptance when it still satisfies the latest version and names a published one, else undefined. */
async function cachedAcceptance(): Promise<StoredTermsAcceptance | undefined> {
  const stored = (await configService.getCurrent())?.state?.terms;
  if (!stored) return undefined;
  const isOffered = isPublished(stored.version, documentVersions('terms-of-service'), new Date());
  return isOffered && satisfies(stored.version, latestTerms().version) ? stored : undefined;
}

async function storeAcceptance(stored: StoredTermsAcceptance): Promise<void> {
  const configName = getEffectiveConfigName();
  if (!(await configFileStorage.exists(configName))) return;
  await configFileStorage.updateState(configName, (config) => ({
    ...config,
    state: { ...(config.state ?? {}), terms: stored },
  }));
}

function isInteractiveHuman(): boolean {
  return (
    process.stdin.isTTY === true &&
    process.stdout.isTTY === true &&
    !isAgentEnvironment() &&
    !yesGiven()
  );
}

/**
 * Settle the acceptance a FREE licence needs, before any network call.
 *
 * - A cached acceptance that still satisfies the latest version: sent again, nothing asked.
 * - `--accept-terms` or `RDC_ACCEPT_TERMS=1`: accepted without asking, recorded as `cli-flag-unattended`.
 * - A terminal with no agent and no `--yes`: the `cliPrompt` notice, y/N, default N. N throws.
 * - Anything else: the `cliRefusal` notice is thrown.
 */
export async function ensureTermsAcceptance(): Promise<TermsAcceptance> {
  if (processAcceptance) return processAcceptance;
  const cached = await cachedAcceptance();
  if (cached) {
    processAcceptance = toBody(cached);
    return processAcceptance;
  }
  let method: CliTermsMethod;
  if (acceptsTermsUnattended()) {
    method = 'cli-flag-unattended';
  } else if (isInteractiveHuman()) {
    if (!(await askConfirm(noticeFor('cli-prompt'), false))) {
      throw new ValidationError(consentText('cliTermsDeclined'));
    }
    method = 'cli-prompt';
  } else {
    throw new ValidationError(termsRefusalMessage());
  }
  const latest = latestTerms();
  const stored: StoredTermsAcceptance = {
    version: latest.version,
    sha256: latest.sha256,
    acceptedAt: new Date().toISOString(),
    method,
    language: consentLanguage(),
  };
  await storeAcceptance(stored);
  // Once per machine and version, so a person who inherited the flag can see it. stdout stays the command's own output.
  if (method === 'cli-flag-unattended') {
    writeStderr(
      `${t('errors.terms.acceptedByFlag', { version: latest.version, flag: '--accept-terms', env: 'RDC_ACCEPT_TERMS=1' })}\n`
    );
  }
  processAcceptance = toBody(stored);
  return processAcceptance;
}
