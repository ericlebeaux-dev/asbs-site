import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const home = fs.readFileSync("index.html", "utf8");
const intake = fs.readFileSync("intake.html", "utf8");
const forms = fs.readFileSync("assets/js/forms.js", "utf8");
const interact = fs.readFileSync("assets/js/interact.js", "utf8");
const css = fs.readFileSync("assets/css/site.css", "utf8");

test("the home picker uses existing services and prefills a real intake topic", () => {
  assert.match(home, /What do you need help with\?/);
  assert.match(home, /Pick the one closest to where you are\./);
  assert.match(home, /role="radiogroup"/);
  const choices = [...home.matchAll(/data-choice="([^"]+)"/g)].map((match) => match[1]);
  assert.deepEqual(choices, ["growth", "readiness", "government", "commercial", "pursue"]);
  for (const topic of ["operations", "supply-chain", "contracting-readiness", "procurement-consulting"]) {
    assert.match(home, new RegExp(`href="intake\\.html\\?topic=${topic}"[^>]*>Request a free consultation`));
    assert.match(intake, new RegExp(`<option value="${topic}">`));
  }
  assert.match(forms, /params\.get\("topic"\)/);
  assert.match(forms, /select\.value = resolved/);
  assert.match(forms, /function resolveTopic/);
  assert.equal(home.includes("href=\"intake.html?topic=pursue\""), false);
});

test("the roadmap is a keyboard tablist and keeps the phase 3 limit", () => {
  assert.match(home, /role="tablist"/);
  assert.match(home, /id="phase-90-panel"[\s\S]*No award is guaranteed/);
  assert.match(home, /The 30\/60\/90 roadmap is part of a paid consulting engagement/);
  assert.match(home, /The initial consultation is free/);
  assert.equal(home.includes("free or paid"), false);
  assert.equal(home.includes("free giveaway"), false);
  assert.match(interact, /ArrowRight/);
  assert.match(interact, /aria-selected/);
  assert.match(css, /roadmap-line-fill/);
  assert.match(css, /prefers-reduced-motion/);
});

test("the self-check stays on the page and the FAQ uses existing answers", () => {
  assert.match(home, /Are you ready to pursue government contracts\?/);
  assert.match(home, /Five yes-or-no questions about SAM registration, NAICS and set-aside fit, mandatory references, insurance and bonding, and the deadline\./);
  assert.match(home, /This is a self-check, not advice/);
  assert.match(home, /<h2>Common questions<\/h2>/);
  assert.match(interact, /Areas to work on:/);
  assert.match(interact, /SAM UEI and CAGE/);
  assert.equal(home.includes("already described"), false);
  assert.equal(home.includes("from this site"), false);
  assert.equal(interact.includes("already described"), false);
  assert.equal((home.match(/<fieldset>/g) || []).length, 5);
  assert.match(home, /data-self-check-run/);
  assert.match(home, /onsubmit="return false"/);
  for (const name of ["sam", "naics", "references", "bonding", "deadline"]) {
    assert.match(home, new RegExp(`name="${name}"`));
  }
  assert.equal((home.match(/<details>/g) || []).length >= 4, true);
  assert.match(home, /Is the consultation free\?/);
  assert.equal(/localStorage|sessionStorage|fetch\(|sendBeacon|XMLHttpRequest/.test(interact), false);
  assert.match(home, /class="mobile-consult"/);
  assert.match(css, /\.mobile-consult/);
});
