/**
 * The config-plane and `other`-plane commands the executor serves against the session config (PLAN-rmcp-local-mcp LM10, decision D57), keyed by command path with the reason. Each reads or writes only the config the request scope holds, or calls the account server with the session token, and so needs no machine; a write goes back to the store through the executor's config writeback (packages/cli/src/services/serve/config-writeback.ts). Every other non-machine command stays refused. None of them reaches a machine, so none is a machine job and `--background` refuses them.
 *
 * This is the one table: the contract generator reads it to mark the commands proxyCapable, and the contract validator derives EXECUTOR_SERVED_COMMANDS from it, so the two cannot drift. It lives here, not in the generated contract, because a contract under validation cannot vouch for itself.
 *
 * Held back on purpose: `config list` (its subject is the config files on the caller's disk, so the MCP surface keeps it local; through the executor it could only ever name the one session config), `config delete` (the request scope refuses deleting the session config), `config audit log|verify` (they read the executor's own audit file, which spans every session on it), `backup retention set` and `backup immutability set` (their PUT account routes are deliberately outside the executor account-route table), `config field get` (it would hand a plaintext secret to the browser; `repo secret get` and `config show` stay served below and wait on an output-permission check of their own), `repo secret set|unset` and `config access add|remove|ranges` (they need an authorization check of their own), and every device-local command.
 */
export const EXECUTOR_SERVED: Readonly<Record<string, string>> = {
  'backup immutability show':
    'Calls the account server with the session token the executor holds for the grant.',
  'backup manifests':
    'Calls the account server with the session token the executor holds for the grant.',
  'backup reconcile':
    'Calls the account server with the session token the executor holds for the grant.',
  'backup retention':
    'Calls the account server with the session token the executor holds for the grant.',
  'backup retention preview':
    'Calls the account server with the session token the executor holds for the grant.',
  'advisory list':
    'Reads the account advisory feed for the session account and the advisories imported on the executor, verifying each signature.',
  'advisory show':
    'Reads one advisory from the account feed for the session account and the advisories imported on the executor, verifying each signature.',
  'backup store key remove':
    'Writes the session config through the request-scoped remote state, which pushes the change back to the store. Only for a request a person has approved with the passkey.',
  'backup store key set':
    'Writes the session config through the request-scoped remote state, which pushes the change back to the store. The values come from a sealed request a person has approved; --stdin is refused: the executor has no stdin of the caller.',
  'backup strategy bind':
    'Writes the session config through the request-scoped remote state, which pushes the change back to the store.',
  'backup strategy list':
    'Reads the session config held by the request scope, never another config on the executor.',
  'backup strategy remove':
    'Writes the session config through the request-scoped remote state, which pushes the change back to the store.',
  'backup strategy set':
    'Writes the session config through the request-scoped remote state, which pushes the change back to the store. The churn estimate reads no measurement on the executor, so an RPO target needs --no-estimate there.',
  'backup strategy show':
    'Reads the session config held by the request scope, never another config on the executor.',
  'backup strategy unbind':
    'Writes the session config through the request-scoped remote state, which pushes the change back to the store.',
  'backup undelete':
    'Calls the account server with the session token the executor holds for the grant.',
  'backup usage':
    'Calls the account server with the session token the executor holds for the grant.',
  'blueprint list':
    'Prints the app packages bundled with the CLI build; nothing of the caller is read.',
  'blueprint show':
    'Prints one app package bundled with the CLI build; nothing of the caller is read.',
  'cluster status':
    'Reads the session config held by the request scope, never another config on the executor.',
  'config access list':
    'Reads the session config held by the request scope, never another config on the executor.',
  'config clear':
    'Writes the session config through the request-scoped remote state, which pushes the change back to the store.',
  'config field list':
    'Prints the sensitivity registry bundled with the CLI build; nothing of the caller is read.',
  'config field set':
    'Writes the session config through the request-scoped remote state, which pushes the change back to the store. `--new -` is refused: the executor has no stdin of the caller.',
  'config field unset':
    'Writes the session config through the request-scoped remote state, which pushes the change back to the store.',
  'config prune':
    'Writes the session config through the request-scoped remote state, which pushes the change back to the store.',
  'config set':
    'Writes the session config through the request-scoped remote state, which pushes the change back to the store.',
  'config show':
    'Reads the session config held by the request scope, never another config on the executor.',
  'feedback list':
    'Calls the account server with the session token the executor holds for the grant.',
  'feedback report':
    "Calls the account server with the session token the executor holds for the grant. The --last and --command forms read the recorded command history the EXECUTOR holds, not the caller's, so a remote caller reaches that history.",
  'feedback show':
    'Calls the account server with the session token the executor holds for the grant.',
  'incident status':
    'Calls the account server with the single-use forensics read ticket the dispatch carries (PLAN-forensics-investigation D8); without one it refuses.',
  'legal credits':
    "Prints the credits bundled with the CLI build; nothing of the caller's is read.",
  'legal terms':
    'Prints the bundled legal documents and reads the accepted terms from the account server with the session token.',
  'machine access remove':
    'Writes the session config through the request-scoped remote state, which pushes the change back to the store.',
  'machine access set':
    'Writes the session config through the request-scoped remote state, which pushes the change back to the store.',
  'machine access show':
    'Reads the session config held by the request scope, never another config on the executor.',
  'machine add':
    'Writes the session config through the request-scoped remote state, which pushes the change back to the store. With a password from a sealed request it first logs in to the new machine and puts the public key of the session config there.',
  'machine fingerprint':
    'Reads the host keys of the one address the request names and nothing of the caller; the hosted executor refuses an address that is not public.',
  'machine infra set':
    'Writes the session config through the request-scoped remote state, which pushes the change back to the store.',
  'machine infra show':
    'Reads the session config held by the request scope, never another config on the executor.',
  'machine infra tls clear':
    'Writes the state of the session config through the request-scoped remote state, which pushes the change back to the store.',
  'machine infra tls status':
    'Reads the session config held by the request scope, never another config on the executor.',
  'machine list':
    'Reads the session config held by the request scope, never another config on the executor.',
  'machine remove':
    'Writes the session config through the request-scoped remote state, which pushes the change back to the store.',
  'provider add':
    'Writes the session config through the request-scoped remote state, which pushes the change back to the store.',
  'provider list':
    'Reads the session config held by the request scope, never another config on the executor.',
  'provider remove':
    'Writes the session config through the request-scoped remote state, which pushes the change back to the store.',
  'repo canary status':
    'Reads the session config held by the request scope, never another config on the executor.',
  'repo flows':
    'Calls the account server with the single-use forensics read ticket the dispatch carries (PLAN-forensics-investigation D8); without one it refuses.',
  'repo opens':
    'Calls the account server with the single-use forensics read ticket the dispatch carries (PLAN-forensics-investigation D8); without one it refuses.',
  'repo replicate status':
    'Reads the session config held by the request scope, never another config on the executor.',
  'repo secret get':
    'Reads the session config held by the request scope, never another config on the executor.',
  'repo secret list':
    'Reads the session config held by the request scope, never another config on the executor.',
};

/** The command paths of EXECUTOR_SERVED. */
export const EXECUTOR_SERVED_COMMANDS: ReadonlySet<string> = new Set(Object.keys(EXECUTOR_SERVED));
