/**
 * Lease Red-Flag Lab REST API.
 * Serves clause, sample, and checklist JSON resources plus lease scanning.
 * Also hosts the static /web PWA when run via "npm start".
 */
// Made by Farbod Yekta.
import express from "express";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { scanLease, filterClauses, addFees, buildCounterEmail, CATEGORIES } from "../web/js/scanner.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
export const MAX_TEXT_LENGTH = 60000;

export function loadData(dir) {
  const base = dir || path.join(root, "data");
  const read = (name) => JSON.parse(readFileSync(path.join(base, name + ".json"), "utf8"));
  return {
    clauses: read("clauses"),
    samples: read("samples"),
    checklist: read("checklist"),
  };
}

class HttpError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function createApp(options) {
  const opts = options || {};
  const db = opts.data || loadData();
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "256kb" }));

  app.use("/api", (req, res, next) => {
    res.set("Access-Control-Allow-Origin", "*");
    res.set("Access-Control-Allow-Headers", "Content-Type");
    res.set("Cache-Control", "no-store");
    if (req.method === "OPTIONS") return res.sendStatus(204);
    next();
  });

  app.get("/api/health", (req, res) => {
    res.json({
      ok: true,
      service: "lease-red-flag-lab",
      clauses: db.clauses.length,
      samples: db.samples.length,
      categories: CATEGORIES,
    });
  });

  app.get("/api/clauses", (req, res) => {
    const list = filterClauses(db.clauses, {
      category: req.query.category,
      severity: req.query.severity,
      q: req.query.q,
    });
    res.json({ count: list.length, clauses: list });
  });

  app.get("/api/clauses/:id", (req, res, next) => {
    const clause = db.clauses.find((c) => c.id === String(req.params.id).toLowerCase());
    if (!clause) return next(new HttpError(404, "not_found", "Unknown clause: " + req.params.id));
    res.json(clause);
  });

  app.get("/api/samples", (req, res) => {
    res.json({ count: db.samples.length, samples: db.samples });
  });

  app.get("/api/samples/:id", (req, res, next) => {
    const sample = db.samples.find((s) => s.id === String(req.params.id).toLowerCase());
    if (!sample) return next(new HttpError(404, "not_found", "Unknown sample: " + req.params.id));
    res.json(sample);
  });

  app.get("/api/checklist", (req, res) => {
    res.json(db.checklist);
  });

  function runScan(req, res, next) {
    try {
      let text = req.body && typeof req.body.text === "string" ? req.body.text : undefined;
      const sampleId = (req.body && req.body.sampleId) || req.query.sampleId;
      if (text === undefined && typeof req.query.text === "string") text = req.query.text;
      if (text === undefined && sampleId) {
        const sample = db.samples.find((s) => s.id === String(sampleId).toLowerCase());
        if (!sample) throw new HttpError(404, "not_found", "Unknown sample: " + sampleId);
        text = sample.text;
      }
      if (typeof text !== "string" || text.trim() === "") {
        throw new HttpError(400, "bad_request", "Provide lease text in 'text' or a 'sampleId'.");
      }
      if (text.length > MAX_TEXT_LENGTH) {
        throw new HttpError(413, "too_large", "Lease text is limited to " + MAX_TEXT_LENGTH + " characters.");
      }
      const result = scanLease(text, db.clauses);
      const email = buildCounterEmail(result.flags, {
        landlordName: (req.body && req.body.landlordName) || undefined,
        unit: (req.body && req.body.unit) || undefined,
      });
      res.json(Object.assign({ sampleId: sampleId || null, counterEmail: email }, result));
    } catch (err) {
      next(err);
    }
  }

  app.post("/api/scan", runScan);
  app.get("/api/scan", runScan);

  app.post("/api/fees", (req, res, next) => {
    try {
      const body = req.body || {};
      if (body.baseRent !== undefined && (!Number.isFinite(Number(body.baseRent)) || Number(body.baseRent) < 0)) {
        throw new HttpError(400, "bad_request", "baseRent must be a non-negative number");
      }
      if (body.fees !== undefined && !Array.isArray(body.fees)) {
        throw new HttpError(400, "bad_request", "fees must be an array");
      }
      res.json(addFees(body.baseRent, body.fees || db.checklist.defaultFees));
    } catch (err) {
      next(err);
    }
  });

  app.use("/api", (req, res) => {
    res.status(404).json({ error: "not_found", message: "Unknown API route: " + req.method + " " + req.path });
  });

  app.use((err, req, res, _next) => {
    const status = err instanceof HttpError ? err.status : err.type === "entity.parse.failed" ? 400 : err.status || 500;
    res.status(status).json({
      error: err.code || (status === 400 ? "bad_request" : "internal_error"),
      message: status === 400 && err.type === "entity.parse.failed" ? "Invalid JSON body" : err.message || "Unexpected server error",
    });
  });

  app.use(express.static(path.join(root, "web")));
  return app;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3000);
  const app = createApp();
  app.listen(port, () => {
    console.log("Lease Red-Flag Lab running at http://localhost:" + port);
  });
}
