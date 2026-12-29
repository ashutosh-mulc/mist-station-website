import type { Env } from "./env";
import { ResendNotifier, UnconfiguredNotifier, type EnquiryNotifier } from "./notifications/notifier";
import { D1EnquiryRepository, type EnquiryRepository } from "./repositories/enquiryRepository";
import { D1EventRepository, type EventRepository } from "./repositories/eventRepository";
import { TurnstileVerifier, type BotVerifier } from "./security/turnstile";

export interface Services {
  enquiries: EnquiryRepository;
  events: EventRepository;
  botVerifier: BotVerifier;
  notifier: EnquiryNotifier;
}

/** The one place where interfaces are bound to concrete implementations. */
export function createServices(env: Env): Services {
  return {
    enquiries: new D1EnquiryRepository(env.DB),
    events: new D1EventRepository(env.DB),
    botVerifier: new TurnstileVerifier(env.TURNSTILE_SECRET, env.TURNSTILE_HOSTNAMES),
    notifier:
      env.RESEND_API_KEY && env.NOTIFY_EMAIL
        ? new ResendNotifier(
            env.RESEND_API_KEY,
            env.NOTIFY_EMAIL,
            env.FROM_EMAIL || "Mist Station <onboarding@resend.dev>",
          )
        : new UnconfiguredNotifier(),
  };
}
