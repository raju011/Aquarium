import { defaults, safeLink, TYPES } from "/admin/sections.js";

const $ = (s) => document.querySelector(s);
const make = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const empty = () => ({ items: {}, colors: {}, order: null, added: {} });
const copy = (v) => JSON.parse(JSON.stringify(v));

let data = null;              // what is on GitHub: base version, texts, sections, colors
let draft = empty();          // what the client changed
let uploads = {};             // new images, by id
let undo = [], lastKey = "";
let frame = null, tab = "content", mode = "edit", busy = false, pickImage = null;
const items = new Map();
const DRAFT = "site-editor-draft";

// ---------- server ----------
async function api(action, body) {
  const res = await fetch(`/api/admin?a=${action}`, body
    ? { method: "POST", headers: { "Content-Type": "application/json", "X-Site-Editor": "1" }, body: JSON.stringify(body) } : {})
    .catch(() => { throw new Error("No connection. Your changes are kept on this computer."); });
  const out = await res.json().catch(() => ({ error: res.status === 413 ? "These images are too large together. Publish some of them first." : "The server didn't answer properly. Try again." }));
  if (res.ok) return out;
  const err = Object.assign(new Error(out.error || "Something went wrong."), { status: res.status });
  if (res.status === 401 && action !== "login") showLogin(out.error);
  throw err;
}
let toastTimer;
function toast(text, bad = false) {
  const t = $("#toast");
  t.textContent = text; t.classList.toggle("bad", bad); t.hidden = false;
  clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), bad ? 8000 : 4500);
}

// ---------- draft ----------
const sameOrder = (o) => !o || o.join() === data.sections.map((s) => s.id).join();
function count(d = draft) {
  return Object.keys(d.items).length + Object.keys(d.colors).length + Object.keys(d.added).length +
    (d.order && !sameOrder(d.order.filter((id) => !d.added[id])) ? 1 : 0);
}
const order = () => draft.order || data.sections.map((s) => s.id);
const src = (v) => (v?.startsWith("upload:") ? uploads[v.slice(7)] || "" : v);

/** key groups typing in one field into a single undo step. */
function change(key, fn) {
  if (!key || key !== lastKey) { undo.push(JSON.stringify(draft)); if (undo.length > 100) undo.shift(); }
  lastKey = key;
  fn(draft);
  for (const [id, v] of Object.entries(draft.items)) if (v === items.get(id).value) delete draft.items[id];
  for (const c of data.colors) if (draft.colors[c.name] === c.value) delete draft.colors[c.name];
  if (!Object.keys(draft.added).length && sameOrder(draft.order)) draft.order = null;
  save(); status();
}
function save() {
  const used = JSON.stringify(draft);
  for (const id of Object.keys(uploads)) if (!used.includes(`upload:${id}`) && !undo.some((u) => u.includes(`upload:${id}`))) delete uploads[id];
  try {
    if (count()) localStorage.setItem(DRAFT, JSON.stringify({ base: data.base, draft, uploads }));
    else localStorage.removeItem(DRAFT);
  } catch { toast("This browser is out of space for drafts. Publish soon so nothing is lost.", true); }
}
function status() {
  const n = count();
  $("#publish").disabled = !n || busy;
  $("#undo").disabled = !undo.length || busy;
  if (!busy) $("#status").textContent = n ? `${n} change${n === 1 ? "" : "s"} not published` : "Everything is published";
}
function paint() {
  if (!frame) return;
  for (const [id, it] of items) {
    if (it.kind === "text") frame.setText(id, draft.items[id]);
    else if (it.kind !== "attr") frame.setAttr(id, id in draft.items && it.kind === "image" ? src(draft.items[id]) : draft.items[id]);
  }
  frame.setColors(Object.fromEntries(data.colors.map((c) => [c.name, draft.colors[c.name] || c.value])));
}
const layout = () => frame?.layout(order(), draft.added, src);

// ---------- called by the page inside the frame ----------
const keyOf = (ref) => ref.id || `${ref.section}/${ref.field}`;
window.siteEditor = {
  known: (id) => items.has(id),
  onReady(f) { frame = f; paint(); if (mode === "look") f.setMode(false); },
  onSections() { if (draft.order) layout(); },
  onText(ref, v) {
    setValue(ref, v);
    const box = document.querySelector(`[data-key="${CSS.escape(keyOf(ref))}"]`);
    if (box) { box.querySelector("textarea, input").value = v; mark(box, ref); }
  },
  onSelect(ref) { reveal(ref); },
  onHidden(ref) { reveal(ref); document.querySelector(`[data-key="${CSS.escape(keyOf(ref))}"] textarea`)?.focus(); },
  onDone() { document.querySelectorAll(".field.active").forEach((f) => f.classList.remove("active")); lastKey = ""; },
  onImage(ref) { reveal(ref); chooseImage(ref); },
};
function setValue(ref, v) {
  change(keyOf(ref), (d) => { if (ref.id) d.items[ref.id] = v; else d.added[ref.section].values[ref.field] = v; });
}
const getValue = (ref) => (ref.id ? draft.items[ref.id] ?? items.get(ref.id).value : draft.added[ref.section].values[ref.field]);
const mark = (box, ref) => box.classList.toggle("changed", Boolean(ref.id && ref.id in draft.items));

function reveal(ref) {
  const want = ref.section ? "sections" : "content";
  if (tab !== want || (ref.section && openSection !== ref.section)) { openSection = ref.section || null; showTab(want); }
  document.querySelectorAll(".field.active").forEach((f) => f.classList.remove("active"));
  const box = document.querySelector(`[data-key="${CSS.escape(keyOf(ref))}"]`);
  if (box) { box.classList.add("active"); box.scrollIntoView({ block: "nearest" }); }
}

// ---------- images ----------
function chooseImage(ref) { pickImage = ref; $("#file").value = ""; $("#file").click(); }
$("#file").onchange = async (e) => {
  const file = e.target.files[0], ref = pickImage;
  if (!file || !ref) return;
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
    const c = make("canvas", { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    // Safari can't save WebP from a canvas and quietly returns a PNG, so use JPEG there.
    let url = c.toDataURL("image/webp", 0.82);
    if (!url.startsWith("data:image/webp")) {
      const g = c.getContext("2d");
      g.globalCompositeOperation = "destination-over"; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
      url = c.toDataURL("image/jpeg", 0.85);
    }
    const id = Math.random().toString(36).slice(2, 10);
    uploads[id] = url;
    lastKey = "";
    setValue(ref, `upload:${id}`);
    if (ref.section) layout(); else paint();
    showTab(tab);
  } catch { toast("That file couldn't be opened as an image. Try a JPG or PNG.", true); }
};

// ---------- side panel ----------
let openSection = null;
function field(ref, label, type) {
  const box = make("label", { className: "field" }, make("span", { textContent: label }));
  box.dataset.key = keyOf(ref);
  if (type === "image") {
    const v = getValue(ref);
    const btn = make("button", { type: "button", textContent: v ? "Replace image" : "Choose image", onclick: () => chooseImage(ref) });
    const pic = make("div", { className: "pic" });
    if (v) pic.append(make("img", { src: src(v).startsWith("data:") ? src(v) : new URL(src(v), `${location.origin}/`).href, alt: "" }));
    pic.append(btn);
    const div = make("div", { className: "field" }, ...box.childNodes, pic);
    div.dataset.key = keyOf(ref); mark(div, ref);
    return div;
  }
  const inp = make(type === "link" ? "input" : "textarea", { value: getValue(ref) });
  if (type !== "link") inp.rows = 1;
  inp.onfocus = () => { frame?.show(ref); };
  inp.oninput = () => {
    setValue(ref, inp.value); mark(box, ref);
    if (ref.section) layout();
    else if (items.get(ref.id).kind === "text") frame?.setText(ref.id, draft.items[ref.id]);
  };
  inp.onkeydown = (e) => { if (e.key === "Enter" && type !== "long") { e.preventDefault(); inp.blur(); } };
  inp.onblur = () => {
    lastKey = "";
    if (type === "link" && inp.value.trim()) {
      const s = safeLink(inp.value);
      if (s === "#" && inp.value.trim() !== "#") toast("That link won't work. Use a full address like https://example.com, or an email.", true);
      else if (s !== inp.value) { inp.value = s; setValue(ref, s); }
    }
  };
  box.append(inp); mark(box, ref);
  return box;
}

const NAMES = { h1: "Main title", h2: "Heading", h3: "Small heading", p: "Text", a: "Link text", li: "List item", strong: "Card title", span: "Text", summary: "Question" };
const tabs = {
  content(p) {
    p.append(make("p", { className: "help", textContent: "Click any text or image on the page, or change it here." }));
    for (const g of data.groups) {
      if (g.key[0] === "s" && !order().includes(g.key)) continue;
      p.append(make("h2", { textContent: g.label }));
      for (const it of g.items) {
        const label = { link: `Where "${it.of?.replace(/ \d+$/, "")}" goes`, image: "Image", alt: "Describe the image (for Google and screen readers)" }[it.kind] || NAMES[it.tag] || "Text";
        p.append(field({ id: it.id }, label, { link: "link", image: "image" }[it.kind] || "text"));
      }
    }
  },
  sections(p) {
    if (openSection && draft.added[openSection]) {
      const a = draft.added[openSection];
      p.append(make("button", { className: "quiet", textContent: "← All sections", onclick: () => { openSection = null; showTab("sections"); } }), make("h2", { textContent: TYPES[a.type].label }));
      for (const f of TYPES[a.type].fields) p.append(field({ section: openSection, field: f.k }, f.label, f.type));
      return;
    }
    const list = order();
    const locked = (id) => data.sections.find((s) => s.id === id)?.locked;
    const swap = (i, j) => { change("", (d) => { const o = [...list]; [o[i], o[j]] = [o[j], o[i]]; d.order = o; }); layout(); showTab("sections"); frame?.show(ref(list[i])); };
    const ref = (id) => (draft.added[id] ? { section: id } : { id });
    list.forEach((id, i) => {
      const a = draft.added[id], s = data.sections.find((x) => x.id === id);
      const top = make("div", { className: "row-top" }, make("b", { textContent: a ? a.values.title || TYPES[a.type].label : s.label }));
      const row = make("div", { className: "row" }, top, make("small", { textContent: a ? `New · ${TYPES[a.type].label}` : s.type }));
      const tools = make("div", { className: "row-tools" });
      row.append(tools);
      if (a) tools.append(make("button", { textContent: "Edit", onclick: () => { openSection = id; showTab("sections"); frame?.show(ref(id)); } }));
      else tools.append(make("button", { textContent: "Show", onclick: () => frame?.show(ref(id)) }));
      if (!locked(id)) {
        // A built-in section can trade places with an added one, but two built-in ones never swap.
        tools.append(
          make("button", { textContent: "↑", ariaLabel: "Move up", disabled: i === 0, onclick: () => swap(i, i - 1) }),
          make("button", { textContent: "↓", ariaLabel: "Move down", disabled: i === list.length - 1, onclick: () => swap(i, i + 1) }),
          make("button", { className: "danger", textContent: "Remove", onclick: () => {
            change("", (d) => { d.order = list.filter((x) => x !== id); delete d.added[id]; });
            layout(); showTab("sections"); toast("Section removed. Undo brings it back.");
          } }));
      }
      p.append(row);
    });
    p.append(make("h2", { textContent: "Add a section" }));
    const pick = make("div", { className: "pick" });
    for (const [type, t] of Object.entries(TYPES)) pick.append(make("button", { onclick: () => {
      const id = `n${Math.random().toString(36).slice(2, 9)}`;
      change("", (d) => { d.order = [...list, id]; d.added[id] = { type, values: defaults(type) }; });
      openSection = id; layout(); showTab("sections"); frame?.show({ section: id });
    } }, make("b", { textContent: t.label }), make("span", { textContent: t.about })));
    p.append(pick);
  },
  colors(p) {
    p.append(make("p", { className: "help", textContent: "Each color changes everywhere it's used on the site." }));
    for (const c of data.colors) {
      const inp = make("input", { type: "color", value: draft.colors[c.name] || c.value, ariaLabel: c.label });
      const reset = make("button", { className: "quiet", textContent: "Reset", hidden: !(c.name in draft.colors) });
      inp.oninput = () => { change(c.name, (d) => (d.colors[c.name] = inp.value)); paint(); reset.hidden = !(c.name in draft.colors); };
      inp.onchange = () => (lastKey = "");
      reset.onclick = () => { change("", (d) => delete d.colors[c.name]); paint(); showTab("colors"); };
      p.append(make("div", { className: "color" }, inp, make("span", { textContent: c.label }), reset));
    }
  },
  google(p) {
    p.append(make("p", { className: "help", textContent: "How your site appears in search results. Google can take days to show a change." }));
    const b = make("b"), d = make("p");
    const show = () => { b.textContent = getValue({ id: data.title.id }); d.textContent = getValue({ id: data.description.id }); };
    if (data.title) p.append(field({ id: data.title.id }, "Title (about 60 characters)", "text"));
    if (data.description) p.append(field({ id: data.description.id }, "Description (about 155 characters)", "text"));
    if (data.title && data.description) { show(); p.addEventListener("input", show); p.append(make("div", { className: "google" }, make("small", { textContent: location.host }), b, d)); }
  },
  async history(p) {
    p.append(make("p", { className: "help", textContent: "Every publish is kept. Go back to any of them." }));
    const wait = make("p", { textContent: "Loading…" }); p.append(wait);
    try {
      const { versions } = await api("history");
      wait.remove();
      versions.forEach((v, i) => {
        const when = new Date(v.date).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
        const top = make("div", { className: "row-top" }, make("b", { textContent: when }));
        if (i === 0) top.append(make("small", { textContent: "Current" }));
        else top.append(make("button", { textContent: "Go back to this", onclick: () => restore(v, when) }));
        p.append(make("div", { className: "row" }, top, make("small", { textContent: v.message })));
      });
    } catch (e) { wait.textContent = e.message; }
  },
};
function showTab(name) {
  tab = name;
  document.querySelectorAll("[data-tab]").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === name)));
  const old = $("#panel"), p = make("div", { id: "panel", className: "panel" });
  p.setAttribute("role", "tabpanel");
  const top = old.dataset.tab === name + (openSection || "") ? old.scrollTop : 0;
  p.dataset.tab = name + (openSection || "");
  old.replaceWith(p);
  tabs[name](p);
  p.scrollTop = top;
}
document.querySelectorAll("[data-tab]").forEach((b) => (b.onclick = () => { openSection = null; frame?.stop(); showTab(b.dataset.tab); }));

// ---------- top bar ----------
$("#undo").onclick = () => {
  frame?.stop();
  draft = JSON.parse(undo.pop()); lastKey = "";
  if (openSection && !draft.added[openSection]) openSection = null;
  save(); status(); paint(); layout(); showTab(tab);
};
$("#look").onclick = () => {
  mode = mode === "edit" ? "look" : "edit";
  $("#look").setAttribute("aria-pressed", String(mode === "look"));
  frame?.setMode(mode === "edit");
};
document.querySelectorAll("[data-size]").forEach((b) => (b.onclick = () => {
  document.querySelectorAll("[data-size]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
  $("#device").classList.toggle("phone", b.dataset.size === "phone");
  openFrame();      // the page picks its phone or desktop version when it loads
}));
$("#logout").onclick = async () => { await api("logout", {}).catch(() => {}); location.reload(); };

/** Resolves to true when the client confirms. */
function ask(title, text, yes) {
  const d = $("#dialog");
  return new Promise((done) => {
    let ok = false;
    const go = make("button", { className: "primary", textContent: yes, onclick: () => { ok = true; d.close(); } });
    d.replaceChildren(make("h2", { textContent: title }), make("p", { textContent: text }),
      make("div", { className: "actions" }, make("button", { textContent: "Cancel", onclick: () => d.close() }), go));
    d.onclose = () => done(ok);
    d.showModal(); go.focus();
  });
}

$("#publish").onclick = async () => {
  frame?.stop();
  const n = count();
  if (!(await ask(`Publish ${n} change${n === 1 ? "" : "s"}?`, `They will be live on ${location.host} in about a minute. You can go back to an older version from History.`, "Publish"))) return;
  const used = JSON.stringify(draft);
  const images = Object.fromEntries(Object.entries(uploads).filter(([id]) => used.includes(`upload:${id}`)));
  const parts = [];
  if (Object.keys(draft.items).length) parts.push("text and images");
  if (Object.keys(draft.added).length) parts.push("new sections");
  else if (draft.order) parts.push("sections");
  if (Object.keys(draft.colors).length) parts.push("colors");
  await send("publish", { base: data.base, changes: draft, images, note: `Site editor: update ${parts.join(", ")}` });
};
async function restore(v, when) {
  const extra = count() ? " Your unpublished changes will be dropped." : "";
  if (await ask(`Go back to ${when}?`, `The live site will look the way it did then.${extra} You can switch back again from History.`, "Go back")) await send("restore", { sha: v.sha, when });
}
async function send(action, body) {
  busy = true; status(); $("#status").textContent = "Publishing…";
  let sha;
  try { ({ sha } = await api(action, body)); }
  catch (e) {
    busy = false; status();
    if (e.status === 409 && action === "publish" && /someone else|reload/i.test(e.message)) {
      if (await ask("Someone else published", "The site changed while you were editing, so your changes don't fit the new version. Load the new version? Your unpublished changes will be dropped.", "Load new version")) { drop(); await load(); }
    } else toast(e.message, true);
    return;
  }
  drop();
  await load().catch((e) => toast(e.message, true));
  waitForLive(sha);
}
function drop() { draft = empty(); uploads = {}; undo = []; lastKey = ""; openSection = null; localStorage.removeItem(DRAFT); }

async function waitForLive(sha) {
  busy = false; status();
  const say = (t) => { if (!count()) $("#status").textContent = t; };
  say("Published. Going live…");
  for (let i = 0; i < 40; i++) {
    await new Promise((r) => setTimeout(r, i < 3 ? 2000 : 5000));
    const { state } = await api("deploy&sha=" + sha).catch(() => ({ state: "pending" }));
    if (state === "success") { say("Live now"); toast("Your changes are live."); return; }
    if (state === "failure" || state === "error") { say("Not live"); toast("Saved, but Vercel couldn't update the live site. Ask your developer to check the deployment.", true); return; }
    if (state === "unknown") break;
  }
  say("Published. It can take a few minutes to go live.");
}

// ---------- start ----------
function showLogin(message) {
  $("#boot").hidden = true; $("#login").hidden = false; $("#app").hidden = true;
  $("#login-error").textContent = message || ""; $("#login-error").hidden = !message;
}
$("#login").onsubmit = async (e) => {
  e.preventDefault();
  const f = e.target, btn = f.querySelector("button");
  btn.disabled = true;
  try {
    await api("login", { username: f.username.value.trim(), password: f.password.value });
    f.password.value = "";
    $("#login").hidden = true;
    if (data) $("#app").hidden = false; else await load();
  } catch (err) { showLogin(err.message); } finally { btn.disabled = false; }
};

async function load() {
  data = await api("data");
  items.clear();
  for (const it of [...data.groups.flatMap((g) => g.items), data.title, data.description]) if (it) items.set(it.id, it);
  const saved = (() => { try { return JSON.parse(localStorage.getItem(DRAFT)); } catch { return null; } })();
  if (saved?.base === data.base) { draft = saved.draft; uploads = saved.uploads; toast("Your unpublished changes from last time are back."); }
  else if (saved) { localStorage.removeItem(DRAFT); toast("The site was updated since your last visit, so your old unpublished changes were dropped.", true); }
  $("#site").textContent = location.host;
  $("#boot").hidden = true; $("#login").hidden = true; $("#app").hidden = false;
  openFrame();
  showTab(tab); status();
}
function openFrame() {
  frame = null;
  $("#frame").contentWindow.location.replace(`/api/admin?a=page&ref=${data.base}`);
}

const me = await api("me").catch((e) => ({ error: e.message }));
if (me.error) $("#boot").textContent = me.error;
else if (me.missing.length) $("#boot").textContent = `The editor isn't set up yet. Missing in Vercel: ${me.missing.join(", ")}`;
else if (me.signedIn) load().catch((e) => ($("#boot").textContent = e.message));
else showLogin();
