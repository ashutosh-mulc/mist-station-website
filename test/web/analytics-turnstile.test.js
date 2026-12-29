import { beforeEach, describe, expect, it, vi } from "vitest";
import { createTracker, machineIdFrom } from "../../public/js/analytics.js";
import { createTurnstileWidget } from "../../public/js/turnstile.js";

const fakeWindow = (overrides = {}) => ({
  location: { pathname: "/" },
  document: { referrer: "" },
  navigator: { sendBeacon: vi.fn() },
  sessionStorage: window.sessionStorage,
  Blob,
  ...overrides,
});

describe("analytics", () => {
  beforeEach(() => window.sessionStorage.clear());

  it("counts a QR scan once per session", () => {
    const win = fakeWindow();
    createTracker({ machineId: "m1", win }).trackEntry();
    createTracker({ machineId: "m1", win }).trackEntry();
    expect(win.navigator.sendBeacon).toHaveBeenCalledTimes(1);
  });

  it("still records the scan when storage is blocked", () => {
    const blocked = { getItem: () => { throw new Error("blocked"); } };
    const win = fakeWindow({ sessionStorage: blocked });
    createTracker({ machineId: "m1", win }).trackEntry();
    expect(win.navigator.sendBeacon).toHaveBeenCalledTimes(1);
  });

  it("falls back to fetch and ignores its failure", () => {
    const fetch = vi.fn(async () => { throw new Error("offline"); });
    createTracker({ machineId: "", win: fakeWindow({ navigator: {}, fetch }) }).trackEntry();
    expect(fetch).toHaveBeenCalledWith("/api/events", expect.objectContaining({ keepalive: true }));
  });

  it("bounds the machine id from the URL", () => {
    expect(machineIdFrom(`?machine=${"a".repeat(100)}`)).toHaveLength(64);
    expect(machineIdFrom("?x=1")).toBe("");
  });
});

describe("turnstile widget", () => {
  const api = () => ({ render: vi.fn(() => "w1"), getResponse: vi.fn(() => "tok"), reset: vi.fn() });
  const config = (turnstileSiteKey) => vi.fn(async () => ({ json: async () => ({ turnstileSiteKey }) }));

  it("renders with the configured site key and action", async () => {
    const win = { fetch: config("key"), turnstile: api() };
    const widget = createTurnstileWidget({ container: {}, win });
    await widget.render();
    expect(win.turnstile.render).toHaveBeenCalledWith({}, expect.objectContaining({ sitekey: "key", action: "enquiry" }));
    expect(widget.token()).toBe("tok");
  });

  it.each([
    ["no site key", { fetch: config(""), turnstile: api() }],
    ["a blocked script", { fetch: config("key") }],
    ["a failed config request", { fetch: vi.fn(async () => { throw new Error(); }), turnstile: api() }],
  ])("stays not ready with %s", async (_label, win) => {
    const widget = createTurnstileWidget({ container: {}, win });
    await widget.render();
    expect(widget.isReady()).toBe(false);
    expect(widget.token()).toBe("");
    widget.reset();
  });
});
