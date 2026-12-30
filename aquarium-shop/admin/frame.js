// Runs inside a built-in section while the editor shows it as a block. Never loaded on the live site.
(() => {
  const ready = window.frameElement?.onSceneReady;
  if (!ready) return;
  const originals = new Map();
  const api = {
    setItem(id, v) {
      const [, kind, n, rest] = /^([ta])(\d+)\.(.+)$/.exec(id);
      const el = document.querySelector(`[data-ce="${n}"]`);
      if (!el) return;
      if (kind === "a") return el.setAttribute(rest, v);
      if (!originals.has(id)) originals.set(id, el.childNodes[rest]);
      const node = originals.get(id);
      const next = node.nodeValue.match(/^\s*/)[0] + v.trim() + (v.trim() ? node.nodeValue.match(/\s*$/)[0] : "");
      if (next === node.nodeValue) return;
      node.nodeValue = next;
      el.dispatchEvent(new Event("site-editor:text"));      // for text that a script draws
    },
    setColors(colors) { for (const [k, v] of Object.entries(colors)) document.documentElement.style.setProperty(k, v); },
    canScroll: () => document.documentElement.scrollHeight > innerHeight * 1.5,
    scrollTo(part) { scrollTo(0, part * (document.documentElement.scrollHeight - innerHeight)); },
  };
  // "interactive" comes before the page's own scripts run, so they see the edited text too.
  document.addEventListener("readystatechange", () => { if (document.readyState === "interactive") ready(api); });
  // An image that was just published may not be on the live site yet, so get it from GitHub.
  addEventListener("error", (e) => {
    const name = e.target.tagName === "IMG" && /assets\/img\/uploads\/([0-9a-f]{16}\.\w+)$/.exec(e.target.src)?.[1];
    if (name) e.target.src = `/api/admin?a=image&name=${name}`;
  }, true);
})();
