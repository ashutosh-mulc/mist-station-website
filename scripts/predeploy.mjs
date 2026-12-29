// Runs before `npm run deploy` and stops a release that would break the live site.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { releaseProblems } from "./release-rules.mjs";

// stderr is captured so Wrangler's own error banner does not bury the summary
const run = (command, args) =>
  execFileSync(command, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();

let secretNames = null; // null means the list could not be read
try {
  secretNames = JSON.parse(run("npx", ["wrangler", "secret", "list", "--format", "json"])).map((s) => s.name);
} catch {
  // reported by releaseProblems below
}

const problems = releaseProblems({
  branch: run("git", ["branch", "--show-current"]),
  dirtyFiles: run("git", ["status", "--porcelain"]),
  siteKey: readFileSync("wrangler.jsonc", "utf8").match(/"TURNSTILE_SITE_KEY":\s*"([^"]*)"/)?.[1],
  secretNames,
});

if (problems.length) {
  console.error(`Deploy blocked:\n${problems.map((p) => `  - ${p}`).join("\n")}`);
  process.exit(1);
}
