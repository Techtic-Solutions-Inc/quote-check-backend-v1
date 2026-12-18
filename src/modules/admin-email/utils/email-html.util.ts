import * as sanitizeHtml from "sanitize-html";

/**
 * The composer is a rich-text editor, so admins send HTML. It is cleaned on
 * the server before it is stored or sent: scripts, event handlers, forms,
 * iframes and non-http(s) URLs (javascript:, data:) are removed.
 */

const ALLOWED_TAGS = [
  "p",
  "br",
  "div",
  "span",
  "b",
  "strong",
  "i",
  "em",
  "u",
  "s",
  "strike",
  "del",
  "sub",
  "sup",
  "small",
  "font",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "ul",
  "ol",
  "li",
  "blockquote",
  "pre",
  "code",
  "hr",
  "a",
  "img",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "th",
  "td",
  "caption",
  "colgroup",
  "col",
];

const SAFE_LENGTH = /^-?\d+(\.\d+)?(px|pt|em|rem|%)?$/;
const SAFE_BOX = /^(-?\d+(\.\d+)?(px|pt|em|rem|%)?\s*){1,4}$/;
const SAFE_COLOR =
  /^(#[0-9a-f]{3,8}|rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*(0|1|0?\.\d+)\s*)?\)|[a-z]{3,20})$/i;
const SAFE_BORDER = /^[\w\s#().,%-]{1,60}$/;

const SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: ALLOWED_TAGS,
  allowedAttributes: {
    a: ["href", "title", "target", "rel"],
    img: ["src", "alt", "title", "width", "height"],
    td: ["colspan", "rowspan", "align", "valign", "width"],
    th: ["colspan", "rowspan", "align", "valign", "width"],
    table: ["border", "cellpadding", "cellspacing", "width", "align"],
    col: ["span", "width"],
    font: ["color", "size", "face"],
    "*": ["style", "align"],
  },
  allowedSchemes: ["http", "https", "mailto", "tel"],
  allowedSchemesByTag: { img: ["https", "http"] },
  allowedSchemesAppliedToAttributes: ["href", "src"],
  allowProtocolRelative: false,
  allowedStyles: {
    "*": {
      color: [SAFE_COLOR],
      "background-color": [SAFE_COLOR],
      "text-align": [/^(left|right|center|justify)$/],
      "text-decoration": [/^[a-z\s-]{1,40}$/],
      "font-size": [SAFE_LENGTH],
      "font-weight": [/^(normal|bold|bolder|lighter|\d{3})$/],
      "font-style": [/^(normal|italic|oblique)$/],
      "font-family": [/^[\w\s,"'-]{1,100}$/],
      "line-height": [SAFE_LENGTH, /^normal$/],
      "vertical-align": [/^(top|middle|bottom|baseline|sub|super)$/],
      width: [SAFE_LENGTH, /^auto$/],
      height: [SAFE_LENGTH, /^auto$/],
      "max-width": [SAFE_LENGTH],
      margin: [SAFE_BOX, /^auto$/],
      "margin-left": [SAFE_LENGTH, /^auto$/],
      "margin-right": [SAFE_LENGTH, /^auto$/],
      "margin-top": [SAFE_LENGTH],
      "margin-bottom": [SAFE_LENGTH],
      padding: [SAFE_BOX],
      "padding-left": [SAFE_LENGTH],
      "padding-right": [SAFE_LENGTH],
      "padding-top": [SAFE_LENGTH],
      "padding-bottom": [SAFE_LENGTH],
      border: [SAFE_BORDER],
      "border-collapse": [/^(collapse|separate)$/],
      "list-style-type": [/^[a-z-]{1,30}$/],
    },
  },
  transformTags: {
    // Images never overflow a phone screen; if no height is set, it scales
    // with the width. Any size the admin chose is kept.
    img: (tagName, attribs) => {
      const style = (attribs.style ?? "").trim().replace(/;$/, "");
      const extra: string[] = [];
      if (!/(^|;)\s*max-width\s*:/i.test(style)) extra.push("max-width:100%");
      if (!/(^|;)\s*height\s*:/i.test(style) && !attribs.height) extra.push("height:auto");
      return {
        tagName,
        attribs: {
          ...attribs,
          style: [style, ...extra].filter(Boolean).join(";"),
        },
      };
    },
    a: (tagName, attribs) => ({
      tagName,
      attribs: {
        ...attribs,
        target: "_blank",
        rel: "noopener noreferrer",
      },
    }),
  },
  // An image whose src was removed (data:, javascript:) shows nothing; drop it.
  exclusiveFilter: (frame) => frame.tag === "img" && !frame.attribs.src,
  // Drop the contents of these as well as the tags.
  nonTextTags: ["style", "script", "textarea", "option", "noscript", "title"],
};

export function sanitizeEmailHtml(html: string): string {
  return sanitizeHtml(html ?? "", SANITIZE_OPTIONS).trim();
}

const ENTITY_MAP: Record<string, string> = {
  "&nbsp;": " ",
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&#x27;": "'",
};

/** Plain-text version of the (already sanitized) HTML, for the text/plain part. */
export function htmlToPlainText(html: string): string {
  const withBreaks = (html ?? "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|h[1-6]|tr|blockquote|pre|table)>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ");
  const stripped = sanitizeHtml(withBreaks, {
    allowedTags: [],
    allowedAttributes: {},
    nonTextTags: SANITIZE_OPTIONS.nonTextTags,
  });
  return stripped
    .replace(/&(nbsp|amp|lt|gt|quot|#39|#x27);/g, (m) => ENTITY_MAP[m] ?? m)
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** True when the sanitized HTML shows something: text or an image. */
export function hasVisibleContent(sanitizedHtml: string): boolean {
  if (/<img\s/i.test(sanitizedHtml)) return true;
  return htmlToPlainText(sanitizedHtml).replace(/\s+/g, "").length > 0;
}
