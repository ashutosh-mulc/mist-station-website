import { readFileSync } from "node:fs";
import { resolve } from "node:path";

/** Loads the real page markup, so tests break if the HTML and scripts drift apart. */
export function loadPage() {
  const html = readFileSync(resolve("public/index.html"), "utf8");
  document.body.innerHTML = html.slice(html.indexOf("<body>") + 6, html.indexOf("</body>"));
}
