/**
 * resolveLoginOrgId: a stored token's org is used as recorded; a REDIACC_TOKEN env token records
 * none, so the license report names it once and the answer is reused.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const mockState = vi.hoisted(() => ({ current: undefined as unknown }));
const mockFetch = vi.hoisted(() => vi.fn());

vi.mock("../subscription-auth.js", () => ({
  getSubscriptionTokenState: () => mockState.current,
}));
vi.mock("../account-client.js", () => ({ accountServerFetch: mockFetch }));
vi.mock("../../telemetry/telemetry.js", () => ({
  telemetryService: { setUserContext: vi.fn(), trackError: vi.fn() },
}));

import { resolveLoginOrgId } from "../license.js";

const ready = (token: string, orgId?: string) => ({
  kind: "ready",
  token: { token, serverUrl: "https://acct.test", ...(orgId ? { orgId } : {}) },
  serverUrl: "https://acct.test",
});

describe("resolveLoginOrgId", () => {
  beforeEach(() => mockFetch.mockReset());

  it("uses the org a stored token recorded, without a request", async () => {
    mockState.current = ready("t-stored", "org-1");
    expect(await resolveLoginOrgId()).toBe("org-1");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("asks the server once for an env token that records no org", async () => {
    mockState.current = ready("t-env");
    mockFetch.mockResolvedValue({
      subscriptionId: "s",
      planCode: "p",
      status: "active",
      orgId: "org-2",
    });
    expect(await resolveLoginOrgId()).toBe("org-2");
    expect(await resolveLoginOrgId()).toBe("org-2");
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("is undefined when there is no login", async () => {
    mockState.current = { kind: "missing" };
    expect(await resolveLoginOrgId()).toBeUndefined();
  });
});
