import { describe, expect, it } from "vitest";
import { send, stubOutbound } from "./harness";

/** Seeded, so a failure reproduces exactly. */
function random(seed: number) {
  return () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

const VALUES: unknown[] = [
  null, true, 0, -1, 1e308, "", " ", "x".repeat(5000), "\u0000\u001b[31m", "\ud800", "💥", "' OR 1=1 --",
  "<img src=x onerror=alert(1)>", "a@b.co", "page_view", [], ["a"], {}, { toString: null }, { length: 9 },
];
const KEYS = ["name", "email", "company", "phone", "type", "location", "message", "source",
  "turnstileToken", "event_type", "path", "label", "machine_id", "referrer", "__proto__", "constructor"];
const RAW = ["", "{", "null", "[]", "\"text\"", "123", "{}trailing", "\ufeff{}", "[".repeat(10_000)];

describe("hostile input never causes a server error", () => {
  const next = random(20261229);
  const pick = <T>(list: T[]) => list[Math.floor(next() * list.length)];
  const bodies = [
    ...RAW,
    ...Array.from({ length: 150 }, () => {
      const fields = Array.from({ length: Math.floor(next() * 8) }, () => [pick(KEYS), pick(VALUES)]);
      // Half start from a plausible submission, so they reach the deeper code paths
      const base = next() < 0.5 ? { name: "a", email: "a@b.co", turnstileToken: "t", event_type: "page_view" } : {};
      return JSON.stringify({ ...base, ...Object.fromEntries(fields) });
    }),
  ];

  it.each(["/api/enquiries", "/api/events"])("%s", async (path) => {
    stubOutbound();
    for (const rawBody of bodies) {
      const res = await send(path, { method: "POST", rawBody });
      expect([201, 400, 403, 413], rawBody.slice(0, 200)).toContain(res.status);
    }
  });
});
