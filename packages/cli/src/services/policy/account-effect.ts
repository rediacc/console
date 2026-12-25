/**
 * The commands whose effect lies on the account server and not on a machine. Where a repository runs says nothing about
 * whose backups they delete, so a placement on a development VM lifts no rule for them.
 *
 * Only the ones with a rule for originals are listed: `backup snapshots delete`, `backup retention set` and the like
 * have none, so there is nothing for a placement to lift.
 */
export function actsOnAccount(pathKey: string, params: Readonly<Record<string, unknown>>): boolean {
  if (pathKey === 'backup purge') return true;
  return (
    pathKey === 'repo delete' && Boolean(params['purge-backups'] ?? params.purgeBackups ?? false)
  );
}
