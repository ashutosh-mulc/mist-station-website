import type { Env } from "./env";
import { error } from "./http/responses";
import { errorMessage, log } from "./log";
import { route } from "./router";
import { createServices } from "./services";

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (!url.pathname.startsWith("/api/")) {
      return env.ASSETS.fetch(request);
    }

    try {
      return await route({ request, url, env, ctx, services: createServices(env) });
    } catch (err) {
      log("error", "api_unhandled_error", { path: url.pathname, error: errorMessage(err) });
      return error("Internal server error.", 500);
    }
  },
} satisfies ExportedHandler<Env>;
