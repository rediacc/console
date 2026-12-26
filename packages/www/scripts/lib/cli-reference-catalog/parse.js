import {
  brokenRule,
  extractFlagNames,
  findCommand,
  GLOBAL_ALWAYS_VALID,
  GLOBAL_VALUE_FLAGS,
  getCliReferenceCatalog,
  getCommandRules,
  getCommandTree,
  optionExpectsValue,
  optionIsVariadic,
} from './catalog.js';

function parseShellTokens(text) {
  const tokens = [];
  let current = '';
  let quote = null;
  let escaped = false;

  for (const char of text) {
    if (escaped) {
      current += char;
      escaped = false;
      continue;
    }

    if (char === '\\') {
      escaped = true;
      continue;
    }

    if (quote) {
      if (char === quote) {
        quote = null;
      } else {
        current += char;
      }
      continue;
    }

    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }

    if (/\s/.test(char)) {
      if (current) {
        tokens.push(current);
        current = '';
      }
      continue;
    }

    current += char;
  }

  if (current) tokens.push(current);
  return tokens;
}

function stripInlineComment(text) {
  let inQuote = null;
  for (let ci = 0; ci < text.length; ci++) {
    const ch = text[ci];
    if (ch === '\\') {
      ci++;
      continue;
    }
    if ((ch === '"' || ch === "'") && !inQuote) {
      inQuote = ch;
      continue;
    }
    if (ch === inQuote) {
      inQuote = null;
      continue;
    }
    if (ch === '#' && !inQuote && (ci === 0 || /\s/.test(text[ci - 1]))) {
      return text.slice(0, ci).trimEnd();
    }
    // A shell operator ends the rdc command; everything after it belongs to the
    // shell, not to rdc. Without this, `rdc config audit log --since 1h > out.json` parsed `>` and `out.json` as two positional args and reported a spurious "excess positional" error -- a false positive, and a noisy gate is the failure mode that gets gates suppressed. `>` must be WHITESPACE-PRECEDED to count as a redirect. Docs are full of `<ref>` / `<source>` / `<machine-name>`
    // placeholders whose closing bracket
    // is preceded by a letter; treating those as redirects truncated the command
    // mid-placeholder and made every mandatory option after it look missing.
    if (!inQuote && ch === '>' && ci > 0 && /\s/.test(text[ci - 1])) {
      return text.slice(0, ci).trimEnd();
    }
    if (!inQuote && (ch === '|' || ch === ';')) {
      return text.slice(0, ci).trimEnd();
    }
    if (!inQuote && ch === '&' && text[ci + 1] === '&') {
      return text.slice(0, ci).trimEnd();
    }
  }
  return text;
}

/**
 * The command path of an `rdc …` invocation, resolved against the real command
 * tree: `rdc machine add machine-11 --ip …` -> `machine add`.
 *
 * Callers must not infer this by scanning for the first `-`/`<` token. That
 * heuristic was correct only while every target was a flag (`--name foo`). Once
 * targets became positional refs, a CONCRETE value (`machine-11`) was
 * indistinguishable from a subcommand, while a `<placeholder>` still stopped the
 * scan -- so a storyboard and the cast recording of the very same command
 * resolved to different paths and compared unequal.
 *
 * Returns null when the text is not an `rdc` command (shell tools, etc.), so the
 * caller can fall back to its own handling.
 */
export function rdcCommandPath(commandText) {
  const tokens = parseShellTokens(stripInlineComment(String(commandText).trim()));
  if (tokens[0] !== 'rdc') return null;

  // Skip global options (and their values) before the subcommand path begins.
  const rootOptionDefs = getCommandTree().options ?? [];
  let index = 1;
  while (index < tokens.length && tokens[index].startsWith('-')) {
    const token = tokens[index];
    const flag = token.includes('=') ? token.split('=')[0] : token;
    if (
      !token.includes('=') &&
      (optionExpectsValue(flag, rootOptionDefs) || GLOBAL_VALUE_FLAGS.has(flag))
    ) {
      index += 1;
    }
    index += 1;
  }

  return findCommand(tokens.slice(index)).commandPath;
}

export function parseRdcCommand(commandText) {
  const tokens = parseShellTokens(stripInlineComment(commandText.trim()));
  if (tokens[0] !== 'rdc') {
    return { ok: false, reason: 'not-rdc' };
  }

  const tree = getCommandTree();
  const rootOptionDefs = tree.options ?? [];
  const rootFlags = new Set([...GLOBAL_ALWAYS_VALID]);
  for (const option of rootOptionDefs) {
    for (const name of extractFlagNames(option.flags)) rootFlags.add(name);
  }

  let index = 1;
  while (index < tokens.length && tokens[index].startsWith('-')) {
    const token = tokens[index];
    const flag = token.includes('=') ? token.split('=')[0] : token;

    if (!rootFlags.has(flag)) {
      return { ok: false, reason: 'unknown-global-option', flag, commandText };
    }

    if (
      !token.includes('=') &&
      (optionExpectsValue(flag, rootOptionDefs) || GLOBAL_VALUE_FLAGS.has(flag))
    ) {
      index += 1;
    }

    index += 1;
  }

  if (index >= tokens.length) {
    return { ok: true, rootOnly: true, commandText };
  }

  const tokensAfterRoot = tokens.slice(index);
  const found = findCommand(tokensAfterRoot);
  if (!found.node) {
    return {
      ok: false,
      reason: 'unknown-command',
      near: tokensAfterRoot[0] || '',
      commandText,
    };
  }

  const commandOptionDefs = found.node.options ?? [];
  const validFlags = new Set([...GLOBAL_ALWAYS_VALID]);
  for (const option of rootOptionDefs) {
    for (const name of extractFlagNames(option.flags)) validFlags.add(name);
  }
  for (const option of commandOptionDefs) {
    for (const name of extractFlagNames(option.flags)) validFlags.add(name);
  }

  const args = found.node.arguments ?? [];
  const variadicIndex = args.findIndex((arg) => arg.variadic);

  let positionals = 0;
  const seenFlags = new Set();
  const positionalValues = [];
  const optionValues = new Map();
  let i = index + found.consumed;
  while (i < tokens.length) {
    const token = tokens[i];
    const flagName = token.includes('=') ? token.split('=')[0] : token;
    // A variadic positional swallows dash-prefixed tokens (`rdc repo exec mail ls -la`), but only those the command does NOT define. A defined flag is still a flag: otherwise `rdc backup download mail@prod --to /mnt/usb` (variadic `refs` at index 0) read `--to` as a ref and reported its mandatory option missing.
    const canConsumeVariadic =
      variadicIndex !== -1 && positionals >= variadicIndex && !validFlags.has(flagName);

    if (token.startsWith('-') && !canConsumeVariadic) {
      const flag = flagName;
      seenFlags.add(flag);
      if (!validFlags.has(flag)) {
        return {
          ok: false,
          reason: 'unknown-option',
          flag,
          commandPath: found.commandPath,
          commandText,
        };
      }

      if (
        !token.includes('=') &&
        (optionExpectsValue(flag, rootOptionDefs) ||
          optionExpectsValue(flag, commandOptionDefs) ||
          GLOBAL_VALUE_FLAGS.has(flag))
      ) {
        const isVariadic =
          optionIsVariadic(flag, rootOptionDefs) || optionIsVariadic(flag, commandOptionDefs);
        i += 1;
        optionValues.set(flag, tokens[i]);
        if (isVariadic) {
          // Variadic options (e.g. --local <paths...>) consume everything up to the next flag
          while (i + 1 < tokens.length && !tokens[i + 1].startsWith('-')) {
            i += 1;
          }
        }
      }
    } else {
      positionals += 1;
      positionalValues.push(token);
    }

    i += 1;
  }

  const requiredArgs = args.filter((arg) => arg.required).length;
  if (positionals < requiredArgs) {
    return {
      ok: false,
      reason: 'missing-required-args',
      commandPath: found.commandPath,
      requiredArgs,
      positionals,
      commandText,
    };
  }

  const maxPositionals = variadicIndex !== -1 ? Infinity : args.length;
  if (positionals > maxPositionals) {
    return {
      ok: false,
      reason: 'excess-positional-args',
      commandPath: found.commandPath,
      expected: args.length,
      actual: positionals,
      commandText,
    };
  }

  for (const option of commandOptionDefs) {
    if (!option.mandatory) continue;
    const names = extractFlagNames(option.flags);
    if (!names.some((name) => seenFlags.has(name))) {
      return {
        ok: false,
        reason: 'missing-mandatory-option',
        commandPath: found.commandPath,
        flag: option.flags,
        commandText,
      };
    }
  }

  const rules = getCommandRules(found.commandPath);
  if (rules.length > 0) {
    const longs = new Map();
    for (const option of commandOptionDefs) {
      const names = extractFlagNames(option.flags);
      const long = names.find((n) => n.startsWith('--'));
      if (long) longs.set(long.slice(2), names);
    }
    const argNames = args.map((arg) => arg.name);
    const optionHit = (name) => {
      const names = longs.get(name);
      return names?.find((n) => seenFlags.has(n));
    };
    const given = (name) => {
      if (longs.has(name)) return optionHit(name) !== undefined;
      const at = argNames.indexOf(name);
      return at !== -1 && positionalValues.length > at;
    };
    const valueFor = (name) => {
      if (longs.has(name)) return optionValues.get(optionHit(name));
      return positionalValues[argNames.indexOf(name)];
    };
    const rule = brokenRule(rules, given, valueFor);
    if (rule) {
      return {
        ok: false,
        reason: 'rule-violation',
        commandPath: found.commandPath,
        rule,
        commandText,
      };
    }
  }

  const catalog = getCliReferenceCatalog();
  const entry = catalog.get(found.commandPath);
  if (!entry) {
    return {
      ok: false,
      reason: 'missing-reference-entry',
      commandPath: found.commandPath,
      commandText,
    };
  }
  if (!entry.documented) {
    return {
      ok: false,
      reason: 'missing-reference-entry',
      commandPath: found.commandPath,
      commandText,
    };
  }

  return {
    ok: true,
    rootOnly: false,
    commandPath: found.commandPath,
    entry,
    commandText,
    // The values as read: positionals in order, and each value option by the flag as written (`-m`). The site's
    // run labels read the same values from a sample chat's command (src/components/live/command-args.ts).
    positionals: positionalValues,
    options: Object.fromEntries(optionValues),
  };
}

export function mergeContinuationLines(lines, startIndex) {
  let command = lines[startIndex].trim();
  let endIndex = startIndex;
  while (command.endsWith('\\') && endIndex + 1 < lines.length) {
    command = `${command.slice(0, -1).trimEnd()} ${lines[endIndex + 1].trim()}`;
    endIndex += 1;
  }
  return { command, endIndex };
}
