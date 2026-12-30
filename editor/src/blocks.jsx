// The blocks a client can drag onto the page. The editor shows them and the server turns them into the
// page's HTML, so what they see is what gets published. Styles are in aquarium-shop/css/sections.css.
let resolveImage = (v) => v;
export const setImageResolver = (fn) => { resolveImage = fn; };

/** Links may point to a place on the page, another page, a website, an email or a phone number. */
export function safeLink(v) {
  const s = String(v ?? "").trim();
  if (/^(#|\/(?!\/)|\.\/|https?:\/\/|mailto:|tel:)/i.test(s)) return s;
  if (/^[^\s@:/]+@[^\s@:/]+\.[a-z]+$/i.test(s)) return `mailto:${s}`;
  if (/^[\w-]+(\.[\w-]+)+([/?#].*)?$/.test(s)) return `https://${s}`;
  return "#";
}

const text = (label, edit = true) => ({ type: "text", label, ...(edit ? { contentEditable: true } : {}) });
const long = (label, edit = true) => ({ type: "textarea", label, ...(edit ? { contentEditable: true } : {}) });
const link = (label) => ({ type: "text", label });
const image = (label) => ({ type: "image", label });
const pick = (label, options, type = "select") => ({ type, label, options: Object.entries(options).map(([value, l]) => ({ label: l, value })) });
const yesNo = (label) => ({ type: "radio", label, options: [{ label: "Yes", value: true }, { label: "No", value: false }] });
const list = (label, one, arrayFields, defaultItemProps, name) => ({ type: "array", label, arrayFields, defaultItemProps, summary: name, one });
const tone = pick("Background", { site: "Site background", panel: "Panel", light: "Light", brand: "Button color" });
const align = pick("Alignment", { left: "Left", center: "Center" }, "radio");
const links = (label) => list(label, "Link", { label: text("Label", false), href: link("Link") }, { label: "Link", href: "#" }, "label");

const Wrap = ({ children, narrow }) => <div className={`bk-wrap${narrow ? " bk-narrow" : ""}`}>{children}</div>;
const Img = ({ src, alt = "", className }) => {
  const url = resolveImage(src);
  return url ? <img src={url} alt={alt} className={className} loading="lazy" /> : <div className={`${className} bk-noimg`} aria-hidden="true" />;
};
// The link is left out only when the label is really empty. In the editor a label can be an element, not a string.
const Btn = ({ label, href, outline }) => (label ? <a href={safeLink(href)} className={`btn${outline ? " btn-ghost" : ""}`}>{label}</a> : null);

function videoEmbed(url) {
  const yt = url.match(/(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})/);
  if (yt) return `https://www.youtube-nocookie.com/embed/${yt[1]}`;
  const vimeo = url.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  return vimeo ? `https://player.vimeo.com/video/${vimeo[1]}` : null;
}

export const CATEGORIES = {
  layout: { title: "Layout", components: ["Section", "Columns", "Spacer"] },
  content: { title: "Content", components: ["Heading", "Text", "Image", "Button", "Video"] },
  sections: { title: "Ready sections", components: ["Navbar", "Hero", "Features", "Pricing", "Gallery", "Stats", "Testimonial", "Faq", "CallToAction", "ContactForm", "Footer"] },
};

export const BLOCKS = {
  Section: {
    label: "Section",
    fields: { background: tone, padding: pick("Spacing", { none: "None", small: "Small", medium: "Medium", large: "Large" }), content: { type: "slot" } },
    defaultProps: { background: "site", padding: "medium", content: [] },
    render: ({ background, padding, content: Content }) => (
      <section className={`bk-sec bk-${background} bk-pad-${padding}`}><Wrap><Content className="bk-stack" /></Wrap></section>
    ),
  },
  Columns: {
    label: "Columns",
    fields: {
      layout: pick("Layout", { half: "50 / 50", wideLeft: "60 / 40", wideRight: "40 / 60", three: "33 / 33 / 33" }),
      left: { type: "slot", label: "Column 1" }, middle: { type: "slot", label: "Column 2" }, right: { type: "slot", label: "Column 3" },
    },
    defaultProps: { layout: "half", left: [], middle: [], right: [] },
    render: ({ layout, left: Left, middle: Middle, right: Right }) => (
      <Wrap><div className={`bk-cols bk-cols-${layout}`}>
        <Left className="bk-stack" /><Middle className="bk-stack" />{layout === "three" ? <Right className="bk-stack" /> : null}
      </div></Wrap>
    ),
  },
  Spacer: {
    label: "Spacer",
    fields: { size: { type: "number", label: "Height (px)", min: 0, max: 400 } },
    defaultProps: { size: 48 },
    render: ({ size }) => <div style={{ height: Math.min(400, Math.max(0, Number(size) || 0)) }} aria-hidden="true" />,
  },

  Heading: {
    label: "Heading",
    fields: { text: text("Text"), level: pick("Size", { h1: "Huge", h2: "Large", h3: "Medium" }), align },
    defaultProps: { text: "Heading", level: "h2", align: "left" },
    render: ({ text, level, align }) => { const Tag = level === "h1" || level === "h3" ? level : "h2"; return <Tag className={`bk-heading bk-${align}`}>{text}</Tag>; },
  },
  Text: {
    label: "Text",
    fields: { text: long("Text"), size: pick("Size", { base: "Normal", lg: "Large" }, "radio"), align },
    defaultProps: { text: "Write something here.", size: "base", align: "left" },
    render: ({ text, size, align }) => <div className={`bk-text bk-text-${size} bk-${align}`}>{text}</div>,
  },
  Image: {
    label: "Image",
    fields: { src: image("Image"), alt: text("Describe the image", false), rounded: yesNo("Rounded corners") },
    defaultProps: { src: "", alt: "", rounded: true },
    render: ({ src, alt, rounded }) => <Img src={src} alt={alt} className={`bk-img${rounded ? " bk-round" : ""}`} />,
  },
  Button: {
    label: "Button",
    fields: { label: text("Label"), href: link("Link"), variant: pick("Style", { filled: "Filled", outline: "Outline" }, "radio"), align },
    defaultProps: { label: "Get started", href: "#", variant: "filled", align: "left" },
    render: ({ label, href, variant, align }) => <div className={`bk-${align}`}><Btn label={label} href={href} outline={variant === "outline"} /></div>,
  },
  Video: {
    label: "Video",
    fields: { url: link("YouTube, Vimeo or .mp4 link"), title: text("Title (for screen readers)", false) },
    defaultProps: { url: "", title: "Video" },
    render: ({ url, title }) => {
      const u = String(url || ""), embed = videoEmbed(u);
      if (embed) return <iframe src={embed} title={title} allowFullScreen loading="lazy" className="bk-video" />;
      if (/^https:\/\//.test(u)) return <video src={u} title={title} controls playsInline className="bk-video" />;
      return <div className="bk-video bk-noimg" aria-hidden="true" />;
    },
  },

  Navbar: {
    label: "Menu bar",
    fields: { name: text("Business name"), logo: image("Logo (replaces the name)"), links: links("Menu links"), buttonLabel: text("Button label"), buttonHref: link("Button link") },
    defaultProps: { name: "Your business", logo: "", links: [{ label: "Home", href: "#top" }, { label: "Our process", href: "#process" }], buttonLabel: "Contact", buttonHref: "#contact" },
    render: ({ name, logo, links = [], buttonLabel, buttonHref }) => (
      <div className="bk-sec bk-nav"><Wrap>
        <a href="#top" className="bk-brand">{logo ? <Img src={logo} className="bk-logo" /> : name}</a>
        <nav>{links.map((l, i) => <a key={i} href={safeLink(l.href)}>{l.label}</a>)}</nav>
        <Btn label={buttonLabel} href={buttonHref} />
      </Wrap></div>
    ),
  },
  Hero: {
    label: "Hero",
    fields: {
      eyebrow: text("Small line above title"), title: text("Title"), subtitle: long("Subtitle"),
      primaryLabel: text("Main button label"), primaryHref: link("Main button link"), secondaryLabel: text("Second button label"), secondaryHref: link("Second button link"),
      image: image("Background image"), background: tone, align,
    },
    defaultProps: {
      eyebrow: "New", title: "A headline that says what you do", subtitle: "One or two sentences that explain who this is for and why it matters.",
      primaryLabel: "Get started", primaryHref: "#", secondaryLabel: "Learn more", secondaryHref: "#", image: "", background: "site", align: "center",
    },
    render: (p) => (
      <section className={`bk-sec bk-hero bk-${p.background} bk-${p.align}${p.image ? " bk-has-image" : ""}`}>
        {p.image ? <Img src={p.image} className="bk-hero-img" /> : null}
        <Wrap>
          {p.eyebrow ? <div className="eyebrow">{p.eyebrow}</div> : null}
          <h2 className="bk-hero-title">{p.title}</h2>
          <div className="bk-text bk-text-lg">{p.subtitle}</div>
          <div className="bk-btns"><Btn label={p.primaryLabel} href={p.primaryHref} /><Btn label={p.secondaryLabel} href={p.secondaryHref} outline /></div>
        </Wrap>
      </section>
    ),
  },
  Features: {
    label: "Features",
    fields: { title: text("Title"), intro: long("Intro"), items: list("Features", "Feature", { title: text("Title"), text: long("Text") }, { title: "Feature", text: "Describe this feature." }, "title"), background: tone },
    defaultProps: {
      title: "Why people choose us", intro: "", background: "site",
      items: [{ title: "Clear glass", text: "Low-iron panes, so colors look true." }, { title: "Made to order", text: "Any size, built to fit your room." }, { title: "Leak-tested", text: "Filled and checked before delivery." }],
    },
    render: ({ title, intro, items = [], background }) => (
      <section className={`bk-sec bk-${background} bk-pad-medium`}><Wrap>
        <h2 className="bk-center">{title}</h2>
        {intro ? <div className="bk-text bk-center bk-intro">{intro}</div> : null}
        <div className="bk-grid3">{items.map((it, i) => <div key={i} className="bk-card"><span className="bk-num">{i + 1}</span><h3>{it.title}</h3><div className="bk-text">{it.text}</div></div>)}</div>
      </Wrap></section>
    ),
  },
  Pricing: {
    label: "Pricing",
    fields: {
      title: text("Title"),
      plans: list("Plans", "Plan", { name: text("Name", false), price: text("Price", false), period: text("Period", false), features: long("What's included (one per line)", false), buttonLabel: text("Button label", false), buttonHref: link("Button link"), highlight: yesNo("Highlight") },
        { name: "Plan", price: "$0", period: "", features: "First feature\nSecond feature", buttonLabel: "Choose", buttonHref: "#contact", highlight: false }, "name"),
      background: tone,
    },
    defaultProps: {
      title: "Simple pricing", background: "site",
      plans: [
        { name: "Small", price: "$0", period: "", features: "Up to 60 litres\nLeak-tested", buttonLabel: "Choose Small", buttonHref: "#contact", highlight: false },
        { name: "Medium", price: "$0", period: "", features: "Up to 180 litres\nLeak-tested\nDelivery included", buttonLabel: "Choose Medium", buttonHref: "#contact", highlight: true },
        { name: "Custom", price: "$0", period: "", features: "Any size\nBuilt for your room", buttonLabel: "Ask us", buttonHref: "#contact", highlight: false },
      ],
    },
    render: ({ title, plans = [], background }) => (
      <section className={`bk-sec bk-${background} bk-pad-medium`}><Wrap>
        <h2 className="bk-center">{title}</h2>
        <div className="bk-grid3">{plans.map((p, i) => (
          <div key={i} className={`bk-card bk-plan${p.highlight ? " bk-plan-top" : ""}`}>
            <h3>{p.name}</h3>
            <div className="bk-price">{p.price}<small>{p.period}</small></div>
            <ul className="ticks">{String(p.features || "").split("\n").filter(Boolean).map((f, j) => <li key={j}>{f}</li>)}</ul>
            <Btn label={p.buttonLabel} href={p.buttonHref} outline={!p.highlight} />
          </div>))}
        </div>
      </Wrap></section>
    ),
  },
  Gallery: {
    label: "Gallery",
    fields: { title: text("Title"), images: list("Images", "Image", { src: image("Image"), alt: text("Describe the image", false) }, { src: "", alt: "" }, "alt") },
    defaultProps: { title: "Gallery", images: [{ src: "", alt: "" }, { src: "", alt: "" }, { src: "", alt: "" }] },
    render: ({ title, images = [] }) => (
      <section className="bk-sec bk-site bk-pad-medium"><Wrap>
        {title ? <h2>{title}</h2> : null}
        <div className="bk-grid3">{images.map((im, i) => <Img key={i} src={im.src} alt={im.alt} className="bk-tile" />)}</div>
      </Wrap></section>
    ),
  },
  Stats: {
    label: "Numbers",
    fields: { title: text("Title"), items: list("Numbers", "Number", { number: text("Number"), label: text("Label") }, { number: "10", label: "what it counts" }, "label") },
    defaultProps: { title: "In numbers", items: [{ number: "12 mm", label: "low-iron glass" }, { number: "91%", label: "light transmission" }, { number: "48 h", label: "curing time" }, { number: "72 h", label: "leak test" }] },
    render: ({ title, items = [] }) => (
      <section className="bk-sec bk-site bk-pad-medium"><Wrap>
        {title ? <h2>{title}</h2> : null}
        <div className="stats bk-stats">{items.map((it, i) => <div key={i}><strong>{it.number}</strong><span>{it.label}</span></div>)}</div>
      </Wrap></section>
    ),
  },
  Testimonial: {
    label: "Testimonial",
    fields: { quote: long("Quote"), name: text("Name"), role: text("Role"), background: tone },
    defaultProps: { quote: "Paste a real customer's words here.", name: "Customer name", role: "City", background: "panel" },
    render: ({ quote, name, role, background }) => (
      <section className={`bk-sec bk-${background} bk-pad-medium bk-center`}><Wrap narrow>
        <blockquote className="bk-quote">{quote}</blockquote><div className="bk-who">{name}</div><div className="bk-text">{role}</div>
      </Wrap></section>
    ),
  },
  Faq: {
    label: "Questions (FAQ)",
    fields: { title: text("Title"), items: list("Questions", "Question", { question: text("Question", false), answer: long("Answer", false) }, { question: "Question?", answer: "Answer." }, "question"), background: tone },
    defaultProps: { title: "Common questions", background: "site", items: [{ question: "How long does an order take?", answer: "Write your usual delivery time here." }, { question: "Do you deliver?", answer: "Say where you deliver and what it costs." }, { question: "Can I order a custom size?", answer: "Explain how a custom order works." }] },
    render: ({ title, items = [], background }) => (
      <section className={`bk-sec bk-${background} bk-pad-medium`}><Wrap narrow>
        <h2>{title}</h2>
        <div className="bk-faq">{items.map((it, i) => <details key={i}><summary>{it.question}</summary><div className="bk-text">{it.answer}</div></details>)}</div>
      </Wrap></section>
    ),
  },
  CallToAction: {
    label: "Call to action",
    fields: { title: text("Title"), text: long("Text"), buttonLabel: text("Button label"), buttonHref: link("Button link") },
    defaultProps: { title: "Tell us about your tank", text: "Send us the size and the room, and we'll come back with a price.", buttonLabel: "Contact us", buttonHref: "#contact" },
    render: ({ title, text, buttonLabel, buttonHref }) => (
      <section className="bk-sec bk-site bk-pad-small"><Wrap><div className="bk-cta bk-center"><h2>{title}</h2><div className="bk-text">{text}</div><Btn label={buttonLabel} href={buttonHref} /></div></Wrap></section>
    ),
  },
  ContactForm: {
    label: "Contact form",
    fields: { title: text("Title"), email: text("Send messages to (email)", false), buttonLabel: text("Button label", false) },
    defaultProps: { title: "Get in touch", email: "hello@example.com", buttonLabel: "Send message" },
    render: ({ title, email, buttonLabel }) => (
      <section id="contact" className="bk-sec bk-site bk-pad-medium"><Wrap narrow>
        <h2>{title}</h2>
        <form action={`mailto:${/^[^\s@?&]+@[^\s@?&]+$/.test(email) ? email : ""}`} method="post" encType="text/plain" className="bk-form">
          <input name="name" placeholder="Your name" aria-label="Your name" /><input name="email" type="email" placeholder="Your email" aria-label="Your email" />
          <textarea name="message" rows={5} placeholder="Message" aria-label="Message" /><button className="btn">{buttonLabel}</button>
        </form>
      </Wrap></section>
    ),
  },
  Footer: {
    label: "Footer",
    fields: { name: text("Business name"), text: text("Small print"), links: links("Links") },
    defaultProps: { name: "Your business", text: "All rights reserved.", links: [{ label: "Our process", href: "#process" }] },
    render: ({ name, text, links = [] }) => (
      <div className="bk-sec bk-foot"><Wrap><div><strong>{name}</strong><div className="bk-text">{text}</div></div><nav>{links.map((l, i) => <a key={i} href={safeLink(l.href)}>{l.label}</a>)}</nav></Wrap></div>
    ),
  },
};

// ---------- used by the server ----------
/** Keeps only known fields with values of the right kind. Anything else a request carries is dropped. */
export function cleanBlock(item, budget = { left: 300 }, depth = 0) {
  const def = Object.hasOwn(BLOCKS, item?.type) ? BLOCKS[item.type] : null;
  if (!def || depth > 6 || --budget.left < 0) throw new Error("bad block");
  const field = (f, v, dflt) => {
    if (f.type === "slot") return (Array.isArray(v) ? v : []).map((b) => cleanBlock(b, budget, depth + 1));
    if (f.type === "array") return (Array.isArray(v) ? v : []).slice(0, 60).map((x) => row(f.arrayFields, x, f.defaultItemProps));
    if (f.options) return f.options.some((o) => o.value === v) ? v : dflt;
    if (f.type === "number") return Number.isFinite(Number(v)) ? Number(v) : dflt;
    return typeof v === "string" ? v.slice(0, 5000) : dflt;
  };
  const row = (fields, v, dflt) => Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, field(f, v?.[k], dflt[k])]));
  const id = /^[\w-]{1,80}$/.test(item.props?.id) ? item.props.id : `${item.type}-${budget.left}`;
  return { type: item.type, props: { id, ...row(def.fields, item.props, def.defaultProps) } };
}

/** Runs fn on every image value inside a block. */
export function mapImages(item, fn) {
  const row = (fields, v) => Object.fromEntries(Object.entries(v).map(([k, x]) => {
    const f = fields[k];
    if (f?.type === "image") return [k, x ? fn(x) : x];
    if (f?.type === "array") return [k, x.map((r) => row(f.arrayFields, r))];
    if (f?.type === "slot") return [k, x.map((b) => mapImages(b, fn))];
    return [k, x];
  }));
  return { ...item, props: row(BLOCKS[item.type].fields, item.props) };
}

export function BlockView({ item }) {
  const { render: Render, fields } = BLOCKS[item.type];
  const props = { ...item.props };
  for (const [k, f] of Object.entries(fields)) {
    if (f.type === "slot") { const kids = item.props[k]; props[k] = ({ className }) => <div className={className}>{kids.map((b) => <BlockView key={b.props.id} item={b} />)}</div>; }
  }
  return <Render {...props} />;
}
