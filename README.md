# Dream Aquarium

Website for Dream Aquarium, hand-built glass aquariums.

The site is plain HTML, CSS and JavaScript (three.js and GSAP from CDNs). There is no build step.

- `aquarium-shop/index.html`: the page
- `aquarium-shop/js/hero.js`: 3D hero (water, plants and the two bettas that write the title in bubbles)
- `aquarium-shop/js/process.js`: scroll-driven 3D build of the aquarium, with hotspots
- `aquarium-shop/assets/models/*.glb`: 3D models made in Blender
- `aquarium-shop/assets/img/*.webp`: textures and photo layers

## Run locally

Serve the `aquarium-shop` folder with any static server, for example:

```
uv run --no-project python -m http.server 5173 --directory aquarium-shop
```

Then open http://localhost:5173.

## Deploy

On Vercel, import this repository and set **Root Directory** to `aquarium-shop`. Use the **Other** framework preset with no build command.

## Site editor (`/admin`)

The client signs in at `/admin`, edits the page, and presses Publish. Each publish is one commit on `main`, and Vercel puts it live.

They drag blocks onto the page, edit text, links, images and colors, preview, publish, and go back to an older version. The two 3D sections can be edited but not moved or removed.

Blocks are defined in `editor/src/blocks.jsx` and styled in `aquarium-shop/css/sections.css`. After changing anything in `editor/`, run `npm install && npm run build` there and commit the result. Files in `aquarium-shop/admin/app.*` and `aquarium-shop/api/_lib/blocks.js` are built, so don't edit them by hand.

**Settings in Vercel** (Project → Settings → Environment Variables, Production only, then redeploy):

| Name | Value |
|---|---|
| `ADMIN_USERNAME` | The client's username |
| `ADMIN_PASSWORD` | 10 characters or more |
| `GITHUB_TOKEN` | A fine-grained GitHub token for this repository only: Contents read and write, Commit statuses read |

If "Automatically expose System Environment Variables" is off in Vercel, also add `GITHUB_REPO` as `owner/name`.

**Try it on your computer:** run `npm install` in `aquarium-shop`, then `node dev/server.mjs` from the repo root. It works on a throwaway copy, so nothing reaches GitHub.

**When the GitHub token expires,** publishing stops until you replace it in Vercel and redeploy.
