import { describe, expect, it } from "vitest";
import { releaseProblems } from "../../scripts/release-rules.mjs";

const ready = { branch: "main", dirtyFiles: "", siteKey: "0x4AAAAAAAexample", secretNames: ["TURNSTILE_SECRET"] };

describe("release rules", () => {
  it("allows a clean, configured main", () => {
    expect(releaseProblems(ready)).toEqual([]);
  });

  it.each([
    ["another branch", { branch: "dev" }],
    ["uncommitted changes", { dirtyFiles: " M src/index.ts" }],
    ["no site key", { siteKey: "" }],
    ["a test site key", { siteKey: "1x00000000000000000000AA" }],
    ["no secret", { secretNames: [] }],
    ["secrets that cannot be checked", { secretNames: null }],
  ])("blocks %s", (_label, change) => {
    expect(releaseProblems({ ...ready, ...change })).toHaveLength(1);
  });
});
