/**
 * The fixed questions about an app, with the values an answer may have.
 *
 * The same ids and values are used where a model is measured on unknown apps, so an answer of a blueprint can serve as an example letter by letter.
 */
export const EXAM_QUESTIONS = [
  {
    id: 'image',
    ask: 'Which Docker image runs it?',
    kind: 'text',
    note: 'name without tag; when the maker has none, the best known one by others',
  },
  {
    id: 'image_by',
    ask: 'Who makes that image?',
    kind: 'one',
    of: ['maker', 'third_party', 'none'],
  },
  {
    id: 'reach',
    ask: 'How is it reached from outside?',
    kind: 'one',
    of: ['web_only', 'web_and_ports', 'ports_only', 'nothing'],
  },
  {
    id: 'web_port',
    ask: 'On which port inside the container does its web page answer?',
    kind: 'number_or_none',
  },
  {
    id: 'ports',
    ask: 'Which other ports must be open to the internet?',
    kind: 'ports',
    note: 'like 25565/tcp; an empty list when none',
  },
  {
    id: 'database',
    ask: 'Which database does it need outside its own container?',
    kind: 'one_or_more',
    of: ['none', 'postgresql', 'mariadb_mysql', 'mongodb', 'other'],
    note: 'several when the person may choose; none when a file inside is the usual way',
  },
  {
    id: 'helpers',
    ask: 'What else must run beside it?',
    kind: 'many',
    of: ['redis', 'second_process_same_image', 'timer', 'other_service'],
    note: 'only what it cannot do without',
  },
  { id: 'data', ask: 'Which folders inside the container must survive?', kind: 'paths' },
  {
    id: 'first_admin',
    ask: 'How does the first administrator come to be?',
    kind: 'one',
    of: ['setting', 'open_setup_page', 'log', 'command', 'no_admin'],
  },
  {
    id: 'signup_open',
    ask: 'Can strangers register by themselves after a plain start?',
    kind: 'one',
    of: ['yes', 'no'],
  },
  {
    id: 'public_address',
    ask: 'How does it learn its public address?',
    kind: 'one',
    of: ['not_needed', 'setting', 'setup_page', 'file'],
  },
  {
    id: 'memory',
    ask: 'How much memory should it have at least?',
    kind: 'one',
    of: ['1gb', '2gb', '4gb', '8gb_or_more'],
  },
  {
    id: 'accept_licence',
    ask: 'Does it refuse to start until a licence or terms are accepted?',
    kind: 'one',
    of: ['yes', 'no'],
  },
  {
    id: 'buy_licence',
    ask: 'Does it refuse to work without a licence that is paid for?',
    kind: 'one',
    of: ['yes', 'no'],
  },
  {
    id: 'needs_mail',
    ask: 'Does it refuse to start or to work without a mail server to send with?',
    kind: 'one',
    of: ['yes', 'no'],
  },
  {
    id: 'extra_rights',
    ask: 'Does it refuse to start or to work without more rights than a plain container has?',
    kind: 'one',
    of: ['yes', 'no'],
  },
  {
    id: 'needs_graphics_card',
    ask: 'Does it refuse to start or to work without a graphics card?',
    kind: 'one',
    of: ['yes', 'no'],
  },
  {
    id: 'names',
    ask: 'Which setting names take the database host, user, password and name, and the public address?',
    kind: 'names',
    of: ['db_host', 'db_user', 'db_password', 'db_name', 'public_address'],
    note: 'the name of the environment variable; leave out what does not exist',
  },
] as const;

type Question = (typeof EXAM_QUESTIONS)[number];
export type ExamQuestionId = Question['id'];
type QuestionWithValues = Extract<Question, { of: readonly string[] }>;
type ValuesOf<Id extends ExamQuestionId> = Extract<QuestionWithValues, { id: Id }>['of'];

/** The values question `id` allows. */
export function examValues<Id extends QuestionWithValues['id']>(id: Id): ValuesOf<Id> {
  const question = EXAM_QUESTIONS.find((q) => q.id === id) as QuestionWithValues;
  return question.of as ValuesOf<Id>;
}
