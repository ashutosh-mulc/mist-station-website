import { describe, expect, it, vi } from "vitest";
import { MAX_BODY_BYTES } from "../../src/http/request";
import { count, newIp, ORIGIN, post, send, stubOutbound, validEnquiry } from "./harness";

describe("Turnstile (fails closed)", () => {
  const good = { success: true, action: "enquiry", hostname: "mist.test" };

  it.each([
    ["the token is rejected", { siteverify: { success: false } }],
    ["the action is for another form", { siteverify: { ...good, action: "login" } }],
    ["the action is missing", { siteverify: { ...good, action: undefined } }],
    ["the token came from another site", { siteverify: { ...good, hostname: "evil.test" } }],
    ["success is only truthy", { siteverify: { ...good, success: "true" } }],
    ["siteverify errors", { siteverifyStatus: 500 }],
  ])("rejects when %s", async (_label, stub) => {
    stubOutbound(stub);
    expect((await post("/api/enquiries", validEnquiry())).status).toBe(403);
    expect(await count("enquiries")).toBe(0);
  });

  it("rejects when siteverify is unreachable", async () => {
    expect((await post("/api/enquiries", validEnquiry())).status).toBe(403);
    expect(await count("enquiries")).toBe(0);
  });

  it.each([undefined, "", 42, "x".repeat(2049)])("rejects token %#", async (turnstileToken) => {
    const outbound = stubOutbound();
    expect((await post("/api/enquiries", validEnquiry({ turnstileToken }))).status).toBe(403);
    expect(outbound).not.toHaveBeenCalled();
  });

  it.each(["invalid-input-secret", "missing-input-secret"])(
    "reports %s as our fault, not the visitor's",
    async (code) => {
      stubOutbound({ siteverify: { success: false, "error-codes": [code] }, siteverifyStatus: 400 });
      expect((await post("/api/enquiries", validEnquiry())).status).toBe(503);
      expect(await count("enquiries")).toBe(0);
    },
  );

  it.each([{ TURNSTILE_SECRET: undefined }, { TURNSTILE_HOSTNAMES: " , " }])(
    "closes the form when not configured %#",
    async (env) => {
      stubOutbound();
      expect((await post("/api/enquiries", validEnquiry(), { env })).status).toBe(503);
      expect(await count("enquiries")).toBe(0);
    },
  );
});

describe("public POST gate", () => {
  const paths = ["/api/enquiries", "/api/events"];

  it.each(paths)("%s rejects other origins", async (path) => {
    for (const Origin of ["https://evil.test", "null", "http://mist.test"]) {
      const res = await post(path, validEnquiry(), { headers: { Origin } });
      expect(res.status).toBe(403);
    }
  });

  it("accepts its own origin", async () => {
    const res = await post("/api/events", { event_type: "page_view" }, { headers: { Origin: ORIGIN } });
    expect(res.status).toBe(201);
  });

  it.each(paths)("%s caps the body size, even without a Content-Length", async (path) => {
    const rawBody = new ReadableStream({
      start(controller) {
        const chunk = new Uint8Array(8 * 1024).fill(97);
        for (let sent = 0; sent <= MAX_BODY_BYTES; sent += chunk.length) controller.enqueue(chunk);
        controller.close();
      },
    });
    expect((await send(path, { method: "POST", rawBody })).status).toBe(413);
  });

  it.each([
    ["/api/enquiries", 5, validEnquiry()],
    ["/api/events", 30, { event_type: "page_view" }],
  ])("%s allows %i requests a minute per address", async (path, limit, body) => {
    stubOutbound();
    const ip = newIp();
    const statuses = [];
    for (let i = 0; i < limit + 3; i++) statuses.push((await post(path, body, { ip })).status);

    expect(statuses.filter((status) => status === 201)).toHaveLength(limit);
    expect(statuses.slice(limit)).toEqual([429, 429, 429]);
    expect((await post(path, body)).status).toBe(201); // another visitor is unaffected
  });
});

describe("admin routes", () => {
  const paths = ["/api/admin/enquiries", "/api/admin/events"];
  const auth = (Authorization: string) => ({ headers: { Authorization } });

  it.each(paths)("%s needs the exact bearer token", async (path) => {
    for (const value of ["", "Bearer ", "Bearer wrong", "test-admin-token", "Basic test-admin-token", "Bearer test-admin-token2"]) {
      expect((await send(path, auth(value))).status).toBe(401);
    }
    expect((await send(path, auth("Bearer test-admin-token"))).status).toBe(200);
  });

  it("is closed to everyone when no token is configured", async () => {
    const res = await send(paths[0], { ...auth("Bearer undefined"), env: { ADMIN_TOKEN: undefined } });
    expect(res.status).toBe(401);
  });

  it("limits token guessing", async () => {
    const ip = newIp();
    const statuses = [];
    for (let i = 0; i < 13; i++) statuses.push((await send(paths[0], { ...auth(`Bearer guess-${i}`), ip })).status);
    expect(statuses.slice(10)).toEqual([429, 429, 429]);
  });

  it("does not reveal which admin paths exist", async () => {
    expect((await send("/api/admin/nope")).status).toBe(401);
  });
});

describe("responses", () => {
  it("carry protective headers", async () => {
    const { headers } = await send("/api/health");
    expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(headers.get("X-Frame-Options")).toBe("DENY");
    expect(headers.get("Cache-Control")).toBe("no-store");
    expect(headers.get("Access-Control-Allow-Origin")).toBeNull();
  });

  it("hide internal errors", async () => {
    const DB = { prepare: vi.fn(() => { throw new Error("D1_ERROR: secret table detail"); }) };
    const res = await send("/api/health", { env: { DB: DB as unknown as D1Database } });
    expect(res).toMatchObject({ status: 500, data: { error: "Internal server error." } });
  });

  it("expose only the public site key in /api/config", async () => {
    expect((await send("/api/config")).data).toEqual({ turnstileSiteKey: "test-site-key" });
  });
});
