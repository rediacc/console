/**
 * How people say what the docs call by another word. A search of the docs reads the words of a query, and beside them,
 * with less weight, the words of the docs for the same thing. One line for each thing; the left side is what a person
 * says, the right side what a page says.
 */
const SAID_AS: Readonly<Record<string, string>> = {
  'copy clone duplicate replica sandbox staging': 'fork',
  'server box computer host vm node hardware': 'machine',
  'app application site website project service container': 'repository',
  'reboot restart boot start startup': 'autostart boot',
  'keep kept long old age delete': 'retention',
  'internet offline disconnected isolated airgap': 'offline air-gapped',
  'really prove valid good check test integrity': 'verify',
  'dead broken gone lost crash fail failure disaster': 'recovery restore',
  'move transfer relocate switch': 'migrate migration',
  'ssl https padlock certificate cert': 'tls certificate',
  'domain subdomain address hostname url': 'dns domain',
  'bill receipt pay payment price cost money cancel': 'subscription invoice plan',
  'login signin sign password account': 'sign-in account two-factor',
  'safe secret vault encrypted key': 'vault config storage encryption',
  'code kit locked forgot': 'recovery key',
  'permission right role access colleague': 'role member policy',
  'undo revert rollback back mistake': 'rollback history commit',
  'phone android iphone tablet': 'mobile app',
  'chat bot assistant llm gpt claude': 'ai assistant agent',
  'country gdpr privacy europe law legal': 'region data protection compliance',
  'hack attack vulnerability cve breach': 'security advisory incident',
  'slow performance memory cpu disk full space': 'limits storage monitoring',
  'schedule nightly daily weekly cron automatic automatically': 'schedule strategy',
  'warn alert email message': 'notification',
};

/** Words of a question that say nothing of its subject. */
const ASKING =
  'work works working happen happens happened really know explain explained mean means tell get gets getting use used using need needed want possible between difference actually exactly thing things something someone am was were has have had will would should could if then than so about there their its into out up down again still already just only also';

const byWord = new Map(
  Object.entries(SAID_AS).flatMap(([said, page]) => said.split(' ').map((word) => [word, page]))
);
const asking = new Set(ASKING.split(' '));

const wordsOf = (query: string): string[] => query.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** The singular of a word people say, so that "servers" is a "server". */
const singular = (word: string): string =>
  byWord.has(word) ? word : word.replace(/(?<=\w{3})(?:es|s)$/, '');

/** The words of a query that name its subject. */
export const subjectOf = (query: string): string =>
  wordsOf(query)
    .filter((word) => !asking.has(word))
    .join(' ');

/** What the docs call the things a query names, without the words it has already. */
export function saidByDocs(query: string): string {
  const words = wordsOf(query);
  const found = words.flatMap((word) => (byWord.get(singular(word)) ?? '').split(' '));
  return [...new Set(found)].filter((word) => word && !words.includes(word)).join(' ');
}
