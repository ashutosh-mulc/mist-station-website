import { beforeEach, describe, expect, it, vi } from "vitest";
import { initEnquiryForm } from "../../public/js/enquiry-form.js";
import { loadPage } from "./harness.js";

const $ = (id) => document.getElementById(id);
const flush = () => new Promise((done) => setTimeout(done, 0));

function setup({ response = { ok: true }, ready = true, token = "tok", machineId = "" } = {}) {
  loadPage();
  const widget = { isReady: () => ready, token: () => token, reset: vi.fn() };
  const tracker = { track: vi.fn() };
  window.fetch = vi.fn(async () => {
    if (response instanceof Error) throw response;
    return { ok: response.ok, json: async () => response };
  });
  initEnquiryForm({
    form: $("enquiry"), submitButton: $("submit-btn"), status: $("form-status"),
    widget, tracker, machineId,
  });
  return { widget, tracker };
}

async function submit(values = { name: "Asha", email: "asha@example.com" }) {
  for (const [id, value] of Object.entries(values)) $(id).value = value;
  $("enquiry").dispatchEvent(new Event("submit", { cancelable: true }));
  await flush();
}

const sent = () => JSON.parse(window.fetch.mock.calls[0][1].body);

describe("enquiry form", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("sends the fields with the bot-check token", async () => {
    const { widget, tracker } = setup({ machineId: "m7" });
    await submit({ name: " Asha ", email: "asha@example.com" });

    expect(sent()).toMatchObject({ name: "Asha", type: "Mall partnership", source: "qr:m7", turnstileToken: "tok" });
    expect($("form-status").className).toContain("is-success");
    expect($("name").value).toBe("");
    expect(tracker.track).toHaveBeenCalledWith("enquiry_submitted", "Mall partnership");
    expect(widget.reset).toHaveBeenCalled();
  });

  it.each([
    ["a missing name", {}, { name: "", email: "a@b.co" }, "name and work email"],
    ["a blocked widget", { ready: false }, undefined, "could not load"],
    ["an unfinished check", { token: "" }, undefined, "complete the verification"],
  ])("sends nothing with %s", async (_label, options, values, message) => {
    setup(options);
    await submit(values);
    expect(window.fetch).not.toHaveBeenCalled();
    expect($("form-status").textContent).toContain(message);
  });

  it("keeps the typed values and re-enables the button after a rejection", async () => {
    const { widget } = setup({ response: { ok: false, error: "Too many requests." } });
    await submit();
    expect($("form-status").textContent).toBe("Too many requests.");
    expect($("name").value).toBe("Asha");
    expect($("submit-btn").disabled).toBe(false);
    expect(widget.reset).toHaveBeenCalled();
  });

  it("reports a network failure", async () => {
    setup({ response: new Error("offline") });
    await submit();
    expect($("form-status").textContent).toContain("Network error");
  });

  it("shows server messages as text, not markup", async () => {
    setup({ response: { ok: false, error: "<img src=x onerror=alert(1)>" } });
    await submit();
    expect($("form-status").querySelector("img")).toBeNull();
  });

  it("does not send twice while a request is in flight", async () => {
    setup();
    window.fetch = vi.fn(() => new Promise(() => {}));
    await submit();
    await submit();
    expect(window.fetch).toHaveBeenCalledTimes(1);
  });
});
