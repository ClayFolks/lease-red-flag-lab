import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { scanLease } from "../web/js/scanner.js";
import { TOPICS, clausesForTopic, compareAudits, memoMarkdown, memoJson, saveAudit } from "../web/js/audit.js";

const clausesRaw = JSON.parse(readFileSync(new URL("../web/data/clauses.json", import.meta.url), "utf8"));
const clauses = Array.isArray(clausesRaw) ? clausesRaw : clausesRaw.clauses;
const samplesRaw = JSON.parse(readFileSync(new URL("../web/data/samples.json", import.meta.url), "utf8"));
const samples = Array.isArray(samplesRaw) ? samplesRaw : samplesRaw.samples;

test("topic groups cover the requested clause categories", () => {
  assert.equal(TOPICS.length, 9);
  for (const topic of TOPICS) {
    assert.ok(clausesForTopic(clauses, topic.id).length > 0, topic.id);
  }
  assert.ok(clausesForTopic(clauses, "entry").some((c) => /entry/i.test(c.title)));
  assert.ok(clausesForTopic(clauses, "habitability").every((c) => !/entry without notice/i.test(c.title)));
  assert.ok(clausesForTopic(clauses, "attorney").some((c) => /attorney/i.test(c.title)));
});

test("sample lease scan scores high and finds flags", () => {
  const result = scanLease(samples[0].text, clauses);
  assert.ok(result.flagCount >= 5);
  assert.ok(result.score > 40);
  assert.ok(result.flags.every((f) => ["High", "Medium", "Watch"].includes(f.severity)));
  assert.ok(result.flags.every((f) => f.whyItHurts && f.counterWording));
});

test("comparison separates shared and unique flags", () => {
  const a = scanLease(samples[0].text, clauses);
  const b = scanLease(samples[samples.length - 1].text, clauses);
  const cmp = compareAudits(a, b);
  assert.equal(cmp.onlyLeft.length + cmp.shared.length, a.flagCount);
  assert.equal(cmp.scoreDelta, b.score - a.score);
});

test("memo exports include findings and disclaimer", () => {
  const result = scanLease(samples[0].text, clauses);
  const md = memoMarkdown(result, { label: samples[0].title, date: "2026-12-26" });
  assert.match(md, /# Lease Review Memo/);
  assert.match(md, /Suggested counter-language/);
  assert.match(md, /not legal advice|not a legal opinion/);
  const json = JSON.parse(memoJson(result, { label: samples[0].title }));
  assert.equal(json.flags.length, result.flagCount);
});

test("saved audits keep the newest first and cap the list", () => {
  let list = [];
  for (let i = 0; i < 35; i++) list = saveAudit(list, { id: "a" + i, label: "L" + i });
  assert.equal(list.length, 30);
  assert.equal(list[0].id, "a34");
});
