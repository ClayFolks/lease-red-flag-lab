/*
 * Lease Red-Flag Lab shared scanner engine.
 * Pure ES module used by the web PWA, the Express REST API, the React Native app
 * (copied to mobile/src/scanner.js by scripts/sync-data.mjs), and the tests.
 * Informational checklist only, not legal advice.
 */

export const SEVERITIES = ["High", "Medium", "Watch"];
export const SEVERITY_WEIGHTS = { High: 18, Medium: 9, Watch: 4 };
export const CATEGORIES = [
  "Fees & Penalties",
  "Auto-Renewal & Notice",
  "Security Deposit",
  "Repairs & Entry",
  "Subletting & Guests",
  "Liability Waivers",
];

export const DISCLAIMER =
  "Lease Red-Flag Lab is an informational checklist, not legal advice. Lease laws vary by state and city.";

/** Normalize curly quotes and whitespace while keeping a map back to original indices. */
export function normalizeWithMap(text) {
  const src = String(text == null ? "" : text);
  let out = "";
  const map = [];
  let lastSpace = false;
  for (let i = 0; i < src.length; i++) {
    let ch = src[i];
    if (ch === "\u2018" || ch === "\u2019" || ch === "\u02bc") ch = "'";
    else if (ch === "\u201c" || ch === "\u201d") ch = '"';
    else if (ch === "\u2013" || ch === "\u2014") ch = "-";
    if (/\s/.test(ch)) {
      if (lastSpace) continue;
      ch = " ";
      lastSpace = true;
    } else {
      lastSpace = false;
    }
    out += ch;
    map.push(i);
  }
  return { text: out, map };
}

function compile(pattern) {
  try {
    return new RegExp(pattern, "gi");
  } catch {
    return null;
  }
}

/** Find every clause whose patterns appear in the text. */
export function findMatches(text, clauses) {
  const { text: norm, map } = normalizeWithMap(text);
  const found = [];
  for (const clause of clauses || []) {
    const spans = [];
    for (const pattern of clause.patterns || []) {
      const re = compile(pattern);
      if (!re) continue;
      let m;
      while ((m = re.exec(norm)) !== null) {
        if (m[0].length === 0) {
          re.lastIndex++;
          continue;
        }
        const start = map[m.index];
        const endIdx = m.index + m[0].length - 1;
        const end = map[endIdx] + 1;
        spans.push({ start, end });
      }
    }
    if (spans.length === 0) continue;
    spans.sort((a, b) => a.start - b.start || b.end - a.end);
    const merged = [];
    for (const s of spans) {
      const last = merged[merged.length - 1];
      if (last && s.start <= last.end) last.end = Math.max(last.end, s.end);
      else merged.push({ start: s.start, end: s.end });
    }
    found.push({ clause, spans: merged });
  }
  return found;
}

/** Lease Risk Score 0-100 from severity counts, with a small repeat bonus capped per clause. */
export function computeRiskScore(matches) {
  let raw = 0;
  for (const m of matches || []) {
    const sev = m.clause ? m.clause.severity : m.severity;
    const weight = SEVERITY_WEIGHTS[sev] || 0;
    const occurrences = m.spans ? m.spans.length : m.occurrences || 1;
    const repeat = Math.min(Math.max(occurrences - 1, 0), 2) * Math.round(weight * 0.15);
    raw += weight + repeat;
  }
  return Math.max(0, Math.min(100, Math.round(raw)));
}

export function riskLevel(score) {
  if (score <= 0) return { label: "No flags found", tone: "clean" };
  if (score < 20) return { label: "Low risk", tone: "low" };
  if (score < 45) return { label: "Moderate risk", tone: "moderate" };
  if (score < 70) return { label: "Elevated risk", tone: "elevated" };
  return { label: "High risk", tone: "high" };
}

function severityRank(s) {
  const i = SEVERITIES.indexOf(s);
  return i === -1 ? 99 : i;
}

/** Build non-overlapping highlight segments for rendering the scanned text. */
export function buildSegments(text, flags) {
  const src = String(text || "");
  const spans = [];
  for (const f of flags) {
    for (const s of f.spans) spans.push({ start: s.start, end: s.end, severity: f.severity, clauseId: f.clauseId });
  }
  // Resolve overlaps: higher severity wins, then earlier start.
  spans.sort((a, b) => severityRank(a.severity) - severityRank(b.severity) || a.start - b.start);
  const kept = [];
  for (const s of spans) {
    if (kept.some((k) => s.start < k.end && k.start < s.end)) continue;
    kept.push(s);
  }
  kept.sort((a, b) => a.start - b.start);
  const segments = [];
  let cursor = 0;
  for (const s of kept) {
    if (s.start > cursor) segments.push({ text: src.slice(cursor, s.start), highlight: false });
    segments.push({ text: src.slice(s.start, s.end), highlight: true, severity: s.severity, clauseId: s.clauseId });
    cursor = s.end;
  }
  if (cursor < src.length) segments.push({ text: src.slice(cursor), highlight: false });
  return segments;
}

/** Full scan: flags sorted by severity then position, score, counts, and segments. */
export function scanLease(text, clauses) {
  const src = String(text == null ? "" : text);
  const matches = findMatches(src, clauses);
  const flags = matches.map(({ clause, spans }) => ({
    clauseId: clause.id,
    title: clause.title,
    category: clause.category,
    severity: clause.severity,
    occurrences: spans.length,
    spans,
    excerpt: src.slice(spans[0].start, spans[0].end),
    looksLike: clause.looksLike,
    whyItHurts: clause.whyItHurts,
    counterWording: clause.counterWording,
  }));
  flags.sort(
    (a, b) => severityRank(a.severity) - severityRank(b.severity) || a.spans[0].start - b.spans[0].start
  );
  const counts = { High: 0, Medium: 0, Watch: 0 };
  const byCategory = {};
  for (const f of flags) {
    counts[f.severity] = (counts[f.severity] || 0) + 1;
    byCategory[f.category] = (byCategory[f.category] || 0) + 1;
  }
  const score = computeRiskScore(matches);
  const level = riskLevel(score);
  const words = src.trim() ? src.trim().split(/\s+/).length : 0;
  return {
    score,
    level: level.label,
    tone: level.tone,
    counts,
    byCategory,
    flagCount: flags.length,
    wordCount: words,
    flags,
    segments: buildSegments(src, flags),
    disclaimer: DISCLAIMER,
  };
}

/** Filter the clause encyclopedia by category, severity, and search text. */
export function filterClauses(clauses, options) {
  const opts = options || {};
  const q = String(opts.q || "").trim().toLowerCase();
  const category = opts.category && opts.category !== "All" ? opts.category : null;
  const severity = opts.severity && opts.severity !== "All" ? opts.severity : null;
  return (clauses || []).filter((c) => {
    if (category && c.category !== category) return false;
    if (severity && c.severity !== severity) return false;
    if (!q) return true;
    const hay = [c.title, c.category, c.looksLike, c.whyItHurts, c.counterWording].join(" ").toLowerCase();
    return q.split(/\s+/).every((term) => hay.includes(term));
  });
}

/** Hidden Monthly Cost Adder math. */
export function addFees(baseRent, fees) {
  const base = Math.max(0, Number(baseRent) || 0);
  const items = (fees || []).map((f) => ({
    id: f.id,
    label: f.label || f.name || "Fee",
    amount: Math.max(0, Number(f.amount) || 0),
    enabled: f.enabled !== false,
  }));
  const junk = items.filter((f) => f.enabled).reduce((sum, f) => sum + f.amount, 0);
  const monthly = base + junk;
  const round2 = (n) => Math.round(n * 100) / 100;
  return {
    baseRent: round2(base),
    junkFees: round2(junk),
    monthlyTotal: round2(monthly),
    annualTotal: round2(monthly * 12),
    annualJunkFees: round2(junk * 12),
    markupPct: base > 0 ? Math.round((junk / base) * 1000) / 10 : 0,
    items,
  };
}

/** Build a polite counter-email covering the selected flags. */
export function buildCounterEmail(flags, options) {
  const opts = options || {};
  const list = (flags || []).filter(Boolean);
  const greeting = opts.landlordName ? "Dear " + opts.landlordName + "," : "Hello,";
  const unit = opts.unit ? " for " + opts.unit : "";
  const lines = [greeting, "", "Thank you for sending the lease" + unit + ". I am excited about the apartment and would like to review a few clauses before signing:", ""];
  list.forEach((f, i) => {
    lines.push(i + 1 + ". " + f.title + ": " + f.counterWording);
  });
  if (list.length === 0) lines.push("I did not find any clauses I wanted to change, but I would appreciate a copy of any addenda.");
  lines.push("", "Thank you for considering these requests. I look forward to your reply.", "", "Best regards,");
  if (opts.tenantName) lines.push(opts.tenantName);
  return lines.join("\n");
}

export function formatMoney(n) {
  const v = Number(n) || 0;
  return "$" + v.toLocaleString("en-US", { minimumFractionDigits: v % 1 === 0 ? 0 : 2, maximumFractionDigits: 2 });
}

export function severityBreakdown(flags) {
  const counts = { High: 0, Medium: 0, Watch: 0 };
  for (const f of flags || []) {
    if (counts[f.severity] !== undefined) counts[f.severity]++;
  }
  const total = counts.High + counts.Medium + counts.Watch;
  return {
    total,
    items: [
      { severity: "High", count: counts.High, pct: total ? Math.round((counts.High / total) * 100) : 0, color: "#dc2626" },
      { severity: "Medium", count: counts.Medium, pct: total ? Math.round((counts.Medium / total) * 100) : 0, color: "#d97706" },
      { severity: "Watch", count: counts.Watch, pct: total ? Math.round((counts.Watch / total) * 100) : 0, color: "#2563eb" },
    ],
  };
}

export function formatPrintableReport(result, label) {
  const title = label ? "Lease Red-Flag Report — " + label : "Lease Red-Flag Report";
  const lines = [
    title,
    "Risk Score: " + result.score + "/100 (" + result.level.label + ")",
    "Flags Detected: " + result.flags.length,
    "",
  ];
  for (const f of result.flags || []) {
    lines.push("[" + f.severity.toUpperCase() + "] " + f.title + " (" + f.category + ")");
    lines.push("  Why it matters: " + (f.why || f.summary || ""));
    if (f.counter) lines.push("  Suggested counter-wording: " + f.counter);
    lines.push("");
  }
  lines.push("Note: " + DISCLAIMER);
  return lines.join("\n");
}
