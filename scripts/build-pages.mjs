import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const dist = path.join(root, "dist");
const skip = new Set([
  "dist",
  "node_modules",
  "server",
  "test",
  "docs",
  "scripts",
  "functions",
  "data",
  ".git",
  ".github",
  ".wrangler",
  "_private",
]);

fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });

for (const name of fs.readdirSync(root)) {
  if (skip.has(name) || name.startsWith(".")) continue;
  if (name === "package.json" || name === "package-lock.json" || name === "render.yaml" || name === "wrangler.toml") continue;
  copy(path.join(root, name), path.join(dist, name));
}

fs.writeFileSync(path.join(dist, "_routes.json"), JSON.stringify({
  version: 1,
  include: ["/api/*", "/healthz", "/dashboard.html", "/command.html", "/poc/onboarding"],
  exclude: [],
}, null, 2));

fs.writeFileSync(path.join(dist, "_headers"), `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  X-Frame-Options: DENY
  Permissions-Policy: camera=(), microphone=(), geolocation=()
`);

const naics = JSON.parse(fs.readFileSync(path.join(root, "assets", "codes", "naics-2022.json"), "utf8"));
fs.writeFileSync(path.join(root, "server", "naics-data.js"), `export default ${JSON.stringify(naics)};\n`);

const privateDir = path.join(root, "functions", "_lib");
fs.mkdirSync(privateDir, { recursive: true });
const dashboard = fs.readFileSync(path.join(root, "_private", "dashboard.html"), "utf8");
const command = fs.readFileSync(path.join(root, "_private", "command.html"), "utf8");
fs.writeFileSync(
  path.join(privateDir, "private-html.js"),
  `export const PRIVATE_PAGES = ${JSON.stringify({ "dashboard.html": dashboard, "command.html": command })};\n`,
);

function copy(from, to) {
  const stat = fs.statSync(from);
  if (stat.isDirectory()) {
    fs.mkdirSync(to, { recursive: true });
    for (const name of fs.readdirSync(from)) copy(path.join(from, name), path.join(to, name));
    return;
  }
  fs.copyFileSync(from, to);
}
