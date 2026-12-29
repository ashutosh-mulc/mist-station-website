import { json } from "../http/responses";
import type { Handler } from "./context";

export const health: Handler = async ({ env }) => {
  const check = await env.DB.prepare("SELECT 1 AS ok").first<{ ok: number }>();
  return json({ ok: check?.ok === 1, service: "mist-station-website" });
};

/** Public settings the browser needs. Never add secrets here. */
export const publicConfig: Handler = async ({ env }) =>
  json({ turnstileSiteKey: env.TURNSTILE_SITE_KEY ?? "" });
