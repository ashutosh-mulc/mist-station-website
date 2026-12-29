import { clientIp, isCrossOrigin, readJsonObject, type JsonObject } from "./request";
import { error } from "./responses";

/** Returns a 429 response once this visitor is over the limit, otherwise null. */
export async function rateLimit(request: Request, limiter: RateLimit): Promise<Response | null> {
  const { success } = await limiter.limit({ key: clientIp(request) || "unknown" });
  return success ? null : error("Too many requests. Please wait a minute and try again.", 429);
}

/** Shared gate for public POST routes: origin, then rate limit, then a size-capped JSON body. */
export async function acceptPublicPost(
  request: Request,
  limiter: RateLimit,
): Promise<{ body: JsonObject } | { response: Response }> {
  if (isCrossOrigin(request)) {
    return { response: error("Cross-origin requests are not allowed.", 403) };
  }
  const limited = await rateLimit(request, limiter);
  if (limited) return { response: limited };

  const result = await readJsonObject(request);
  return result.ok ? { body: result.body } : { response: error(result.message, result.status) };
}
