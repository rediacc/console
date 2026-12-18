/** The Worker the workerd runner bundles: POST the fixtures, get the report back. */
import { type KatFixtures, type ModernSubtle, runKat } from './kat-core.js';

export default {
  async fetch(request: Request): Promise<Response> {
    const fx = (await request.json()) as KatFixtures;
    const report = await runKat(crypto.subtle as unknown as ModernSubtle, fx);
    return Response.json({ ...report, runtime: navigator.userAgent });
  },
};
