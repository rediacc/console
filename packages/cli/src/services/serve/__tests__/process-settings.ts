/**
 * Every setting that this process holds, for a test that compares two moments: the environment, what node keeps for the
 * process, and each value that a module of rdc keeps at its top, exported or not. Read through the inspector of node, so
 * that a new one is in it without a line here.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { type Runtime, Session } from 'node:inspector';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
/** A value of a module that can change: a `let`, or an object that is made once and kept. */
const KEPT = /^(?:export )?(?:let (\w+)|const (\w+)(?:: [^=]+)? = new (?!Error|RegExp|URL)\w)/gm;
const SLOT = '__settings_of_a_module__';

/** The modules that are not loaded for this: each does its work the moment it is loaded. */
const STARTS_AT_ONCE = new Set(['index.ts']);

export interface KeptModule {
  file: string;
  names: string[];
  /** Of these, each `let`. */
  changeable: string[];
}

export function modulesThatKeep(): KeptModule[] {
  return readdirSync(SRC, { recursive: true, encoding: 'utf8' })
    .filter(
      (file) => file.endsWith('.ts') && !file.includes('__tests__') && !file.endsWith('.d.ts')
    )
    .filter((file) => !STARTS_AT_ONCE.has(file))
    .map((file) => {
      const kept = [...readFileSync(join(SRC, file), 'utf8').matchAll(KEPT)];
      return {
        file,
        names: kept.map(([, changed, made]) => changed ?? made),
        changeable: kept.flatMap(([, changed]) => changed ?? []),
      };
    })
    .filter(({ names }) => names.length > 0);
}

/** Runs on an object that a module keeps: what it holds as text, three levels deep. */
const READER = `function () {
  const said = (value, depth) => {
    if (typeof value === 'function') return 'function';
    if (typeof value !== 'object' || value === null) return String(value);
    if (depth > 2) return '...';
    if (value instanceof Date) return value.toISOString();
    if (value instanceof Map) return ['map', ...[...value].map(([k, v]) => [String(k), said(v, depth + 1)])];
    if (value instanceof Set) return ['set', ...[...value].map(String)];
    if (Array.isArray(value)) return value.slice(0, 50).map((one) => said(one, depth + 1));
    return Object.fromEntries(Object.keys(value).slice(0, 80).map((key) => [key, said(value[key], depth + 1)]));
  };
  return JSON.stringify(said(this, 0));
}`;

function post<T>(session: Session, method: string, params: object): T {
  let answer: { error: Error | null; result?: T } | undefined;
  (session.post as (m: string, p: object, done: (e: Error | null, r?: T) => void) => void).call(
    session,
    method,
    params,
    (error, result) => {
      answer = { error, result };
    }
  );
  if (answer?.error || !answer?.result) throw answer?.error ?? new Error(`${method} said nothing`);
  return answer.result;
}

/** A function of the module, whose scopes are those of the module. */
function functionsOf(exported: Record<string, unknown>): unknown[] {
  return Object.values(exported).flatMap((value) => {
    if (typeof value === 'function') return [value];
    if (typeof value !== 'object' || value === null) return [];
    const made: unknown = value.constructor;
    const own = Object.values(value).filter((one) => typeof one === 'function');
    return made === Object || made === undefined ? own : [made, ...own];
  });
}

/** A value that the inspector hands over, as text. */
function textOf(session: Session, { value, objectId, unserializableValue }: Runtime.RemoteObject) {
  if (objectId === undefined) return String(unserializableValue ?? value);
  return String(
    post<Runtime.CallFunctionOnReturnType>(session, 'Runtime.callFunctionOn', {
      objectId,
      functionDeclaration: READER,
      returnByValue: true,
    }).result.value
  );
}

const insideOf = (session: Session, objectId: string) =>
  post<Runtime.GetPropertiesReturnType>(session, 'Runtime.getProperties', {
    objectId,
    ownProperties: true,
  });

/** The scopes around a function, the one of the whole process left out. */
function scopesOf(session: Session, one: unknown): string[] {
  const slot = globalThis as unknown as Record<string, unknown>;
  slot[SLOT] = one;
  const { result } = post<Runtime.EvaluateReturnType>(session, 'Runtime.evaluate', {
    expression: `globalThis.${SLOT}`,
  });
  delete slot[SLOT];
  const list = insideOf(session, String(result.objectId)).internalProperties?.find(
    ({ name }) => name === '[[Scopes]]'
  )?.value?.objectId;
  if (list === undefined) return [];
  return insideOf(session, list)
    .result.filter(({ value }) => !value?.description?.startsWith('Global'))
    .flatMap(({ value }) => value?.objectId ?? []);
}

/** What the scopes around the functions of one module hold under the names. */
function keptBy(session: Session, module: Record<string, unknown>, names: string[]) {
  const found: Record<string, string> = {};
  for (const one of functionsOf(module)) {
    if (names.every((name) => name in found)) break;
    const held = scopesOf(session, one).flatMap((scope) => insideOf(session, scope).result);
    for (const { name, value } of held.filter((each) => names.includes(each.name))) {
      if (value) found[name] ??= textOf(session, value);
    }
  }
  return found;
}

/** The modules of rdc that keep something, loaded, and a reader of all that the process holds. */
export async function processSettings() {
  const kept = modulesThatKeep();
  const loaded = await Promise.all(
    kept.map(async ({ file, names }) => ({
      file,
      names,
      module: (await import(join(SRC, file))) as Record<string, unknown>,
    }))
  );
  const read = (): Record<string, string> => {
    const session = new Session();
    session.connect();
    try {
      const all: Record<string, string> = {
        ...Object.fromEntries(
          Object.entries(process.env).map(([name, value]) => [`env ${name}`, String(value)])
        ),
        'process cwd': process.cwd(),
        'process argv': process.argv.join(' '),
        'process title': process.title,
        'process exitCode': String(process.exitCode),
      };
      for (const { file, names, module } of loaded) {
        const values = keptBy(session, module, names);
        for (const [name, value] of Object.entries(values)) {
          all[`${file}: ${name}`] = value;
        }
      }
      return all;
    } finally {
      session.disconnect();
    }
  };
  return {
    read,
    changeable: kept.flatMap(({ file, changeable }) =>
      changeable.map((name) => `${file}: ${name}`)
    ),
  };
}

/** The names of what differs between two readings. */
export function changedBetween(
  before: Record<string, string>,
  after: Record<string, string>
): string[] {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter((name) => before[name] !== after[name])
    .sort((one, other) => one.localeCompare(other));
}
