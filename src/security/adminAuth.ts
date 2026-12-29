const encoder = new TextEncoder();

function sha256(value: string): Promise<ArrayBuffer> {
  return crypto.subtle.digest("SHA-256", encoder.encode(value));
}

/** Bearer token check. With no ADMIN_TOKEN configured, nobody is an admin. */
export async function isAuthorizedAdmin(
  request: Request,
  adminToken: string | undefined,
): Promise<boolean> {
  if (!adminToken) return false;
  const header = request.headers.get("Authorization") ?? "";
  if (!header.startsWith("Bearer ")) return false;
  const provided = header.slice(7).trim();
  if (!provided) return false;

  // Hash both values so timingSafeEqual always compares fixed 32-byte digests
  const [providedHash, expectedHash] = await Promise.all([sha256(provided), sha256(adminToken)]);
  return crypto.subtle.timingSafeEqual(providedHash, expectedHash);
}
