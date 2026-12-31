import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const pages = [
  "services.html",
  "contracting-readiness.html",
  "bid-no-bid.html",
  "about.html",
  "index.html",
];

function read(file) {
  return fs.readFileSync(file, "utf8");
}

const html = Object.fromEntries(pages.map((file) => [file, read(file)]));

test("new service sections and sources are present", () => {
  for (const id of ["growth-approach", "reference"]) {
    assert.match(html["services.html"], new RegExp(`id="${id}"`));
  }
  for (const id of ["checks", "how-the-review-runs", "veteran-status", "insurance-bonding", "narrative", "government"]) {
    assert.match(html["contracting-readiness.html"], new RegExp(`id="${id}"`));
  }
  for (const id of ["anatomy", "decision-questions", "notice-types", "government", "commercial"]) {
    assert.match(html["bid-no-bid.html"], new RegExp(`id="${id}"`));
  }
  assert.equal(html["about.html"].includes("The job is planning, scheduling"), false);
  assert.equal(html["about.html"].includes("twenty years"), false);
  assert.equal(html["about.html"].includes("The discipline behind the method"), false);
  assert.match(html["about.html"], /not affiliated with or endorsed by the U\.S\. Army or the Department of Defense/);
  assert.equal(html["about.html"].includes("Army Major"), false);
  assert.equal(html["index.html"].includes("Army Major"), false);
  assert.equal(html["about.html"].includes("23 years"), false);
  assert.equal(html["index.html"].includes("23 years"), false);
  assert.match(html["index.html"], /Texas CMBL registered/);
  assert.match(html["about.html"], /Texas CMBL registered/);
  for (const file of ["services.html", "contracting-readiness.html", "bid-no-bid.html"]) {
    assert.match(html[file], /It isn't legal advice/);
    assert.match(html[file], /<h[23]>Sources<\/h[23]>/);
    assert.match(html[file], /Request a free consultation/);
    assert.match(html[file], /\(281\) 925-7980/);
  }
});

test("public dollar figures stay inside the cited set", () => {
  const allowed = new Set(["15,000", "350,000", "25,000", "150,000", "35,000", "70", "9 million", "14 million", "149"]);
  const banned = ["$199", "$249", "$349", "free or paid", "from this site", "already described", "Boots to Business", "$70 million", "$80,000"];
  for (const file of pages) {
    for (const phrase of banned) assert.equal(html[file].includes(phrase), false, `${file} ${phrase}`);
    const amounts = [...html[file].matchAll(/\$([0-9]{1,3}(?:,[0-9]{3})*(?:\s+million)?)/g)].map((match) => match[1]);
    for (const amount of amounts) assert.equal(allowed.has(amount), true, `${file} $${amount}`);
  }
});
