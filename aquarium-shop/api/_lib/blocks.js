// Built from editor/src/blocks.jsx. Edit that file, then run `npm run build` in editor/.

// src/blocks.jsx
import { jsx, jsxs } from "react/jsx-runtime";
var resolveImage = (v) => v;
var setImageResolver = (fn) => {
  resolveImage = fn;
};
function safeLink(v) {
  const s = String(v ?? "").trim();
  if (/^(#|\/(?!\/)|\.\/|https?:\/\/|mailto:|tel:)/i.test(s)) return s;
  if (/^[^\s@:/]+@[^\s@:/]+\.[a-z]+$/i.test(s)) return `mailto:${s}`;
  if (/^[\w-]+(\.[\w-]+)+([/?#].*)?$/.test(s)) return `https://${s}`;
  return "#";
}
var text = (label, edit = true) => ({ type: "text", label, ...edit ? { contentEditable: true } : {} });
var long = (label, edit = true) => ({ type: "textarea", label, ...edit ? { contentEditable: true } : {} });
var link = (label) => ({ type: "text", label });
var image = (label) => ({ type: "image", label });
var pick = (label, options, type = "select") => ({ type, label, options: Object.entries(options).map(([value, l]) => ({ label: l, value })) });
var yesNo = (label) => ({ type: "radio", label, options: [{ label: "Yes", value: true }, { label: "No", value: false }] });
var list = (label, one, arrayFields, defaultItemProps, name) => ({ type: "array", label, arrayFields, defaultItemProps, summary: name, one });
var tone = pick("Background", { site: "Site background", panel: "Panel", light: "Light", brand: "Button color" });
var align = pick("Alignment", { left: "Left", center: "Center" }, "radio");
var links = (label) => list(label, "Link", { label: text("Label", false), href: link("Link") }, { label: "Link", href: "#" }, "label");
var Wrap = ({ children, narrow }) => /* @__PURE__ */ jsx("div", { className: `bk-wrap${narrow ? " bk-narrow" : ""}`, children });
var Img = ({ src, alt = "", className }) => {
  const url = resolveImage(src);
  return url ? /* @__PURE__ */ jsx("img", { src: url, alt, className, loading: "lazy" }) : /* @__PURE__ */ jsx("div", { className: `${className} bk-noimg`, "aria-hidden": "true" });
};
var Btn = ({ label, href, outline }) => label ? /* @__PURE__ */ jsx("a", { href: safeLink(href), className: `btn${outline ? " btn-ghost" : ""}`, children: label }) : null;
function videoEmbed(url) {
  const yt = url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/);
  if (yt) return `https://www.youtube-nocookie.com/embed/${yt[1]}`;
  const vimeo = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  return vimeo ? `https://player.vimeo.com/video/${vimeo[1]}` : null;
}
var CATEGORIES = {
  layout: { title: "Layout", components: ["Section", "Columns", "Spacer"] },
  content: { title: "Content", components: ["Heading", "Text", "Image", "Button", "Video"] },
  sections: { title: "Ready sections", components: ["Navbar", "Hero", "Features", "Pricing", "Gallery", "Stats", "Testimonial", "Faq", "CallToAction", "ContactForm", "Footer"] }
};
var BLOCKS = {
  Section: {
    label: "Section",
    fields: { background: tone, padding: pick("Spacing", { none: "None", small: "Small", medium: "Medium", large: "Large" }), content: { type: "slot" } },
    defaultProps: { background: "site", padding: "medium", content: [] },
    render: ({ background, padding, content: Content }) => /* @__PURE__ */ jsx("section", { className: `bk-sec bk-${background} bk-pad-${padding}`, children: /* @__PURE__ */ jsx(Wrap, { children: /* @__PURE__ */ jsx(Content, { className: "bk-stack" }) }) })
  },
  Columns: {
    label: "Columns",
    fields: {
      layout: pick("Layout", { half: "50 / 50", wideLeft: "60 / 40", wideRight: "40 / 60", three: "33 / 33 / 33" }),
      left: { type: "slot", label: "Column 1" },
      middle: { type: "slot", label: "Column 2" },
      right: { type: "slot", label: "Column 3" }
    },
    defaultProps: { layout: "half", left: [], middle: [], right: [] },
    render: ({ layout, left: Left, middle: Middle, right: Right }) => /* @__PURE__ */ jsx(Wrap, { children: /* @__PURE__ */ jsxs("div", { className: `bk-cols bk-cols-${layout}`, children: [
      /* @__PURE__ */ jsx(Left, { className: "bk-stack" }),
      /* @__PURE__ */ jsx(Middle, { className: "bk-stack" }),
      layout === "three" ? /* @__PURE__ */ jsx(Right, { className: "bk-stack" }) : null
    ] }) })
  },
  Spacer: {
    label: "Spacer",
    fields: { size: { type: "number", label: "Height (px)", min: 0, max: 400 } },
    defaultProps: { size: 48 },
    render: ({ size }) => /* @__PURE__ */ jsx("div", { style: { height: Math.min(400, Math.max(0, Number(size) || 0)) }, "aria-hidden": "true" })
  },
  Heading: {
    label: "Heading",
    fields: { text: text("Text"), level: pick("Size", { h1: "Huge", h2: "Large", h3: "Medium" }), align },
    defaultProps: { text: "Heading", level: "h2", align: "left" },
    render: ({ text: text2, level, align: align2 }) => {
      const Tag = level === "h1" || level === "h3" ? level : "h2";
      return /* @__PURE__ */ jsx(Tag, { className: `bk-heading bk-${align2}`, children: text2 });
    }
  },
  Text: {
    label: "Text",
    fields: { text: long("Text"), size: pick("Size", { base: "Normal", lg: "Large" }, "radio"), align },
    defaultProps: { text: "Write something here.", size: "base", align: "left" },
    render: ({ text: text2, size, align: align2 }) => /* @__PURE__ */ jsx("div", { className: `bk-text bk-text-${size} bk-${align2}`, children: text2 })
  },
  Image: {
    label: "Image",
    fields: { src: image("Image"), alt: text("Describe the image", false), rounded: yesNo("Rounded corners") },
    defaultProps: { src: "", alt: "", rounded: true },
    render: ({ src, alt, rounded }) => /* @__PURE__ */ jsx(Img, { src, alt, className: `bk-img${rounded ? " bk-round" : ""}` })
  },
  Button: {
    label: "Button",
    fields: { label: text("Label"), href: link("Link"), variant: pick("Style", { filled: "Filled", outline: "Outline" }, "radio"), align },
    defaultProps: { label: "Get started", href: "#", variant: "filled", align: "left" },
    render: ({ label, href, variant, align: align2 }) => /* @__PURE__ */ jsx("div", { className: `bk-${align2}`, children: /* @__PURE__ */ jsx(Btn, { label, href, outline: variant === "outline" }) })
  },
  Video: {
    label: "Video",
    fields: { url: link("YouTube, Vimeo or .mp4 link"), title: text("Title (for screen readers)", false) },
    defaultProps: { url: "", title: "Video" },
    render: ({ url, title }) => {
      const u = String(url || ""), embed = videoEmbed(u);
      if (embed) return /* @__PURE__ */ jsx("iframe", { src: embed, title, allowFullScreen: true, loading: "lazy", className: "bk-video" });
      if (/^https:\/\//.test(u)) return /* @__PURE__ */ jsx("video", { src: u, title, controls: true, playsInline: true, className: "bk-video" });
      return /* @__PURE__ */ jsx("div", { className: "bk-video bk-noimg", "aria-hidden": "true" });
    }
  },
  Navbar: {
    label: "Menu bar",
    fields: { name: text("Business name"), logo: image("Logo (replaces the name)"), links: links("Menu links"), buttonLabel: text("Button label"), buttonHref: link("Button link") },
    defaultProps: { name: "Your business", logo: "", links: [{ label: "Home", href: "#top" }, { label: "Our process", href: "#process" }], buttonLabel: "Contact", buttonHref: "#contact" },
    render: ({ name, logo, links: links2 = [], buttonLabel, buttonHref }) => /* @__PURE__ */ jsx("div", { className: "bk-sec bk-nav", children: /* @__PURE__ */ jsxs(Wrap, { children: [
      /* @__PURE__ */ jsx("a", { href: "#top", className: "bk-brand", children: logo ? /* @__PURE__ */ jsx(Img, { src: logo, className: "bk-logo" }) : name }),
      /* @__PURE__ */ jsx("nav", { children: links2.map((l, i) => /* @__PURE__ */ jsx("a", { href: safeLink(l.href), children: l.label }, i)) }),
      /* @__PURE__ */ jsx(Btn, { label: buttonLabel, href: buttonHref })
    ] }) })
  },
  Hero: {
    label: "Hero",
    fields: {
      eyebrow: text("Small line above title"),
      title: text("Title"),
      subtitle: long("Subtitle"),
      primaryLabel: text("Main button label"),
      primaryHref: link("Main button link"),
      secondaryLabel: text("Second button label"),
      secondaryHref: link("Second button link"),
      image: image("Background image"),
      background: tone,
      align
    },
    defaultProps: {
      eyebrow: "New",
      title: "A headline that says what you do",
      subtitle: "One or two sentences that explain who this is for and why it matters.",
      primaryLabel: "Get started",
      primaryHref: "#",
      secondaryLabel: "Learn more",
      secondaryHref: "#",
      image: "",
      background: "site",
      align: "center"
    },
    render: (p) => /* @__PURE__ */ jsxs("section", { className: `bk-sec bk-hero bk-${p.background} bk-${p.align}${p.image ? " bk-has-image" : ""}`, children: [
      p.image ? /* @__PURE__ */ jsx(Img, { src: p.image, className: "bk-hero-img" }) : null,
      /* @__PURE__ */ jsxs(Wrap, { children: [
        p.eyebrow ? /* @__PURE__ */ jsx("div", { className: "eyebrow", children: p.eyebrow }) : null,
        /* @__PURE__ */ jsx("h2", { className: "bk-hero-title", children: p.title }),
        /* @__PURE__ */ jsx("div", { className: "bk-text bk-text-lg", children: p.subtitle }),
        /* @__PURE__ */ jsxs("div", { className: "bk-btns", children: [
          /* @__PURE__ */ jsx(Btn, { label: p.primaryLabel, href: p.primaryHref }),
          /* @__PURE__ */ jsx(Btn, { label: p.secondaryLabel, href: p.secondaryHref, outline: true })
        ] })
      ] })
    ] })
  },
  Features: {
    label: "Features",
    fields: { title: text("Title"), intro: long("Intro"), items: list("Features", "Feature", { title: text("Title"), text: long("Text") }, { title: "Feature", text: "Describe this feature." }, "title"), background: tone },
    defaultProps: {
      title: "Why people choose us",
      intro: "",
      background: "site",
      items: [{ title: "Clear glass", text: "Low-iron panes, so colors look true." }, { title: "Made to order", text: "Any size, built to fit your room." }, { title: "Leak-tested", text: "Filled and checked before delivery." }]
    },
    render: ({ title, intro, items = [], background }) => /* @__PURE__ */ jsx("section", { className: `bk-sec bk-${background} bk-pad-medium`, children: /* @__PURE__ */ jsxs(Wrap, { children: [
      /* @__PURE__ */ jsx("h2", { className: "bk-center", children: title }),
      intro ? /* @__PURE__ */ jsx("div", { className: "bk-text bk-center bk-intro", children: intro }) : null,
      /* @__PURE__ */ jsx("div", { className: "bk-grid3", children: items.map((it, i) => /* @__PURE__ */ jsxs("div", { className: "bk-card", children: [
        /* @__PURE__ */ jsx("span", { className: "bk-num", children: i + 1 }),
        /* @__PURE__ */ jsx("h3", { children: it.title }),
        /* @__PURE__ */ jsx("div", { className: "bk-text", children: it.text })
      ] }, i)) })
    ] }) })
  },
  Pricing: {
    label: "Pricing",
    fields: {
      title: text("Title"),
      plans: list(
        "Plans",
        "Plan",
        { name: text("Name", false), price: text("Price", false), period: text("Period", false), features: long("What's included (one per line)", false), buttonLabel: text("Button label", false), buttonHref: link("Button link"), highlight: yesNo("Highlight") },
        { name: "Plan", price: "$0", period: "", features: "First feature\nSecond feature", buttonLabel: "Choose", buttonHref: "#contact", highlight: false },
        "name"
      ),
      background: tone
    },
    defaultProps: {
      title: "Simple pricing",
      background: "site",
      plans: [
        { name: "Small", price: "$0", period: "", features: "Up to 60 litres\nLeak-tested", buttonLabel: "Choose Small", buttonHref: "#contact", highlight: false },
        { name: "Medium", price: "$0", period: "", features: "Up to 180 litres\nLeak-tested\nDelivery included", buttonLabel: "Choose Medium", buttonHref: "#contact", highlight: true },
        { name: "Custom", price: "$0", period: "", features: "Any size\nBuilt for your room", buttonLabel: "Ask us", buttonHref: "#contact", highlight: false }
      ]
    },
    render: ({ title, plans = [], background }) => /* @__PURE__ */ jsx("section", { className: `bk-sec bk-${background} bk-pad-medium`, children: /* @__PURE__ */ jsxs(Wrap, { children: [
      /* @__PURE__ */ jsx("h2", { className: "bk-center", children: title }),
      /* @__PURE__ */ jsx("div", { className: "bk-grid3", children: plans.map((p, i) => /* @__PURE__ */ jsxs("div", { className: `bk-card bk-plan${p.highlight ? " bk-plan-top" : ""}`, children: [
        /* @__PURE__ */ jsx("h3", { children: p.name }),
        /* @__PURE__ */ jsxs("div", { className: "bk-price", children: [
          p.price,
          /* @__PURE__ */ jsx("small", { children: p.period })
        ] }),
        /* @__PURE__ */ jsx("ul", { className: "ticks", children: String(p.features || "").split("\n").filter(Boolean).map((f, j) => /* @__PURE__ */ jsx("li", { children: f }, j)) }),
        /* @__PURE__ */ jsx(Btn, { label: p.buttonLabel, href: p.buttonHref, outline: !p.highlight })
      ] }, i)) })
    ] }) })
  },
  Gallery: {
    label: "Gallery",
    fields: { title: text("Title"), images: list("Images", "Image", { src: image("Image"), alt: text("Describe the image", false) }, { src: "", alt: "" }, "alt") },
    defaultProps: { title: "Gallery", images: [{ src: "", alt: "" }, { src: "", alt: "" }, { src: "", alt: "" }] },
    render: ({ title, images = [] }) => /* @__PURE__ */ jsx("section", { className: "bk-sec bk-site bk-pad-medium", children: /* @__PURE__ */ jsxs(Wrap, { children: [
      title ? /* @__PURE__ */ jsx("h2", { children: title }) : null,
      /* @__PURE__ */ jsx("div", { className: "bk-grid3", children: images.map((im, i) => /* @__PURE__ */ jsx(Img, { src: im.src, alt: im.alt, className: "bk-tile" }, i)) })
    ] }) })
  },
  Stats: {
    label: "Numbers",
    fields: { title: text("Title"), items: list("Numbers", "Number", { number: text("Number"), label: text("Label") }, { number: "10", label: "what it counts" }, "label") },
    defaultProps: { title: "In numbers", items: [{ number: "12 mm", label: "low-iron glass" }, { number: "91%", label: "light transmission" }, { number: "48 h", label: "curing time" }, { number: "72 h", label: "leak test" }] },
    render: ({ title, items = [] }) => /* @__PURE__ */ jsx("section", { className: "bk-sec bk-site bk-pad-medium", children: /* @__PURE__ */ jsxs(Wrap, { children: [
      title ? /* @__PURE__ */ jsx("h2", { children: title }) : null,
      /* @__PURE__ */ jsx("div", { className: "stats bk-stats", children: items.map((it, i) => /* @__PURE__ */ jsxs("div", { children: [
        /* @__PURE__ */ jsx("strong", { children: it.number }),
        /* @__PURE__ */ jsx("span", { children: it.label })
      ] }, i)) })
    ] }) })
  },
  Testimonial: {
    label: "Testimonial",
    fields: { quote: long("Quote"), name: text("Name"), role: text("Role"), background: tone },
    defaultProps: { quote: "Paste a real customer's words here.", name: "Customer name", role: "City", background: "panel" },
    render: ({ quote, name, role, background }) => /* @__PURE__ */ jsx("section", { className: `bk-sec bk-${background} bk-pad-medium bk-center`, children: /* @__PURE__ */ jsxs(Wrap, { narrow: true, children: [
      /* @__PURE__ */ jsx("blockquote", { className: "bk-quote", children: quote }),
      /* @__PURE__ */ jsx("div", { className: "bk-who", children: name }),
      /* @__PURE__ */ jsx("div", { className: "bk-text", children: role })
    ] }) })
  },
  Faq: {
    label: "Questions (FAQ)",
    fields: { title: text("Title"), items: list("Questions", "Question", { question: text("Question", false), answer: long("Answer", false) }, { question: "Question?", answer: "Answer." }, "question"), background: tone },
    defaultProps: { title: "Common questions", background: "site", items: [{ question: "How long does an order take?", answer: "Write your usual delivery time here." }, { question: "Do you deliver?", answer: "Say where you deliver and what it costs." }, { question: "Can I order a custom size?", answer: "Explain how a custom order works." }] },
    render: ({ title, items = [], background }) => /* @__PURE__ */ jsx("section", { className: `bk-sec bk-${background} bk-pad-medium`, children: /* @__PURE__ */ jsxs(Wrap, { narrow: true, children: [
      /* @__PURE__ */ jsx("h2", { children: title }),
      /* @__PURE__ */ jsx("div", { className: "bk-faq", children: items.map((it, i) => /* @__PURE__ */ jsxs("details", { children: [
        /* @__PURE__ */ jsx("summary", { children: it.question }),
        /* @__PURE__ */ jsx("div", { className: "bk-text", children: it.answer })
      ] }, i)) })
    ] }) })
  },
  CallToAction: {
    label: "Call to action",
    fields: { title: text("Title"), text: long("Text"), buttonLabel: text("Button label"), buttonHref: link("Button link") },
    defaultProps: { title: "Tell us about your tank", text: "Send us the size and the room, and we'll come back with a price.", buttonLabel: "Contact us", buttonHref: "#contact" },
    render: ({ title, text: text2, buttonLabel, buttonHref }) => /* @__PURE__ */ jsx("section", { className: "bk-sec bk-site bk-pad-small", children: /* @__PURE__ */ jsx(Wrap, { children: /* @__PURE__ */ jsxs("div", { className: "bk-cta bk-center", children: [
      /* @__PURE__ */ jsx("h2", { children: title }),
      /* @__PURE__ */ jsx("div", { className: "bk-text", children: text2 }),
      /* @__PURE__ */ jsx(Btn, { label: buttonLabel, href: buttonHref })
    ] }) }) })
  },
  ContactForm: {
    label: "Contact form",
    fields: { title: text("Title"), email: text("Send messages to (email)", false), buttonLabel: text("Button label", false) },
    defaultProps: { title: "Get in touch", email: "hello@example.com", buttonLabel: "Send message" },
    render: ({ title, email, buttonLabel }) => /* @__PURE__ */ jsx("section", { id: "contact", className: "bk-sec bk-site bk-pad-medium", children: /* @__PURE__ */ jsxs(Wrap, { narrow: true, children: [
      /* @__PURE__ */ jsx("h2", { children: title }),
      /* @__PURE__ */ jsxs("form", { action: `mailto:${/^[^\s@?&]+@[^\s@?&]+$/.test(email) ? email : ""}`, method: "post", encType: "text/plain", className: "bk-form", children: [
        /* @__PURE__ */ jsx("input", { name: "name", placeholder: "Your name", "aria-label": "Your name" }),
        /* @__PURE__ */ jsx("input", { name: "email", type: "email", placeholder: "Your email", "aria-label": "Your email" }),
        /* @__PURE__ */ jsx("textarea", { name: "message", rows: 5, placeholder: "Message", "aria-label": "Message" }),
        /* @__PURE__ */ jsx("button", { className: "btn", children: buttonLabel })
      ] })
    ] }) })
  },
  Footer: {
    label: "Footer",
    fields: { name: text("Business name"), text: text("Small print"), links: links("Links") },
    defaultProps: { name: "Your business", text: "All rights reserved.", links: [{ label: "Our process", href: "#process" }] },
    render: ({ name, text: text2, links: links2 = [] }) => /* @__PURE__ */ jsx("div", { className: "bk-sec bk-foot", children: /* @__PURE__ */ jsxs(Wrap, { children: [
      /* @__PURE__ */ jsxs("div", { children: [
        /* @__PURE__ */ jsx("strong", { children: name }),
        /* @__PURE__ */ jsx("div", { className: "bk-text", children: text2 })
      ] }),
      /* @__PURE__ */ jsx("nav", { children: links2.map((l, i) => /* @__PURE__ */ jsx("a", { href: safeLink(l.href), children: l.label }, i)) })
    ] }) })
  }
};
function cleanBlock(item, budget = { left: 300 }, depth = 0) {
  const def = Object.hasOwn(BLOCKS, item?.type) ? BLOCKS[item.type] : null;
  if (!def || depth > 6 || --budget.left < 0) throw new Error("bad block");
  const field = (f, v, dflt) => {
    if (f.type === "slot") return (Array.isArray(v) ? v : []).map((b) => cleanBlock(b, budget, depth + 1));
    if (f.type === "array") return (Array.isArray(v) ? v : []).slice(0, 60).map((x) => row(f.arrayFields, x, f.defaultItemProps));
    if (f.options) return f.options.some((o) => o.value === v) ? v : dflt;
    if (f.type === "number") return Number.isFinite(Number(v)) ? Number(v) : dflt;
    return typeof v === "string" ? v.slice(0, 5e3) : dflt;
  };
  const row = (fields, v, dflt) => Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, field(f, v?.[k], dflt[k])]));
  const id = /^[\w-]{1,80}$/.test(item.props?.id) ? item.props.id : `${item.type}-${budget.left}`;
  return { type: item.type, props: { id, ...row(def.fields, item.props, def.defaultProps) } };
}
function mapImages(item, fn) {
  const row = (fields, v) => Object.fromEntries(Object.entries(v).map(([k, x]) => {
    const f = fields[k];
    if (f?.type === "image") return [k, x ? fn(x) : x];
    if (f?.type === "array") return [k, x.map((r) => row(f.arrayFields, r))];
    if (f?.type === "slot") return [k, x.map((b) => mapImages(b, fn))];
    return [k, x];
  }));
  return { ...item, props: row(BLOCKS[item.type].fields, item.props) };
}
function BlockView({ item }) {
  const { render: Render, fields } = BLOCKS[item.type];
  const props = { ...item.props };
  for (const [k, f] of Object.entries(fields)) {
    if (f.type === "slot") {
      const kids = item.props[k];
      props[k] = ({ className }) => /* @__PURE__ */ jsx("div", { className, children: kids.map((b) => /* @__PURE__ */ jsx(BlockView, { item: b }, b.props.id)) });
    }
  }
  return /* @__PURE__ */ jsx(Render, { ...props });
}
export {
  BLOCKS,
  BlockView,
  CATEGORIES,
  cleanBlock,
  mapImages,
  safeLink,
  setImageResolver
};
