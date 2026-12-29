/** Structured logs for Workers observability. Never pass visitor contact details in `fields`. */
export function log(
  level: "info" | "warn" | "error",
  msg: string,
  fields: Record<string, unknown> = {},
): void {
  console.log(JSON.stringify({ level, msg, ...fields }));
}

export function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
