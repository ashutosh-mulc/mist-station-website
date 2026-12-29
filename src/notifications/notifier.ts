import type { Enquiry } from "../domain/enquiry";
import { log } from "../log";

export interface EnquiryNotifier {
  notify(id: number, enquiry: Enquiry): Promise<void>;
}

export class ResendNotifier implements EnquiryNotifier {
  constructor(
    private readonly apiKey: string,
    private readonly recipient: string,
    private readonly sender: string,
  ) {}

  async notify(id: number, enquiry: Enquiry): Promise<void> {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      signal: AbortSignal.timeout(10_000),
      headers: {
        Authorization: `Bearer ${this.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: this.sender,
        to: [this.recipient],
        reply_to: enquiry.email,
        subject: `Mist Station enquiry: ${enquiry.enquiryType} — ${enquiry.name}`,
        text: formatEnquiryEmail(id, enquiry),
      }),
    });
    if (!res.ok) log("warn", "resend_notification_failed", { id, status: res.status });
  }
}

/** Stands in when email secrets are missing, so the gap shows up in the logs. */
export class UnconfiguredNotifier implements EnquiryNotifier {
  async notify(id: number): Promise<void> {
    log("warn", "enquiry_notification_not_configured", { id });
  }
}

export function formatEnquiryEmail(id: number, enquiry: Enquiry): string {
  return [
    `New partnership enquiry (#${id})`,
    "",
    `Name: ${enquiry.name}`,
    `Organisation: ${enquiry.company || "-"}`,
    `Email: ${enquiry.email}`,
    `Phone: ${enquiry.phone || "-"}`,
    `Type: ${enquiry.enquiryType}`,
    `City / property: ${enquiry.location || "-"}`,
    `Source: ${enquiry.source}`,
    "",
    "Message:",
    enquiry.message || "-",
  ].join("\n");
}
