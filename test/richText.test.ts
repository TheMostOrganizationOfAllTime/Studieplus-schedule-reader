import assert from "node:assert/strict";
import { test } from "node:test";
import { richText } from "../lib/richText.ts";

const plain = (html: string) => richText(html).map((s) => s.text).join("");

test("text, bold and links are kept", () => {
  assert.deepEqual(richText('<p>Læs <b>hele</b> <a href="https://x.dk/?a=1&amp;b=2">kap. 1</a>.</p>'), [
    { text: "Læs " },
    { text: "hele", bold: true },
    { text: " " },
    { text: "kap. 1", href: "https://x.dk/?a=1&b=2" },
    { text: "." },
  ]);
  assert.deepEqual(richText('<a href="javascript:alert(1)">x</a>'), [{ text: "x" }]);
});

test("paragraphs, lists and tables become lines", () => {
  assert.equal(plain("<p>A</p>\n<p>B<br>C</p><div>D</div><div><br></div><div>E</div>"), "A\n\nB\nC\n\nD\n\nE");
  assert.equal(
    plain('<ol start="3"><li>a</li><li>b<ul><li>c</li></ul></li></ol><p>d</p>'),
    "3. a\n4. b\n    • c\n\nd",
  );
  assert.equal(plain("<table><tr><td>a</td><td>b</td></tr><tr><td>c</td></tr></table>"), "a  |  b\nc");
});

test("leftovers from Word and unusual input do no harm", () => {
  assert.equal(plain("<style>p{}</style><!-- x --><span>·&nbsp;&nbsp;&nbsp; </span><span>Intro</span>"), "· Intro");
  assert.equal(plain("1 < 2 &aelig;&#248;&#xe5; &ukendt; &#0;"), "1 < 2 æøå &ukendt;");
  assert.deepEqual(richText(""), []);
  assert.deepEqual(richText("<div>&nbsp;</div>"), []);
});
