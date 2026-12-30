import { createHash, createHmac, timingSafeEqual } from "node:crypto";

const COOKIE = "site_editor";
const HOURS = 12;

const digest = (v) => createHash("sha256").update(v).digest();
const same = (a, b) => timingSafeEqual(digest(a), digest(b));
// Changing the password or the GitHub key signs everyone out.
const sign = (v, s) => createHmac("sha256", digest(`${s.password}\n${s.token}`)).update(v).digest("hex");

// Slows down password guessing. Memory is per server instance, so this is a brake, not a wall.
const tries = new Map();
const WINDOW = 10 * 60 * 1000, LIMIT = 8;

export function tooManyTries(ip) {
  const t = tries.get(ip);
  return Boolean(t && Date.now() - t.first < WINDOW && t.count >= LIMIT);
}

export function checkLogin(ip, user, password, s) {
  const ok = same(String(user), s.user) & same(String(password), s.password);
  if (ok) { tries.delete(ip); return true; }
  const t = tries.get(ip);
  if (!t || Date.now() - t.first >= WINDOW) tries.set(ip, { first: Date.now(), count: 1 });
  else t.count++;
  return false;
}

const secure = (req) => (new URL(req.url, "https://site").hostname === "localhost" ? "" : " Secure;");

export function sessionCookie(req, s) {
  const until = String(Date.now() + HOURS * 3600e3);
  return `${COOKIE}=${until}.${sign(until, s)}; Path=/; HttpOnly;${secure(req)} SameSite=Strict; Max-Age=${HOURS * 3600}`;
}
export const clearCookie = (req) => `${COOKIE}=; Path=/; HttpOnly;${secure(req)} SameSite=Strict; Max-Age=0`;

export function signedIn(req, s) {
  const raw = (req.headers.get("cookie") || "").match(new RegExp(`(?:^|; )${COOKIE}=([^;]+)`))?.[1];
  const [until, sig] = (raw || "").split(".");
  return Boolean(until && sig && Number(until) > Date.now() && same(sig, sign(until, s)));
}
