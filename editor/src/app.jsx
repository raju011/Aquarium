import { Puck, registerOverlayPortal } from "@puckeditor/core";
import "@puckeditor/core/puck.css";
import "./app.css";
import {
  Box, ChartNoAxesColumn, Columns2, CreditCard, ExternalLink, Eye, GripVertical, Heading, History, Image as ImageIcon, Images, LayoutGrid, LogOut, Mail,
  Megaphone, MessageCircleQuestion, MousePointerClick, MoveVertical, PanelBottom, PanelTop, Quote, Search, Sparkles, Square, Type, Video,
} from "lucide-react";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { BLOCKS, CATEGORIES, cleanBlock, setImageResolver } from "./blocks.jsx";

// ---------- server ----------
async function api(action, body) {
  const res = await fetch(`/api/admin?a=${action}`, body
    ? { method: "POST", headers: { "Content-Type": "application/json", "X-Site-Editor": "1" }, body: JSON.stringify(body) } : {})
    .catch(() => { throw new Error("No connection. Your changes are kept on this computer."); });
  const out = await res.json().catch(() => ({ error: res.status === 413 ? "These images are too large together. Publish some of them first." : "The server didn't answer properly. Try again." }));
  if (res.ok) return out;
  throw Object.assign(new Error(out.error || "Something went wrong."), { status: res.status });
}

// ---------- images ----------
// New images stay in the browser as upload:<id> until Publish sends them.
const uploads = {};
const imageUrl = (v) => (!v ? "" : v.startsWith("upload:") ? uploads[v.slice(7)] || "" : /^https:/.test(v) ? v : `/${v}`);
setImageResolver(imageUrl);

async function readImage(file) {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
  const c = Object.assign(document.createElement("canvas"), { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
  const g = c.getContext("2d");
  g.drawImage(bmp, 0, 0, c.width, c.height);
  // Safari can't save WebP from a canvas and quietly returns a PNG, so use JPEG there.
  let url = c.toDataURL("image/webp", 0.82);
  if (!url.startsWith("data:image/webp")) {
    g.globalCompositeOperation = "destination-over"; g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
    url = c.toDataURL("image/jpeg", 0.85);
  }
  const id = Math.random().toString(36).slice(2, 10);
  uploads[id] = url;
  return `upload:${id}`;
}

function ImageField({ value, onChange, label }) {
  const input = useRef(null);
  const [error, setError] = useState("");
  return (
    <div className="ed-image">
      <span>{label}</span>
      {value ? <img src={imageUrl(value)} alt="" /> : null}
      <div>
        <button type="button" className="ed-btn" onClick={() => input.current.click()}>{value ? "Replace" : "Choose image"}</button>
        {value ? <button type="button" className="ed-btn" onClick={() => onChange("")}>Remove</button> : null}
      </div>
      {error ? <p className="ed-error" role="alert">{error}</p> : null}
      <input ref={input} type="file" accept="image/*" hidden onChange={async (e) => {
        const file = e.target.files[0]; e.target.value = "";
        if (!file) return;
        try { setError(""); onChange(await readImage(file)); } catch { setError("That file couldn't be opened as an image. Try a JPG or PNG."); }
      }} />
    </div>
  );
}
const ColorField = ({ value, onChange, label }) => (
  <label className="ed-color"><input type="color" value={value} onChange={(e) => onChange(e.target.value)} aria-label={label} />{label}</label>
);

// ---------- turning page data into Puck's shape and back ----------
const keyOf = (id) => id.replace(".", "_");
const idOf = (key) => key.replace("_", ".");
const NAMES = { h1: "Main title", h2: "Heading", h3: "Small heading", p: "Text", a: "Link text", li: "List item", strong: "Card title", span: "Text" };

function itemFields(items) {
  return Object.fromEntries(items.map((it) => {
    const label = { link: `Where "${(it.of || "").replace(/ \d+$/, "")}" goes`, image: "Image", alt: "Describe the image" }[it.kind] || NAMES[it.tag] || "Text";
    if (it.kind === "image") return [keyOf(it.id), custom(ImageField, label)];
    return [keyOf(it.id), { type: it.kind === "text" && it.value.length > 40 ? "textarea" : "text", label }];
  }));
}
const itemValues = (items) => Object.fromEntries(items.map((it) => [keyOf(it.id), it.value]));
const custom = (Field, label) => ({ type: "custom", label, render: ({ value, onChange }) => <Field value={value} onChange={onChange} label={label} /> });

function puckFields(fields) {
  return Object.fromEntries(Object.entries(fields).map(([k, f]) => {
    if (f.type === "image") return [k, custom(ImageField, f.label)];
    if (f.type === "array") return [k, { type: "array", label: f.label, arrayFields: puckFields(f.arrayFields), defaultItemProps: f.defaultItemProps, getItemSummary: (it, i) => String((typeof it[f.summary] === "string" && it[f.summary]) || `${f.one} ${(i ?? 0) + 1}`) }];
    return [k, f];
  }));
}

const groupItems = (page, key) => page.groups.find((g) => g.key === key)?.items || [];
const colorKey = (name) => `color${name}`;

function toPuck(page) {
  return {
    root: { props: {
      title: page.title?.value || "", description: page.description?.value || "",
      ...Object.fromEntries(page.colors.map((c) => [colorKey(c.name), c.value])),
      header: itemValues(groupItems(page, "header")), footer: itemValues(groupItems(page, "footer")),
    } },
    content: page.content.map((b) => {
      if (b.type !== "Scene") return b;
      const scene = page.scenes.find((s) => s.key === b.props.id);
      return { type: "Scene", props: { id: b.props.id, ...itemValues(groupItems(page, scene.id)) } };
    }),
    zones: {},
  };
}

/** What changed compared with the page on GitHub. */
function changesOf(page, data) {
  const items = {}, colors = {};
  const compare = (list, values = {}) => { for (const it of list) { const v = values[keyOf(it.id)]; if (typeof v === "string" && v.trim() !== it.value) items[it.id] = v; } };
  const root = data.root.props || {};
  for (const [it, v] of [[page.title, root.title], [page.description, root.description]]) if (it && v?.trim() && v.trim() !== it.value) items[it.id] = v;
  for (const c of page.colors) { const v = root[colorKey(c.name)]; if (v && v !== c.value) colors[c.name] = v; }
  compare(groupItems(page, "header"), root.header);
  compare(groupItems(page, "footer"), root.footer);
  const tidy = (b) => (b.type === "Scene" ? { type: "Scene", props: { id: b.props.id } } : cleanBlock(b));
  const content = data.content.map((b) => {
    if (b.type !== "Scene") return tidy(b);
    compare(groupItems(page, page.scenes.find((s) => s.key === b.props.id).id), b.props);
    return { type: "Scene", props: { id: b.props.id } };
  });
  const moved = JSON.stringify(content) !== JSON.stringify(page.content.map(tidy));
  return { items, colors, ...(moved ? { content } : {}) };
}
const isEmpty = (c) => !Object.keys(c.items).length && !Object.keys(c.colors).length && !c.content;

// ---------- the page view ----------
const PageContext = createContext(null);

/** The site's own menu or footer, with the edited texts put in. */
function SiteHtml({ html, values }) {
  const box = useRef(null), nodes = useRef(new Map());
  useEffect(() => {
    for (const [key, v] of Object.entries(values || {})) {
      const [, kind, n, rest] = /^([ta])(\d+)_(.+)$/.exec(key);
      const el = box.current.querySelector(`[data-ce="${n}"]`);
      if (!el || kind === "a") continue;
      if (!nodes.current.has(key)) nodes.current.set(key, el.childNodes[rest]);
      nodes.current.get(key).nodeValue = v;
    }
  });
  const inner = useMemo(() => ({ __html: html || "" }), [html]);
  return <div ref={box} dangerouslySetInnerHTML={inner} />;
}

/** A built-in 3D section, running live in its own frame. */
function Scene({ id, puck, editMode, ...values }) {
  const { page, colors } = useContext(PageContext);
  const frame = useRef(null), scene = useRef(null), latest = useRef(null), box = useRef(null);
  const [small, setSmall] = useState(null), [canScroll, setCanScroll] = useState(false);
  latest.current = { values, colors };
  const apply = () => {
    const s = scene.current; if (!s) return;
    s.setColors(latest.current.colors);
    for (const [k, v] of Object.entries(latest.current.values)) if (/^[ta]\d+_/.test(k)) s.setItem(idOf(k), v);
  };
  useEffect(apply);
  // The scene picks its phone or desktop version when it loads, so load it again when the width crosses over.
  useEffect(() => {
    const Observer = box.current.ownerDocument.defaultView.ResizeObserver;
    const o = new Observer(([e]) => { if (e.contentRect.width) setSmall(e.contentRect.width <= 760); });
    o.observe(box.current);
    return () => o.disconnect();
  }, []);
  const setFrame = (el) => {
    frame.current = el;
    if (el) el.onSceneReady = (s) => { scene.current = s; apply(); };
  };
  return (
    <div className="ed-scene" ref={box}>
      {small === null ? <div style={{ height: 760 }} /> : (
        <iframe key={String(small)} ref={setFrame} title={page.scenes.find((s) => s.key === id)?.label || "Scene"} tabIndex={-1}
          src={`/api/admin?a=page&ref=${page.base}&scene=${encodeURIComponent(id)}`} onLoad={() => setCanScroll(Boolean(scene.current?.canScroll()))} />
      )}
      {canScroll ? (
        <label className="ed-scrub" ref={registerOverlayPortal}>Scroll the scene
          <input type="range" min="0" max="1" step="0.005" defaultValue="0" onChange={(e) => scene.current?.scrollTo(Number(e.target.value))} />
        </label>
      ) : null}
    </div>
  );
}

function makeConfig(page) {
  const sceneItems = Object.fromEntries(page.scenes.map((s) => [s.key, itemFields(groupItems(page, s.id))]));
  const area = (label, key) => (groupItems(page, key).length ? { [key]: { type: "object", label, objectFields: itemFields(groupItems(page, key)) } } : {});
  return {
    categories: { ...CATEGORIES, other: { visible: false } },
    root: {
      fields: {
        title: { type: "text", label: "Page title (browser tab and Google)" },
        description: { type: "textarea", label: "Google description" },
        ...Object.fromEntries(page.colors.map((c) => [colorKey(c.name), custom(ColorField, c.label)])),
        ...area("Top menu", "header"), ...area("Footer", "footer"),
      },
      render: ({ children, header, footer, ...rest }) => {
        const colors = Object.fromEntries(page.colors.map((c) => [c.name, rest[colorKey(c.name)] || c.value]));
        return (
          <PageContext.Provider value={{ page, colors }}>
            <div className="ed-page" style={{ ...colors, color: "var(--ink)" }} onClickCapture={(e) => { if (e.target.closest?.("a")) e.preventDefault(); }}>
              <SiteHtml html={page.header} values={header} />
              {children}
              <SiteHtml html={page.footer} values={footer} />
            </div>
          </PageContext.Provider>
        );
      },
    },
    components: {
      ...Object.fromEntries(Object.entries(BLOCKS).map(([type, b]) => [type, { label: b.label, fields: puckFields(b.fields), defaultProps: b.defaultProps, render: b.render }])),
      Scene: {
        label: "3D section",
        permissions: { drag: false, delete: false, duplicate: false, insert: false },
        fields: {},
        resolveFields: (d) => sceneItems[d.props.id] || {},
        render: Scene,
      },
    },
  };
}

// ---------- the parts around the page ----------
const ICONS = {
  Section: Square, Columns: Columns2, Spacer: MoveVertical, Heading, Text: Type, Image: ImageIcon, Button: MousePointerClick, Video, Navbar: PanelTop,
  Hero: Sparkles, Features: LayoutGrid, Pricing: CreditCard, Gallery: Images, Stats: ChartNoAxesColumn, Testimonial: Quote, Faq: MessageCircleQuestion, CallToAction: Megaphone,
  ContactForm: Mail, Footer: PanelBottom, Scene: Box,
};
const EditorContext = createContext(null);

function HeaderActions({ children }) {
  const c = useContext(EditorContext);
  return (
    <>
      <span role="status" className="ed-status">{c.status}</span>
      <button type="button" className="ed-btn" onClick={c.history}><History size={15} /> <span className="ed-hide">History</span></button>
      <button type="button" className="ed-btn" onClick={c.preview}><Eye size={15} /> <span className="ed-hide">Preview</span></button>
      <a className="ed-btn" href="/" target="_blank" rel="noopener"><ExternalLink size={15} /> <span className="ed-hide">Live</span></a>
      <button type="button" className="ed-btn" onClick={c.signOut} aria-label="Sign out" title="Sign out"><LogOut size={15} /></button>
      {children}
    </>
  );
}
function BlockItem({ name }) {
  const Icon = ICONS[name] || Square;
  return <div className="ed-block"><Icon size={17} /><span>{BLOCKS[name]?.label || name}</span><GripVertical size={14} /></div>;
}
function BlockList({ children }) {
  const [q, setQ] = useState("");
  const term = q.trim().toLowerCase(), all = Object.keys(BLOCKS);
  const shown = all.filter((t) => `${t} ${BLOCKS[t].label}`.toLowerCase().includes(term));
  // Hide rather than unmount, so Puck's drag handling stays attached.
  const item = (t) => `[data-testid="drawer-item:${t}"]`;
  const css = term ? [...all.filter((t) => !shown.includes(t)).map((t) => `div:has(> div > div > ${item(t)})`), `[class*="_ComponentList_"]${shown.length ? `:not(:has(${shown.map(item).join(",")}))` : ""}`].join(",") : "";
  return (
    <div>
      <label className="ed-search"><Search size={15} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search blocks" aria-label="Search blocks" /></label>
      {css ? <style>{`${css}{display:none}`}</style> : null}
      {shown.length ? null : <p>No block matches that.</p>}
      {children}
    </div>
  );
}
/** Loads the site's own styles into the page view. */
function PageFrame({ children, document: doc }) {
  const { styles } = useContext(EditorContext);
  useEffect(() => {
    if (!doc) return;
    const links = styles.map((href) => {
      const l = doc.createElement("link");
      l.rel = "stylesheet"; l.href = /^https?:/.test(href) ? href : `/${href.replace(/^\//, "")}`;
      return l;
    });
    doc.head.append(...links);
    const fallback = (e) => {
      const name = e.target.tagName === "IMG" && /assets\/img\/uploads\/([0-9a-f]{16}\.\w+)$/.exec(e.target.src)?.[1];
      if (name) e.target.src = `/api/admin?a=image&name=${name}`;     // published, but not on the live site yet
    };
    doc.addEventListener("error", fallback, true);
    return () => { links.forEach((l) => l.remove()); doc.removeEventListener("error", fallback, true); };
  }, [doc, styles]);
  return children;
}
const overrides = { headerActions: HeaderActions, drawer: BlockList, drawerItem: BlockItem, iframe: PageFrame };

function Dialog({ onClose, children }) {
  const ref = useRef(null);
  useEffect(() => { ref.current.showModal(); }, []);
  return <dialog className="ed-dialog" ref={ref} onClose={onClose}>{children}</dialog>;
}
const Confirm = ({ title, text, yes, onYes, onClose }) => (
  <Dialog onClose={onClose}>
    <h2>{title}</h2><p>{text}</p>
    <div className="ed-actions"><button className="ed-btn" onClick={onClose}>Cancel</button><button className="ed-btn ed-btn-main" autoFocus onClick={() => { onClose(); onYes(); }}>{yes}</button></div>
  </Dialog>
);
function Versions({ onClose, onPick }) {
  const [list, setList] = useState(null), [error, setError] = useState("");
  useEffect(() => { api("history").then((r) => setList(r.versions), (e) => setError(e.message)); }, []);
  return (
    <Dialog onClose={onClose}>
      <h2>History</h2><p>Every publish is kept. Go back to any of them.</p>
      {error ? <p className="ed-error">{error}</p> : list ? null : <p>Loading…</p>}
      {(list || []).map((v, i) => {
        const when = new Date(v.date).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
        return <div className="ed-version" key={v.sha}><div><b>{when}</b><small>{v.message}</small></div>{i ? <button className="ed-btn" onClick={() => onPick(v, when)}>Go back to this</button> : <small>Current</small>}</div>;
      })}
      <div className="ed-actions"><button className="ed-btn" onClick={onClose}>Close</button></div>
    </Dialog>
  );
}

// ---------- editor ----------
const DRAFT = "site-editor-draft-2";
const used = (data) => { const s = JSON.stringify(data); return Object.fromEntries(Object.entries(uploads).filter(([id]) => s.includes(`upload:${id}`))); };

function Editor({ initial, onSignedOut }) {
  const [page, setPage] = useState(initial.page), [start, setStart] = useState(initial.data);
  const [status, setStatus] = useState(""), [toast, setToast] = useState(initial.note), [dialog, setDialog] = useState(null), [mount, setMount] = useState(0);
  const data = useRef(initial.data), timer = useRef(null), busy = useRef(false);
  const config = useMemo(() => makeConfig(page), [page]);

  useEffect(() => { if (!toast) return; const t = setTimeout(() => setToast(null), toast.bad ? 9000 : 4500); return () => clearTimeout(t); }, [toast]);
  const say = (text, bad) => setToast({ text, bad });
  const fail = (e) => { if (e.status === 401) onSignedOut(e.message); else say(e.message, true); };
  const showCount = (d = data.current) => { if (!busy.current) setStatus(isEmpty(changesOf(page, d)) ? "Everything is published" : "Changes not published"); };
  useEffect(() => showCount(), [page]);

  const save = () => {
    clearTimeout(timer.current); timer.current = null;
    try {
      if (isEmpty(changesOf(page, data.current))) localStorage.removeItem(DRAFT);
      else localStorage.setItem(DRAFT, JSON.stringify({ base: page.base, data: data.current, uploads: used(data.current) }));
    } catch { say("This browser is out of space for drafts. Publish soon so nothing is lost.", true); }
  };
  const flush = useRef(save); flush.current = save;
  useEffect(() => { const f = () => { if (timer.current) flush.current(); }; addEventListener("pagehide", f); return () => removeEventListener("pagehide", f); }, []);
  const onChange = (d) => { data.current = d; clearTimeout(timer.current); timer.current = setTimeout(() => { flush.current(); showCount(d); }, 400); };

  const reload = async () => {
    localStorage.removeItem(DRAFT);
    const next = await api("data"), d = toPuck(next);
    data.current = d; setPage(next); setStart(d); setMount((m) => m + 1);
  };
  async function send(action, body) {
    if (busy.current) return;
    busy.current = true; setStatus("Publishing…"); clearTimeout(timer.current); timer.current = null;
    let sha;
    try { ({ sha } = await api(action, body)); }
    catch (e) {
      busy.current = false; showCount(); save();
      if (e.status === 409 && /someone else|reload/i.test(e.message)) setDialog({ title: "The site was changed somewhere else", text: "Your changes don't fit the new version. Load the new version? Your unpublished changes will be dropped.", yes: "Load new version", onYes: () => reload().catch(fail) });
      else fail(e);
      return;
    }
    busy.current = false;
    try { await reload(); } catch (e) { fail(e); return; }
    setStatus("Published. Going live…");
    for (let i = 0; i < 40; i++) {
      await new Promise((r) => setTimeout(r, i < 3 ? 2000 : 5000));
      const { state } = await api(`deploy&sha=${sha}`).catch(() => ({ state: "pending" }));
      if (state === "success") { setStatus("Live now"); say("Your changes are live."); return; }
      if (state === "failure" || state === "error") { setStatus("Not live"); say("Saved, but Vercel couldn't update the live site. Ask your developer to check the deployment.", true); return; }
      if (state === "unknown") break;
    }
    setStatus("Published. It can take a few minutes to go live.");
  }
  function publish(d) {
    data.current = d;
    const changes = changesOf(page, d);
    if (isEmpty(changes)) return say("There is nothing new to publish.");
    const parts = [Object.keys(changes.items).length && "text", changes.content && "blocks", Object.keys(changes.colors).length && "colors"].filter(Boolean).join(", ");
    setDialog({ title: "Publish your changes?", text: `They will be live on ${location.host} in about a minute. You can go back to an older version from History.`, yes: "Publish",
      onYes: () => send("publish", { base: page.base, changes, images: used(changes), note: `Site editor: update ${parts}` }) });
  }
  const ctx = {
    status, styles: page.styles,
    history: () => setDialog({ history: true }),
    signOut: async () => { save(); await api("logout", {}).catch(() => {}); onSignedOut(""); },
    async preview() {
      const tab = window.open("", "_blank");      // open it right away: browsers block it after a wait
      try {
        const { html } = await api("preview", { base: page.base, changes: changesOf(page, data.current) });
        const filled = html.replace(/upload:([a-z0-9]+)/g, (m, id) => uploads[id] || m).replace('<base href="/">', `<base href="${location.origin}/">`);
        tab.location.replace(URL.createObjectURL(new Blob([filled], { type: "text/html" })));
      } catch (e) { tab?.close(); fail(e); }
    },
  };
  return (
    <div className="ed ed-full">
      <EditorContext.Provider value={ctx}>
        <Puck key={mount} config={config} data={start} onChange={onChange} onPublish={publish} headerTitle={location.host} overrides={overrides} />
      </EditorContext.Provider>
      {dialog?.history ? <Versions onClose={() => setDialog(null)} onPick={(v, when) => setDialog({ title: `Go back to ${when}?`, text: "The live site will look the way it did then. Unpublished changes are dropped. You can switch back again from History.", yes: "Go back", onYes: () => send("restore", { sha: v.sha, when }) })} />
        : dialog ? <Confirm key={dialog.title} {...dialog} onClose={() => setDialog((d) => (d === dialog ? null : d))} /> : null}
      {toast ? <div className={`ed-toast${toast.bad ? " ed-toast-bad" : ""}`} role="status">{toast.text}</div> : null}
    </div>
  );
}

// ---------- start ----------
async function open() {
  const page = await api("data");
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(DRAFT)); } catch { /* no draft */ }
  if (saved?.base === page.base) { Object.assign(uploads, saved.uploads); return { page, data: saved.data, note: { text: "Your unpublished changes from last time are back." } }; }
  if (saved) localStorage.removeItem(DRAFT);
  return { page, data: toPuck(page), note: saved ? { text: "The site was updated since your last visit, so your old unpublished changes were dropped.", bad: true } : null };
}

function App() {
  const [view, setView] = useState({ name: "wait", text: "Loading…" });
  const start = () => open().then((initial) => setView({ name: "editor", initial }), (e) => setView(e.status === 401 ? { name: "login" } : { name: "wait", text: e.message }));
  useEffect(() => {
    api("me").then((me) => {
      if (me.missing.length) setView({ name: "wait", text: `The editor isn't set up yet. Missing in Vercel: ${me.missing.join(", ")}` });
      else if (me.signedIn) start(); else setView({ name: "login" });
    }, (e) => setView({ name: "wait", text: e.message }));
  }, []);
  if (view.name === "editor") return <Editor initial={view.initial} onSignedOut={(text) => setView({ name: "login", error: text })} />;
  if (view.name === "wait") return <p className="ed ed-center">{view.text}</p>;
  return (
    <div className="ed ed-center">
      <form className="ed-login" onSubmit={async (e) => {
        e.preventDefault();
        const f = new FormData(e.target);
        try { await api("login", { username: f.get("username").trim(), password: f.get("password") }); await start(); } catch (err) { setView({ name: "login", error: err.message }); }
      }}>
        <h1>Edit your site</h1>
        <label>Username<input className="ed-input" name="username" autoComplete="username" autoCapitalize="none" required /></label>
        <label>Password<input className="ed-input" name="password" type="password" autoComplete="current-password" required /></label>
        {view.error ? <p className="ed-error" role="alert">{view.error}</p> : null}
        <button className="ed-btn ed-btn-main">Sign in</button>
      </form>
    </div>
  );
}
document.body.style.margin = "0";
createRoot(document.getElementById("root")).render(<App />);
