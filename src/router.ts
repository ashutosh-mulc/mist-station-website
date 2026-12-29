import { listEnquiries, listEvents } from "./handlers/admin";
import type { Handler, RequestContext } from "./handlers/context";
import { createEnquiry } from "./handlers/enquiries";
import { createEvent } from "./handlers/events";
import { health, publicConfig } from "./handlers/system";
import { rateLimit } from "./http/guards";
import { error } from "./http/responses";
import { isAuthorizedAdmin } from "./security/adminAuth";

const ROUTES: Record<string, Handler> = {
  "GET /api/health": health,
  "GET /api/config": publicConfig,
  "POST /api/enquiries": createEnquiry,
  "POST /api/events": createEvent,
  "GET /api/admin/enquiries": listEnquiries,
  "GET /api/admin/events": listEvents,
};

export async function route(context: RequestContext): Promise<Response> {
  const { request, url, env } = context;

  // Everything under /api/admin/ is protected here, so a new admin route cannot forget to be
  if (url.pathname.startsWith("/api/admin/")) {
    const limited = await rateLimit(request, env.ADMIN_LIMITER);
    if (limited) return limited;
    if (!(await isAuthorizedAdmin(request, env.ADMIN_TOKEN))) return error("Unauthorized.", 401);
  }

  const handler = ROUTES[`${request.method} ${url.pathname}`];
  return handler ? handler(context) : error("Not found.", 404);
}
