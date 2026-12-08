/**
 * PLAN-run-animations RA8: `rdc serve` builds its run index with the overlay lookup, so a command's
 * step keys are relayed as `run_planned` when renet sends none and its `run_data` keys are bounded.
 */
import { describe, expect, it } from "vitest";
import {
  createServeRunIndex,
  overlayLookup,
  sharedOverlayFor,
} from "../run-index-overlay.js";

const PRINCIPAL = { accountId: "a", orgId: "o" } as never;

describe("the overlay lookup", () => {
  it("flattens each step emits and allows only the event data keys", () => {
    const lookup = overlayLookup([
      {
        command: "x run",
        steps: [{ emits: ["a", "b"] }, { emits: ["b", "c"] }],
        data: { k: { from: "event" }, n: { from: "args" } },
      },
    ]);
    const hints = lookup("x run");
    expect(hints?.planned).toEqual(["a", "b", "c"]);
    expect([...(hints?.dataPolicy?.allow ?? [])]).toEqual(["k"]);
    expect(lookup("other")).toBeUndefined();
  });

  it("reads the shared package overlays", () => {
    expect(sharedOverlayFor()("repo fork")?.planned).toContain("cow_reflink");
  });
});

describe("the serve run index", () => {
  it("relays the overlay plan before the first step when renet sent none", () => {
    const index = createServeRunIndex({
      accountUrl: "https://account.test",
      executorToken: "rdt_executor",
      fetchImpl: (() =>
        Promise.resolve(Response.json({ ok: true }))) as typeof fetch,
    });
    const run = index.begin({
      principal: PRINCIPAL,
      runId: "r1",
      pathKey: "repo fork",
    });
    const out = run.stream.relay({ type: "step_start", name: "cow_reflink" });
    expect(out.map((e) => e.type)).toEqual(["run_planned", "step_start"]);
    expect(out[0]?.steps).toContain("cow_reflink");
  });
});

describe("rdc serve", () => {
  it("builds its run index through the overlay lookup", async () => {
    const { readFileSync } = await import("node:fs");
    const source = readFileSync(
      new URL("../../../commands/serve.ts", import.meta.url),
      "utf8",
    );
    expect(source).toContain("createServeRunIndex(");
    expect(source).not.toMatch(/\bcreateRunIndex\(/);
  });
});
