/**
 * The settings file `.env` of a repository: secret answers as `SECRET_<ID>=...` lines.
 *
 * Docker compose and a shell read the same file by different rules. Measured with compose 5.8 and bash: single quotes mean the same to both unless the value holds a single quote or ends with an odd number of backslashes, and double quotes with escapes mean the same to both unless it holds a backquote. A value that fits neither is refused.
 */

import { BlueprintRefusal, say, type TextKey } from './install-texts.js';

const MAX_VALUE = 1000;
const CONTROL = /[\p{Cc}\u2028\u2029\ufeff]/u;

interface SecretAnswer {
  ask: string;
  /** The question as the person read it. */
  label: string;
  variable: string;
  value: string;
}

const endsOpen = (value: string): boolean => (/\\*$/.exec(value)?.[0].length ?? 0) % 2 === 1;

function problemOf(value: string): TextKey | undefined {
  if (value === '') return 'refused.VALUE_EMPTY';
  if (CONTROL.test(value)) return 'refused.VALUE_LINE';
  if (value.length > MAX_VALUE) return 'refused.VALUE_LONG';
  const isSingleSafe = !value.includes("'") && !endsOpen(value);
  return isSingleSafe || !value.includes('`') ? undefined : 'refused.VALUE_QUOTES';
}

function quoted(value: string): string {
  if (!value.includes("'") && !endsOpen(value)) return `'${value}'`;
  return `"${value.replaceAll(/[\\"$]/g, String.raw`\$&`)}"`;
}

/** The lines of the settings file. The refusal names the question and never the value. */
export function settingsText(answers: readonly SecretAnswer[]): string {
  return answers
    .map(({ ask, label, variable, value }) => {
      const problem = problemOf(value);
      if (problem) {
        throw new BlueprintRefusal('ANSWER_REFUSED', say(problem, { label, max: MAX_VALUE }), {
          data: { question: ask },
        });
      }
      return `${variable}=${quoted(value)}\n`;
    })
    .join('');
}

/**
 * Writes the standard input to `.env` in the folder `$1`, for the user the other files belong to. A file that is already there stays: it may hold passwords the machine has made. Nothing is printed.
 */
export const SETTINGS_SCRIPT = `cd "$1" || exit 1
if [ -e .env ] || [ -L .env ]; then exit 3; fi
umask 077
set -C
cat > .env.new || exit 1
chown --reference=docker-compose.yml .env.new && chmod 600 .env.new && mv -n .env.new .env && [ ! -e .env.new ] && exit 0
rm -f .env.new
exit 1`;
