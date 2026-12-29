import { parseEnquiry } from "../domain/enquiry";
import { visitorFrom } from "../domain/visitor";
import { acceptPublicPost } from "../http/guards";
import { clientIp } from "../http/request";
import { error, json } from "../http/responses";
import { errorMessage, log } from "../log";
import type { Handler } from "./context";

export const createEnquiry: Handler = async ({ request, env, ctx, services }) => {
  const accepted = await acceptPublicPost(request, env.ENQUIRY_LIMITER);
  if ("response" in accepted) return accepted.response;

  // Validate before the bot check so a typo does not use up the single-use token
  const parsed = parseEnquiry(accepted.body);
  if (!parsed.ok) return error(parsed.message, 400);

  const botCheck = await services.botVerifier.verify(
    accepted.body.turnstileToken,
    clientIp(request),
  );
  if (botCheck === "unavailable") return error("The enquiry form is temporarily unavailable.", 503);
  if (botCheck === "rejected") return error("Verification failed. Please try again.", 403);

  const { enquiry } = parsed;
  const visitor = visitorFrom(request);
  const id = await services.enquiries.create(enquiry, visitor);
  log("info", "enquiry_created", {
    id,
    enquiryType: enquiry.enquiryType,
    country: visitor.country,
    source: enquiry.source,
  });

  // Best effort: the enquiry is already saved, so email must not delay or fail the response
  ctx.waitUntil(
    services.notifier.notify(id, enquiry).catch((err) => {
      log("error", "resend_notification_error", { id, error: errorMessage(err) });
    }),
  );

  return json({ ok: true, id }, 201);
};
