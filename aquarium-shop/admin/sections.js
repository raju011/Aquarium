// Sections a client can add. Used by the editor (live preview) and by the server (final HTML),
// so the browser only ever sends plain text values, never HTML.
const esc = (v) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const text = (k, label, value) => ({ k, label, type: "text", value });
const long = (k, label, value) => ({ k, label, type: "long", value });
const link = (k, label, value) => ({ k, label, type: "link", value });
const image = (k, label, value) => ({ k, label, type: "image", value });

export const TYPES = {
  imageText: {
    label: "Image and text",
    about: "A photo beside a heading and a paragraph",
    fields: [
      image("image", "Image", ""), text("alt", "Describe the image", ""),
      text("eyebrow", "Small label", "About us"), text("title", "Heading", "Made by hand, one tank at a time"),
      long("text", "Text", "Tell people who you are and what makes your work different."),
      text("button", "Button (leave empty for none)", "See how we build"), link("href", "Button link", "#process"),
    ],
    html: (f) => `<div class="split">
        ${f.img("image", "alt")}
        <div>
          ${f.t("p", "eyebrow", "eyebrow")}
          ${f.t("h2", "title")}
          ${f.t("p", "text", "added-text")}
          ${f.btn("button", "href")}
        </div>
      </div>`,
  },
  cards: {
    label: "Three cards",
    about: "Services, products or reasons to choose you",
    fields: [
      text("title", "Heading", "What we make"),
      ...[["Freshwater", "Planted tanks for bettas, tetras and shrimp."], ["Marine", "Reef-ready tanks with room for filtration."], ["Custom", "Any size, built to fit your room."]]
        .flatMap(([t, d], i) => [text(`t${i + 1}`, `Card ${i + 1} title`, t), long(`d${i + 1}`, `Card ${i + 1} text`, d)]),
    ],
    html: (f) => `<div class="section-head">${f.t("h2", "title")}</div>
      <div class="added-cards">
        ${[1, 2, 3].map((n) => `<div class="added-card">${f.t("h3", `t${n}`)}${f.t("p", `d${n}`)}</div>`).join("\n        ")}
      </div>`,
  },
  stats: {
    label: "Numbers",
    about: "Four facts in large type",
    fields: [
      text("title", "Heading", "In numbers"),
      ...[["12 mm", "low-iron glass"], ["91%", "light transmission"], ["48 h", "curing time"], ["72 h", "leak test"]]
        .flatMap(([n, d], i) => [text(`n${i + 1}`, `Number ${i + 1}`, n), text(`d${i + 1}`, `Number ${i + 1} label`, d)]),
    ],
    html: (f) => `<div class="section-head">${f.t("h2", "title")}</div>
      <div class="stats added-stats">
        ${[1, 2, 3, 4].map((n) => `<div>${f.t("strong", `n${n}`)}${f.t("span", `d${n}`)}</div>`).join("\n        ")}
      </div>`,
  },
  faq: {
    label: "Questions and answers",
    about: "Visitors click a question to open it",
    fields: [
      text("title", "Heading", "Common questions"),
      ...[["How long does an order take?", "Write your usual delivery time here."], ["Do you deliver?", "Say where you deliver and what it costs."], ["Can I order a custom size?", "Explain how a custom order works."]]
        .flatMap(([q, a], i) => [text(`q${i + 1}`, `Question ${i + 1}`, q), long(`a${i + 1}`, `Answer ${i + 1}`, a)]),
    ],
    html: (f) => `<div class="section-head">${f.t("h2", "title")}</div>
      <div class="added-faq">
        ${[1, 2, 3].map((n) => (f.has(`q${n}`) ? `<details${f.edit ? " open" : ""}><summary>${f.t("span", `q${n}`)}</summary>${f.t("p", `a${n}`)}</details>` : "")).join("\n        ")}
      </div>`,
  },
  cta: {
    label: "Message with a button",
    about: "An offer, or an invitation to get in touch",
    fields: [
      text("title", "Heading", "Tell us about your tank"), long("text", "Text", "Send us the size and the room, and we'll come back with a price."),
      text("button", "Button (leave empty for none)", "Email us"), link("href", "Button link", "mailto:hello@example.com"),
    ],
    html: (f) => `<div class="added-cta">
        ${f.t("h2", "title")}
        ${f.t("p", "text", "added-text")}
        ${f.btn("button", "href")}
      </div>`,
  },
};

export const defaults = (type) => Object.fromEntries(TYPES[type].fields.map((f) => [f.k, f.value]));

/** Links may point to a place on the page, another page, a website, an email or a phone number. */
export function safeLink(v) {
  const s = String(v ?? "").trim();
  if (/^(#|\/(?!\/)|\.\/|https?:\/\/|mailto:|tel:)/i.test(s)) return s;
  if (/^[^\s@:/]+@[^\s@:/]+\.[a-z]+$/i.test(s)) return `mailto:${s}`;
  if (/^[\w-]+(\.[\w-]+)+([/?#].*)?$/.test(s)) return `https://${s}`;
  return "#";
}

/** edit: marks each text so the editor can find it. src: turns an image value into an address. */
export function sectionHtml(type, values, { edit = false, src = (v) => v } = {}) {
  const T = TYPES[type];
  if (!T) throw new Error("Unknown section type");
  const get = (k) => String(values[k] ?? "").trim();
  const f = {
    edit,
    has: (k) => edit || Boolean(get(k)),
    t: (tag, k, cls) => (f.has(k) ? `<${tag}${cls ? ` class="${cls}"` : ""}${edit ? ` data-ce-field="${k}"` : ""}>${esc(get(k))}</${tag}>` : ""),
    btn: (k, href) => (get(k) ? `<a class="btn" href="${esc(safeLink(get(href)))}"${edit ? ` data-ce-field="${k}"` : ""}>${esc(get(k))}</a>` : ""),
    img: (k, alt) => {
      const u = src(get(k));
      if (u) return `<img class="added-img" src="${esc(u)}" alt="${esc(get(alt))}" loading="lazy"${edit ? ` data-ce-image="${k}"` : ""}>`;
      return edit ? `<div class="added-img added-empty" data-ce-image="${k}">Click to choose an image</div>` : `<div class="added-img" aria-hidden="true"></div>`;
    },
  };
  const body = T.html(f).split("\n").filter((l) => l.trim()).join("\n");
  return `<section class="section added" data-added="${type}">
      ${body}
    </section>`;
}
