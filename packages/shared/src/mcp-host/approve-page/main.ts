/** The entry of the bundle: reads what the shell put on the page, and starts. */
import { type PageConfig, runApprovePage } from './client.js';

const config = JSON.parse(document.getElementById('config')?.textContent ?? '{}') as PageConfig;
void runApprovePage(document, config, {
  fetch: (input, init) => fetch(input, init),
  getAssertion: (publicKey) => navigator.credentials.get({ publicKey }),
});
