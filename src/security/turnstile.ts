import { errorMessage, log } from "../log";

const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
export const TURNSTILE_ACTION = "enquiry";

export type BotCheck = "passed" | "rejected" | "unavailable";

export interface BotVerifier {
  verify(token: unknown, remoteIp: string): Promise<BotCheck>;
}

interface SiteverifyResponse {
  success?: boolean;
  action?: string;
  hostname?: string;
  metadata?: { result_with_testing_key?: boolean };
}

/** Server-side Turnstile check. Every failure mode rejects the request (fails closed). */
export class TurnstileVerifier implements BotVerifier {
  private readonly hostnames: Set<string>;

  constructor(
    private readonly secret: string | undefined,
    hostnames: string | undefined,
  ) {
    this.hostnames = new Set(
      (hostnames ?? "")
        .split(",")
        .map((hostname) => hostname.trim())
        .filter(Boolean),
    );
  }

  async verify(token: unknown, remoteIp: string): Promise<BotCheck> {
    if (!this.secret || this.hostnames.size === 0) {
      log("error", "turnstile_not_configured");
      return "unavailable";
    }
    if (typeof token !== "string" || token.length === 0 || token.length > 2048) {
      return "rejected";
    }

    try {
      const res = await fetch(SITEVERIFY_URL, {
        method: "POST",
        signal: AbortSignal.timeout(10_000),
        body: new URLSearchParams({ secret: this.secret, response: token, remoteip: remoteIp }),
      });
      if (!res.ok) throw new Error(`siteverify ${res.status}`);
      return this.accepts((await res.json()) as SiteverifyResponse) ? "passed" : "rejected";
    } catch (err) {
      log("error", "turnstile_verify_error", { error: errorMessage(err) });
      return "rejected";
    }
  }

  private accepts(result: SiteverifyResponse): boolean {
    // Cloudflare's test keys (local development only) return no action.
    const actionMatches =
      result.action === TURNSTILE_ACTION || result.metadata?.result_with_testing_key === true;
    return result.success === true && actionMatches && this.hostnames.has(result.hostname ?? "");
  }
}
