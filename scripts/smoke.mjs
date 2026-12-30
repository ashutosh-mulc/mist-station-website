// Checks a running site without writing data: npm run smoke -- https://your-site
const base = (process.argv[2] ?? "http://localhost:8787").replace(/\/$/, "");
let failures = 0;

async function check(name, path, expectedStatus, init, verify = () => true) {
  try {
    const res = await fetch(base + path, init);
    const ok = res.status === expectedStatus && (await verify(res));
    if (!ok) failures++;
    console.log(`${ok ? "ok  " : "FAIL"} ${name} (${res.status})`);
  } catch (err) {
    failures++;
    console.log(`FAIL ${name} (${err.message})`);
  }
}

const post = (body, headers = {}) => ({ method: "POST", body, headers });
const hasCsp = (res) => res.headers.has("content-security-policy");

await check("home page with security headers", "/", 200, undefined, hasCsp);
await check("stylesheet", "/styles.css", 200);
await check("browser script", "/js/main.js", 200);
await check("sitemap", "/sitemap.xml", 200, undefined, async (res) => (await res.text()).includes("<loc>"));
await check("robots.txt names the sitemap", "/robots.txt", 200, undefined, async (res) =>
  /^Sitemap: /m.test(await res.text()),
);
await check("link preview picture", "/images/share.jpg", 200);
await check("unknown page", "/no-such-page", 404);
await check("health", "/api/health", 200, undefined, async (res) => (await res.json()).ok === true);
await check("public config has a site key", "/api/config", 200, undefined, async (res) =>
  Boolean((await res.json()).turnstileSiteKey),
);
await check("admin is closed", "/api/admin/enquiries", 401);
await check("bad body is refused", "/api/enquiries", 400, post("null"));
await check("other origins are refused", "/api/events", 403, post("{}", { Origin: "https://example.org" }));

process.exit(failures ? 1 : 0);
