// The editor's server side. One endpoint: /api/admin?a=<action>
import { createHash } from "node:crypto";
import { checkLogin, clearCookie, sessionCookie, signedIn, tooManyTries } from "./_lib/auth.js";
import { COLORS, PAGE, repoPath, settings, STYLES, UPLOADS } from "./_lib/config.js";
import { github, Problem } from "./_lib/github.js";
import { applyChanges, applyColors, describe, readColors, sceneHtml } from "./_lib/html.js";

const PAGE_PATH = repoPath(PAGE), STYLES_PATH = repoPath(STYLES);
const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store", ...headers } });
const SHA = /^[0-9a-f]{40}$/;
const needSha = (v) => { if (!SHA.test(v || "")) throw new Problem(400, "Missing version."); return v; };

const run = (fn) => async (req) => {
  try { return await fn(req, new URL(req.url, "https://site").searchParams, settings()); }
  catch (e) {
    if (e instanceof Problem) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: "Something went wrong. Nothing was published." }, 500);
  }
};

export const GET = run(async (req, q, s) => {
  const a = q.get("a");
  if (a === "me") return json({ signedIn: !s.missing.length && signedIn(req, s), missing: s.missing });
  if (s.missing.length || !signedIn(req, s)) return json({ error: "Sign in first." }, 401);
  const gh = github(s);

  if (a === "data") {
    const base = await gh.head();
    const [html, css] = await Promise.all([gh.file(PAGE_PATH, base), gh.file(STYLES_PATH, base)]);
    return json({ base, ...describe(html.toString()), colors: readColors(css.toString(), COLORS) });
  }
  if (a === "page") {
    const html = await gh.file(PAGE_PATH, needSha(q.get("ref")));
    return new Response(sceneHtml(html.toString(), q.get("scene")), {
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Frame-Options": "SAMEORIGIN" },
    });
  }
  if (a === "image") {
    // An uploaded image that is on GitHub but not on the live site yet.
    const name = q.get("name") || "";
    if (!/^[0-9a-f]{16}\.(webp|jpg|png)$/.test(name)) throw new Problem(404, "No such image.");
    const type = { webp: "image/webp", jpg: "image/jpeg", png: "image/png" }[name.split(".")[1]];
    return new Response(await gh.file(repoPath(`${UPLOADS}/${name}`), await gh.head()), { headers: { "Content-Type": type } });
  }
  if (a === "history") {
    const lists = await Promise.all([gh.history(PAGE_PATH), gh.history(STYLES_PATH)]);
    const all = new Map(lists.flat().map((c) => [c.sha, c]));
    return json({ versions: [...all.values()].sort((x, y) => y.date.localeCompare(x.date)).slice(0, 20) });
  }
  if (a === "deploy") return json({ state: await gh.deployState(needSha(q.get("sha"))) });
  throw new Problem(404, "Unknown action.");
});

export const POST = run(async (req, q, s) => {
  // Browsers don't let other websites send this header, so they can't post on the client's behalf.
  if (req.headers.get("x-site-editor") !== "1") throw new Problem(403, "Not allowed.");
  const a = q.get("a");
  const body = await req.json().catch(() => { throw new Problem(400, "Not readable."); });

  if (a === "login") {
    if (s.missing.length) throw new Problem(503, "The editor isn't set up yet.");
    const ip = (req.headers.get("x-forwarded-for") || "local").split(",")[0].trim();
    if (tooManyTries(ip)) throw new Problem(429, "Too many tries. Wait 10 minutes and try again.");
    if (!checkLogin(ip, body.username ?? "", body.password ?? "", s)) {
      await new Promise((r) => setTimeout(r, 700));
      throw new Problem(401, "Wrong username or password.");
    }
    return json({ ok: true }, 200, { "Set-Cookie": sessionCookie(req, s) });
  }
  if (a === "logout") return json({ ok: true }, 200, { "Set-Cookie": clearCookie(req) });
  if (s.missing.length || !signedIn(req, s)) return json({ error: "Your sign-in ended. Sign in again; your changes are kept." }, 401);
  const gh = github(s);

  if (a === "publish") {
    const base = needSha(body.base);
    const parent = await gh.head();
    const [html, css] = await Promise.all([gh.file(PAGE_PATH, parent), gh.file(STYLES_PATH, parent)]);
    if (parent !== base) {
      const [oldHtml, oldCss] = await Promise.all([gh.file(PAGE_PATH, base), gh.file(STYLES_PATH, base)]);
      if (!html.equals(oldHtml) || !css.equals(oldCss)) throw new Problem(409, "Someone else published while you were editing.");
    }
    const files = [], images = new Map();
    const imagePath = (v) => {
      if (!v.startsWith("upload:")) {
        if (/^(https:\/\/|assets\/)/.test(v)) return v;
        throw new Problem(400, "An image was not readable.");
      }
      if (!images.has(v)) images.set(v, readImage(body.images?.[v.slice(7)], files));
      return images.get(v);
    };
    const newHtml = applyChanges(html.toString(), body.changes || {}, imagePath);
    const newCss = applyColors(css.toString(), body.changes?.colors || {}, COLORS);
    if (newHtml !== html.toString()) files.push({ path: PAGE_PATH, content: newHtml });
    if (newCss !== css.toString()) files.push({ path: STYLES_PATH, content: newCss });
    if (!files.length) throw new Problem(400, "There is nothing new to publish.");
    const note = String(body.note || "").replace(/\s+/g, " ").trim().slice(0, 100);
    return json({ sha: await gh.commit({ files, message: note || "Update the site from the editor", parent }) });
  }

  if (a === "preview") {
    // The page as it would be published. New images stay as upload:<id>; the browser fills them in.
    const base = needSha(body.base);
    const [html, css] = await Promise.all([gh.file(PAGE_PATH, base), gh.file(STYLES_PATH, base)]);
    const page = applyChanges(html.toString(), body.changes || {}, (v) => v);
    const colors = applyColors(css.toString(), body.changes?.colors || {}, COLORS).match(/:root\s*\{[^}]*\}/)[0];
    return json({ html: page.replace(/<head>/i, () => "<head><base href=\"/\">").replace(/<\/head>/i, () => `<style>${colors}</style></head>`) });
  }

  if (a === "restore") {
    const from = needSha(body.sha);
    const parent = await gh.head();
    const files = [];
    for (const path of [PAGE_PATH, STYLES_PATH]) {
      const [old, now] = await Promise.all([gh.file(path, from), gh.file(path, parent)]);
      if (!old.equals(now)) files.push({ path, content: old });
    }
    if (!files.length) throw new Problem(400, "The site already looks like this version.");
    const when = String(body.when || "").replace(/[^\w ,:]/g, "").slice(0, 40);
    return json({ sha: await gh.commit({ files, message: `Go back to the version from ${when || from.slice(0, 7)}`, parent }) });
  }
  throw new Problem(404, "Unknown action.");
});

/** Checks an uploaded image really is one, and queues it for the commit. */
function readImage(dataUrl, files) {
  const m = /^data:image\/(?:webp|jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl || "");
  const bytes = m && Buffer.from(m[1], "base64");
  const ext = !bytes ? null
    : bytes.subarray(0, 4).toString("latin1") === "RIFF" && bytes.subarray(8, 12).toString("latin1") === "WEBP" ? "webp"
    : bytes[0] === 0xff && bytes[1] === 0xd8 ? "jpg"
    : bytes.subarray(1, 4).toString("latin1") === "PNG" ? "png" : null;
  if (!ext) throw new Problem(400, "One of the images could not be read. Try choosing it again.");
  const name = `${createHash("sha256").update(bytes).digest("hex").slice(0, 16)}.${ext}`;
  files.push({ path: repoPath(`${UPLOADS}/${name}`), content: bytes });
  return `${UPLOADS}/${name}`;
}
