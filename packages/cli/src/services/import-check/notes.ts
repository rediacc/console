/** The messages of `rdc repo import-check`, each under a stable code: the code is the JSON contract, the text follows the language. */

import { t } from '../../i18n/index.js';
import type { Change, Note } from './types.js';

type Params = Record<string, string | number>;

export const reason = (code: string, params?: Params): Note => ({
  code,
  message: t(`commands.repo.importCheck.reason.${code}`, params),
});

export const change = (code: string, service: string | null, params?: Params): Change => ({
  code,
  service,
  message: t(`commands.repo.importCheck.change.${code}`, params),
});

export const unseen = (code: string, params?: Params): Note => ({
  code,
  message: t(`commands.repo.importCheck.unseen.${code}`, params),
});
