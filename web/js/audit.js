// Lease review helpers: topic groups, comparison, saved audits and memo export.
import { DISCLAIMER, scanLease, severityBreakdown } from "./scanner.js";

export const TOPICS = [
  { id: "deposit", label: "Security deposit", categories: ["Security Deposit"] },
  { id: "renewal", label: "Automatic renewal", categories: ["Auto-Renewal & Notice"] },
  { id: "termination", label: "Early termination", ids: ["early-termination-penalty", "reletting-fee", "lease-break-fee"] , match: /terminat|relet|break/i },
  { id: "habitability", label: "Maintenance & habitability", categories: ["Repairs & Entry"], excludeTitle: /entry without notice/i },
  { id: "attorney", label: "Fee-shifting & attorney fees", match: /attorney|fee-shifting|legal fee/i },
  { id: "entry", label: "Entry notice", matchTitle: /entry|enter the|without notice/i },
  { id: "sublet", label: "Subletting", categories: ["Subletting & Guests"] },
  { id: "junk", label: "Junk fees", categories: ["Fees & Penalties"], exclude: /attorney|terminat|relet/i },
  { id: "arbitration", label: "Arbitration waivers", categories: ["Liability Waivers"] },
];

export function clausesForTopic(clauses, topicId) {
  const topic = TOPICS.find((t) => t.id === topicId);
  if (!topic) return clauses.slice();
  return clauses.filter((c) => {
    const hay = [c.id, c.title].join(" ");
    if (topic.ids && topic.ids.includes(c.id)) return true;
    if (topic.match && topic.match.test(hay)) return true;
    if (topic.matchTitle && topic.matchTitle.test(c.title + " " + c.id)) return true;
    if (topic.categories && topic.categories.includes(c.category)) {
      if (topic.exclude && topic.exclude.test(hay)) return false;
      if (topic.excludeTitle && topic.excludeTitle.test(c.title)) return false;
      return true;
    }
    return false;
  });
}

export function compareAudits(left, right) {
  const a = new Map((left.flags || []).map((f) => [f.clauseId, f]));
  const b = new Map((right.flags || []).map((f) => [f.clauseId, f]));
  const shared = [];
  const onlyLeft = [];
  const onlyRight = [];
  for (const [id, f] of a) (b.has(id) ? shared : onlyLeft).push(f);
  for (const [id, f] of b) if (!a.has(id)) onlyRight.push(f);
  return {
    shared, onlyLeft, onlyRight,
    scoreDelta: (right.score || 0) - (left.score || 0),
  };
}

export function memoMarkdown(result, meta = {}) {
  const title = meta.title || "Lease Review Memo";
  const lines = [
    "# " + title,
    "",
    meta.label ? "**Lease:** " + meta.label : "",
    meta.date ? "**Date:** " + meta.date : "",
    "",
    "**Risk score:** " + result.score + "/100 (" + result.level + ")",
    "**Flags:** " + result.flagCount + " (High " + result.counts.High + ", Medium " + result.counts.Medium + ", Watch " + result.counts.Watch + ")",
    "",
    "## Findings",
    "",
  ].filter((l, i, arr) => l !== "" || arr[i - 1] !== "");
  if (!result.flags.length) lines.push("No catalogued red flags were detected in the reviewed text.", "");
  result.flags.forEach((f, i) => {
    lines.push("### " + (i + 1) + ". [" + f.severity + "] " + f.title);
    lines.push("");
    lines.push("- **Category:** " + f.category);
    lines.push("- **Excerpt:** " + f.excerpt);
    lines.push("- **Why it matters:** " + f.whyItHurts);
    if (meta.includeCounters !== false) lines.push("- **Suggested counter-language:** " + f.counterWording);
    lines.push("");
  });
  lines.push("## Note");
  lines.push("");
  lines.push(DISCLAIMER + " This memo is a structured reading aid for negotiation, not a legal opinion.");
  lines.push("");
  return lines.join("\n");
}

export function memoJson(result, meta = {}) {
  return JSON.stringify({
    title: meta.title || "Lease Review Memo",
    label: meta.label || "",
    date: meta.date || "",
    score: result.score,
    level: result.level,
    counts: result.counts,
    flags: result.flags.map((f) => ({
      id: f.clauseId, title: f.title, category: f.category, severity: f.severity,
      excerpt: f.excerpt, whyItHurts: f.whyItHurts, counterWording: f.counterWording,
    })),
    disclaimer: DISCLAIMER,
  }, null, 2) + "\n";
}

export function saveAudit(list, audit) {
  const next = (list || []).filter((a) => a.id !== audit.id);
  next.unshift(audit);
  return next.slice(0, 30);
}

export function auditFromScan(text, clauses, label) {
  const result = scanLease(text, clauses);
  return {
    id: "audit-" + Date.now().toString(36),
    label: label || "Untitled lease",
    savedAt: new Date().toISOString(),
    text,
    score: result.score,
    level: result.level,
    flagCount: result.flagCount,
    counts: result.counts,
  };
}

export { scanLease, severityBreakdown, DISCLAIMER };
