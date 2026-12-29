# Mist Station website

A static site and a small API on Cloudflare Workers, with D1 for storage.

## Layout

| Path | Contents |
|---|---|
| `public/` | Pages, styles, browser modules (`js/`), security headers (`_headers`) |
| `src/router.ts` | API routes. Everything under `/api/admin/` is protected here |
| `src/handlers/` | One file per group of routes |
| `src/domain/` | Validation rules, with no I/O |
| `src/repositories/` | All SQL |
| `src/security/`, `src/notifications/` | Turnstile, admin token, email |
| `src/services.ts` | Where interfaces are bound to implementations |
| `test/` | `worker/` (real Workers runtime), `web/` (jsdom), `project/` (config consistency) |

## Develop

```sh
npm ci
cp .dev.vars.example .dev.vars
npm run db:migrate:local
npm run dev
```

## Check

```sh
npm run check                          # types and tests; no network or account needed
npm run smoke -- http://localhost:8787 # a running site; writes no data
```

## Release

Work on `dev`. `main` holds what is in production.

```sh
git switch main && git merge --ff-only dev
npm run db:migrate:remote              # only when there is a new migration
npm run deploy                         # checks and release rules run first
npm run smoke -- https://mist-station-website.mist-station.workers.dev
git push origin main                   # once the live site checks out
git switch dev
```

One-time setup: `npx wrangler login`, create a Turnstile widget, put its site key in
`wrangler.jsonc`, then `npx wrangler secret put TURNSTILE_SECRET`.

Optional secrets: `RESEND_API_KEY` and `NOTIFY_EMAIL` (email alerts), `ADMIN_TOKEN` (admin API).
