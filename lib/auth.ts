/** Minimal single-user auth for the prototype: credentials from env, HMAC-signed session cookie. */
export const SESSION_COOKIE = "qd_session";
const secret = () => process.env.AUTH_SECRET || "dev-only-secret-change-me";
export const credentials = () => ({ username: process.env.APP_USERNAME || "aerchain", password: process.env.APP_PASSWORD || "aerchain@001" });

async function hmac(msg: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret()), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(msg));
  return Array.from(new Uint8Array(sig)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function createSession(user: string) {
  const exp = Date.now() + 7 * 24 * 3600 * 1000;
  const payload = `${user}|${exp}`;
  return `${Buffer.from(payload).toString("base64url")}.${await hmac(payload)}`;
}

export async function readSession(token: string | undefined): Promise<{ user: string } | null> {
  if (!token) return null;
  const [p, sig] = token.split(".");
  if (!p || !sig) return null;
  const payload = Buffer.from(p, "base64url").toString();
  if ((await hmac(payload)) !== sig) return null;
  const [user, exp] = payload.split("|");
  if (Number(exp) < Date.now()) return null;
  return { user };
}
