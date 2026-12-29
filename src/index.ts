export interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  ADMIN_TOKEN?: string;
  RESEND_API_KEY?: string;
  NOTIFY_EMAIL?: string;
  FROM_EMAIL?: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET?: string;
  TURNSTILE_HOSTNAMES?: string;
  ENQUIRY_LIMITER: RateLimit;
  EVENT_LIMITER: RateLimit;
}

const ALLOWED_ENQUIRY_TYPES = new Set([
  "Mall partnership",
  "Corporate office",
  "Hotel / hospitality",
  "Event partnership",
  "Other",
]);

const ALLOWED_EVENT_TYPES = new Set([
  "page_view",
  "qr_scan",
  "cta_click",
  "enquiry_submitted",
]);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_BODY_BYTES = 32 * 1024;
const TURNSTILE_ACTION = "enquiry";

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "strict-origin-when-cross-origin",
    },
  });
}

function cleanText(value: unknown, maxLen: number): string {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maxLen);
}

const encoder = new TextEncoder();

async function isAuthorizedAdmin(request: Request, env: Env): Promise<boolean> {
  if (!env.ADMIN_TOKEN) return false;
  const header = request.headers.get("Authorization") || "";
  if (!header.startsWith("Bearer ")) return false;
  const provided = header.slice(7).trim();
  if (!provided) return false;

  // Hash both values so timingSafeEqual always compares fixed 32-byte digests
  const [providedHash, expectedHash] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(provided)),
    crypto.subtle.digest("SHA-256", encoder.encode(env.ADMIN_TOKEN)),
  ]);

  return crypto.subtle.timingSafeEqual(providedHash, expectedHash);
}

// Cheap checks that run before a public POST route does any work.
async function guardPost(request: Request, limiter: RateLimit): Promise<Response | null> {
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) {
    return json({ error: "Cross-origin requests are not allowed." }, 403);
  }

  const key = request.headers.get("CF-Connecting-IP") || "unknown";
  const { success } = await limiter.limit({ key });
  if (!success) {
    return json({ error: "Too many requests. Please wait a minute and try again." }, 429);
  }
  return null;
}

// Reads a JSON object, stopping as soon as the body exceeds the size cap.
async function readJsonBody(request: Request): Promise<Record<string, unknown> | Response> {
  const reader = request.body?.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      return json({ error: "Request body is too large." }, 413);
    }
    text += decoder.decode(value, { stream: true });
  }
  text += decoder.decode();

  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    // fall through to the error below
  }
  return json({ error: "Invalid JSON body." }, 400);
}

// Returns null when the visitor passed Turnstile. Fails closed otherwise.
async function verifyTurnstile(
  token: unknown,
  request: Request,
  env: Env,
): Promise<Response | null> {
  const hostnames = new Set(
    (env.TURNSTILE_HOSTNAMES ?? "")
      .split(",")
      .map((hostname) => hostname.trim())
      .filter(Boolean),
  );
  if (!env.TURNSTILE_SECRET || hostnames.size === 0) {
    console.log(JSON.stringify({ level: "error", msg: "turnstile_not_configured" }));
    return json({ error: "The enquiry form is temporarily unavailable." }, 503);
  }

  const rejected = json({ error: "Verification failed. Please try again." }, 403);
  if (typeof token !== "string" || token.length === 0 || token.length > 2048) {
    return rejected;
  }

  try {
    const res = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      signal: AbortSignal.timeout(10_000),
      body: new URLSearchParams({
        secret: env.TURNSTILE_SECRET,
        response: token,
        remoteip: request.headers.get("CF-Connecting-IP") ?? "",
      }),
    });
    if (!res.ok) throw new Error(`siteverify ${res.status}`);
    const result = (await res.json()) as {
      success?: boolean;
      action?: string;
      hostname?: string;
      metadata?: { result_with_testing_key?: boolean };
    };
    // Cloudflare's test keys (local development only) return no action.
    const actionOk =
      result.action === TURNSTILE_ACTION || result.metadata?.result_with_testing_key === true;
    if (result.success === true && actionOk && hostnames.has(result.hostname ?? "")) {
      return null;
    }
  } catch (err) {
    console.log(
      JSON.stringify({
        level: "error",
        msg: "turnstile_verify_error",
        error: err instanceof Error ? err.message : String(err),
      }),
    );
  }
  return rejected;
}

async function sendNotificationEmail(
  env: Env,
  lead: {
    id: number;
    name: string;
    company: string;
    email: string;
    phone: string;
    enquiryType: string;
    location: string;
    message: string;
    source: string;
  },
): Promise<void> {
  if (!env.RESEND_API_KEY || !env.NOTIFY_EMAIL) {
    console.log(
      JSON.stringify({ level: "warn", msg: "enquiry_notification_not_configured", id: lead.id }),
    );
    return;
  }

  const from = env.FROM_EMAIL || "Mist Station <onboarding@resend.dev>";
  const text = [
    `New partnership enquiry (#${lead.id})`,
    "",
    `Name: ${lead.name}`,
    `Organisation: ${lead.company || "-"}`,
    `Email: ${lead.email}`,
    `Phone: ${lead.phone || "-"}`,
    `Type: ${lead.enquiryType}`,
    `City / property: ${lead.location || "-"}`,
    `Source: ${lead.source}`,
    "",
    "Message:",
    lead.message || "-",
  ].join("\n");

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    signal: AbortSignal.timeout(10_000),
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [env.NOTIFY_EMAIL],
      reply_to: lead.email,
      subject: `Mist Station enquiry: ${lead.enquiryType} — ${lead.name.replace(/\s+/g, " ")}`,
      text,
    }),
  });

  if (!res.ok) {
    console.log(
      JSON.stringify({
        level: "warn",
        msg: "resend_notification_failed",
        status: res.status,
      }),
    );
  }
}

async function handleCreateEnquiry(
  request: Request,
  env: Env,
  ctx: ExecutionContext,
): Promise<Response> {
  const blocked = await guardPost(request, env.ENQUIRY_LIMITER);
  if (blocked) return blocked;
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;

  const name = cleanText(body.name, 120);
  const company = cleanText(body.company, 160);
  const email = cleanText(body.email, 180).toLowerCase();
  const phone = cleanText(body.phone, 40);
  const rawType = cleanText(body.type, 60);
  const enquiryType = ALLOWED_ENQUIRY_TYPES.has(rawType) ? rawType : "Other";
  const location = cleanText(body.location, 160);
  const message = cleanText(body.message, 2500);
  const source = cleanText(body.source, 80) || "website";

  if (!name) {
    return json({ error: "Please provide your name." }, 400);
  }
  if (!email || !EMAIL_RE.test(email)) {
    return json({ error: "Please provide a valid work email address." }, 400);
  }

  const unverified = await verifyTurnstile(body.turnstileToken, request, env);
  if (unverified) return unverified;

  const country = cleanText(request.headers.get("CF-IPCountry"), 16);
  const userAgent = cleanText(request.headers.get("User-Agent"), 300);

  const inserted = await env.DB.prepare(
    `INSERT INTO enquiries
      (name, company, email, phone, enquiry_type, location, message, source, country, user_agent)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(
      name,
      company,
      email,
      phone,
      enquiryType,
      location,
      message,
      source,
      country,
      userAgent,
    )
    .run();

  const id = Number(inserted.meta.last_row_id || 0);

  console.log(
    JSON.stringify({
      level: "info",
      msg: "enquiry_created",
      id,
      enquiryType,
      country,
      source,
    }),
  );

  // Best-effort email notification without delaying or failing the saved enquiry
  ctx.waitUntil(
    sendNotificationEmail(env, {
      id,
      name,
      company,
      email,
      phone,
      enquiryType,
      location,
      message,
      source,
    }).catch((err) => {
      console.log(
        JSON.stringify({
          level: "error",
          msg: "resend_notification_error",
          error: err instanceof Error ? err.message : String(err),
        }),
      );
    }),
  );

  return json({ ok: true, id }, 201);
}

async function handleCreateEvent(request: Request, env: Env): Promise<Response> {
  const blocked = await guardPost(request, env.EVENT_LIMITER);
  if (blocked) return blocked;
  const body = await readJsonBody(request);
  if (body instanceof Response) return body;

  const eventType = cleanText(body.event_type, 40);
  if (!ALLOWED_EVENT_TYPES.has(eventType)) {
    return json({ error: "Unsupported event type." }, 400);
  }

  const path = cleanText(body.path, 200) || "/";
  const label = cleanText(body.label, 120);
  const machineId = cleanText(body.machine_id, 64);
  const referrer = cleanText(body.referrer, 300);
  const country = cleanText(request.headers.get("CF-IPCountry"), 16);
  const userAgent = cleanText(request.headers.get("User-Agent"), 300);

  await env.DB.prepare(
    `INSERT INTO events
      (event_type, path, label, machine_id, referrer, country, user_agent)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  )
    .bind(eventType, path, label, machineId, referrer, country, userAgent)
    .run();

  return json({ ok: true }, 201);
}

async function handleAdminListEnquiries(url: URL, env: Env): Promise<Response> {
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit")) || 50, 1), 200);
  const rows = await env.DB.prepare(
    `SELECT id, name, company, email, phone, enquiry_type, location, message, status, source, country, created_at
     FROM enquiries
     ORDER BY created_at DESC
     LIMIT ?`,
  )
    .bind(limit)
    .all();

  return json({ ok: true, count: rows.results.length, enquiries: rows.results });
}

async function handleAdminListEvents(url: URL, env: Env): Promise<Response> {
  const limit = Math.min(Math.max(Number(url.searchParams.get("limit")) || 100, 1), 500);
  const rows = await env.DB.prepare(
    `SELECT id, event_type, path, label, machine_id, referrer, country, created_at
     FROM events
     ORDER BY created_at DESC
     LIMIT ?`,
  )
    .bind(limit)
    .all();

  return json({ ok: true, count: rows.results.length, events: rows.results });
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (!url.pathname.startsWith("/api/")) {
      return env.ASSETS.fetch(request);
    }

    try {
      if (url.pathname === "/api/health" && request.method === "GET") {
        const check = await env.DB.prepare("SELECT 1 AS ok").first<{ ok: number }>();
        return json({ ok: check?.ok === 1, service: "mist-station-website" });
      }

      if (url.pathname === "/api/config" && request.method === "GET") {
        return json({ turnstileSiteKey: env.TURNSTILE_SITE_KEY ?? "" });
      }

      if (url.pathname === "/api/enquiries" && request.method === "POST") {
        return await handleCreateEnquiry(request, env, ctx);
      }

      if (url.pathname === "/api/events" && request.method === "POST") {
        return await handleCreateEvent(request, env);
      }

      if (url.pathname.startsWith("/api/admin/")) {
        if (!(await isAuthorizedAdmin(request, env))) {
          return json({ error: "Unauthorized." }, 401);
        }

        if (url.pathname === "/api/admin/enquiries" && request.method === "GET") {
          return await handleAdminListEnquiries(url, env);
        }

        if (url.pathname === "/api/admin/events" && request.method === "GET") {
          return await handleAdminListEvents(url, env);
        }
      }

      return json({ error: "Not found." }, 404);
    } catch (err) {
      console.log(
        JSON.stringify({
          level: "error",
          msg: "api_unhandled_error",
          path: url.pathname,
          error: err instanceof Error ? err.message : String(err),
        }),
      );
      return json({ error: "Internal server error." }, 500);
    }
  },
} satisfies ExportedHandler<Env>;
