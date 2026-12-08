// Single-password gate. The cookie holds a SHA-256 of the password, never the password.
// Web Crypto only, so this runs in the proxy as well as in route handlers.

export const AUTH_COOKIE = "inbox_pilot_auth";

export async function passwordToken(password: string): Promise<string> {
  const bytes = new TextEncoder().encode(`linkedin-inbox-pilot:${password}`);
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Constant-time string comparison. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
