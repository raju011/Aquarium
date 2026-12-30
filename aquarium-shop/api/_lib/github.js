// The few GitHub calls the editor needs. Every publish is one commit on the live branch.
export class Problem extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

export function github(s) {
  const base = `${s.api}/repos/${s.repo}`;
  async function call(path, { method = "GET", body, raw } = {}) {
    const res = await fetch(base + path, {
      method,
      cache: "no-store",
      headers: {
        Authorization: `Bearer ${s.token}`,
        Accept: raw ? "application/vnd.github.raw+json" : "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "site-editor",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (res.ok) return raw ? Buffer.from(await res.arrayBuffer()) : res.json();
    const detail = (await res.json().catch(() => ({}))).message || "";
    console.error("GitHub", method, path, res.status, detail);
    if (res.status === 401) throw new Problem(502, "GitHub didn't accept the key. It may have expired: make a new GITHUB_TOKEN in Vercel.");
    if (res.status === 403) throw new Problem(502, "The GitHub key isn't allowed to do this. It needs Contents: Read and write.");
    if (res.status === 404) throw new Problem(404, "Not found on GitHub. Check that the key can open this repository.");
    if (res.status === 409 || res.status === 422) throw new Problem(409, "The site changed on GitHub at the same moment. Try again.");
    throw new Problem(502, "GitHub isn't answering right now. Try again in a minute.");
  }
  const enc = (p) => p.split("/").map(encodeURIComponent).join("/");

  return {
    head: async () => (await call(`/git/ref/heads/${enc(s.branch)}`)).object.sha,
    file: (path, ref) => call(`/contents/${enc(path)}?ref=${ref}`, { raw: true }),
    async commit({ files, message, parent }) {
      const tree = [];
      for (const f of files) {
        const blob = await call("/git/blobs", {
          method: "POST",
          body: { content: Buffer.from(f.content).toString("base64"), encoding: "base64" },
        });
        tree.push({ path: f.path, mode: "100644", type: "blob", sha: blob.sha });
      }
      const parentTree = (await call(`/git/commits/${parent}`)).tree.sha;
      const newTree = await call("/git/trees", { method: "POST", body: { base_tree: parentTree, tree } });
      const commit = await call("/git/commits", { method: "POST", body: { message, tree: newTree.sha, parents: [parent] } });
      // force: false means GitHub refuses this if someone else pushed in between.
      await call(`/git/refs/heads/${enc(s.branch)}`, { method: "PATCH", body: { sha: commit.sha, force: false } });
      return commit.sha;
    },
    history: async (path) =>
      (await call(`/commits?sha=${encodeURIComponent(s.branch)}&path=${encodeURIComponent(path)}&per_page=20`)).map((c) => ({
        sha: c.sha, message: c.commit.message.split("\n")[0], date: c.commit.committer.date,
      })),
    // Vercel reports each deployment back to GitHub as a commit status.
    async deployState(sha) {
      try {
        const r = await call(`/commits/${sha}/status`);
        return r.statuses.length ? r.state : "pending";
      } catch { return "unknown"; }
    },
  };
}
