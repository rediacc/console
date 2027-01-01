/** The rules of a manifest that look at more than one field. Each answers with one plain sentence per finding. */

import { isSensitiveKey } from '../telemetry/utils.js';
import type { AppSetup, BlockOf, Blueprint, BlueprintBlock } from './manifest.js';
import type { BlueprintText, TextPart } from './text.js';

type Program = BlockOf<'web' | 'process' | 'timer'>;
type Check = (setup: AppSetup) => string[];
type ManifestCheck = (blueprint: Blueprint) => string[];

const blocksOf = <Use extends BlueprintBlock['use']>(b: AppSetup, ...uses: Use[]) =>
  b.blocks.filter((block): block is BlockOf<Use> => (uses as string[]).includes(block.use));

const programsOf = (b: AppSetup): Program[] => blocksOf(b, 'web', 'process', 'timer');
const databasesOf = (b: AppSetup) => blocksOf(b, 'postgresql', 'mariadb');
const servicesOf = (b: AppSetup) => [...programsOf(b), ...databasesOf(b), ...blocksOf(b, 'redis')];
const publicWebOf = (b: AppSetup) => blocksOf(b, 'web').filter((block) => block.public);
const publicPortsOf = (b: AppSetup) => blocksOf(b, 'extra_port').filter((block) => block.public);
const madePasswordsOf = (b: AppSetup) => blocksOf(b, 'passwords').flatMap((block) => block.ids);

const repeated = (items: string[]) => [
  ...new Set(items.filter((item, i) => items.indexOf(item) !== i)),
];

const publicPortHasHealth: Check = (b) => {
  const checked = new Set(blocksOf(b, 'health').map((block) => block.program));
  const reachable = [
    ...publicWebOf(b).map((block) => block.id),
    ...publicPortsOf(b).map((block) => block.program),
  ];
  return [...new Set(reachable)]
    .filter((id) => !checked.has(id))
    .map((id) => `The program "${id}" has a public port and needs a health check.`);
};

const keepsAFolder: Check = (b) =>
  databasesOf(b).length > 0 || programsOf(b).some((program) => program.kept)
    ? []
    : ['A blueprint needs at least one kept folder.'];

const namesAreUnique: Check = (b) => {
  const lists = [
    servicesOf(b).map((block) => block.id),
    b.asks.map((ask) => ask.id),
    madePasswordsOf(b),
    (b.steps ?? []).map((step) => step.id),
  ];
  return lists.flatMap((names) => repeated(names).map((id) => `The name "${id}" is used twice.`));
};

/** Every install form ends with the question who will use the app, and its id is `reach`. */
const reachIsKept: Check = (b) =>
  b.asks.some((ask) => ask.id === 'reach')
    ? ['The name "reach" is kept for the question who will use the app.']
    : [];

/** A folder is kept or may be lost, and never lies in one of the other kind: what is in memory would hide what is kept. */
const scratchIsApart: Check = (b) =>
  programsOf(b).flatMap((program) =>
    (program.scratch ?? []).flatMap((lost) =>
      (program.kept ?? [])
        .filter(
          ({ in: path }) => `${path}/`.startsWith(`${lost}/`) || `${lost}/`.startsWith(`${path}/`)
        )
        .map(({ in: path }) => `The folder "${lost}" may be lost, and "${path}" is kept.`)
    )
  );

/** Databases and Redis keep `data/<id>`, so a program cannot take a folder of that name. */
const foldersAreUnique: Check = (b) => {
  const own = [...databasesOf(b), ...blocksOf(b, 'redis')].map((block) => block.id);
  const kept = programsOf(b).flatMap((program) => (program.kept ?? []).map((k) => k.folder));
  return repeated([...own, ...kept]).map((folder) => `The folder "${folder}" is kept twice.`);
};

const programsExist: Check = (b) => {
  const programs = programsOf(b);
  const ids = new Set(programs.map((program) => program.id));
  const named = [
    ...blocksOf(b, 'health', 'extra_port').map((block) => block.program),
    ...(b.steps ?? []).flatMap((step) => ('program' in step ? [step.program] : [])),
    ...(b.firstAdmin.how === 'setting' ? [b.firstAdmin.program] : []),
  ];
  return [...new Set(named)]
    .filter((id) => !ids.has(id))
    .map((id) => `The program "${id}" does not exist.`);
};

/** A program waits only for earlier ones, so no circle can arise. */
const orderIsClear: Check = (b) => {
  const earlier = new Set([...databasesOf(b), ...blocksOf(b, 'redis')].map((block) => block.id));
  const found: string[] = [];
  for (const program of programsOf(b)) {
    for (const id of program.after ?? []) {
      if (!earlier.has(id)) {
        found.push(
          `The program "${program.id}" can only wait for a program named before it, and "${id}" is not.`
        );
      }
    }
    if (!('onlyForSteps' in program)) earlier.add(program.id);
  }
  return found;
};

const derivedProgramsFit: Check = (b) => {
  const originals = new Set(
    programsOf(b)
      .filter((program) => !('sameAs' in program) || !program.sameAs)
      .map((program) => program.id)
  );
  return blocksOf(b, 'process', 'timer').flatMap((program) => {
    if (!program.sameAs) {
      return program.image ? [] : [`The program "${program.id}" needs an image or "sameAs".`];
    }
    return originals.has(program.sameAs)
      ? []
      : [`The program "${program.id}" can only follow a program with an image of its own.`];
  });
};

const oneHealthEach: Check = (b) =>
  repeated(blocksOf(b, 'health').map((block) => block.program)).map(
    (id) => `The program "${id}" has two health checks.`
  );

const stepProgramsStayInside: Check = (b) => {
  const idle = new Set(
    blocksOf(b, 'process')
      .filter((block) => block.onlyForSteps)
      .map((block) => block.id)
  );
  return blocksOf(b, 'health', 'extra_port')
    .filter((block) => idle.has(block.program))
    .map((block) => `The program "${block.program}" runs only for steps and has no port or check.`);
};

const oneWebAddress: Check = (b) =>
  publicWebOf(b).length > 1 ? ['Only one program may have the public web page.'] : [];

const portsAreUnique: Check = (b) =>
  repeated(publicPortsOf(b).map((block) => `${block.port}/${block.protocol}`)).map(
    (port) => `The public port ${port} is used twice.`
  );

const kindFits: ManifestCheck = (b) => {
  const web = publicWebOf(b).length === 1;
  const database = databasesOf(b).length > 0;
  const originals = programsOf(b).filter((p) => !('sameAs' in p) || !p.sameAs).length;
  const fits: Record<Blueprint['kind'], boolean> = {
    web: web && !database,
    web_with_database: web && database,
    ports_only: !web && publicPortsOf(b).length > 0,
    several_programs: originals > 1,
    ordered_steps: b.steps !== undefined,
  };
  return fits[b.kind] ? [] : [`The kind "${b.kind}" does not fit the blocks.`];
};

const answersFit: ManifestCheck = (b) => {
  const { web_port: webPort, ports, data } = b.answers;
  const found: string[] = [];
  if (webPort !== (publicWebOf(b)[0]?.port ?? 'none')) {
    found.push('The answer web_port differs from the public web page of the blocks.');
  }
  const open = publicPortsOf(b).map((block) => `${block.port}/${block.protocol}`);
  const named = new Set<string>(ports);
  if (named.size !== open.length || open.some((entry) => !named.has(entry))) {
    found.push('The answer ports differs from the public ports of the blocks.');
  }
  const kept = new Set(programsOf(b).flatMap((program) => (program.kept ?? []).map((k) => k.in)));
  for (const path of data) {
    if (!kept.has(path)) found.push(`The answer data names "${path}", which no block keeps.`);
  }
  return found;
};

const SECRET_WORD =
  /\b(?:pass(?:word|phrase|code)|secret|token|(?:api|access|private)[ -]?key)s?\b/i;

/** The id or the words of the question say that it wants a secret. A name such as `token_count` counts too: a question has to be clear. */
const soundsSecret = (ask: Blueprint['asks'][number]): boolean =>
  isSensitiveKey(ask.id) || SECRET_WORD.test(`${ask.id.replaceAll('_', ' ')} ${ask.label}`);

const secretsAreMarked: Check = (b) =>
  b.asks
    .filter((ask) => !ask.secret && soundsSecret(ask))
    .map(
      ({ id }) =>
        `The question "${id}" asks for a password, a token or a key and is not marked secret.`
    );

const asksFit: Check = (b) =>
  b.asks.flatMap((ask) => {
    const preset = ask.default;
    if (ask.secret && (ask.choices || preset !== undefined)) {
      return [`The question "${ask.id}" is secret and takes neither choices nor a default.`];
    }
    return ask.choices && preset !== undefined && !ask.choices.includes(preset)
      ? [`The default of the question "${ask.id}" is not one of its choices.`]
      : [];
  });

function commandsOf(b: AppSetup): BlueprintText[][] {
  const blocks = blocksOf(b, 'web', 'process', 'timer', 'health');
  return [...blocks, ...(b.steps ?? [])].flatMap((item) =>
    'command' in item && item.command ? [item.command] : []
  );
}

const settingsOf = (b: AppSetup): BlueprintText[] =>
  programsOf(b).flatMap((program) => Object.values(program.env ?? {}));

const placeholders = (texts: BlueprintText[]) =>
  texts.flat().filter((part): part is Exclude<TextPart, { kind: 'text' }> => part.kind !== 'text');

const adminUserOf = (b: AppSetup): BlueprintText[] =>
  b.firstAdmin.how === 'no_admin' ? [] : [b.firstAdmin.user];

const placeholdersExist: Check = (b) => {
  const asked = new Set(b.asks.map((ask) => ask.id));
  const made = new Set(madePasswordsOf(b));
  const used = placeholders([...settingsOf(b), ...commandsOf(b).flat(), ...adminUserOf(b)]);
  const passwords = [
    ...used.filter((part) => part.kind === 'password').map((part) => part.id),
    ...databasesOf(b).map((block) => block.password),
    ...blocksOf(b, 'mariadb').map((block) => block.rootPassword),
    ...blocksOf(b, 'redis').map((block) => block.password),
    ...(b.firstAdmin.how === 'no_admin' ? [] : [b.firstAdmin.password]),
  ];
  return [
    ...[...new Set(passwords)]
      .filter((id) => !made.has(id))
      .map((id) => `The password "${id}" is not made by any block.`),
    ...used
      .filter((part) => part.kind === 'ask' && !asked.has(part.id))
      .map((part) => `The question "${part.id}" is not asked.`),
  ];
};

const isScriptFlag = (part: BlueprintText | undefined): boolean =>
  part?.length === 1 && part[0].kind === 'text' && /^-[A-Za-z]*c$/.test(part[0].text);

/** A command is seen in the list of processes, and a value inside a script would run as a part of it. Both take values from settings. */
const commandsAreSafe: Check = (b) => {
  const secret = new Set(b.asks.filter((ask) => ask.secret).map((ask) => ask.id));
  const hidden = (part: TextPart) =>
    part.kind === 'password' || (part.kind === 'ask' && secret.has(part.id));
  return commandsOf(b).flatMap((words) => [
    ...(words.flat().some(hidden)
      ? ['A command holds no password or secret; a setting of the program can.']
      : []),
    ...(words.some((word, i) => isScriptFlag(words[i - 1]) && placeholders([word]).length > 0)
      ? ['A script holds no placeholder; it reads a setting of the program.']
      : []),
  ]);
};

const adminFits: Check = (b) => {
  const admin = b.firstAdmin;
  if (admin.how === 'no_admin') return [];
  const found = admin.user.every((part) => part.kind === 'text' || part.kind === 'ask')
    ? []
    : ['The name of the first admin is a text or an answer.'];
  if (admin.how === 'step' && !b.steps?.some((step) => step.id === admin.step)) {
    found.push(`The step "${admin.step}" does not exist.`);
  }
  if (admin.how === 'setting') {
    const program = programsOf(b).find((p) => p.id === admin.program);
    const used = placeholders(Object.values(program?.env ?? {}));
    if (!used.some((part) => part.kind === 'password' && part.id === admin.password)) {
      found.push(`No setting of "${admin.program}" takes the password of the first admin.`);
    }
  }
  return found;
};

/** They hold for every setup, whoever wrote it. */
const SETUP_CHECKS: Check[] = [
  namesAreUnique,
  reachIsKept,
  foldersAreUnique,
  scratchIsApart,
  programsExist,
  orderIsClear,
  derivedProgramsFit,
  oneHealthEach,
  stepProgramsStayInside,
  oneWebAddress,
  portsAreUnique,
  asksFit,
  secretsAreMarked,
  placeholdersExist,
  commandsAreSafe,
  adminFits,
];

/** What a package that is offered promises beyond that. */
const PACKAGE_CHECKS: ManifestCheck[] = [publicPortHasHealth, keepsAFolder, kindFits, answersFit];

export const checkSetup = (setup: AppSetup): string[] =>
  SETUP_CHECKS.flatMap((check) => check(setup));

export const checkBlueprint = (blueprint: Blueprint): string[] => [
  ...PACKAGE_CHECKS.flatMap((check) => check(blueprint)),
  ...checkSetup(blueprint),
];
