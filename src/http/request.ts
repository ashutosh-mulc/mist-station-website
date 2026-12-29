export const MAX_BODY_BYTES = 32 * 1024;

export type JsonObject = Record<string, unknown>;

export type BodyResult =
  | { ok: true; body: JsonObject }
  | { ok: false; status: 400 | 413; message: string };

export function clientIp(request: Request): string {
  return request.headers.get("CF-Connecting-IP") ?? "";
}

/** Browsers send Origin on cross-site POSTs. Requests without one (curl, some beacons) pass. */
export function isCrossOrigin(request: Request): boolean {
  const origin = request.headers.get("Origin");
  return origin !== null && origin !== new URL(request.url).origin;
}

/** Reads a JSON object, stopping as soon as the body exceeds the size cap. */
export async function readJsonObject(request: Request): Promise<BodyResult> {
  const reader = request.body?.getReader();
  const decoder = new TextDecoder();
  let text = "";
  let size = 0;

  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      return { ok: false, status: 413, message: "Request body is too large." };
    }
    text += decoder.decode(value, { stream: true });
  }
  text += decoder.decode();

  try {
    const parsed: unknown = JSON.parse(text);
    if (parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)) {
      return { ok: true, body: parsed as JsonObject };
    }
  } catch {
    // fall through to the error below
  }
  return { ok: false, status: 400, message: "Invalid JSON body." };
}
