import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CATEGORIES, SEVERITIES } from "../web/js/scanner.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => JSON.parse(readFileSync(path.join(root, p), "utf8"));
const clauses = read("data/clauses.json");

test("clauses.json has 40+ complete, unique trap clauses in valid categories", () => {
  assert.ok(clauses.length >= 40, "expected at least 40 clauses, got " + clauses.length);
  const ids = new Set();
  for (const c of clauses) {
    for (const k of ["id", "title", "category", "severity", "looksLike", "whyItHurts", "counterWording"]) {
      assert.equal(typeof c[k], "string", c.id + " missing " + k);
      assert.ok(c[k].length > 0);
    }
    assert.ok(!ids.has(c.id), "duplicate id " + c.id);
    ids.add(c.id);
    assert.ok(CATEGORIES.includes(c.category), c.id + " bad category " + c.category);
    assert.ok(SEVERITIES.includes(c.severity), c.id + " bad severity");
    assert.ok(Array.isArray(c.patterns) && c.patterns.length > 0);
    for (const p of c.patterns) assert.doesNotThrow(() => new RegExp(p, "gi"), c.id + " invalid pattern " + p);
  }
  for (const cat of CATEGORIES) assert.ok(clauses.some((c) => c.category === cat), "category missing: " + cat);
});

test("samples.json has 5 realistic sample leases", () => {
  const samples = read("data/samples.json");
  assert.equal(samples.length, 5);
  const ids = new Set(samples.map((s) => s.id));
  assert.equal(ids.size, 5);
  for (const s of samples) {
    assert.ok(s.title && s.blurb);
    assert.ok(s.text.length > 300, s.id + " sample text too short");
  }
});

test("checklist.json has phases, items, and default fees", () => {
  const cl = read("data/checklist.json");
  assert.ok(cl.phases.length >= 3);
  const ids = new Set();
  for (const p of cl.phases) {
    assert.ok(p.title && p.items.length > 0);
    for (const i of p.items) {
      assert.ok(i.id && i.label && i.detail);
      assert.ok(!ids.has(i.id), "duplicate checklist id " + i.id);
      ids.add(i.id);
    }
  }
  assert.ok(ids.size >= 15);
  assert.ok(cl.defaultFees.length >= 5);
  for (const f of cl.defaultFees) assert.ok(typeof f.amount === "number" && f.amount >= 0);
});

test("web/data, mobile/data, and the mobile scanner stay synced with canonical sources", () => {
  for (const name of ["clauses.json", "samples.json", "checklist.json"]) {
    const canon = readFileSync(path.join(root, "data", name), "utf8");
    assert.equal(readFileSync(path.join(root, "web/data", name), "utf8"), canon, "web/data/" + name + " out of sync");
    assert.equal(readFileSync(path.join(root, "mobile/data", name), "utf8"), canon, "mobile/data/" + name + " out of sync");
  }
  assert.equal(
    readFileSync(path.join(root, "mobile/src/scanner.js"), "utf8"),
    readFileSync(path.join(root, "web/js/scanner.js"), "utf8"),
    "mobile/src/scanner.js out of sync"
  );
});
