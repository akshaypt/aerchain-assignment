import { NextResponse } from "next/server";
import { createSession, credentials, SESSION_COOKIE } from "@/lib/auth";

export async function POST(req: Request) {
  const { username, password } = await req.json().catch(() => ({}));
  const c = credentials();
  await new Promise((r) => setTimeout(r, 350)); // slow down guessing
  if (String(username || "").trim().toLowerCase() !== c.username || password !== c.password)
    return NextResponse.json({ error: "Incorrect username or password." }, { status: 401 });
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, await createSession(c.username), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 7 * 24 * 3600 });
  return res;
}
