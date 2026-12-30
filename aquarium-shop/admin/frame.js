// Runs inside the page while it is open in the editor. Never loaded on the live site.
(() => {
  const host = window.parent.siteEditor;
  if (!host || window.parent === window) return;
  const texts = new Map();        // item id -> text node
  const ids = new WeakMap();      // text node -> item id
  let sections = null;            // module with the section templates
  let editing = null, on = true, box, tag;

  const el = (n) => document.querySelector(`[data-ce="${n}"]`);
  const css = `
    ce-text { outline: 2px solid #2f6bff; outline-offset: 4px; border-radius: 2px; pointer-events: auto; cursor: text; user-select: text; -webkit-user-select: text; }
    #ce-box { position: fixed; z-index: 2147483000; pointer-events: none; border: 2px solid #2f6bff; border-radius: 4px; display: none; }
    #ce-tag { position: absolute; left: -2px; bottom: 100%; padding: 3px 7px; background: #2f6bff; color: #fff; font: 500 12px/1.3 system-ui, sans-serif; border-radius: 4px 4px 4px 0; white-space: nowrap; }
    html.ce-hit, html.ce-hit * { cursor: text !important; }
    html.ce-img, html.ce-img * { cursor: pointer !important; }`;

  function shown(node) {
    const e = node.nodeType === 3 ? node.parentElement : node;
    return e.isConnected && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !e.closest(".sr-only");
  }
  // Hit testing by position, because the page turns off clicks on some text that floats over the 3D.
  function hit(x, y) {
    const near = (r) => x >= r.left - 3 && x <= r.right + 3 && y >= r.top - 3 && y <= r.bottom + 3;
    const range = document.createRange();
    const nodes = [...texts.values(), ...[...document.querySelectorAll("[data-ce-field]")].map((e) => e.firstChild).filter(Boolean)];
    for (const n of nodes.reverse()) {
      if (!n.isConnected || !shown(n)) continue;
      range.selectNodeContents(n);
      if ([...range.getClientRects()].some(near)) return { node: n, rect: range.getBoundingClientRect() };
    }
    for (const i of document.querySelectorAll("main img[data-ce], header img[data-ce], footer img[data-ce], [data-ce-image]")) {
      const r = i.getBoundingClientRect();
      if (shown(i) && near(r)) return { image: i, rect: r };
    }
    return null;
  }

  function refOf(node) {
    const field = node.parentElement?.closest("[data-ce-field]");
    if (field) return { section: field.closest("[data-ce-section]").dataset.ceSection, field: field.dataset.ceField };
    return { id: ids.get(node) };
  }

  function start(node) {
    stop();
    const ref = refOf(node);
    const wrap = document.createElement("ce-text");
    const before = node.nodeValue;
    const lead = before.match(/^\s*/)[0], trail = before.match(/\s*$/)[0];
    node.replaceWith(wrap);
    const multi = Boolean(ref.field);
    wrap.textContent = multi ? before : before.replace(/\s+/g, " ").trim();
    wrap.contentEditable = "plaintext-only";
    if (wrap.contentEditable !== "plaintext-only") wrap.contentEditable = "true";
    editing = { wrap, finish(keep) {
      const v = wrap.textContent.replace(/\u00a0/g, " ");
      node.nodeValue = keep ? (multi ? v : lead + v.replace(/\s+/g, " ").trim() + trail) : before;
      wrap.replaceWith(node);
      if (!keep) host.onText(ref, before.trim());
      host.onDone();
    } };
    wrap.addEventListener("input", () => host.onText(ref, wrap.textContent.replace(/\u00a0/g, " ").trim()));
    wrap.addEventListener("keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Enter") { e.preventDefault(); stop(); }
      if (e.key === "Escape") { e.preventDefault(); stop(false); }
    });
    wrap.addEventListener("blur", () => stop());
    wrap.focus();
    getSelection().selectAllChildren(wrap);
    getSelection().collapseToEnd();
    host.onSelect(ref);
    box.style.display = "none";
  }
  function stop(keep = true) {
    if (!editing) return;
    const e = editing; editing = null;
    e.finish(keep);
  }

  function listen() {
    addEventListener("pointermove", (e) => {
      if (!on || editing) return;
      const h = hit(e.clientX, e.clientY);
      document.documentElement.classList.toggle("ce-hit", Boolean(h?.node));
      document.documentElement.classList.toggle("ce-img", Boolean(h?.image));
      if (!h) { box.style.display = "none"; return; }
      Object.assign(box.style, { display: "block", left: `${h.rect.left - 5}px`, top: `${h.rect.top - 4}px`, width: `${h.rect.width + 10}px`, height: `${h.rect.height + 8}px` });
      tag.textContent = h.image ? "Change image" : "Edit text";
    }, true);
    addEventListener("scroll", () => (box.style.display = "none"), { passive: true });
    document.addEventListener("mouseleave", () => (box.style.display = "none"));
    addEventListener("click", (e) => {
      const link = e.target.closest?.("a[href]");
      if (!on) {
        // While looking at the page as a visitor: jump links work, links that leave the page don't.
        if (!link) return;
        e.preventDefault();
        const h = link.getAttribute("href");
        if (h.startsWith("#")) document.getElementById(h.slice(1))?.scrollIntoView();
        return;
      }
      if (editing?.wrap.contains(e.target)) return;
      e.preventDefault(); e.stopPropagation();
      const h = hit(e.clientX, e.clientY);
      if (h?.node) start(h.node);
      else if (h?.image) {
        const i = h.image;
        host.onImage(i.dataset.ceImage
          ? { section: i.closest("[data-ce-section]").dataset.ceSection, field: i.dataset.ceImage }
          : { id: `a${i.dataset.ce}.src` });
      } else {
        // A title drawn in the 3D scene has a hidden heading behind it: edit that one from the panel.
        const hidden = e.target.closest?.("section")?.querySelector("h1.sr-only, h2.sr-only");
        const id = hidden && ids.get(hidden.firstChild);
        if (id) host.onHidden({ id });
      }
    }, true);
    addEventListener("submit", (e) => e.preventDefault(), true);
    // An image that was just published may not be on the live site yet, so get it from GitHub.
    addEventListener("error", (e) => {
      const name = e.target.tagName === "IMG" && /assets\/img\/uploads\/([0-9a-f]{16}\.\w+)$/.exec(e.target.src)?.[1];
      if (name) e.target.src = `/api/admin?a=image&name=${name}`;
    }, true);
  }

  const originals = new Map();
  const api = {
    setText(id, v) {
      const n = texts.get(id);
      if (!n || editing?.wrap.isConnected && !n.isConnected) return;
      if (!originals.has(id)) originals.set(id, n.nodeValue);
      const o = originals.get(id);
      n.nodeValue = v === undefined ? o : o.match(/^\s*/)[0] + v + o.match(/\s*$/)[0];
      n.parentElement?.dispatchEvent(new Event("site-editor:text"));   // for text that a script draws
    },
    setAttr(id, v) {
      const [, n, name] = /^a(\d+)\.(.+)$/.exec(id);
      const e = el(n);
      if (!e) return;
      if (!originals.has(id)) originals.set(id, e.getAttribute(name));
      e.setAttribute(name, v === undefined ? originals.get(id) ?? "" : v);
    },
    setColors(colors) {
      for (const [k, v] of Object.entries(colors)) document.documentElement.style.setProperty(k, v);
    },
    /** Puts the page's sections in the given order and redraws the new ones. */
    layout(order, added, src) {
      if (!sections) return;      // still loading; onSections runs this again
      stop();
      const main = document.querySelector("main");
      document.querySelectorAll("[data-ce-section]").forEach((s) => s.remove());
      const keep = new Set(order);
      main.querySelectorAll(":scope > section").forEach((s) => { s.hidden = !keep.has(`s${s.dataset.ce}`); s.style.display = s.hidden ? "none" : ""; });
      let prev = null;
      for (const id of order) {
        let s;
        if (added[id]) {
          const t = document.createElement("template");
          t.innerHTML = sections.sectionHtml(added[id].type, added[id].values, { edit: true, src });
          s = t.content.firstElementChild;
          s.dataset.ceSection = id;
        } else s = el(id.slice(1));
        if (!s) continue;
        // Only move a section when it is out of place: moving a canvas makes the 3D flicker.
        if (prev ? prev.nextElementSibling !== s : main.querySelector(":scope > section") !== s) prev ? prev.after(s) : main.prepend(s);
        prev = s;
      }
      window.ScrollTrigger?.refresh();
    },
    show(ref) {
      const target = ref.section ? document.querySelector(`[data-ce-section="${ref.section}"]${ref.field ? ` [data-ce-field="${ref.field}"]` : ""}`)
        : ref.id?.startsWith("t") ? texts.get(ref.id)?.parentElement : el(ref.id?.match(/\d+/)?.[0]);
      if (!target) return;
      const r = target.getBoundingClientRect();
      if (r.bottom < 60 || r.top > innerHeight - 60) target.scrollIntoView({ block: r.height > innerHeight ? "start" : "center" });
    },
    setMode(v) {
      stop(); on = v;
      box.style.display = "none";
      document.documentElement.classList.remove("ce-hit", "ce-img");
      document.querySelectorAll(".added-faq details").forEach((d) => (d.open = v));
    },
    stop,
  };

  // "interactive" comes before the page's own scripts run, so they see the edited text too.
  document.addEventListener("readystatechange", async () => {
    if (document.readyState !== "interactive") return;
    document.querySelectorAll("[data-ce]").forEach((e) => {
      e.childNodes.forEach((n, i) => {
        if (n.nodeType !== 3 || !host.known(`t${e.dataset.ce}.${i}`)) return;
        texts.set(`t${e.dataset.ce}.${i}`, n);
        ids.set(n, `t${e.dataset.ce}.${i}`);
      });
    });
    const style = document.createElement("style");
    style.textContent = css;
    document.head.append(style);
    box = document.createElement("div"); box.id = "ce-box";
    tag = document.createElement("span"); tag.id = "ce-tag";
    box.append(tag); document.body.append(box);
    listen();
    host.onReady(api);
    sections = await import("/admin/sections.js");
    host.onSections();
    document.querySelectorAll(".added-faq details").forEach((d) => (d.open = on));
  });
})();
