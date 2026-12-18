import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const web = path.join(root, "web");
const read = (p) => readFileSync(path.join(root, p), "utf8");
const manifest = JSON.parse(read("web/manifest.webmanifest"));
const mobileApp = JSON.parse(read("mobile/app.json"));

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".git") continue;
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}
const rel = (f) => path.relative(root, f).split(path.sep).join("/");
const textFiles = () => walk(root).filter((f) => !/\.(png|jpg|jpeg|zip|ico)$/.test(f));

function pngSize(file) {
  const b = readFileSync(file);
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

test("manifest is installable and uses relative paths", () => {
  assert.equal(manifest.start_url, "./");
  assert.equal(manifest.scope, "./");
  assert.equal(manifest.display, "standalone");
  const sizes = manifest.icons.map((i) => i.sizes);
  assert.ok(sizes.includes("192x192") && sizes.includes("512x512"));
  for (const icon of manifest.icons) {
    assert.ok(!icon.src.startsWith("/"), "icon path must be relative: " + icon.src);
    assert.ok(existsSync(path.join(web, icon.src)), icon.src + " should exist");
  }
});

test("PNG icons have the required pixel sizes", () => {
  assert.deepEqual(pngSize(path.join(web, "icons/icon-192.png")), { width: 192, height: 192 });
  assert.deepEqual(pngSize(path.join(web, "icons/icon-512.png")), { width: 512, height: 512 });
  assert.deepEqual(pngSize(path.join(root, "mobile/assets/icon.png")), { width: 512, height: 512 });
});

test("service worker precaches files that exist", () => {
  const sw = read("web/sw.js");
  const list = sw.match(/const SHELL = \[([\s\S]*?)\]/)[1].match(/"([^"]+)"/g).map((s) => s.slice(1, -1));
  assert.ok(list.length >= 10);
  for (const p of list.filter((x) => x !== "./")) assert.ok(existsSync(path.join(web, p)), p + " should exist in web/");
});

test("web files use only relative local asset paths and zero external CDNs", () => {
  const html = read("web/index.html");
  const refs = Array.from(html.matchAll(/(?:href|src)="([^"#]+)"/g)).map((m) => m[1]);
  for (const r of refs) {
    assert.ok(!r.startsWith("/"), r + " must be relative");
    assert.ok(!r.startsWith("http"), r + " must not depend on an external CDN");
    assert.ok(existsSync(path.join(web, r)), r + " should exist");
  }
  for (const f of ["web/css/styles.css", "web/js/app.js", "web/sw.js"]) {
    assert.ok(!/https?:\/\/(cdn|unpkg|fonts\.googleapis|cdnjs)/i.test(read(f)), f + " references a CDN");
  }
  const app = read("web/js/app.js");
  for (const m of app.matchAll(/fetchJson\("([^"]+)"/g)) assert.ok(!m[1].startsWith("/"), "fetch path must be relative");
});

test("author credit appears only in the allowed manifests, hidden comments, and this test", () => {
  const credit = ["Made", "by", "Farbod", "Yekta."].join(" ");
  assert.ok(manifest.description.endsWith(credit), "web manifest description must end with credit");
  assert.ok(mobileApp.expo.description.endsWith(credit), "mobile app.json description must end with credit");
  assert.ok(read("web/index.html").includes("<!-- " + credit + " -->"), "index.html hidden comment");
  for (const f of ["web/js/app.js", "api/server.js", "mobile/App.js"]) {
    assert.ok(read(f).includes("// " + credit), f + " hidden comment");
  }
  const allowed = new Set([
    "web/manifest.webmanifest",
    "mobile/app.json",
    "web/index.html",
    "web/js/app.js",
    "api/server.js",
    "mobile/App.js",
    "tests/pwa.test.mjs",
    "web/js/pro-gate.js",
  ]);
  const hits = [];
  for (const f of textFiles()) {
    if (/Farbod|Yekta/i.test(readFileSync(f, "utf8"))) hits.push(rel(f));
  }
  for (const h of hits) assert.ok(allowed.has(h), "unexpected name reference in " + h);
  for (const a of allowed) assert.ok(hits.includes(a), "expected credit in " + a);
});

test("credit is never visible in README, LICENSE, package files, or rendered markup text", () => {
  for (const f of ["README.md", "LICENSE", "package.json", "mobile/package.json"]) {
    assert.ok(!/Farbod|Yekta/i.test(read(f)), f + " must not mention the personal name");
  }
  assert.ok(read("LICENSE").includes("Copyright (c) 2026 ClayFolks"));
  const html = read("web/index.html");
  const visible = html.replace(/<!--[\s\S]*?-->/g, "");
  assert.ok(!/Farbod|Yekta/i.test(visible), "visible HTML must not show the personal name");
  assert.ok(html.includes("ClayFolks"), "footer credits ClayFolks");
  const app = read("web/js/app.js").replace(/\/\/.*$/gm, "");
  assert.ok(!/Farbod|Yekta/i.test(app), "app.js must not render the personal name");
  assert.ok(!/Farbod|Yekta/i.test(read("mobile/App.js").replace(/\/\/.*$/gm, "")));
});

test("no forbidden topics or secrets anywhere in the project", () => {
  const forbidden = [
    new RegExp("isl" + "am", "i"),
    new RegExp("mus" + "lim", "i"),
    new RegExp("rama" + "dan", "i"),
    new RegExp("sher" + "iff", "i"),
    new RegExp("po" + "lice", "i"),
    new RegExp("acad" + "emy", "i"),
    new RegExp("face" + "book", "i"),
    new RegExp("\\bM" + "eta\\b"),
    new RegExp("(api[_-]?key|secret|pass" + "word)\\s*[:=]\\s*['\"][^'\"]{6,}", "i"),
    new RegExp("gh" + "[pousr]_[A-Za-z0-9]{20,}"),
  ];
  for (const f of textFiles()) {
    const content = readFileSync(f, "utf8");
    for (const re of forbidden) assert.ok(!re.test(content), rel(f) + " matches forbidden pattern " + re);
  }
});

test("required project files exist", () => {
  for (const f of [
    "README.md", "LICENSE", ".gitignore", ".github/workflows/pages.yml", "api/server.js", "scripts/sync-data.mjs",
    "web/index.html", "web/sw.js", "web/manifest.webmanifest", "mobile/App.js", "mobile/app.json", "mobile/babel.config.js",
    "mobile/package.json", "mobile/src/scanner.js",
  ]) assert.ok(existsSync(path.join(root, f)), f + " missing");
  const wf = read(".github/workflows/pages.yml");
  assert.ok(wf.includes("npm test") && wf.includes("path: web"));
});
