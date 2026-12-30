// Try the editor on this computer, without GitHub or Vercel:  node dev/server.mjs
// It makes a throwaway copy of this repo and answers the same calls GitHub would. Publishing goes into
// that copy, and "goes live" here a few seconds later. Nothing is sent anywhere.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PORT = Number(process.env.PORT || 5174);
const DELAY = Number(process.env.DEPLOY_MS || 4000);
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const copy = fs.mkdtempSync(path.join(os.tmpdir(), "site-editor-"));
const git = (args, opt = {}) => execFileSync("git", args, { cwd: copy, maxBuffer: 1e9, stdio: ["pipe", "pipe", "ignore"], ...opt });
const sh = (...a) => git(a).toString().trim();

// Start from the files as they are now, committed or not.
execFileSync("git", ["clone", "-q", repo, copy]);
sh("checkout", "-q", "-B", "main");
fs.cpSync(path.join(repo, "aquarium-shop"), path.join(copy, "aquarium-shop"), { recursive: true, filter: (p) => !p.includes("node_modules") });
sh("config", "user.name", "Site editor"); sh("config", "user.email", "editor@example.com");
sh("add", "-A");
if (sh("status", "--porcelain")) sh("commit", "-qm", "Add the site editor");

let live = sh("rev-parse", "main");
const deployed = new Set([live]);
const deploy = (sha) => setTimeout(() => { live = sha; deployed.add(sha); }, DELAY);

Object.assign(process.env, {
  ADMIN_USERNAME: process.env.ADMIN_USERNAME || "client",
  ADMIN_PASSWORD: process.env.ADMIN_PASSWORD || "aquarium-demo",
  GITHUB_TOKEN: "local", GITHUB_REPO: "local/site", GITHUB_API: `http://localhost:${PORT}/_github`,
});
const admin = await import("../aquarium-shop/api/admin.js");

const TYPES = { html: "text/html; charset=utf-8", css: "text/css", js: "text/javascript", json: "application/json", webp: "image/webp", jpg: "image/jpeg", png: "image/png", glb: "model/gltf-binary" };

function fakeGitHub(req, url, body) {
  const p = decodeURIComponent(url.pathname.replace("/_github/repos/local/site", "")), q = url.searchParams;
  let m;
  if (p === "/git/ref/heads/main") return { object: { sha: sh("rev-parse", "main") } };
  if ((m = p.match(/^\/contents\/(.+)$/))) return git(["show", `${q.get("ref")}:${m[1]}`]);
  if ((m = p.match(/^\/git\/commits\/(\w+)$/))) return { tree: { sha: sh("rev-parse", `${m[1]}^{tree}`) } };
  if (p === "/git/blobs") return { sha: git(["hash-object", "-w", "--stdin"], { input: Buffer.from(body.content, "base64") }).toString().trim() };
  if (p === "/git/trees") {
    const env = { ...process.env, GIT_INDEX_FILE: path.join(copy, ".git", "tmp-index") };
    git(["read-tree", body.base_tree], { env });
    for (const f of body.tree) git(["update-index", "--add", "--cacheinfo", `${f.mode},${f.sha},${f.path}`], { env });
    return { sha: git(["write-tree"], { env }).toString().trim() };
  }
  if (p === "/git/commits") return { sha: sh("commit-tree", body.tree, "-p", body.parents[0], "-m", body.message) };
  if (p === "/git/refs/heads/main") { git(["merge-base", "--is-ancestor", "main", body.sha]); sh("update-ref", "refs/heads/main", body.sha); deploy(body.sha); return {}; }
  if (p === "/commits") return sh("log", "main", "-20", "--format=%H%x09%cI%x09%s", "--", q.get("path")).split("\n").filter(Boolean).map((l) => {
    const [sha, date, message] = l.split("\t"); return { sha, commit: { message, committer: { date } } };
  });
  if ((m = p.match(/^\/commits\/(\w+)\/status$/))) return { state: deployed.has(m[1]) ? "success" : "pending", statuses: [{}] };
  throw new Error("not found");
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const chunks = []; for await (const c of req) chunks.push(c);
  const body = Buffer.concat(chunks);
  if (url.pathname.startsWith("/_github/")) {
    try {
      const out = fakeGitHub(req, url, body.length ? JSON.parse(body) : null);
      res.writeHead(200).end(Buffer.isBuffer(out) ? out : JSON.stringify(out));
    } catch { res.writeHead(req.method === "PATCH" ? 422 : 404).end("{}"); }
    return;
  }
  if (url.pathname === "/api/admin") {
    const r = await (admin[req.method] || admin.GET)(new Request(url, { method: req.method, headers: req.headers, body: req.method === "POST" ? body : undefined }));
    res.writeHead(r.status, Object.fromEntries(r.headers)).end(Buffer.from(await r.arrayBuffer()));
    return;
  }
  let file = decodeURIComponent(url.pathname).replace(/^\//, "");
  if (!file) file = "index.html"; else if (file === "admin" || file === "admin/") file = "admin/index.html";
  // The editor's own files come straight from this folder, so edits to them show on reload.
  try {
    const out = file.startsWith("admin/") ? fs.readFileSync(path.join(repo, "aquarium-shop", path.normalize(file))) : git(["show", `${live}:aquarium-shop/${file}`]);
    res.writeHead(200, { "Content-Type": TYPES[file.split(".").pop()] || "application/octet-stream", "Cache-Control": "no-store" }).end(out);
  } catch { res.writeHead(404).end("Not found"); }
}).listen(PORT, "127.0.0.1", () => console.log(`Site:   http://localhost:${PORT}\nEditor: http://localhost:${PORT}/admin\nSign in with ADMIN_USERNAME / ADMIN_PASSWORD (defaults are in dev/server.mjs)`));
