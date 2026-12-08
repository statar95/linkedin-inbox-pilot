import { config } from "./config";
import { safeEqual } from "./auth";

/** Checks ?secret= (or the x-webhook-secret header) against WEBHOOK_SECRET. */
export function hasValidSecret(req: Request): boolean {
  if (!config.webhookSecret) return false;
  const given = new URL(req.url).searchParams.get("secret") ?? req.headers.get("x-webhook-secret") ?? "";
  return safeEqual(given, config.webhookSecret);
}
