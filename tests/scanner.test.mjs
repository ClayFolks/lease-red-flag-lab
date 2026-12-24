import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  scanLease,
  severityBreakdown,
  formatPrintableReport,
  computeRiskScore,
  riskLevel,
  filterClauses,
  addFees,
  buildCounterEmail,
  normalizeWithMap,
  SEVERITY_WEIGHTS,
} from "../web/js/scanner.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const clauses = JSON.parse(readFileSync(path.join(root, "data/clauses.json"), "utf8"));
const samples = JSON.parse(readFileSync(path.join(root, "data/samples.json"), "utf8"));
const sample = (id) => samples.find((s) => s.id === id);

test("scanner flags known traps in the downtown high-rise sample", () => {
  const r = scanLease(sample("downtown-highrise").text, clauses);
  const ids = r.flags.map((f) => f.clauseId);
  for (const id of ["late-fee-excessive", "nonrefundable-admin-fee", "auto-renewal-trap", "mandatory-valet-trash", "no-grace-period"]) {
    assert.ok(ids.includes(id), "expected flag " + id);
  }
  assert.equal(r.level, "High risk");
  assert.equal(r.flags[0].severity, "High", "flags are sorted with High first");
});

test("balanced baseline lease produces no flags and score 0", () => {
  const r = scanLease(sample("tenant-friendly-baseline").text, clauses);
  assert.equal(r.flagCount, 0);
  assert.equal(r.score, 0);
  assert.equal(r.level, "No flags found");
});

test("every clause detects its own example wording", () => {
  for (const c of clauses) {
    const r = scanLease(c.looksLike, clauses);
    assert.ok(r.flags.some((f) => f.clauseId === c.id), c.id + " should match its own example");
  }
});

test("matching ignores case, curly apostrophes, and line breaks", () => {
  const text = "LANDLORD MAY ENTER THE PREMISES\nAT ANY TIME WITHOUT PRIOR NOTICE.";
  assert.ok(scanLease(text, clauses).flags.some((f) => f.clauseId === "entry-without-notice"));
  const curly = "Tenant accepts the premises in as-is condition and waives any warranty of habitability.";
  assert.ok(scanLease(curly, clauses).flags.some((f) => f.clauseId === "habitability-waiver"));
  const curlyQuote = "Landlord\u2019s entry: landlord may enter the premises at any time.";
  assert.ok(scanLease(curlyQuote, clauses).flags.some((f) => f.clauseId === "entry-without-notice"));
});

test("empty or missing text is handled safely", () => {
  for (const t of ["", "   \n ", null, undefined]) {
    const r = scanLease(t, clauses);
    assert.equal(r.score, 0);
    assert.equal(r.flagCount, 0);
  }
});

test("highlight segments reconstruct the original text and map to flags", () => {
  const text = sample("private-landlord-duplex").text;
  const r = scanLease(text, clauses);
  assert.equal(r.segments.map((s) => s.text).join(""), text);
  const highlighted = r.segments.filter((s) => s.highlight);
  assert.ok(highlighted.length >= r.flagCount - 1);
  for (const h of highlighted) assert.ok(r.flags.some((f) => f.clauseId === h.clauseId));
  for (const f of r.flags) assert.equal(text.slice(f.spans[0].start, f.spans[0].end), f.excerpt);
});

test("normalizeWithMap keeps an index map back to the source", () => {
  const { text, map } = normalizeWithMap("a  b\n\nc");
  assert.equal(text, "a b c");
  assert.equal(map.length, text.length);
});

test("risk score math: weights, repeat bonus, and 100 cap", () => {
  assert.deepEqual(SEVERITY_WEIGHTS, { High: 18, Medium: 9, Watch: 4 });
  assert.equal(computeRiskScore([]), 0);
  assert.equal(computeRiskScore([{ clause: { severity: "High" }, spans: [{}] }]), 18);
  assert.equal(computeRiskScore([{ clause: { severity: "Medium" }, spans: [{}] }, { clause: { severity: "Watch" }, spans: [{}] }]), 13);
  // repeat bonus is 15% of weight per extra occurrence, capped at 2 extras
  assert.equal(computeRiskScore([{ clause: { severity: "High" }, spans: [{}, {}] }]), 21);
  assert.equal(computeRiskScore([{ clause: { severity: "High" }, spans: [{}, {}, {}, {}, {}] }]), 24);
  const many = Array.from({ length: 10 }, () => ({ clause: { severity: "High" }, spans: [{}] }));
  assert.equal(computeRiskScore(many), 100);
  assert.equal(riskLevel(0).label, "No flags found");
  assert.equal(riskLevel(10).label, "Low risk");
  assert.equal(riskLevel(30).label, "Moderate risk");
  assert.equal(riskLevel(50).label, "Elevated risk");
  assert.equal(riskLevel(90).label, "High risk");
});

test("sample scores are ordered sensibly", () => {
  const score = (id) => scanLease(sample(id).text, clauses).score;
  assert.ok(score("downtown-highrise") > score("tenant-friendly-baseline"));
  assert.ok(score("student-shared-house") >= 45);
  for (const s of samples) {
    const v = score(s.id);
    assert.ok(v >= 0 && v <= 100);
  }
});

test("clause library filtering by category, severity, and search", () => {
  assert.equal(filterClauses(clauses, {}).length, clauses.length);
  const dep = filterClauses(clauses, { category: "Security Deposit" });
  assert.ok(dep.length >= 5 && dep.every((c) => c.category === "Security Deposit"));
  const high = filterClauses(clauses, { severity: "High" });
  assert.ok(high.every((c) => c.severity === "High"));
  const q = filterClauses(clauses, { q: "auto renewal" });
  assert.ok(q.some((c) => c.id === "auto-renewal-trap"));
  assert.equal(filterClauses(clauses, { q: "zzzz-no-match" }).length, 0);
});

test("hidden monthly cost adder math", () => {
  const fees = [
    { id: "trash", label: "Trash", amount: 35 },
    { id: "amenity", label: "Amenity", amount: 50 },
    { id: "pest", label: "Pest", amount: 8 },
    { id: "parking", label: "Parking", amount: 125 },
    { id: "pet", label: "Pet rent", amount: 40, enabled: false },
  ];
  const t = addFees(1850, fees);
  assert.equal(t.junkFees, 218);
  assert.equal(t.monthlyTotal, 2068);
  assert.equal(t.annualTotal, 24816);
  assert.equal(t.annualJunkFees, 2616);
  assert.equal(t.markupPct, 11.8);
  assert.equal(addFees(-50, [{ amount: -10 }]).monthlyTotal, 0);
  assert.equal(addFees("abc", []).markupPct, 0);
  assert.equal(addFees(1000.555, [{ amount: 0.1 }]).monthlyTotal, 1000.66);
});

test("counter-email includes each flag's counter-wording", () => {
  const r = scanLease(sample("suburban-townhome").text, clauses);
  const email = buildCounterEmail(r.flags, { landlordName: "Ms. Lee", unit: "9 Birch Court" });
  assert.ok(email.startsWith("Dear Ms. Lee,"));
  assert.ok(email.includes("9 Birch Court"));
  for (const f of r.flags) assert.ok(email.includes(f.counterWording));
  assert.ok(buildCounterEmail([]).startsWith("Hello,"));
});

test("severityBreakdown and formatPrintableReport summarize detected flags", () => {
  const sample = "Tenant agrees to automatic renewal with 90 days notice and a non-refundable security deposit fee.";
  const res = scanLease(sample, clauses);
  const bd = severityBreakdown(res.flags);
  assert.equal(bd.total, res.flags.length);
  assert.equal(bd.items.length, 3);
  const report = formatPrintableReport(res, "Apt 4B");
  assert.ok(report.includes("Apt 4B"));
  assert.ok(report.includes("Risk Score:"));
});
