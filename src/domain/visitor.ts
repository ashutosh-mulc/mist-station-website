import { truncated } from "./text";

/** Request metadata stored next to enquiries and events. */
export interface Visitor {
  country: string;
  userAgent: string;
}

export function visitorFrom(request: Request): Visitor {
  return {
    country: truncated(request.headers.get("CF-IPCountry"), 16),
    userAgent: truncated(request.headers.get("User-Agent"), 300),
  };
}
