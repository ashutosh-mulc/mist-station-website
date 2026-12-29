import { multiLine, singleLine, truncated } from "./text";

export const ENQUIRY_TYPES = [
  "Mall partnership",
  "Corporate office",
  "Hotel / hospitality",
  "Event partnership",
  "Other",
] as const;

/** Must match the `maxlength` attributes in public/index.html (a test checks this). */
export const ENQUIRY_LIMITS = {
  name: 120,
  company: 160,
  email: 180,
  phone: 40,
  location: 160,
  message: 2500,
} as const;

const EMAIL_PATTERN = /^[^\s@,;<>()"]+@[^\s@,;<>()"]+\.[^\s@,;<>()"]+$/;

export interface Enquiry {
  name: string;
  company: string;
  email: string;
  phone: string;
  enquiryType: (typeof ENQUIRY_TYPES)[number];
  location: string;
  message: string;
  source: string;
}

export type ParseResult =
  | { ok: true; enquiry: Enquiry }
  | { ok: false; message: string };

const LABELS: Record<keyof typeof ENQUIRY_LIMITS, string> = {
  name: "Name",
  company: "Organisation",
  email: "Email",
  phone: "Phone number",
  location: "City / property",
  message: "Message",
};

/** Turns untrusted input into an Enquiry. Over-long fields are rejected, never silently cut. */
export function parseEnquiry(input: Record<string, unknown>): ParseResult {
  const fields = {
    name: singleLine(input.name),
    company: singleLine(input.company),
    email: singleLine(input.email).toLowerCase(),
    phone: singleLine(input.phone),
    location: singleLine(input.location),
    message: multiLine(input.message),
  };

  if (!fields.name) return { ok: false, message: "Please provide your name." };
  if (!EMAIL_PATTERN.test(fields.email)) {
    return { ok: false, message: "Please provide a valid work email address." };
  }

  for (const key of Object.keys(ENQUIRY_LIMITS) as (keyof typeof ENQUIRY_LIMITS)[]) {
    if (fields[key].length > ENQUIRY_LIMITS[key]) {
      return {
        ok: false,
        message: `${LABELS[key]} must be ${ENQUIRY_LIMITS[key]} characters or fewer.`,
      };
    }
  }

  const rawType = singleLine(input.type);
  return {
    ok: true,
    enquiry: {
      ...fields,
      enquiryType: ENQUIRY_TYPES.find((type) => type === rawType) ?? "Other",
      source: truncated(input.source, 80) || "website",
    },
  };
}
