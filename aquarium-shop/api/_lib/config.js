// What the editor may change on this site. Paths are relative to SITE_DIR.
export const SITE_DIR = "aquarium-shop";          // this folder's path inside the repo
export const PAGE = "index.html";
export const STYLES = "css/style.css";
export const UPLOADS = "assets/img/uploads";

// Color variables in the :root block of STYLES that a client can change.
export const COLORS = {
  "--accent": "Buttons",
  "--accent-ink": "Text on buttons",
  "--ink": "Main text",
  "--muted": "Soft text",
  "--moss": "Small labels",
};

export const repoPath = (p) => `${SITE_DIR}/${p}`;

export function settings() {
  const e = process.env;
  const owner = e.VERCEL_GIT_REPO_OWNER, slug = e.VERCEL_GIT_REPO_SLUG;
  const s = {
    user: e.ADMIN_USERNAME || "",
    password: e.ADMIN_PASSWORD || "",
    token: e.GITHUB_TOKEN || "",
    repo: e.GITHUB_REPO || (owner && slug ? `${owner}/${slug}` : ""),
    branch: e.GITHUB_BRANCH || "main",
    api: e.GITHUB_API || "https://api.github.com",
  };
  const missing = [];
  if (!s.user) missing.push("ADMIN_USERNAME");
  if (s.password.length < 10) missing.push("ADMIN_PASSWORD (10 characters or more)");
  if (!s.token) missing.push("GITHUB_TOKEN");
  if (!s.repo) missing.push("GITHUB_REPO");
  return { ...s, missing };
}
