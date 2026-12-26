import {
  LEGAL_DOCUMENTS,
  LEGAL_ENTITY,
  LEGAL_URLS,
  type LegalDocumentId,
  type LegalDocumentVersion,
  termsAt,
} from '@rediacc/shared/legal';
import type { Command } from 'commander';
import { t } from '../i18n/index.js';
import { accountServerFetch } from '../services/account/account-client.js';
import { getSubscriptionTokenState } from '../services/account/subscription-auth.js';
import { configService } from '../services/config/config-resources.js';
import { consentLanguage } from '../services/core/context-language.js';
import { outputService } from '../services/core/output.js';
import { handleError } from '../utils/errors.js';
import { registerCreditsCommand } from './credits.js';

const TERMS_STATUS_PATH = '/account/api/v1/terms/status';
/** Where third-party notices live; `rdc legal terms` only points at it. */
const CREDITS_COMMAND = 'rdc legal credits --licenses';

interface AcceptedTerms {
  version: string;
  acceptedAt: string | null;
  method: string | null;
  /** Where the answer came from: the account server (logged in) or this config's state (anonymous). */
  source: 'account' | 'config';
}

export interface LegalInfo {
  documents: { id: LegalDocumentId; url: string; bindingUrl: string }[];
  terms: { version: string; sha256: string; effective: string; archiveUrl: string };
  /** The newest announced version that is not yet in force. */
  upcoming?: { version: string; effective: string };
  /** The acceptance on record, or null when none or when the server could not be asked. */
  accepted: AcceptedTerms | null;
  /** True when a logged-in config's account server could not answer, so `accepted` is unknown rather than absent. */
  acceptedUnreachable: boolean;
  entity: {
    legalName: string;
    registryCode?: string;
    registerName: string;
    vatNumber?: string;
    registeredAddress: string;
  };
  thirdPartyNotices: string;
}

interface TermsRef {
  version: string;
  sha256: string;
  /** The archive URL of the version. */
  url: string;
  effective: string;
}

interface TermsStatusResponse {
  /** What applies to this account: the server counts the notice period from the mail it sent. */
  current: TermsRef;
  upcoming: TermsRef | null;
  accepted?: { version?: string; acceptedAt?: string; method?: string } | null;
}

/** True for a failure carrying an HTTP status: the server answered, so the network was reachable. */
function answeredWithStatus(error: unknown): boolean {
  return typeof (error as { status?: unknown } | null)?.status === 'number';
}

/** The Terms as they stand for this config, and the acceptance on record. */
interface TermsStanding {
  current: TermsRef;
  upcoming?: TermsRef;
  accepted: AcceptedTerms | null;
  unreachable: boolean;
}

/** The published dates, from the manifest bundled with the CLI: the answer without an account. */
function publishedTerms(now: Date): Pick<TermsStanding, 'current' | 'upcoming'> {
  const ref = (v: LegalDocumentVersion): TermsRef => ({
    version: v.version,
    sha256: v.sha256,
    url: v.archiveUrl,
    effective: v.effective,
  });
  const { current, upcoming } = termsAt(now);
  return { current: ref(current), ...(upcoming ? { upcoming: ref(upcoming) } : {}) };
}

/** The account server's answer: which version applies to this account from which day, and what it accepted. */
async function accountTerms(): Promise<TermsStanding> {
  const { accepted, current, upcoming } =
    await accountServerFetch<TermsStatusResponse>(TERMS_STATUS_PATH);
  return {
    current,
    ...(upcoming ? { upcoming } : {}),
    accepted: accepted?.version
      ? {
          version: accepted.version,
          acceptedAt: accepted.acceptedAt ?? null,
          method: accepted.method ?? null,
          source: 'account',
        }
      : null,
    unreachable: false,
  };
}

/**
 * The account server's answer when logged in, the published dates with this config's own acceptance when anonymous. A
 * server that cannot answer leaves the acceptance unknown, flagged `unreachable`, beside the published dates.
 */
async function termsStanding(now: Date): Promise<TermsStanding> {
  if (getSubscriptionTokenState().kind === 'ready') {
    try {
      return await accountTerms();
    } catch (error) {
      // A server that ANSWERED with an error status (401, 500) is not unreachable: surface its refusal instead of labelling it a network failure.
      if (answeredWithStatus(error)) throw error;
      return { ...publishedTerms(now), accepted: null, unreachable: true };
    }
  }
  const stored = (await configService.getCurrent())?.state?.terms;
  return {
    ...publishedTerms(now),
    accepted: stored
      ? {
          version: stored.version,
          acceptedAt: stored.acceptedAt,
          method: stored.method,
          source: 'config',
        }
      : null,
    unreachable: false,
  };
}

export async function collectLegalInfo(now = new Date()): Promise<LegalInfo> {
  const lang = consentLanguage();
  const { current, upcoming, accepted, unreachable } = await termsStanding(now);
  const documents = Object.values(LEGAL_DOCUMENTS)
    .filter((doc) => doc !== undefined)
    .map((doc) => ({
      id: doc.id,
      url: LEGAL_URLS.documentUrl(doc.page, lang),
      bindingUrl: LEGAL_URLS.documentUrl(doc.page, 'en'),
    }));
  return {
    documents,
    terms: {
      version: current.version,
      sha256: current.sha256,
      effective: current.effective,
      archiveUrl: current.url,
    },
    ...(upcoming ? { upcoming: { version: upcoming.version, effective: upcoming.effective } } : {}),
    accepted,
    acceptedUnreachable: unreachable,
    entity: {
      legalName: LEGAL_ENTITY.legalName,
      registryCode: LEGAL_ENTITY.registryCode,
      registerName: LEGAL_ENTITY.registerName,
      vatNumber: LEGAL_ENTITY.vatNumber,
      registeredAddress: LEGAL_ENTITY.registeredAddress,
    },
    thirdPartyNotices: CREDITS_COMMAND,
  };
}

function acceptedLine(info: LegalInfo): string {
  if (info.accepted) {
    return t('commands.legal.accepted', {
      version: info.accepted.version,
      at: info.accepted.acceptedAt ?? '-',
      method: info.accepted.method ?? '-',
    });
  }
  return info.acceptedUnreachable
    ? t('commands.legal.acceptedUnreachable')
    : t('commands.legal.notAccepted');
}

/** The entity sentence: an absent optional value drops out with its label. */
function entityLine({ entity }: LegalInfo): string {
  const vars = {
    // What the record states beyond the invoice fields, for a sentence that names it.
    ...(LEGAL_ENTITY as { facts?: Readonly<Record<string, string>> }).facts,
    name: entity.legalName,
    code: entity.registryCode,
    register: entity.registerName,
    vat: entity.vatNumber,
    address: entity.registeredAddress,
  };
  if (entity.registryCode && entity.vatNumber) return t('commands.legal.entity', vars);
  if (entity.registryCode) return t('commands.legal.entityNoVat', vars);
  if (entity.vatNumber) return t('commands.legal.entityNoCode', vars);
  return t('commands.legal.entityNoNumbers', vars);
}

export function renderLegal(info: LegalInfo): string {
  const lines = [t('commands.legal.documentsTitle')];
  for (const doc of info.documents) {
    lines.push(
      doc.url === doc.bindingUrl
        ? `  ${doc.id}: ${doc.url}`
        : `  ${doc.id}: ${doc.url} (${t('commands.legal.binding')}: ${doc.bindingUrl})`
    );
  }
  lines.push(
    '',
    t('commands.legal.terms', { version: info.terms.version, effective: info.terms.effective }),
    `  sha256: ${info.terms.sha256}`,
    `  ${info.terms.archiveUrl}`
  );
  if (info.upcoming) {
    lines.push(
      t('commands.legal.upcoming', {
        version: info.upcoming.version,
        effective: info.upcoming.effective,
      })
    );
  }
  lines.push(
    acceptedLine(info),
    '',
    entityLine(info),
    t('commands.legal.credits', { command: info.thirdPartyNotices })
  );
  return lines.join('\n');
}

/** `rdc legal terms|credits`: the bundled legal documents and the third-party credits. */
export function registerLegalCommand(program: Command): void {
  const legal = program
    .command('legal')
    .summary(t('commands.legal.groupDescriptionShort'))
    .description(t('commands.legal.groupDescription'));

  // legal terms [--json]
  legal
    .command('terms')
    .summary(t('commands.legal.descriptionShort'))
    .description(t('commands.legal.description'))
    .option('--json', t('options.json'))
    .action(async (options: { json?: boolean }) => {
      try {
        const info = await collectLegalInfo();
        const json = options.json === true || program.opts().output === 'json';
        outputService.print(json ? JSON.stringify(info, null, 2) : renderLegal(info));
      } catch (error) {
        handleError(error);
      }
    });

  registerCreditsCommand(legal, program);
}
