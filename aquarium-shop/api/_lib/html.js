// Reads the page into editable pieces and writes changes back.
// Edits replace only the exact characters that changed, so the rest of the file stays byte for byte the same.
import { parse } from "parse5";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { BlockView, cleanBlock, mapImages, safeLink, setImageResolver } from "./blocks.js";
import { Problem } from "./github.js";

const SKIP = new Set(["script", "style", "svg", "noscript", "template", "canvas"]);
const attr = (n, name) => n.attrs?.find((a) => a.name === name)?.value;
const escText = (v) => v.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
const escAttr = (v) => v.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const plain = (n) => (n.nodeName === "#text" ? n.value : SKIP.has(n.tagName) ? "" : (n.childNodes || []).map(plain).join(" "));
const DATA_ID = "site-editor-data";      // the blocks, kept in the page as JSON so they can be edited again
const tidy = (v) => v.replace(/\s+/g, " ").trim();

function read(source) {
  const doc = parse(source, { sourceCodeLocationInfo: true });
  const page = { elements: [], items: new Map(), groups: [], sections: [], title: null, description: null, store: null, styles: [], chrome: {} };
  let n = 0;
  const groups = new Map();
  const addTo = (key, label, item) => {
    if (!groups.has(key)) { const g = { key, label, items: [] }; groups.set(key, g); page.groups.push(g); }
    groups.get(key).items.push(item);
    page.items.set(item.id, item);
  };

  const walk = (node, area) => {
    if (node.tagName && node.sourceCodeLocation?.startTag !== undefined || node.sourceCodeLocation?.attrs) {
      node.ceId = ++n;
      page.elements.push(node);
    }
    const tag = node.tagName;
    if (tag === "title") {
      const t = node.childNodes[0];
      if (t) { page.title = { id: `t${node.ceId}.0`, kind: "text", value: tidy(t.value), node: t }; page.items.set(page.title.id, page.title); }
      return;
    }
    if (tag === "meta" && attr(node, "name") === "description") {
      page.description = { id: `a${node.ceId}.content`, kind: "attr", name: "content", value: attr(node, "content") || "", node };
      page.items.set(page.description.id, page.description);
    }
    if (tag === "link" && attr(node, "rel") === "stylesheet") page.styles.push(attr(node, "href"));
    if (tag === "script" && attr(node, "id") === DATA_ID) page.store = node;
    if (SKIP.has(tag)) return;
    // Blocks made in the editor: rebuilt from their data on every publish.
    if (node.parentNode?.tagName === "main" && tag === "div" && attr(node, "data-added") !== undefined) {
      page.sections.push({ id: `s${node.ceId}`, block: true, node });
      return;
    }

    if (tag === "header") page.chrome.header ??= node;
    if (tag === "footer") page.chrome.footer ??= node;
    if (tag === "header") area = { key: "header", label: "Top menu" };
    if (tag === "footer") area = { key: "footer", label: "Footer" };
    if (tag === "section" && node.parentNode?.tagName === "main") {
      const id = `s${node.ceId}`;
      const heading = (function find(x) { for (const c of x.childNodes || []) { if (/^h[1-3]$/.test(c.tagName || "")) return c; const r = find(c); if (r) return r; } })(node);
      const label = tidy(heading ? plain(heading) : attr(node, "id") || "Section").slice(0, 60);
      page.sections.push({ id, key: attr(node, "id") || id, label, node });
      area = { key: id, label };
    }
    if (area && tag === "img") addTo(area.key, area.label, { id: `a${node.ceId}.src`, kind: "image", name: "src", value: attr(node, "src") || "", node });
    if (area && tag === "img") addTo(area.key, area.label, { id: `a${node.ceId}.alt`, kind: "alt", name: "alt", value: attr(node, "alt") || "", node });
    // Bare one or two digit numbers are step numbers and counters, not copy.
    (node.childNodes || []).forEach((c, i) => {
      if (c.nodeName === "#text" && area && c.value.trim() && !/^\s*\d{1,2}\s*$/.test(c.value)) {
        const item = { id: `t${node.ceId}.${i}`, kind: "text", tag, value: tidy(c.value), node: c };
        addTo(area.key, area.label, item);
      } else walk(c, area);
    });
    if (area && tag === "a") addTo(area.key, area.label, { id: `a${node.ceId}.href`, kind: "link", name: "href", value: attr(node, "href") || "", of: tidy(plain(node)), node });
  };
  walk(doc, null);
  return page;
}

const publicItem = ({ node, ...rest }) => rest;

/** Everything the editor screen needs: texts by area, the order of the page, and the blocks. */
export function describe(source) {
  const p = read(source);
  const markup = (node) => node && decorate(source, null, node.sourceCodeLocation);
  return {
    title: p.title && publicItem(p.title),
    description: p.description && publicItem(p.description),
    groups: p.groups.map((g) => ({ ...g, items: g.items.map(publicItem) })),
    styles: p.styles,
    header: markup(p.chrome.header),
    footer: markup(p.chrome.footer),
    scenes: p.sections.filter((s) => !s.block).map(({ id, key, label }) => ({ id, key, label })),
    content: readContent(p),
  };
}

/** The page's order, with the built-in scenes as { type: "Scene" } entries. */
function readContent(p) {
  const scenes = p.sections.filter((s) => !s.block);
  const scene = (s) => ({ type: "Scene", props: { id: s.key } });
  let saved = [];
  try { saved = JSON.parse(plain({ childNodes: p.store?.childNodes || [] }) || "[]"); } catch { /* damaged data: show the scenes only */ }
  if (!Array.isArray(saved)) saved = [];
  // A developer may have added or removed a built-in section since the last publish.
  const known = new Set(scenes.map((s) => s.key));
  const out = saved.filter((b) => b?.type !== "Scene" || known.has(b.props?.id));
  const placed = new Set(out.filter((b) => b.type === "Scene").map((b) => b.props.id));
  return [...out, ...scenes.filter((s) => !placed.has(s.key)).map(scene)];
}

function replaceAll(source, edits, from = 0, to = source.length) {
  let out = "", at = from;
  for (const e of edits.filter((x) => x.start >= from && x.end <= to).sort((a, b) => a.start - b.start)) {
    out += source.slice(at, e.start) + e.text;
    at = e.end;
  }
  return out + source.slice(at, to);
}

/** HTML with an id on every element. only: keep just one built-in section, to show it as a block in the editor. */
function decorate(source, only, range) {
  const p = read(source);
  const edits = p.elements.map((el) => {
    const loc = el.sourceCodeLocation.startTag || el.sourceCodeLocation;
    const at = loc.startOffset + 1 + el.tagName.length;
    return { start: at, end: at, text: ` data-ce="${el.ceId}"` };
  });
  if (range) return replaceAll(source, edits, range.startOffset, range.endOffset);
  const scene = p.sections.find((s) => s.key === only && !s.block);
  if (!scene) throw new Problem(404, "No such section.");
  const others = p.sections.filter((s) => s !== scene);
  const head = p.elements.find((e) => e.tagName === "head").sourceCodeLocation.startTag.endOffset;
  const hide = [...others.map((s) => `[data-ce="${s.node.ceId}"]`), "body>header", "body>footer"].join(",");
  edits.push({ start: head, end: head, text: `<base href="/"><style>${hide}{display:none!important}html{scrollbar-width:none;scroll-behavior:auto!important}</style><script src="/admin/frame.js"></script>` });
  // js/<section id>.js draws that section, so skip the ones that belong to hidden sections.
  const skip = new Set(others.map((s) => `js/${s.key}.js`));
  for (const el of p.elements) if (el.tagName === "script" && skip.has(attr(el, "src"))) {
    const loc = el.sourceCodeLocation;
    for (let i = edits.length - 1; i >= 0; i--) if (edits[i].start >= loc.startOffset && edits[i].end <= loc.endOffset) edits.splice(i, 1);
    edits.push({ start: loc.startOffset, end: loc.endOffset, text: "" });
  }
  return replaceAll(source, edits);
}
export const sceneHtml = (source, key) => decorate(source, key);

/** Applies { items: {id: text}, content: [blocks and scenes] } and returns the new page source. */
export function applyChanges(source, changes, imagePath) {
  const p = read(source);
  const edits = [];
  for (const [id, raw] of Object.entries(changes.items || {})) {
    const item = p.items.get(id);
    if (!item) throw new Problem(409, "The page changed since you opened it. Reload to continue.");
    if (typeof raw !== "string") throw new Problem(400, "A change was not readable.");
    let v = raw.replace(/\r/g, "").slice(0, 5000);
    const loc = item.node.sourceCodeLocation;
    if (item.kind === "text") {
      const old = source.slice(loc.startOffset, loc.endOffset);
      const [lead] = old.match(/^\s*/), [trail] = old.match(/\s*$/);
      // A word joiner keeps an emptied text's place, so it can be filled in again later.
      edits.push({ start: loc.startOffset, end: loc.endOffset, text: lead + (escText(tidy(v)) || "&#8288;") + trail });
    } else {
      if (item.kind === "link") v = safeLink(v);
      if (item.kind === "image") v = imagePath(v);
      const text = `${item.name}="${escAttr(v)}"`;
      const a = loc.attrs?.[item.name] || loc.startTag?.attrs?.[item.name];
      if (a) edits.push({ start: a.startOffset, end: a.endOffset, text });
      else {
        const at = (loc.startTag || loc).startOffset + 1 + item.node.tagName.length;
        edits.push({ start: at, end: at, text: ` ${text}` });
      }
    }
  }
  if (!changes.content) return replaceAll(source, edits);

  const scenes = p.sections.filter((s) => !s.block);
  const sent = Array.isArray(changes.content) ? changes.content : [];
  if (sent.filter((b) => b?.type === "Scene").map((b) => b.props?.id).join() !== scenes.map((s) => s.key).join()) {
    throw new Problem(400, "Built-in sections can't be removed or reordered.");
  }
  let content;
  const budget = { left: 300 };
  try { content = sent.map((b) => (b.type === "Scene" ? { type: "Scene", props: { id: b.props.id } } : mapImages(cleanBlock(b, budget), imagePath))); }
  catch (e) { if (e instanceof Problem) throw e; throw new Problem(400, "A block was not readable."); }

  // Each built-in section keeps the comments written just before it.
  const chunks = new Map();
  const start = p.sections[0].node.sourceCodeLocation.startOffset;
  let at = start;
  for (const s of p.sections) {
    const loc = s.node.sourceCodeLocation;
    if (!s.block) chunks.set(s.key, replaceAll(source, edits, at, loc.endOffset).trim());
    at = loc.endOffset;
  }
  setImageResolver((v) => (/^(assets\/|https:\/\/|upload:)/.test(v || "") ? v : ""));
  const parts = content.map((b) => (b.type === "Scene" ? chunks.get(b.props.id)
    : `<div data-added="${b.type}">${renderToStaticMarkup(createElement(BlockView, { item: b }))}</div>`));
  const hasBlocks = content.some((b) => b.type !== "Scene");
  if (p.store) {
    const loc = p.store.sourceCodeLocation;
    const lead = source.slice(0, loc.startOffset).match(/\s*$/)[0].length;
    edits.push({ start: loc.startOffset - lead, end: loc.endOffset, text: "" });
  }
  if (hasBlocks) {
    parts.push(`<script type="application/json" id="${DATA_ID}">${JSON.stringify(content).replace(/</g, "\\u003c")}</script>`);
    // An older version brought back from History may not load the block styles yet.
    if (!source.includes("css/sections.css")) {
      const end = source.search(/<\/head>/i);
      edits.push({ start: end, end, text: '  <link rel="stylesheet" href="css/sections.css">\n' });
    }
  }
  return replaceAll(source, edits, 0, start) + parts.join("\n\n    ") + replaceAll(source, edits, at);
}

// ---------- colors ----------
const HEX = /^#[0-9a-f]{6}$/i;
const rootBlock = (css) => { const m = css.match(/:root\s*\{[^}]*\}/); return m && { text: m[0], start: m.index }; };

export function readColors(css, allowed) {
  const block = rootBlock(css)?.text || "";
  return Object.entries(allowed).flatMap(([name, label]) => {
    const v = block.match(new RegExp(`${name}\\s*:\\s*(#[0-9a-fA-F]{6})\\b`))?.[1];
    return v ? [{ name, label, value: v }] : [];
  });
}

export function applyColors(css, colors, allowed) {
  const block = rootBlock(css);
  let text = block.text;
  for (const [name, v] of Object.entries(colors)) {
    if (!Object.hasOwn(allowed, name) || !HEX.test(v)) throw new Problem(400, "That color can't be changed.");
    text = text.replace(new RegExp(`(${name}\\s*:\\s*)#[0-9a-fA-F]{6}\\b`), `$1${v}`);
  }
  return css.slice(0, block.start) + text + css.slice(block.start + block.text.length);
}
