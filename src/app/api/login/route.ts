import { NextResponse } from "next/server";
import { AUTH_COOKIE, passwordToken, safeEqual } from "@/lib/auth";

export async function POST(req: Request) {
  const form = await req.formData();
  const given = String(form.get("password") ?? "");
  const password = process.env.APP_PASSWORD ?? "";
  const back = (path: string) => NextResponse.redirect(new URL(path, req.url), 303);

  if (!password || !safeEqual(await passwordToken(given), await passwordToken(password))) {
    return back("/login?error=1");
  }
  const res = back("/");
  res.cookies.set(AUTH_COOKIE, await passwordToken(password), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}
