// Turns the HTML teachers write into pieces of text that an app can show without a web page.

export interface Span {
  text: string;
  bold?: boolean;
  /** Only http(s) and mailto addresses. */
  href?: string;
}

const ENTITIES: Record<string, string> = {
  nbsp: " ", lt: "<", gt: ">", quot: '"', apos: "'", amp: "&",
  aelig: "æ", oslash: "ø", aring: "å", AElig: "Æ", Oslash: "Ø", Aring: "Å", eacute: "é", uuml: "ü", ouml: "ö", auml: "ä",
  ndash: "–", mdash: "—", hellip: "…", bull: "•", middot: "·", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”",
  laquo: "«", raquo: "»", deg: "°", times: "×", sup2: "²", sup3: "³", frac12: "½", rarr: "→", euro: "€",
};

const decode = (s: string): string =>
  s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (whole, e: string) => {
    if (e[0] !== "#") return ENTITIES[e] ?? whole;
    const code = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
  });

/** Tags that end the line they are on. A paragraph also leaves an empty line. */
const BLOCKS = new Set(["div", "ul", "ol", "li", "tr", "table", "tbody", "blockquote", "pre", "hr"]);
const PARAGRAPHS = new Set(["p", "h1", "h2", "h3", "h4", "h5", "h6"]);

export function richText(html: string): Span[] {
  const spans: Span[] = [];
  const lists: { ordered: boolean; n: number }[] = [];
  let bold = 0;
  let href: string | undefined;
  let breaks = 0; // line breaks to add before the next text
  let prefix = ""; // "• " before the next text
  let space = false; // a space to add before the next text

  const add = (raw: string) => {
    const text = decode(raw).replace(/[\s\u00a0]+/g, " ");
    if (!text.trim()) {
      space ||= text !== "";
      return;
    }
    const start = spans.length === 0;
    let before = start ? "" : "\n".repeat(Math.min(breaks, 2));
    if (prefix) before += prefix;
    else if (!start && breaks === 0 && (space || text.startsWith(" "))) before += " ";
    if (before) spans.push({ text: before });
    spans.push({ text: text.trim(), ...(bold > 0 && { bold: true }), ...(href && { href }) });
    space = text.endsWith(" ");
    breaks = 0;
    prefix = "";
  };

  const source = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(style|script|head|title)\b[\s\S]*?<\/\1\s*>/gi, "");
  for (const [token, close, name = "", attributes = ""] of source.matchAll(
    /<(\/?)([a-z][a-z0-9]*)((?:"[^"]*"|'[^']*'|[^'">])*)>|[^<]+|</gi,
  )) {
    const tag = name.toLowerCase();
    if (!tag) {
      add(token);
      continue;
    }
    if (tag === "br") breaks++;
    else if (tag === "b" || tag === "strong") bold = Math.max(0, bold + (close ? -1 : 1));
    else if (tag === "a") {
      const link = close ? undefined : /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attributes);
      const address = link && decode(link[1] ?? link[2] ?? link[3]).trim();
      href = address && /^(https?:\/\/|mailto:)/i.test(address) ? address : undefined;
    } else if (tag === "td" || tag === "th") {
      if (!close && breaks === 0 && spans.length > 0) prefix = "  |  ";
    } else if (PARAGRAPHS.has(tag)) breaks = Math.max(breaks, close ? 2 : 1);
    else if (BLOCKS.has(tag)) {
      breaks = Math.max(breaks, 1);
      if (tag === "tr") prefix = "";
      if (tag === "ul" || tag === "ol") {
        if (close) {
          lists.pop();
          if (lists.length === 0) breaks = 2;
        }
        else lists.push({ ordered: tag === "ol", n: Number(/\bstart\s*=\s*"?(\d+)/i.exec(attributes)?.[1] ?? 1) });
      } else if (tag === "li" && !close) {
        const list = lists[lists.length - 1];
        prefix = "    ".repeat(Math.max(0, lists.length - 1)) + (list?.ordered ? `${list.n++}. ` : "• ");
      }
    }
  }
  return merge(spans);
}

/** Joins neighbours that look the same. */
function merge(spans: Span[]): Span[] {
  const merged: Span[] = [];
  for (const s of spans) {
    const last = merged[merged.length - 1];
    if (last && last.bold === s.bold && last.href === s.href) last.text += s.text;
    else merged.push({ ...s });
  }
  return merged;
}
