import { test, after } from "node:test";
import assert from "node:assert/strict";
import { createApp, loadData } from "../api/server.js";
import { scanLease } from "../web/js/scanner.js";

const db = loadData();
const server = await new Promise((resolve) => {
  const s = createApp({ data: db }).listen(0, "127.0.0.1", () => resolve(s));
});
const base = "http://127.0.0.1:" + server.address().port;
after(() => server.close());

const post = (route, body) =>
  fetch(base + route, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

test("GET /api/health returns service summary", async () => {
  const res = await fetch(base + "/api/health");
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.service, "lease-red-flag-lab");
  assert.equal(body.clauses, db.clauses.length);
  assert.equal(body.samples, 5);
});

test("GET /api/clauses supports category, severity, and search filters", async () => {
  const all = await (await fetch(base + "/api/clauses")).json();
  assert.equal(all.count, db.clauses.length);
  const fees = await (await fetch(base + "/api/clauses?category=" + encodeURIComponent("Fees & Penalties"))).json();
  assert.ok(fees.count >= 5 && fees.clauses.every((c) => c.category === "Fees & Penalties"));
  const high = await (await fetch(base + "/api/clauses?severity=High")).json();
  assert.ok(high.clauses.every((c) => c.severity === "High"));
  const q = await (await fetch(base + "/api/clauses?q=deposit")).json();
  assert.ok(q.count >= 5);
});

test("GET /api/clauses/:id returns clause or 404", async () => {
  const ok = await fetch(base + "/api/clauses/auto-renewal-trap");
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).severity, "High");
  assert.equal((await fetch(base + "/api/clauses/nope")).status, 404);
});

test("GET /api/samples and /api/checklist return data", async () => {
  const s = await (await fetch(base + "/api/samples")).json();
  assert.equal(s.count, 5);
  assert.equal((await fetch(base + "/api/samples/student-shared-house")).status, 200);
  assert.equal((await fetch(base + "/api/samples/none")).status, 404);
  const c = await (await fetch(base + "/api/checklist")).json();
  assert.ok(c.phases.length >= 3);
});

test("POST /api/scan matches the local scanner and returns a counter-email", async () => {
  const text = db.samples[0].text;
  const res = await post("/api/scan", { text });
  assert.equal(res.status, 200);
  const body = await res.json();
  const local = scanLease(text, db.clauses);
  assert.equal(body.score, local.score);
  assert.deepEqual(body.flags.map((f) => f.clauseId), local.flags.map((f) => f.clauseId));
  assert.ok(body.counterEmail.includes("Thank you"));
  assert.ok(body.disclaimer.toLowerCase().includes("not legal advice"));
});

test("GET /api/scan works with sampleId and validates errors", async () => {
  const ok = await (await fetch(base + "/api/scan?sampleId=private-landlord-duplex")).json();
  assert.equal(ok.sampleId, "private-landlord-duplex");
  assert.ok(ok.flagCount >= 5);
  assert.equal((await fetch(base + "/api/scan")).status, 400);
  assert.equal((await post("/api/scan", { text: "   " })).status, 400);
  assert.equal((await fetch(base + "/api/scan?sampleId=missing")).status, 404);
  assert.equal((await post("/api/scan", { text: "x".repeat(60001) })).status, 413);
  const bad = await fetch(base + "/api/scan", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{bad" });
  assert.equal(bad.status, 400);
});

test("POST /api/fees totals junk fees", async () => {
  const res = await post("/api/fees", { baseRent: 1500, fees: [{ amount: 25 }, { amount: 75 }] });
  const body = await res.json();
  assert.equal(body.monthlyTotal, 1600);
  assert.equal(body.annualJunkFees, 1200);
  assert.equal((await post("/api/fees", { baseRent: -1 })).status, 400);
  assert.equal((await post("/api/fees", { fees: "x" })).status, 400);
});

test("unknown API routes 404 and the static web app is served", async () => {
  assert.equal((await fetch(base + "/api/unknown")).status, 404);
  const page = await fetch(base + "/");
  assert.equal(page.status, 200);
  assert.ok((await page.text()).includes("Lease Red-Flag Lab"));
  assert.equal((await fetch(base + "/data/clauses.json")).status, 200);
});
