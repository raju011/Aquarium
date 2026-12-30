// Reads the page into editable pieces and writes changes back.
// Edits replace only the exact characters that changed, so the rest of the file stays byte for byte the same.
import { parse } from "parse5";
import { safeLink, sectionHtml, TYPES } from "../../admin/sections.js";
import { Problem } from "./github.js";

const SKIP = new Set(["script", "style", "svg", "noscript", "template", "canvas"]);
const attr = (n, name) => n.attrs?.find((a) => a.name === name)?.value;
const escText = (v) => v.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
const escAttr = (v) => v.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const plain = (n) => (n.nodeName === "#text" ? n.value : SKIP.has(n.tagName) ? "" : (n.childNodes || []).map(plain).join(" "));
const tidy = (v) => v.replace(/\s+/g, " ").trim();

function read(source) {
  const doc = parse(source, { sourceCodeLocationInfo: true });
  const page = { elements: [], items: new Map(), groups: [], sections: [], title: null, description: null };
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
    if (SKIP.has(tag)) return;

    if (tag === "header") area = { key: "header", label: "Top menu" };
    if (tag === "footer") area = { key: "footer", label: "Footer" };
    if (tag === "section" && node.parentNode?.tagName === "main") {
      const id = `s${node.ceId}`;
      const heading = (function find(x) { for (const c of x.childNodes || []) { if (/^h[1-3]$/.test(c.tagName || "")) return c; const r = find(c); if (r) return r; } })(node);
      const label = tidy(heading ? plain(heading) : attr(node, "id") || "Section").slice(0, 60);
      const added = attr(node, "data-added");
      // Built-in sections are tied to the 3D scripts, so they can be edited but not removed or reordered.
      page.sections.push({ id, label, locked: added === undefined, type: TYPES[added]?.label || "Built in", node });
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

/** Everything the editor screen needs to list the page's content. */
export function describe(source) {
  const p = read(source);
  return {
    title: p.title && publicItem(p.title),
    description: p.description && publicItem(p.description),
    groups: p.groups.map((g) => ({ ...g, items: g.items.map(publicItem) })),
    sections: p.sections.map(publicItem),
  };
}

function replaceAll(source, edits, from = 0, to = source.length) {
  let out = "", at = from;
  for (const e of edits.filter((x) => x.start >= from && x.end <= to).sort((a, b) => a.start - b.start)) {
    out += source.slice(at, e.start) + e.text;
    at = e.end;
  }
  return out + source.slice(at, to);
}

/** The page as shown inside the editor: same HTML, with ids and the editing script added. */
export function decorate(source) {
  const p = read(source);
  const edits = p.elements.map((el) => {
    const loc = el.sourceCodeLocation.startTag || el.sourceCodeLocation;
    const at = loc.startOffset + 1 + el.tagName.length;
    return { start: at, end: at, text: ` data-ce="${el.ceId}"` };
  });
  const head = p.elements.find((e) => e.tagName === "head").sourceCodeLocation.startTag.endOffset;
  edits.push({ start: head, end: head, text: '<base href="/"><script src="/admin/frame.js"></script>' });
  return replaceAll(source, edits);
}

/** Applies a client's changes and returns the new page source. */
export function applyChanges(source, changes, imagePath) {
  const p = read(source);
  const edits = [];
  const value = (v, max = 5000) => {
    if (typeof v !== "string") throw new Problem(400, "A change was not readable.");
    return v.replace(/\r/g, "").slice(0, max);
  };

  for (const [id, raw] of Object.entries(changes.items || {})) {
    const item = p.items.get(id);
    if (!item) throw new Problem(409, "The page changed since you opened it. Reload to continue.");
    const loc = item.node.sourceCodeLocation;
    if (item.kind === "text") {
      const old = source.slice(loc.startOffset, loc.endOffset);
      const [lead] = old.match(/^\s*/), [trail] = old.match(/\s*$/);
      edits.push({ start: loc.startOffset, end: loc.endOffset, text: lead + escText(tidy(value(raw))) + trail });
    } else {
      let v = value(raw);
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

  if (!changes.order) return replaceAll(source, edits);

  const known = new Map(p.sections.map((s) => [s.id, s]));
  const order = changes.order;
  if (!Array.isArray(order) || order.length > 60 || new Set(order).size !== order.length) throw new Problem(400, "The section order was not readable.");
  const lockedBefore = p.sections.filter((s) => s.locked).map((s) => s.id).join();
  if (order.filter((id) => known.get(id)?.locked).join() !== lockedBefore) throw new Problem(400, "Built-in sections can't be removed or reordered.");

  // Each section keeps the comments and spacing written just before it.
  const chunks = new Map();
  let at = null;
  for (const s of p.sections) {
    const loc = s.node.sourceCodeLocation;
    if (at === null) at = loc.startOffset;
    chunks.set(s.id, replaceAll(source, edits, at, loc.endOffset).trim());
    at = loc.endOffset;
  }
  const start = p.sections[0].node.sourceCodeLocation.startOffset, end = at;
  const middle = order.map((id) => {
    if (chunks.has(id)) return chunks.get(id);
    const a = changes.added?.[id];
    if (!a || !Object.hasOwn(TYPES, a.type)) throw new Problem(400, "A new section was not readable.");
    const values = Object.fromEntries(TYPES[a.type].fields.map((f) => {
      const v = value(a.values?.[f.k] ?? "");
      return [f.k, f.type === "image" && v ? imagePath(v) : v];
    }));
    return sectionHtml(a.type, values);
  }).join("\n\n    ");
  // An older version brought back from History may not load the styles for added sections yet.
  if (Object.keys(changes.added || {}).length && !source.includes("css/sections.css")) {
    const at = source.search(/<\/head>/i);
    edits.push({ start: at, end: at, text: '  <link rel="stylesheet" href="css/sections.css">\n' });
  }
  return replaceAll(source, edits, 0, start) + middle + replaceAll(source, edits, end);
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
