import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = path.resolve(".");
const publicFiles = [
  ...fs.readdirSync(root).filter((file) => file.endsWith(".html") || file === "llms.txt"),
  "bid-review/index.html",
  "unsubscribe/index.html",
  "refunds/index.html",
  "assets/js/guide.js",
  "assets/js/bid-review.js",
  "assets/css/site.css",
  "assets/css/palette.css",
];

function read(file) {
  return fs.readFileSync(path.join(root, file), "utf8");
}

test("public copy follows the standing wording, contact, font, and dash rules", () => {
  const phrase = "Texas Veteran-Owned Business (Texas Veterans Commission verified)";
  for (const file of publicFiles) {
    const text = read(file);
    assert.equal(text.includes("\u2014"), false, `${file} has an em dash`);
    assert.equal(text.includes("\u2013"), false, `${file} has an en dash`);
    assert.equal(/&mdash;|&ndash;/i.test(text), false, `${file} has a dash entity`);
    assert.equal(/katy/i.test(text), false, `${file} names Katy`);
    assert.equal(text.includes("(281) 954-5167"), false, `${file} has the old phone`);
    assert.equal(/VetHUB|VetCert|SDVOSB|minority-owned/i.test(text), false, `${file} has a banned claim`);
    assert.equal(/fonts\.googleapis|Barlow|Palatino|Segoe UI|\bInter\b/.test(text), false, `${file} uses a disallowed font`);
    assert.equal(/artificial intelligence|AI systems|for AI\b/i.test(text), false, `${file} mentions AI`);
    assert.equal(/name="generator"/i.test(text), false, `${file} has generator metadata`);
  }
  for (const file of ["index.html", "about.html", "contact.html", "ai-info.html", "llms.txt", "assets/js/guide.js"]) {
    assert.match(read(file), new RegExp(phrase.replace(/[()]/g, "\\$&")), file);
  }
  assert.match(read("assets/css/site.css"), /Garamond, Georgia, "Times New Roman", serif/);
  assert.match(read("assets/css/site.css"), /Arial, Helvetica, sans-serif/);
  assert.match(read("bid-review/index.html"), /\$149/);
  assert.match(read("bid-review/index.html"), /within 3 business days after your payment and packet come in/);
  assert.equal(read("bid-review/index.html").includes("after payment clears"), false);
  assert.match(read("terms.html"), /within 3 business days after the client's payment and bid packet come in/);
  assert.match(read("refunds/index.html"), /within 3 business days after the client's payment and bid packet come in/);
  assert.match(read("assets/js/config.js"), /https:\/\/asbs-site\.pages\.dev/);
  assert.equal(read("assets/js/config.js").includes("asbs-staging.onrender.com"), false);
  assert.equal(read("assets/js/forms.js").includes("could not reach ASBS"), false);
  assert.match(read("bid-review/index.html"), /https:\/\/www\.americanstandardbusinesssolutions\.com\//);
});
