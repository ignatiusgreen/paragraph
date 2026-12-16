// Formatted note text. Only a handful of inline styles are allowed; everything else is stripped, both when a
// note is saved and again when it is shown. No imports on purpose: the tests load this file directly.

const INLINE = new Set(["b", "strong", "i", "em", "u", "s", "strike", "del"]);
const BLOCK = new Set(["div", "p"]);
const COLOR = /^(#[0-9a-f]{3}|#[0-9a-f]{6}|rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\))$/i;
const escapeText = (s: string) => s.replace(/&(?!(?:[a-z]+|#\d+|#x[0-9a-f]+);)/gi, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The colour named by a tag's `color` attribute or `style="color: …"`, if it is a plain hex or rgb() colour. */
function colorOf(attrs: string): string | null {
  const direct = attrs.match(/\bcolor\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
  const styled = attrs.match(/\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
  const fromStyle = (styled?.[1] ?? styled?.[2])?.match(/(?:^|;)\s*color\s*:\s*([^;]+)/i)?.[1];
  const value = (direct?.[1] ?? direct?.[2] ?? direct?.[3] ?? fromStyle ?? "").trim();
  return COLOR.test(value) ? value.toLowerCase().replace(/\s+/g, "") : null;
}

/**
 * Keep bold, italic, underline, strikethrough, text colour and line breaks; drop every other tag and attribute.
 * Scripts and styles go together with their contents. Text between tags is kept, with stray angle brackets escaped.
 */
export function sanitizeNoteHtml(html: string): string {
  const input = String(html ?? "").slice(0, 400_000).replace(/<(script|style|iframe|object|embed|template|noscript)\b[\s\S]*?(<\/\1\s*>|$)/gi, "").replace(/<!--[\s\S]*?(-->|$)/g, "");
  const open: string[] = [];
  let out = "";
  const re = /<\s*(\/?)\s*([a-z][a-z0-9]*)\b([^>]*)>/gi;
  let last = 0, m: RegExpExecArray | null;
  while ((m = re.exec(input))) {
    out += escapeText(input.slice(last, m.index));
    last = re.lastIndex;
    const closing = m[1] === "/", tag = m[2].toLowerCase();
    if (tag === "br") { if (!closing) out += "<br>"; continue; }
    if (INLINE.has(tag) || BLOCK.has(tag)) {
      if (!closing) { out += `<${tag}>`; open.push(tag); }
      else if (open.includes(tag)) { while (open.length) { const t = open.pop()!; out += `</${t}>`; if (t === tag) break; } }
      continue;
    }
    if (tag === "span" || tag === "font") {
      if (!closing) { const c = colorOf(m[3]); out += c ? `<span style="color:${c}">` : "<span>"; open.push("span"); }
      else if (open.includes("span")) { while (open.length) { const t = open.pop()!; out += `</${t}>`; if (t === "span") break; } }
      continue;
    }
    // any other tag is dropped; its text content stays
  }
  out += escapeText(input.slice(last));
  while (open.length) out += `</${open.pop()}>`;
  return out.replace(/<span><\/span>/g, "").trim();
}

/** Plain text turned into the same markup, for notes written before formatting existed. */
export const textToNoteHtml = (text: string) => String(text ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\r?\n/g, "<br>");

/**
 * The plain text of formatted note text: what is searched, sent to the Google Doc and returned by the assistant API.
 * Each block (div or p) is a line of its own, as the browser shows it: "Indonesia<div>Japan</div>" is two lines.
 */
export function noteHtmlToText(html: string): string {
  const EDGE = "\u0001", EMPTY = "\u0002"; // a block's start or end; an empty line's (lack of) text
  return sanitizeNoteHtml(html)
    .replace(/<(div|p)>((?:<(?!\/?(?:div|p)>)[^>]+>)*)<br>((?:<\/[^>]+>)*)<\/(div|p)>/g, `<$1>$2${EMPTY}$3</$4>`) // an empty line is one line, not two
    .replace(/<\/?(div|p)>/g, EDGE).replace(/<br>(?=(?:<(?!br>)[^>]+>)*(\u0001|$))/g, "") // a trailing <br> in a line adds nothing
    .replace(/<br>/g, "\n").replace(/<[^>]+>/g, "")
    .replace(/\u0001+/g, EDGE).replace(/^\u0001|\u0001$/g, "").replace(/\u0001/g, "\n").replace(/\u0002/g, "")
    .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&amp;/g, "&")
    .replace(/\n{4,}/g, "\n\n\n").replace(/[ \t]+\n/g, "\n").trim();
}

/** True when the markup carries any formatting at all (otherwise the plain text is enough). */
export const hasFormatting = (html: string) => /<(b|strong|i|em|u|s|strike|del)>|<span style/.test(html);
