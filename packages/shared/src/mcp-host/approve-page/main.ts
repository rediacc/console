/** The start of the page: reads what the shell put on it, and runs it. The bundle calls it (scripts/generate-approve-page.ts). */
import { type PageConfig, runApprovePage } from './client.js';

export function startApprovePage(): void {
  const config = JSON.parse(document.getElementById('config')?.textContent ?? '{}') as PageConfig;
  void runApprovePage(document, config, {
    fetch: (input, init) => fetch(input, init),
    getAssertion: (publicKey) => navigator.credentials.get({ publicKey }),
  });
}
