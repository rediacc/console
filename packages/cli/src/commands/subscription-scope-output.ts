import { outputService } from '../services/core/output.js';

/** The server, organization and team lines of a login or status view. Held apart from subscription-output.ts, which types its other renderers from the license module, so a command that only talks to the account server does not reach the machine code (review 88be233f.1). */
export function outputSubscriptionScope(input: {
  orgName?: string;
  teamName?: string;
  serverUrl?: string;
}): void {
  if (input.serverUrl) {
    outputService.report(`Server: ${input.serverUrl}`);
  }
  if (input.orgName) {
    outputService.report(`Organization: ${input.orgName}`);
  }
  if (input.teamName) {
    outputService.report(`Team: ${input.teamName}`);
  }
}
