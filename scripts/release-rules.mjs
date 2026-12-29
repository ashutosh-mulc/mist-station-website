/** Reasons a deploy must not go ahead. An empty list means it is safe. */
export function releaseProblems({ branch, dirtyFiles, siteKey, secretNames }) {
  const problems = [];
  if (branch !== "main") problems.push(`Deploy from main, not "${branch}".`);
  if (dirtyFiles) problems.push("There are uncommitted changes.");
  if (!siteKey) problems.push("TURNSTILE_SITE_KEY is empty in wrangler.jsonc.");
  else if (/^[123]x0{20}/.test(siteKey)) problems.push("TURNSTILE_SITE_KEY is a test key.");
  if (secretNames === null) {
    problems.push("Could not check the Worker secrets. Run `npx wrangler login` first.");
  } else if (!secretNames.includes("TURNSTILE_SECRET")) {
    problems.push("The TURNSTILE_SECRET secret is not set on the Worker.");
  }
  return problems;
}
