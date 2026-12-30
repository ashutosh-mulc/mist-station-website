/** Checks that the static files, security policy and Worker rules agree with each other. */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path) => readFileSync(path, "utf8");
const html = read("public/index.html");
const csp = Object.fromEntries(
  read("public/_headers")
    .match(/Content-Security-Policy: (.*)/)[1]
    .split(";")
    .map((part) => part.trim().split(/\s+/))
    .map(([name, ...sources]) => [name, sources]),
);

describe("static site", () => {
  it("has a field limit in the HTML for every server limit", () => {
    const limits = read("src/domain/enquiry.ts").match(/ENQUIRY_LIMITS = \{([^}]*)\}/)[1];
    for (const [, field, max] of limits.matchAll(/(\w+): (\d+)/g)) {
      expect(html).toContain(`id="${field}" name="${field}" maxlength="${max}"`);
    }
  });

  it("loads only scripts that the security policy allows", () => {
    for (const [, src] of html.matchAll(/<script[^>]*src="([^"]+)"/g)) {
      if (src.startsWith("/")) expect(existsSync(`public${src}`), src).toBe(true);
      else expect(csp["script-src"]).toContain(new URL(src).origin);
    }
    expect(html).not.toMatch(/<script(?![^>]*src=)|\son\w+=/); // no inline script
  });

  it("allows the Turnstile frame and never unsafe script", () => {
    expect(csp["frame-src"]).toContain("https://challenges.cloudflare.com");
    expect(csp["script-src"].join(" ")).not.toMatch(/unsafe|\*/);
  });

  it("offers only enquiry types the server accepts", () => {
    const types = read("src/domain/enquiry.ts").match(/ENQUIRY_TYPES = \[([^\]]*)\]/)[1];
    const options = [...html.matchAll(/<option>(.*)<\/option>/g)].map((m) => m[1]);
    expect(options).toEqual([...types.matchAll(/"([^"]+)"/g)].map((m) => m[1]));
  });

  it("uses only images that exist, are described and are sized", () => {
    for (const page of [html, read("public/404.html")]) {
      for (const [tag] of page.matchAll(/<img\b[^>]*>/g)) {
        expect(tag).toMatch(/\salt="[^"]*"/);
        expect(tag).toMatch(/\swidth="\d+"/);
        expect(tag).toMatch(/\sheight="\d+"/);
        const sources = [tag.match(/\ssrc="([^"]+)"/)[1]];
        const set = tag.match(/\ssrcset="([^"]+)"/)?.[1].split(",") ?? [];
        sources.push(...set.map((entry) => entry.trim().split(/\s+/)[0]));
        // Local paths only: the security policy allows no other image hosts
        for (const src of sources) expect(src.startsWith("/") && existsSync(`public${src}`), src).toBe(true);
      }
    }
  });

  it("has no inline styles, which the security policy would block", () => {
    expect(html).not.toMatch(/\sstyle=|<style/);
  });

  it("accepts the enquiry form on every custom domain", () => {
    const config = read("wrangler.jsonc");
    const domains = [...config.matchAll(/"pattern": "([^"]+)", "custom_domain": true/g)].map((m) => m[1]);
    const trusted = config.match(/"TURNSTILE_HOSTNAMES": "([^"]+)"/)[1].split(",");
    expect(domains).toContain("miststation.in");
    for (const domain of domains) expect(trusted).toContain(domain);
  });

  it("states the current price", () => {
    expect(html).toContain("<strong>₹15–₹40</strong>");
    expect(html).not.toContain("₹30");
  });

  it("dials the same phone number that it shows", () => {
    const [, dialled, shown] = html.match(/href="tel:\+(\d+)"[^>]*>([^<]+)</);
    expect(shown.replace(/\D/g, "")).toBe(dialled);
  });

  it("publishes no secrets", () => {
    for (const file of readdirSync("public", { recursive: true })) {
      if (!/\.(js|html|css|svg)$|_headers$/.test(file)) continue;
      expect(read(`public/${file}`), file).not.toMatch(/TURNSTILE_SECRET|ADMIN_TOKEN|RESEND_API_KEY|re_[A-Za-z0-9]{16}/);
    }
  });
});
