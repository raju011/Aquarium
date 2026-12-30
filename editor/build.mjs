// Builds the editor into the site folder:  npm install && npm run build
import { build } from "esbuild";
const site = "../aquarium-shop";
await Promise.all([
  // the screen the client uses
  build({ entryPoints: { app: "src/app.jsx" }, outdir: `${site}/admin`, bundle: true, minify: true, format: "esm", target: "es2022",
    jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' }, legalComments: "none", logLevel: "warning" }),
  // the same blocks, for the server that writes the page
  build({ entryPoints: { blocks: "src/blocks.jsx" }, outdir: `${site}/api/_lib`, bundle: true, format: "esm", platform: "node",
    packages: "external", jsx: "automatic", logLevel: "warning", banner: { js: "// Built from editor/src/blocks.jsx. Edit that file, then run `npm run build` in editor/." } }),
]);
