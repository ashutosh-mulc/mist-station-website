import { parseEvent } from "../domain/event";
import { visitorFrom } from "../domain/visitor";
import { acceptPublicPost } from "../http/guards";
import { error, json } from "../http/responses";
import type { Handler } from "./context";

export const createEvent: Handler = async ({ request, env, services }) => {
  const accepted = await acceptPublicPost(request, env.EVENT_LIMITER);
  if ("response" in accepted) return accepted.response;

  const event = parseEvent(accepted.body);
  if (!event) return error("Unsupported event type.", 400);

  await services.events.create(event, visitorFrom(request));
  return json({ ok: true }, 201);
};
