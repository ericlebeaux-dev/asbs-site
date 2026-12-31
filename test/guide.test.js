import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = path.resolve(".");
const htmlFiles = fs.readdirSync(root).filter((file) => file.endsWith(".html"));

function read(file) {
  return fs.readFileSync(path.join(root, file), "utf8");
}

test("public HTML pages load the GA4 tag and the guided help widget", () => {
  for (const file of htmlFiles) {
    const html = read(file);
    assert.match(html, /googletagmanager\.com\/gtag\/js\?id=G-7GLXPEMQGJ/, file);
    assert.match(html, /gtag\('config', 'G-7GLXPEMQGJ'\)/, file);
    assert.match(html, /assets\/js\/guide\.js/, file);
  }
  for (const file of ["_private/dashboard.html", "_private/command.html"]) {
    const html = fs.readFileSync(path.join(root, file), "utf8");
    assert.equal(html.includes("G-7GLXPEMQGJ"), false, file);
    assert.equal(html.includes("assets/js/guide.js"), false, file);
  }
});

test("guided help copy stays on ASBS facts and avoids banned wording", () => {
  const guide = read("assets/js/guide.js");
  const css = read("assets/css/site.css");
  assert.match(guide, /Questions\?/);
  assert.match(guide, /Consulting Services/);
  assert.match(guide, /Free Initial Consultation/);
  assert.match(guide, /Who We Serve/);
  assert.match(guide, /Contact & Office Hours/);
  assert.match(guide, /Ask a Custom Question/);
  assert.match(guide, /\(281\) 925-7980/);
  assert.match(guide, /info@americanstandardbusinesssolutions\.com/);
  assert.match(guide, /Monday to Friday, 9:00 a\.m\. to 5:00 p\.m\. CT/);
  assert.match(guide, /Texas Veteran-Owned Business \(Texas Veterans Commission verified\)/);
  assert.match(guide, /intake\.html/);
  assert.match(guide, /does not promise a reply time/);
  assert.equal(guide.includes("\u2014"), false);
  assert.equal(guide.includes("\u2013"), false);
  assert.equal(/sparkle|robot|ai-powered|elevate|seamless/i.test(guide), false);
  assert.equal(/\bEric\b|LeBeaux|Katy|minority-owned|Cash Offer|Major Bids|This App|Lone Star|Hammer N Heels/i.test(guide), false);
  assert.match(css, /\.asbs-guide/);
  assert.match(css, /flex-direction: column-reverse/);
  assert.match(css, /body:has\(\.mobile-consult\) \.asbs-guide/);
});

test("calendar event titles use a plain hyphen", () => {
  const calendar = read("server/calendar.js");
  assert.match(calendar, /ASBS free consultation - \$\{booking\.name\}/);
  assert.equal(calendar.includes("ASBS free consultation \u2014"), false);
});

test("intake hours use plain ASCII wording", () => {
  const intake = read("intake.html");
  assert.match(
    intake,
    /Office hours are Monday to Friday, 9:00 a\.m\. to 5:00 p\.m\. Central\./
  );
  assert.equal(intake.includes("\u2013"), false);
  assert.equal(intake.includes("\u2014"), false);
});
