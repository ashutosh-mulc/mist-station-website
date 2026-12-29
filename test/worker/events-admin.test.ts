import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { count, post, send } from "./harness";

const admin = { headers: { Authorization: "Bearer test-admin-token" } };

describe("events", () => {
  it("stores an event, cutting over-long analytics values", async () => {
    const res = await post("/api/events", { event_type: "qr_scan", machine_id: "m".repeat(200) });
    expect(res.status).toBe(201);
    const row = await env.DB.prepare("SELECT * FROM events").first();
    expect(row).toMatchObject({ event_type: "qr_scan", path: "/", machine_id: "m".repeat(64) });
  });

  it.each(["", "drop", "PAGE_VIEW", null])("rejects event type %j", async (event_type) => {
    expect((await post("/api/events", { event_type })).status).toBe(400);
    expect(await count("events")).toBe(0);
  });
});

describe("admin listing", () => {
  it("returns newest first and clamps the limit", async () => {
    for (const label of ["first", "second", "third"]) {
      await post("/api/events", { event_type: "cta_click", label });
    }
    const two = await send("/api/admin/events?limit=2", admin);
    expect(two.data.events.map((e: { label: string }) => e.label)).toEqual(["third", "second"]);

    for (const [limit, expected] of [["-5", 1], ["abc", 3], ["1.5", 1], ["99999", 3]] as const) {
      expect((await send(`/api/admin/events?limit=${limit}`, admin)).data.count).toBe(expected);
    }
  });
});
