import { NextResponse, type NextRequest } from "next/server";
import { AUTH_COOKIE, passwordToken, safeEqual } from "./lib/auth";

// Everything except the login page, static assets and the two secret-protected
// machine endpoints (webhook, sync) needs the APP_PASSWORD cookie.
export async function proxy(req: NextRequest) {
  const password = process.env.APP_PASSWORD;
  if (!password) {
    if (process.env.NODE_ENV === "production") {
      return new NextResponse("APP_PASSWORD is not set. Refusing to serve the inbox without it.", { status: 503 });
    }
    return NextResponse.next(); // local development without a password
  }

  const cookie = req.cookies.get(AUTH_COOKIE)?.value ?? "";
  if (cookie && safeEqual(cookie, await passwordToken(password))) return NextResponse.next();

  if (req.nextUrl.pathname.startsWith("/api/")) {
    return NextResponse.json({ error: "unauthorised" }, { status: 401 });
  }
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!login|api/login|api/webhooks|api/sync|_next/static|_next/image|favicon.ico).*)"],
};
