import { truncated } from "./text";

export const EVENT_TYPES = ["page_view", "qr_scan", "cta_click", "enquiry_submitted"] as const;

export interface SiteEvent {
  eventType: (typeof EVENT_TYPES)[number];
  path: string;
  label: string;
  machineId: string;
  referrer: string;
}

/** Returns null for an unsupported event type. */
export function parseEvent(input: Record<string, unknown>): SiteEvent | null {
  const rawType = truncated(input.event_type, 40);
  const eventType = EVENT_TYPES.find((type) => type === rawType);
  if (!eventType) return null;

  return {
    eventType,
    path: truncated(input.path, 200) || "/",
    label: truncated(input.label, 120),
    machineId: truncated(input.machine_id, 64),
    referrer: truncated(input.referrer, 300),
  };
}
