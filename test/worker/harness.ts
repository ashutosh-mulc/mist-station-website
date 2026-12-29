/** Shared test harness: drive the Worker and control its outside world. */
import { createExecutionContext, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { vi } from "vitest";
import type { Env } from "../../src/env";
import worker from "../../src/index";

export const ORIGIN = "https://mist.test";

let visitors = 0;
/** A fresh address per request, so rate limits only apply when a test reuses one. */
export const newIp = () => `10.${(++visitors >> 8) & 255}.${visitors & 255}.${Math.floor(Math.random() * 255)}`;

interface SendOptions {
  method?: string;
  body?: unknown;
  rawBody?: BodyInit;
  headers?: Record<string, string>;
  ip?: string;
  env?: Partial<Env>;
}

export async function send(path: string, options: SendOptions = {}) {
  const { method = "GET", body, rawBody, headers = {}, ip = newIp() } = options;
  const request = new Request(ORIGIN + path, {
    method,
    headers: { "CF-Connecting-IP": ip, ...headers },
    body: rawBody ?? (body === undefined ? undefined : JSON.stringify(body)),
  });
  const ctx = createExecutionContext();
  const response = await worker.fetch(request, { ...env, ...options.env }, ctx);
  await waitOnExecutionContext(ctx);
  const data = (await response.json()) as Record<string, any>;
  return { status: response.status, headers: response.headers, data };
}

export const post = (path: string, body: unknown, options: SendOptions = {}) =>
  send(path, { ...options, method: "POST", body });

export const validEnquiry = (overrides: Record<string, unknown> = {}) => ({
  name: "Asha Rao",
  email: "asha@example.com",
  company: "City Mall",
  type: "Mall partnership",
  turnstileToken: "token-from-widget",
  ...overrides,
});

/** Answers Turnstile and Resend calls; anything else still fails the test. */
export function stubOutbound({
  siteverify = { success: true, action: "enquiry", hostname: "mist.test" } as object,
  siteverifyStatus = 200,
  resendStatus = 200,
} = {}) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input instanceof Request ? input.url : input);
    if (url === "https://challenges.cloudflare.com/turnstile/v0/siteverify") {
      return Response.json(siteverify, { status: siteverifyStatus });
    }
    if (url === "https://api.resend.com/emails") {
      return Response.json({}, { status: resendStatus });
    }
    throw new Error(`unexpected outbound request: ${url}`);
  });
}

export async function count(table: "enquiries" | "events"): Promise<number> {
  const row = await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table}`).first<{ n: number }>();
  return row!.n;
}

/** Call before the request; the returned function gives everything logged since. */
export function captureLogs(): () => string {
  const lines: string[] = [];
  vi.spyOn(console, "log").mockImplementation((line: unknown) => void lines.push(String(line)));
  return () => lines.join("\n");
}
