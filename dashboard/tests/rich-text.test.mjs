// Unit tests for the note formatting sanitiser. Run with: npm test
import test from "node:test";
import assert from "node:assert/strict";
import { hasFormatting, noteHtmlToText, sanitizeNoteHtml, textToNoteHtml } from "../lib/rich-text.ts";

test("keeps bold, italic, underline, strikethrough and line breaks", () => {
  assert.equal(sanitizeNoteHtml("<b>one</b> <i>two</i> <u>three</u> <strike>four</strike><br><s>five</s> <em>six</em> <strong>seven</strong>"),
    "<b>one</b> <i>two</i> <u>three</u> <strike>four</strike><br><s>five</s> <em>six</em> <strong>seven</strong>");
});
test("keeps text colour from either a font tag or a style, and nothing else from the style", () => {
  assert.equal(sanitizeNoteHtml('<font color="#B3261E">red</font>'), '<span style="color:#b3261e">red</span>');
  assert.equal(sanitizeNoteHtml('<span style="font-size:90px; color: rgb(4, 101, 107); position:fixed">teal</span>'), '<span style="color:rgb(4,101,107)">teal</span>');
  assert.equal(sanitizeNoteHtml('<span style="color: url(javascript:alert(1))">x</span>'), "<span>x</span>");
  assert.equal(sanitizeNoteHtml('<span style="color:red;background:url(//evil)">x</span>'), "<span>x</span>");
});
test("drops scripts, handlers, links, images and frames", () => {
  assert.equal(sanitizeNoteHtml('a<script>alert(1)</script>b'), "ab");
  assert.equal(sanitizeNoteHtml('<b onclick="alert(1)" style="x">bold</b>'), "<b>bold</b>");
  assert.equal(sanitizeNoteHtml('<img src=x onerror=alert(1)>text<a href="javascript:alert(1)">link</a>'), "textlink");
  assert.equal(sanitizeNoteHtml('<iframe src="//evil"></iframe><style>*{display:none}</style>ok'), "ok");
  assert.equal(sanitizeNoteHtml('<svg><script>alert(1)</script></svg>fine'), "fine");
  for (const tricky of ["<scr<script>ipt>alert(1)</scr</script>ipt>", "<<script>script>alert(1)<</script>/script>", "<img src=x onerror=alert(1)//", "<b <script>alert(1)</script>>x</b>"]) {
    // whatever is left must not contain a live tag other than the allowed ones
    assert.ok(!/<(?!\/?(b|strong|i|em|u|s|strike|del|div|p|br|span)\b)/i.test(sanitizeNoteHtml(tricky)), `${tricky} → ${sanitizeNoteHtml(tricky)}`);
  }
  assert.ok(!/<(?!\/?(b|strong|i|em|u|s|strike|del|div|p|br|span)\b)/i.test(sanitizeNoteHtml('<math><mtext><table><mglyph><style><img src onerror=alert(1)>')));
});
test("escapes stray angle brackets and closes what was left open", () => {
  assert.equal(sanitizeNoteHtml("1 < 2 and 3 > 2"), "1 &lt; 2 and 3 &gt; 2");
  assert.equal(sanitizeNoteHtml("<b>open <i>both"), "<b>open <i>both</i></b>");
  assert.equal(sanitizeNoteHtml("stray</b> close"), "stray close");
  assert.equal(sanitizeNoteHtml("Tom &amp; Jerry &copy; R&D"), "Tom &amp; Jerry &copy; R&amp;D");
});
test("plain text round trip", () => {
  const text = "Line one\nLine <two> & three\n\nLast";
  assert.equal(noteHtmlToText(textToNoteHtml(text)), text);
  assert.equal(noteHtmlToText("<div>First</div><div><b>Second</b> line</div><div><br></div><div>Fourth</div>"), "First\nSecond line\n\nFourth");
  assert.equal(noteHtmlToText('<span style="color:#b3261e">Red</span>&nbsp;&amp; &lt;plain&gt;'), "Red & <plain>");
});
test("a first line typed before any block still ends where the next line starts", () => {
  assert.equal(noteHtmlToText("Indonesia<div>Japan</div><div>UK</div><div>China</div><div>India</div>"), "Indonesia\nJapan\nUK\nChina\nIndia");
  assert.equal(noteHtmlToText("<b>One</b><div>Two</div>Three"), "One\nTwo\nThree");
  assert.equal(noteHtmlToText("<div>A<br></div><div>B</div>"), "A\nB");
  assert.equal(noteHtmlToText("<div>A<br><br></div><div>B</div>"), "A\n\nB");
  assert.equal(noteHtmlToText("A<div><b><br></b></div><div>B</div>"), "A\n\nB");
});
test("knows whether anything is formatted", () => {
  assert.equal(hasFormatting(sanitizeNoteHtml("just<br>text")), false);
  assert.equal(hasFormatting(sanitizeNoteHtml("<div>a</div>")), false);
  assert.equal(hasFormatting(sanitizeNoteHtml("<u>a</u>")), true);
  assert.equal(hasFormatting(sanitizeNoteHtml('<font color="#04656b">a</font>')), true);
});
