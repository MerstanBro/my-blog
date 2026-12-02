/**
 * Arabic & classical poetry blocks.
 *
 * In a post (```شعر or ```poetry):
 *
 *   ```شعر
 *   طَابَ لِي خَلْعُ عِذَارِي
 *   فِي هَوَى الْبَدْرِ الْتَّمَامْ
 *   ```
 *
 * Supports:
 * - Paired consecutive lines (auto-paired into صدر / عجز bayts for Arabic stanzas with even line counts)
 * - Explicit hemistich separators on one line: `...`, `…`, `|`, `==`, `::`, `//`, `***`
 * - Blank lines between stanzas
 * - Optional metadata lines: title/عنوان, poet/author/الشاعر, meter/البحر, style/النمط (free/حر),
 *   or a trailing `— Attribution` line.
 */
import { ARABIC_RE } from "./quran.js";

const POEM_LANGS = new Set(["poetry", "poem", "verse", "shiir", "bayt", "شعر", "قصيدة", "أبيات"]);

const META_RE = /^(title|عنوان|poet|author|الشاعر|قائل|meter|البحر|style|mode|النمط)\s*[:：]\s*(.+)$/i;
const ATTR_RE = /^(?:—|–|―|--)\s*(.+)$/;
const SPLIT_RE = /\s*(?:\.{3,}|…|\*{3}|\|\|?|==|::|\/\/)\s*/;

function escapeHtml(value = "") {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

export function isPoemLanguage(language = "") {
  const raw = String(language || "").trim();
  if (!raw) return false;
  const lower = raw.toLowerCase();
  if (POEM_LANGS.has(lower)) return true;
  try {
    return POEM_LANGS.has(decodeURIComponent(raw).toLowerCase());
  } catch {
    return false;
  }
}

export function parsePoemBlock(raw = "") {
  const lines = String(raw).replace(/\r\n?/g, "\n").split("\n");
  const meta = { title: "", poet: "", meter: "", style: "classical" };
  const bodyLines = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      bodyLines.push("");
      continue;
    }
    const metaMatch = META_RE.exec(trimmed);
    if (metaMatch) {
      const key = metaMatch[1].toLowerCase();
      const val = metaMatch[2].trim();
      if (key === "title" || key === "عنوان") meta.title = val;
      else if (key === "poet" || key === "author" || key === "الشاعر" || key === "قائل") meta.poet = val;
      else if (key === "meter" || key === "البحر") meta.meter = val;
      else if (key === "style" || key === "mode" || key === "النمط") {
        if (/^(free|single|حر|تفعيلة)$/i.test(val)) meta.style = "free";
      }
      continue;
    }
    bodyLines.push(trimmed);
  }

  // Strip trailing empty lines, then check for a trailing "— Poet" attribution line.
  while (bodyLines.length && !bodyLines.at(-1)) bodyLines.pop();
  while (bodyLines.length && !bodyLines[0]) bodyLines.shift();

  if (bodyLines.length > 1) {
    const attr = ATTR_RE.exec(bodyLines.at(-1));
    if (attr && !meta.poet) {
      meta.poet = attr[1].trim();
      bodyLines.pop();
      while (bodyLines.length && !bodyLines.at(-1)) bodyLines.pop();
    }
  }

  // Split into stanzas separated by blank lines.
  const rawStanzas = [];
  let current = [];
  for (const line of bodyLines) {
    if (!line) {
      if (current.length) {
        rawStanzas.push(current);
        current = [];
      }
    } else {
      current.push(line);
    }
  }
  if (current.length) rawStanzas.push(current);

  const isArabic = ARABIC_RE.test(bodyLines.join(" "));

  const stanzas = rawStanzas.map((stanzaLines) => {
    const hasExplicitSplit = stanzaLines.some((line) => SPLIT_RE.test(line));
    if (hasExplicitSplit) {
      return stanzaLines.map((line) => {
        if (SPLIT_RE.test(line)) {
          const parts = line.split(SPLIT_RE);
          return { sadr: parts[0].trim(), ajuz: parts.slice(1).join(" ").trim() };
        }
        return { sadr: line, ajuz: "" };
      });
    }

    if (meta.style !== "free" && isArabic && stanzaLines.length >= 2 && stanzaLines.length % 2 === 0) {
      const bayts = [];
      for (let i = 0; i < stanzaLines.length; i += 2) {
        bayts.push({ sadr: stanzaLines[i], ajuz: stanzaLines[i + 1] });
      }
      return bayts;
    }

    return stanzaLines.map((line) => ({ sadr: line, ajuz: "" }));
  });

  return { ...meta, isArabic, stanzas };
}

export function renderPoemBlock(raw = "", { rtl = false } = {}) {
  const poem = parsePoemBlock(raw);
  const isRtl = poem.isArabic || rtl;
  const dirAttr = isRtl ? ' lang="ar" dir="rtl"' : "";
  const copyLabel = isRtl ? "نسخ" : "Copy";
  const copyAria = isRtl ? "نسخ القصيدة" : "Copy poem";

  const headerHtml = poem.title
    ? `<header class="poem-head"><p class="poem-title">${escapeHtml(poem.title)}</p></header>`
    : "";

  const stanzasHtml = poem.stanzas
    .map((stanza) => {
      const rows = stanza
        .map(({ sadr, ajuz }) => {
          if (!ajuz) {
            return `<div class="bayt bayt-single"><span class="sadr">${escapeHtml(sadr)}</span></div>`;
          }
          return `<div class="bayt"><span class="sadr">${escapeHtml(sadr)}</span><span class="bayt-sep" aria-hidden="true">✦</span><span class="ajuz">${escapeHtml(ajuz)}</span></div>`;
        })
        .join("");
      return `<div class="poem-stanza">${rows}</div>`;
    })
    .join("");

  const metaParts = [];
  if (poem.poet) metaParts.push(`<span class="poem-poet">${escapeHtml(poem.poet)}</span>`);
  if (poem.meter) metaParts.push(`<span class="poem-meter">${escapeHtml(poem.meter)}</span>`);
  const footerHtml = metaParts.length
    ? `<figcaption class="poem-meta">${metaParts.join("")}</figcaption>`
    : "";

  const html = `<figure class="poem-card${poem.style === "free" ? " is-free" : ""}" data-poem-card${dirAttr}>
    <button type="button" class="poem-copy" data-copy-poem data-label="${copyLabel}" aria-label="${copyAria}">${copyLabel}</button>
    ${headerHtml}
    <div class="poem-body">${stanzasHtml}</div>
    ${footerHtml}
  </figure>`;

  return { ok: poem.stanzas.length > 0, html };
}
