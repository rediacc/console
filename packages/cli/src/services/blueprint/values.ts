/** Fills the placeholders of a blueprint and quotes every value from outside for the place it goes to. */

import type { Blueprint, BlueprintAsk, BlueprintText, TextPart } from '@rediacc/shared/blueprint';

/** Everything the composer takes beside the manifest. A secret answer is not among it: the installer writes that one to the `.env` file of the repository. */
export interface ComposeInput {
  /** What the person answered, by the id of the question. */
  answers?: Record<string, string>;
  /** Values the installer worked out, by the name in `{{given:...}}`. */
  given?: Record<string, string>;
  /** The public host name of the app, once there is one. */
  publicHost?: string;
}

/** The manifest and the values do not make an app. The message never holds a value. */
export class BlueprintComposeError extends Error {
  override name = 'BlueprintComposeError';
}

const MAX_VALUE = 200;
const NOT_ONE_LINE = /[\p{Cc}\u2028\u2029\ufeff]/u;
const HOST_NAME =
  /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*$/;
/** renet fills these two into settings before compose reads them, even behind a doubled dollar sign. */
const ENGINE_VARIABLE = /\$\{?(?:SERVICE_IP|REDIACC_NETWORK_ID)/;

export const passwordVariable = (id: string): string => `PASSWORD_${id.toUpperCase()}`;
export const secretVariable = (id: string): string => `SECRET_${id.toUpperCase()}`;

/** A text compose takes as it is: a doubled dollar sign stands for one, so no variable is read from it. */
export const literal = (text: string): string => text.replaceAll('$', '$$$$');

function checkValue(name: string, value: string): string {
  if (value.length > MAX_VALUE) {
    throw new BlueprintComposeError(`The value "${name}" has more than ${MAX_VALUE} characters.`);
  }
  if (NOT_ONE_LINE.test(value)) {
    throw new BlueprintComposeError(`The value "${name}" is not one line of plain text.`);
  }
  return value;
}

function answerOf(ask: BlueprintAsk, answers: Record<string, string>): string {
  const value = Object.hasOwn(answers, ask.id) ? answers[ask.id] : ask.default;
  if (value === undefined) {
    throw new BlueprintComposeError(`The question "${ask.id}" has no answer.`);
  }
  if (ask.choices && !ask.choices.includes(value)) {
    throw new BlueprintComposeError(`The answer to "${ask.id}" is not one of its choices.`);
  }
  return checkValue(ask.id, value);
}

export class BlueprintValues {
  private readonly answers = new Map<string, string>();
  private readonly secrets: Set<string>;
  private readonly given: Record<string, string>;
  private readonly host: string | undefined;

  constructor(blueprint: Blueprint, input: ComposeInput) {
    const answers = input.answers ?? {};
    this.secrets = new Set(blueprint.asks.filter((ask) => ask.secret).map((ask) => ask.id));
    this.given = input.given ?? {};
    this.host = input.publicHost;
    const open = blueprint.asks.filter((ask) => !ask.secret);
    for (const id of Object.keys(answers)) {
      if (this.secrets.has(id)) {
        throw new BlueprintComposeError(`The answer to "${id}" is secret and is not composed.`);
      }
      if (!open.some((ask) => ask.id === id)) {
        throw new BlueprintComposeError(`The answer "${id}" belongs to no question.`);
      }
    }
    for (const ask of open) this.answers.set(ask.id, answerOf(ask, answers));
    if (this.host !== undefined && !HOST_NAME.test(this.host)) {
      throw new BlueprintComposeError('The public address is not a host name.');
    }
  }

  /** The value of one part, or undefined for an address that does not exist yet. */
  private value(part: Exclude<TextPart, { kind: 'password' }>): string | undefined {
    if (part.kind === 'text') return part.text;
    if (part.kind === 'ask') return this.answers.get(part.id);
    if (part.kind === 'given') {
      if (!Object.hasOwn(this.given, part.id)) {
        throw new BlueprintComposeError(`The given value "${part.id}" is missing.`);
      }
      return checkValue(part.id, this.given[part.id]);
    }
    if (this.host === undefined) return undefined;
    return part.id === 'url' ? `https://${this.host}` : this.host;
  }

  private settingPart(part: TextPart): string | undefined {
    if (part.kind === 'password') return `\${${passwordVariable(part.id)}}`;
    if (part.kind === 'ask' && this.secrets.has(part.id)) return `\${${secretVariable(part.id)}}`;
    const value = this.value(part);
    return value === undefined ? undefined : literal(value);
  }

  /** A setting of a program for the compose text. Undefined leaves the setting out. */
  setting(name: string, text: BlueprintText): string | undefined {
    const parts = text.map((part) => this.settingPart(part));
    if (parts.includes(undefined)) return undefined;
    const value = parts.join('');
    if (ENGINE_VARIABLE.test(value)) {
      throw new BlueprintComposeError(`The setting "${name}" names a variable of the engine.`);
    }
    return value;
  }

  /** The words of a command, not quoted for anything yet. */
  words(program: string, command: BlueprintText[]): string[] {
    return command.map((text) => {
      const word = text.map((part) => this.plainPart(program, part)).join('');
      const [first] = text;
      if (first.kind !== 'text' && word.startsWith('-')) {
        throw new BlueprintComposeError(
          `The value "${first.id}" starts with "-" and would be an option of the command.`
        );
      }
      return word;
    });
  }

  private plainPart(program: string, part: TextPart): string {
    const value = part.kind === 'password' ? undefined : this.value(part);
    if (value === undefined) {
      throw new BlueprintComposeError(
        `A command of "${program}" needs the value "${part.kind === 'text' ? '' : part.id}", which it cannot have.`
      );
    }
    return value;
  }

  /** The name of the first admin, as the person reads it. */
  plain(text: BlueprintText): string {
    return this.words('first admin', [text])[0];
  }
}
