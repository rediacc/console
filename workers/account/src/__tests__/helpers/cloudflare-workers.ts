/** The two base classes of `cloudflare:workers` the account Worker extends, which exist only inside workerd. */

export class WorkerEntrypoint {
  constructor(
    protected ctx: unknown,
    protected env: unknown
  ) {}
}

export class DurableObject {
  constructor(
    protected ctx: unknown,
    protected env: unknown
  ) {}
}
