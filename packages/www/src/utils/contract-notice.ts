import { dateTag } from '@rediacc/shared/i18n/types';
/** The network half of the cancel and withdrawal pages, and the text of what was sent. */

export type NoticeKind = 'cancel' | 'withdraw';

export interface ContractNotice {
  kind: NoticeKind;
  name: string;
  accountEmail: string;
  receiptEmail?: string;
  contractRef?: string;
  cause?: 'ordinary' | 'for_cause';
  reason?: string;
  /** `YYYY-MM-DD`; left out: as early as possible. */
  wantedEnd?: string;
  lang: string;
}

export interface NoticeAnswer {
  id: string;
  receivedAt: string;
  mailSent: boolean;
}

export async function sendNotice(
  notice: ContractNotice & { company_url?: string }
): Promise<NoticeAnswer> {
  const res = await fetch(`${window.location.origin}/account/api/v1/contract-notices`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(notice),
  });
  if (!res.ok) throw new Error(`the server answered ${res.status}`);
  return (await res.json()) as NoticeAnswer;
}

/** The declaration as the customer keeps it: every line that was filled in, with the date and time it arrived. */
export function noticeText(
  notice: ContractNotice,
  answer: NoticeAnswer,
  t: (key: string) => string
): string {
  const ns = 'pages.contractNotice';
  const received = new Intl.DateTimeFormat(dateTag(notice.lang), {
    dateStyle: 'long',
    timeStyle: 'long',
    timeZone: 'Europe/Berlin',
  }).format(new Date(answer.receivedAt));
  const rows: [string, string | undefined][] = [
    [`${ns}.done.received`, received],
    [`${ns}.fields.name`, notice.name],
    [`${ns}.fields.accountEmail`, notice.accountEmail],
    [`${ns}.fields.contractRef`, notice.contractRef],
    [
      `${ns}.fields.cause`,
      notice.cause && t(`${ns}.cause.${notice.cause === 'ordinary' ? 'ordinary' : 'forCause'}`),
    ],
    [`${ns}.fields.reason`, notice.reason],
    [
      `${ns}.fields.when`,
      notice.kind === 'cancel' ? (notice.wantedEnd ?? t(`${ns}.when.earliest`)) : undefined,
    ],
    [`${ns}.done.reference`, answer.id.slice(0, 8).toUpperCase()],
  ];
  return [
    t(`${ns}.${notice.kind}.declaration`),
    '',
    ...rows.flatMap(([label, value]) => (value ? [`${t(label)}: ${value}`] : [])),
  ].join('\n');
}
