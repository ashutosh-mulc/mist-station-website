import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { ENQUIRY_LIMITS } from "../../src/domain/enquiry";
import { captureLogs, count, post, stubOutbound, validEnquiry } from "./harness";

const submit = (overrides: Record<string, unknown> = {}, options = {}) =>
  post("/api/enquiries", validEnquiry(overrides), options);

describe("POST /api/enquiries", () => {
  it("saves a verified enquiry with normalised fields", async () => {
    stubOutbound();
    const res = await submit({ name: "  Asha\n  Rao ", email: "ASHA@Example.com", message: "one\r\ntwo\u0000" });

    expect(res.status).toBe(201);
    const row = await env.DB.prepare("SELECT * FROM enquiries").first();
    expect(row).toMatchObject({
      id: res.data.id,
      name: "Asha Rao",
      email: "asha@example.com",
      message: "one\ntwo",
      enquiry_type: "Mall partnership",
      source: "website",
      status: "new",
    });
  });

  it("files an unknown enquiry type under Other", async () => {
    stubOutbound();
    await submit({ type: "<script>" });
    expect(await env.DB.prepare("SELECT enquiry_type AS t FROM enquiries").first("t")).toBe("Other");
  });

  it.each([
    ["a missing name", { name: "  " }],
    ["a missing email", { email: undefined }],
    ["a malformed email", { email: "nope@nodot" }],
    ["a second recipient in the email", { email: "a@b.co,victim@c.co" }],
    ["a non-string name", { name: { toString: "x" } }],
  ])("rejects %s before calling Turnstile", async (_label, overrides) => {
    const outbound = stubOutbound();
    const res = await submit(overrides);
    expect(res.status).toBe(400);
    expect(outbound).not.toHaveBeenCalled();
    expect(await count("enquiries")).toBe(0);
  });

  it.each(Object.entries(ENQUIRY_LIMITS))("accepts %s at its limit and rejects one more", async (field, limit) => {
    stubOutbound();
    const value = (length: number) =>
      field === "email" ? "a".repeat(length - 6) + "@bb.co" : "a".repeat(length);

    expect((await submit({ [field]: value(limit) })).status).toBe(201);
    const over = await submit({ [field]: value(limit + 1) });
    expect(over.status).toBe(400);
    expect(over.data.error).toContain(String(limit));
    expect(await count("enquiries")).toBe(1);
  });

  it("stores SQL metacharacters as plain text", async () => {
    stubOutbound();
    const hostile = "x'); DROP TABLE enquiries; --";
    expect((await submit({ name: hostile })).status).toBe(201);
    expect(await env.DB.prepare("SELECT name FROM enquiries").first("name")).toBe(hostile);
  });

  it("never writes contact details to the logs", async () => {
    stubOutbound();
    const logged = captureLogs();
    await submit({ phone: "+91 99999 11111", message: "private note" });
    expect(logged()).toContain("enquiry_created");
    for (const secret of ["asha@example.com", "Asha Rao", "99999", "private note"]) {
      expect(logged()).not.toContain(secret);
    }
  });
});

describe("notification email", () => {
  const emailEnv = { env: { RESEND_API_KEY: "re_test", NOTIFY_EMAIL: "owner@example.com" } };
  const resendCalls = (spy: ReturnType<typeof stubOutbound>) =>
    spy.mock.calls.filter(([url]) => String(url).includes("resend.com"));

  it("is sent to the owner with the visitor as reply-to", async () => {
    const outbound = stubOutbound();
    await submit({}, emailEnv);

    const [[, init]] = resendCalls(outbound);
    expect(JSON.parse(String(init!.body))).toMatchObject({
      to: ["owner@example.com"],
      reply_to: "asha@example.com",
      subject: "Mist Station enquiry: Mall partnership — Asha Rao",
    });
  });

  it("is skipped, with a warning, when not configured", async () => {
    const outbound = stubOutbound();
    const logged = captureLogs();
    expect((await submit()).status).toBe(201);
    expect(resendCalls(outbound)).toHaveLength(0);
    expect(logged()).toContain("enquiry_notification_not_configured");
  });

  it("does not fail the enquiry when the provider does", async () => {
    stubOutbound({ resendStatus: 500 });
    const logged = captureLogs();
    expect((await submit({}, emailEnv)).status).toBe(201);
    expect(await count("enquiries")).toBe(1);
    expect(logged()).toContain("resend_notification_failed");
  });
});
