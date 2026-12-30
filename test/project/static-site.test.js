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
    // No inline script. Structured data is a data block, which the browser never runs
    expect(html).not.toMatch(/<script(?![^>]*(?:src=|type="application\/ld\+json"))|\son\w+=/);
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

  const meta = (name) => html.match(new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)"`))[1];
  const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)[1];
  const structured = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);

  it("says what the product is where search engines look first", () => {
    const title = html.match(/<title>([^<]*)<\/title>/)[1].replace("&amp;", "&");
    expect(title).toContain("Perfume Vending Machine");
    expect(title.length).toBeLessThanOrEqual(60);
    expect(meta("description")).toContain("perfume vending machine");
    expect(meta("description").length).toBeLessThanOrEqual(160);
    expect(html.match(/<h1>([\s\S]*?)<\/h1>/)[1]).toMatch(/perfume vending machine/i);
  });

  it("names one address for the site everywhere", () => {
    const domain = read("wrangler.jsonc").match(/"pattern": "([^"]+)", "custom_domain": true/)[1];
    expect(canonical).toBe(`https://${domain}/`);
    expect(meta("og:url")).toBe(canonical);
    expect(structured["@graph"].map((entry) => entry.url)).toEqual([canonical, canonical]);
    expect(read("public/sitemap.xml")).toContain(`<loc>${canonical}</loc>`);
    expect(read("public/robots.txt")).toContain(`Sitemap: ${canonical}sitemap.xml`);
  });

  it("keeps only the workers.dev copy out of search results", () => {
    const blocks = read("public/_headers").split(/\n\n+/);
    const hidden = blocks.filter((block) => block.includes("noindex"));
    expect(hidden).toHaveLength(1);
    expect(hidden[0]).toContain("https://:worker.:subdomain.workers.dev/*");
    expect(html).not.toContain("noindex");
  });

  it("has a link preview picture small enough for WhatsApp", () => {
    for (const address of [meta("og:image"), structured["@graph"][0].logo]) {
      expect(address.startsWith(canonical), address).toBe(true);
      expect(existsSync(`public/${address.slice(canonical.length)}`), address).toBe(true);
    }
    expect(readFileSync("public/images/share.jpg").length).toBeLessThan(600_000);
  });

  it("gives search engines the same details that visitors see", () => {
    const [organisation] = structured["@graph"];
    for (const [, dialled] of html.matchAll(/href="tel:(\+\d+)"/g)) expect(dialled).toBe(organisation.telephone);
    for (const address of organisation.sameAs) expect(html).toContain(`href="${address}"`);
    expect(organisation.description).toBe(meta("description"));
    const price = html.match(/<strong>(₹[^<]+)<\/strong>/)[1];
    expect(html).toContain(`The proposed price is ${price} per spray.`);
  });

  it("names the Instagram symbol for people who cannot see it", () => {
    const [, attributes, inside] = html.match(/<a class="social"([^>]*)>([\s\S]*?)<\/a>/);
    expect(attributes).toMatch(/aria-label="[^"]*Instagram"/);
    expect(inside).toContain('aria-hidden="true"');
  });

  it("publishes no secrets", () => {
    for (const file of readdirSync("public", { recursive: true })) {
      if (!/\.(js|html|css|svg)$|_headers$/.test(file)) continue;
      expect(read(`public/${file}`), file).not.toMatch(/TURNSTILE_SECRET|ADMIN_TOKEN|RESEND_API_KEY|re_[A-Za-z0-9]{16}/);
    }
  });
});
