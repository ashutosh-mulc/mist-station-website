/** Bindings, vars and secrets the Worker receives from wrangler.jsonc and `wrangler secret`. */
export interface Env {
  ASSETS: Fetcher;
  DB: D1Database;

  ENQUIRY_LIMITER: RateLimit;
  EVENT_LIMITER: RateLimit;
  ADMIN_LIMITER: RateLimit;

  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET?: string;
  TURNSTILE_HOSTNAMES?: string;

  ADMIN_TOKEN?: string;
  RESEND_API_KEY?: string;
  NOTIFY_EMAIL?: string;
  FROM_EMAIL?: string;
}
