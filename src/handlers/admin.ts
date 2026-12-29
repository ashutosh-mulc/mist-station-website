import { json } from "../http/responses";
import type { Handler } from "./context";

function readLimit(url: URL, fallback: number, max: number): number {
  const requested = Math.trunc(Number(url.searchParams.get("limit"))) || fallback;
  return Math.min(Math.max(requested, 1), max);
}

export const listEnquiries: Handler = async ({ url, services }) => {
  const enquiries = await services.enquiries.listRecent(readLimit(url, 50, 200));
  return json({ ok: true, count: enquiries.length, enquiries });
};

export const listEvents: Handler = async ({ url, services }) => {
  const events = await services.events.listRecent(readLimit(url, 100, 500));
  return json({ ok: true, count: events.length, events });
};
