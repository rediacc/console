/**
 * What the pool and the lease client share: the lease's reading, the split of the machine's idle by it, and the interface the pool holds a lease through.
 *
 * WHY A FILE OF ITS OWN. lease-client.ts is loaded by the trace tools (trace-honest.ts, path-trace.ts), so it is in the judge key every trace receipt is issued under (trace-receipt.ts). While these lived in pool.ts the whole scheduler was in that key too, and one scheduler edit voided every receipt (2026-12-23: 295 at once), though no trace runs through the scheduler. Nothing here may import pool.ts; trace-receipt.test.ts holds the real closure to that.
 */

/** What the lease reports before a pass. `free`, `share` and `total` are Infinity when nothing is leased, and `runs`, `weight` and `weights` are absent. */
export interface LeaseView {
  /** Cores the pool may still start on beyond `inUse`: the broker's free tokens plus the slack of tokens this run already holds. */
  free: number;
  /** This run's weighted share of the machine, ceil(total * weight / weights) (lease-client.ts weightedShare), live runs counting this one; ceil(total / live runs) when every run is weight 1. */
  share: number;
  /** Tokens in the machine-wide pool. */
  total: number;
  /** Live runs on the lease, as the broker counts them; absent when nothing is leased. `share` is a ceil, so it cannot be divided back into this. */
  runs?: number;
  /** This run's weight in the share (`REDIACC_RUN_WEIGHT` where the broker started, else 1); absent when nothing is leased. */
  weight?: number;
  /** The live runs' weight sum, this run's own included, never below `weight`; absent when nothing is leased. */
  weights?: number;
}

/** What `reclaimableCores` splits the machine's idle by: weights / weight, this run's weighted part of it, or the live run count when the lease carries no weights. */
export function idleDivisor(view: LeaseView | undefined): number {
  if (view?.weight !== undefined && view.weights !== undefined && view.weight >= 1)
    return Math.max(1, view.weights / view.weight);
  return view?.runs ?? 1;
}

/**
 * What runPool needs of the machine-wide core lease, implemented by lease-client.ts. Kept as an interface here so the pool, the simulator and the selftest never spawn a broker.
 */
export interface PoolLease {
  /** True when the grants are backed by a lease (a broker, or one this process inherited), so a child must not lease the same cores again (CI_CORE_LEASE_HELD). */
  readonly held: boolean;
  /** When the run registered with the lease, epoch ms, for the settle (SETTLE_MS). Absent when nothing is leased, which never settles. */
  readonly openedAt?: number;
  /** The lease's free cores, this run's share and the pool's total (LeaseView); every field Infinity when nothing is leased. */
  available(inUse: number): Promise<LeaseView>;
  /** Hold exactly ceil(cores) tokens, acquiring or releasing the difference; returns the tokens held afterwards (Infinity when nothing is leased). A short acquire is not an error: the caller reads the count. */
  reconcile(cores: number): Promise<number>;
}
