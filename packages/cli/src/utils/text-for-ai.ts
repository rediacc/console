/**
 * The text of a failure for an AI that runs rdc in a terminal. It is masked with the values of its config and with what a name or a
 * shape shows to be a secret. The answer of a command and a request are masked where they leave (services/core/output.ts, services/serve).
 */

import { currentRequestContext } from '../services/core/request-context.js';
import { masked, withoutConfigValues } from '../services/redact/shortened.js';
import { isAgentEnvironment } from './agent-environment.js';

export const isAiAtTerminal = (): boolean =>
  currentRequestContext() === undefined && isAgentEnvironment();

/** What a machine or a program wrote. */
export const machineTextForReader = (text: string): string =>
  isAiAtTerminal() ? masked(text) : text;

/** A sentence of rdc. It speaks of tokens and passwords itself, so the values are masked and its own words stay. */
export const errorTextForReader = (text: string): string =>
  isAiAtTerminal() ? withoutConfigValues(text) : text;
