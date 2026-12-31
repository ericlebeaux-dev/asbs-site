import assert from "node:assert/strict";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createApp } from "../server/app.js";

const root = path.resolve(".");

function read(file) {
  return fs.readFileSync(path.join(root, file), "utf8");
}

function forbidden(text, file) {
  assert.equal(text.includes("\u2014"), false, `${file} has an em dash`);
  assert.equal(text.includes("\u2013"), false, `${file} has an en dash`);
  assert.equal(/katy/i.test(text), false, `${file} names Katy`);
  assert.equal(text.includes("(281) 954-5167"), false, `${file} has the old phone`);
  assert.equal(text.includes("832-954-6088"), false, `${file} has the personal cell`);
  assert.equal(/minority-owned|minority-led/i.test(text), false, `${file} has minority wording`);
}

test("llms.txt and ai-info publish only the approved contact facts", () => {
  const llms = read("llms.txt");
  const page = read("ai-info.html");
  for (const [file, text] of [["llms.txt", llms], ["ai-info.html", page]]) {
    forbidden(text, file);
    assert.match(text, /American Standard Business Solutions/);
    assert.doesNotMatch(text, /\bEric\b|LeBeaux/);
    assert.equal(text.includes("Army Major"), false, `${file} names a personal rank`);
    assert.equal(text.includes("23 years"), false, `${file} names a personal service length`);
    assert.match(text, /Texas Veteran-Owned Business \(Texas Veterans Commission verified\)/);
    assert.match(text, /Texas-based|based in Texas|Based/);
    assert.equal(/artificial intelligence|AI systems|for AI\b/i.test(text), false, `${file} mentions AI`);
    assert.match(text, /\(281\) 925-7980/);
    assert.match(text, /info@americanstandardbusinesssolutions.com/);
    assert.match(text, /Monday to Friday, 9:00 a\.m\. to 5:00 p\.m\. Central Time/);
    assert.match(text, /https:\/\/www\.americanstandardbusinesssolutions\.com/);
    assert.match(text, /MXEQNQLXY1G9/);
    assert.match(text, /20KS7/);
    assert.match(text, /Texas CMBL registered/);
    assert.match(text, /561210/);
    assert.match(text, /consultation is free/i);
    const amounts = [...text.matchAll(/\$([0-9][0-9,]*)/g)].map((match) => match[1]);
    for (const amount of amounts) assert.equal(amount, "149", `${file} publishes $${amount}`);
    assert.match(text, /The consultation is free\. The bid packet review is \$149\./);
    assert.equal(/guarantee(d|s)? (a |an )?(contract|award|certification|funding)/i.test(text), false, file);
  }
  assert.match(llms, /^# American Standard Business Solutions/m);
  assert.match(llms, /https:\/\/www\.americanstandardbusinesssolutions\.com\/ai-info/);
  assert.match(llms, /https:\/\/www\.americanstandardbusinesssolutions\.com\/intake\.html/);
  assert.match(page, /href="llms\.txt"/);
  assert.match(page, /href="intake\.html"/);
  assert.match(page, /assets\/css\/site\.css/);
});

test("sitemap lists ai-info and robots allows the new fact sheets", () => {
  const sitemap = read("sitemap.xml");
  const robots = read("robots.txt");
  assert.match(sitemap, /https:\/\/www\.americanstandardbusinesssolutions\.com\/ai-info</);
  assert.match(robots, /Allow: \//);
  assert.equal(robots.includes("Disallow: /llms.txt"), false);
  assert.equal(robots.includes("Disallow: /ai-info"), false);
  assert.equal(fs.existsSync(path.join(root, "llms.txt")), true);
  assert.equal(fs.existsSync(path.join(root, "ai-info.html")), true);
});

test("static preview serves llms.txt and both ai-info addresses", async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "asbs-ai-"));
  const app = createApp({
    dataDir,
    rootDir: root,
    env: {
      ASBS_ENV: "staging",
      ASBS_DASHBOARD_PASSWORD: "test-dashboard-password",
      ASBS_SESSION_SECRET: "test-session-secret",
    },
  });
  app.server.listen(0, "127.0.0.1");
  await once(app.server, "listening");
  const base = `http://127.0.0.1:${app.server.address().port}`;
  try {
    const llms = await fetch(base + "/llms.txt");
    assert.equal(llms.status, 200);
    assert.match(llms.headers.get("content-type") || "", /text\/plain/);
    assert.match(await llms.text(), /American Standard Business Solutions/);

    for (const pathname of ["/ai-info", "/ai-info.html", "/about", "/about.html"]) {
      const response = await fetch(base + pathname);
      assert.equal(response.status, 200, pathname);
      const html = await response.text();
      if (pathname.startsWith("/ai-info")) {
        assert.match(html, /Published facts about ASBS/);
        assert.match(html, /href="llms\.txt"/);
      } else {
        assert.match(html, /People, Process, Solutions, Results/);
      }
    }
  } finally {
    app.server.close();
    await once(app.server, "close");
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
});
