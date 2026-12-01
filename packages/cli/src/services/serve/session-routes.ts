/**
 * The two legs of the config-key grant an executor serves: open a session (an ephemeral X25519 key
 * in a signed offer, carrying a company executor's regional certificate) and accept the sealed CEK.
 * Split out of server.ts, which registers it.
 */
import { PROXY_ROUTES } from '@rediacc/shared/cli-contract/wire';
import { decodeExecutorCertHeader, EXECUTOR_CERT_HEADER } from '@rediacc/shared/config-crypto';
import type { Hono } from 'hono';
import { authenticateBearer, bearerOf } from './auth.js';
import type { ServeDeps } from './deps.js';
import { statusFor } from './error-status.js';
import { CekHandoffBlobSchema } from './handoff-schema.js';

export function registerSessionRoutes(app: Hono, deps: ServeDeps): void {
  /**
   * Open a session: mint an ephemeral X25519 keypair so the client can seal the
   * config key to it, and sign the offer with the executor identity so the client
   * can tell this executor's key from one substituted on the way. The server never
   * sees the key any other way.
   */
  app.post(PROXY_ROUTES.session, async (c) => {
    try {
      const principal = await authenticateBearer(c.req.header('authorization'), deps.auth);
      // A company executor's certificate arrives from the account Worker on every open (EXECUTOR_CERT_HEADER); a missing or malformed one is refused by a company identity, ignored by every other.
      const { sessionId, offer } = await deps.sessions.open(
        principal,
        deps.crypto.generateEphemeralKeyPair,
        deps.crypto.exportPublicKey,
        decodeExecutorCertHeader(c.req.header(EXECUTOR_CERT_HEADER))
      );
      // The key to seal to travels only inside the signed offer: a client that takes a bare key off the wire has nothing to take.
      return c.json({ sessionId, offer });
    } catch (error) {
      const { status, message, code } = statusFor(error);
      return c.json({ error: message, ...(code ? { code } : {}) }, status);
    }
  });

  /** Accept the sealed CEK for a session. It is held in RAM and never written. */
  app.post(PROXY_ROUTES.sessionCekPattern, async (c) => {
    try {
      // The grant is bound to the principal who OPENED the session: this is the same identity, resolved by the account server, that grantCek checks the session against. A valid token for a different user cannot complete someone else's grant.
      const principal = await authenticateBearer(c.req.header('authorization'), deps.auth);
      const blob = CekHandoffBlobSchema.parse(await c.req.json());
      const sessionId = c.req.param('id');
      await deps.sessions.grantCek(sessionId, blob, principal);
      if (deps.recordGrant) {
        try {
          // The bearer that completed the grant is the account server's proof that this user granted the session; without the record no config token is minted for it (PLAN-backup-program S7).
          await deps.recordGrant(sessionId, bearerOf(c.req.header('authorization')));
        } catch (error) {
          // A key the account server will not serve a config under is dropped rather than held: nothing in RAM outlives a grant the server refused.
          deps.sessions.close(sessionId);
          throw error;
        }
      }
      return c.json({ ok: true });
    } catch (error) {
      const { status, message, code } = statusFor(error);
      return c.json({ error: message, ...(code ? { code } : {}) }, status);
    }
  });
}
