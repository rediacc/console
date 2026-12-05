/**
 * The group short description is bounded in code points, like a command summary (review 7d08bb7f.1):
 * an emoji counts once, not as two UTF-16 units.
 */
import { describe, expect, it } from "vitest";
import { ContractGroupSchema, SUMMARY_MAX_LENGTH } from "../validation.js";

const group = (groupDescriptionShort: string) => ({
  name: "repo",
  group: null,
  groupDescriptionShortKey: "k",
  groupDescriptionShort,
  groupDescriptionKey: "k2",
  groupDescription: "long",
});

describe("ContractGroupSchema groupDescriptionShort", () => {
  it("admits a description of SUMMARY_MAX_LENGTH emoji (code points, not UTF-16 units)", () => {
    expect(
      ContractGroupSchema.safeParse(group("😀".repeat(SUMMARY_MAX_LENGTH)))
        .success,
    ).toBe(true);
  });

  it("refuses one code point more (control)", () => {
    expect(
      ContractGroupSchema.safeParse(group("😀".repeat(SUMMARY_MAX_LENGTH + 1)))
        .success,
    ).toBe(false);
  });
});
