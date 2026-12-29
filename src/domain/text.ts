// C0/C1 control characters other than tab and newline
const CONTROL_CHARS = /[\u0000-\u0008\u000B-\u001F\u007F-\u009F]/g;

/** A trimmed single-line string. Non-strings become "". */
export function singleLine(value: unknown): string {
  return multiLine(value).replace(/\s+/g, " ");
}

/** A trimmed string that keeps its line breaks. Non-strings become "". */
export function multiLine(value: unknown): string {
  if (typeof value !== "string") return "";
  return value.replace(/\r\n?/g, "\n").replace(CONTROL_CHARS, "").trim();
}

/** For analytics fields, where cutting an over-long value is harmless. */
export function truncated(value: unknown, maxLength: number): string {
  return singleLine(value).slice(0, maxLength);
}
