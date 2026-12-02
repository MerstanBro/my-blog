import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isArabicPost, markdownHtml } from "../lib/markdown.js";
import { isPoemLanguage, parsePoemBlock, renderPoemBlock } from "../lib/poetry.js";

describe("poetry language detection and parsing", () => {
  it("recognizes Arabic and English poetry fence names", () => {
    assert.equal(isPoemLanguage("شعر"), true);
    assert.equal(isPoemLanguage("poetry"), true);
    assert.equal(isPoemLanguage("poem"), true);
    assert.equal(isPoemLanguage("قصيدة"), true);
    assert.equal(isPoemLanguage(encodeURIComponent("شعر")), true);
    assert.equal(isPoemLanguage("js"), false);
  });

  it("auto-pairs consecutive Arabic lines into صدر and عجز bayts", () => {
    const parsed = parsePoemBlock(
      [
        "طَابَ لِي خَلْعُ عِذَارِي",
        "فِي هَوَى الْبَدْرِ الْتَّمَامْ",
        "بِافْتِقَارِي وَانْكِسَارِي",
        "أَرْتَجِيْ نَيْلَ الْمَرَامْ",
      ].join("\n"),
    );
    assert.equal(parsed.isArabic, true);
    assert.equal(parsed.stanzas.length, 1);
    assert.deepEqual(parsed.stanzas[0], [
      { sadr: "طَابَ لِي خَلْعُ عِذَارِي", ajuz: "فِي هَوَى الْبَدْرِ الْتَّمَامْ" },
      { sadr: "بِافْتِقَارِي وَانْكِسَارِي", ajuz: "أَرْتَجِيْ نَيْلَ الْمَرَامْ" },
    ]);
  });

  it("splits explicit hemistich separators and reads metadata", () => {
    const parsed = parsePoemBlock(
      [
        "عنوان: طاب لي خلع عذاري",
        "البحر: مجزوء الرمل",
        "طَابَ لِي خَلْعُ عِذَارِي ... فِي هَوَى الْبَدْرِ التَّمَامْ",
        "بِافْتِقَارِي وَانْكِسَارِي | أَرْتَجِيْ نَيْلَ الْمَرَامْ",
        "— من التراث الصوفي",
      ].join("\n"),
    );
    assert.equal(parsed.title, "طاب لي خلع عذاري");
    assert.equal(parsed.meter, "مجزوء الرمل");
    assert.equal(parsed.poet, "من التراث الصوفي");
    assert.equal(parsed.stanzas[0].length, 2);
    assert.equal(parsed.stanzas[0][1].ajuz, "أَرْتَجِيْ نَيْلَ الْمَرَامْ");
  });

  it("respects free-verse mode without pairing lines", () => {
    const parsed = parsePoemBlock("style: free\nسطر أول\nسطر ثانٍ");
    assert.equal(parsed.style, "free");
    assert.deepEqual(parsed.stanzas[0], [
      { sadr: "سطر أول", ajuz: "" },
      { sadr: "سطر ثانٍ", ajuz: "" },
    ]);
  });
});

describe("poetry markdown rendering", () => {
  it("renders ```شعر fences into a styled RTL poem card and escapes HTML", () => {
    const md = "```شعر\nطَابَ لِي خَلْعُ عِذَارِي\nفِي هَوَى الْبَدْرِ الْتَّمَامْ\n```\n";
    assert.equal(isArabicPost(md), true);
    const { html } = markdownHtml(md, { rtl: true });
    assert.match(html, /class="poem-card"/);
    assert.match(html, /lang="ar" dir="rtl"/);
    assert.match(html, /class="sadr">طَابَ لِي خَلْعُ عِذَارِي<\/span>/);
    assert.match(html, /class="ajuz">فِي هَوَى الْبَدْرِ الْتَّمَامْ<\/span>/);
    assert.match(html, /data-copy-poem/);
  });

  it("escapes untrusted markup inside poetry blocks", () => {
    const { html } = renderPoemBlock("<b>سطر</b>\n<i>آخر</i>");
    assert.ok(!html.includes("<b>"));
    assert.match(html, /&lt;b&gt;سطر&lt;\/b&gt;/);
  });
});
