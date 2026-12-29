import type { Env } from "../env";
import type { Services } from "../services";

export interface RequestContext {
  request: Request;
  url: URL;
  env: Env;
  ctx: ExecutionContext;
  services: Services;
}

export type Handler = (context: RequestContext) => Promise<Response>;
