// Made by Farbod Yekta.
// Lease Red-Flag Lab — Residential Lease Clause Auditor & Tenant Protection Workbench.
import { scanLease, filterClauses, buildCounterEmail, DISCLAIMER, CATEGORIES } from "./scanner.js";
import { TOPICS, clausesForTopic, compareAudits, memoMarkdown, memoJson, saveAudit } from "./audit.js";

const VIEWS = ["audit", "library", "compare", "saved", "memo"];
const LS = { theme: "lrl_theme", saved: "lrl_saved_audits_v1", draft: "lrl_draft_v1" };
const FREE_PASTE_WORDS = 450;
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => Array.from(el.querySelectorAll(s));
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const state = {
  clauses: [], samples: [], view: "audit",
  text: "", label: "", result: null, selected: null,
  topic: "all", libQuery: "", libSeverity: "All",
  compareA: "", compareB: "",
  saved: [],
  pro: null,
};

function isPro() { return !!(state.pro && state.pro.isUnlocked()); }
function requirePro(f) { if (isPro()) return true; if (state.pro && state.pro.requirePro) state.pro.requirePro(f); return false; }
function load(k, fb) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fb; } catch { return fb; } }
function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.classList.add("show"); clearTimeout(toast.timer); toast.timer = setTimeout(() => t.classList.remove("show"), 2200); }
function download(name, text, type) {
  const blob = new Blob([text], { type: type || "text/plain;charset=utf-8" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
function words(text) { const t = String(text || "").trim(); return t ? t.split(/\s+/).length : 0; }
function sevClass(s) { return s === "High" ? "err" : s === "Medium" ? "warn" : "accent"; }

function highlighted(result) {
  if (!result) return "";
  return result.segments.map((seg) => seg.highlight
    ? '<mark class="hl hl-' + seg.severity.toLowerCase() + '" data-clause="' + esc(seg.clauseId) + '">' + esc(seg.text) + "</mark>"
    : esc(seg.text)).join("");
}

function flagCard(f, opts = {}) {
  const open = state.selected === f.clauseId;
  const counter = isPro()
    ? '<div class="counter"><div class="k">Negotiation counter-language</div><p>' + esc(f.counterWording) + '</p><button class="small" type="button" data-copy-counter="' + esc(f.clauseId) + '">Copy counter-language</button></div>'
    : '<div class="counter locked"><div class="k">Negotiation counter-language <span class="tag pro">PRO</span></div><p class="muted">Pro shows suggested replacement wording for this clause.</p><button class="small" type="button" data-unlock="Negotiation counter-language">Unlock Pro</button></div>';
  return '<article class="flag' + (open ? " open" : "") + '" data-select="' + esc(f.clauseId) + '">' +
    '<header><span class="tag ' + sevClass(f.severity) + '">' + esc(f.severity) + "</span><strong>" + esc(f.title) + '</strong><span class="spacer"></span><span class="sub muted">' + esc(f.category) + (f.occurrences > 1 ? " · " + f.occurrences + " matches" : "") + "</span></header>" +
    '<blockquote>' + esc(f.excerpt) + "</blockquote>" +
    '<p class="why"><span class="k">Why it matters.</span> ' + esc(f.whyItHurts) + "</p>" +
    (opts.compact ? "" : counter) +
    "</article>";
}

function viewAudit() {
  const r = state.result;
  const sampleOpts = state.samples.map((s) => '<option value="' + esc(s.id) + '">' + esc(s.title || s.name) + "</option>").join("");
  const flags = r ? r.flags : [];
  return '<div class="view"><div class="cols c-side">' +
    '<section class="panel"><header><h2>Lease text</h2><span class="spacer"></span><span class="sub">' + words(state.text) + " words</span></header><div class=\"body stack\">" +
    '<label class="field">Sample lease <select id="sample"><option value="">Choose a sample…</option>' + sampleOpts + "</select></label>" +
    '<label class="field">Label <input id="label" type="text" value="' + esc(state.label) + '" placeholder="e.g. Unit 4B renewal draft"></label>' +
    '<label class="field">Paste the lease<textarea id="lease" rows="16" spellcheck="false" placeholder="Paste the full lease, including addenda.">' + esc(state.text) + "</textarea></label>" +
    '<div class="toolbar"><button class="primary" type="button" data-scan>Scan lease</button><button type="button" data-clear>Clear</button>' +
    (r ? '<button type="button" data-save>Save audit</button>' : "") + "</div>" +
    '<p class="small muted">' + esc(DISCLAIMER) + (isPro() ? "" : " Free tier scans up to " + FREE_PASTE_WORDS + " words of pasted text; sample leases are always available.") + "</p>" +
    "</div></section>" +
    '<section class="panel"><header><h2>Findings</h2><span class="spacer"></span>' + (r ? '<span class="sub">' + r.flagCount + " flags</span>" : "") + "</header><div class=\"body stack\">" +
    (r ? '<div class="kpis compact">' +
      '<div class="kpi"><div class="k">Risk score</div><div class="v ' + (r.score >= 45 ? "err" : r.score >= 20 ? "warn" : "ok") + '">' + r.score + '<small>/100</small></div><div class="n">' + esc(r.level) + "</div></div>" +
      '<div class="kpi"><div class="k">High</div><div class="v err">' + r.counts.High + "</div></div>" +
      '<div class="kpi"><div class="k">Medium</div><div class="v warn">' + r.counts.Medium + "</div></div>" +
      '<div class="kpi"><div class="k">Watch</div><div class="v accent">' + r.counts.Watch + "</div></div></div>" +
      '<div class="lease-text">' + highlighted(r) + "</div>" +
      (flags.length ? flags.map((f) => flagCard(f)).join("") : '<p class="empty">No catalogued red flags were detected. Review addenda and local rules as well.</p>')
      : '<p class="empty">Paste a lease or load a sample, then scan. Detected clauses are highlighted and scored High, Medium or Watch.</p>') +
    "</div></section></div></div>";
}

function viewLibrary() {
  let list = state.topic === "all" ? state.clauses.slice() : clausesForTopic(state.clauses, state.topic);
  list = filterClauses(list, { q: state.libQuery, severity: state.libSeverity });
  const topics = '<button class="chip" type="button" data-topic="all" aria-pressed="' + (state.topic === "all") + '">All clauses</button>' +
    TOPICS.map((t) => '<button class="chip" type="button" data-topic="' + t.id + '" aria-pressed="' + (state.topic === t.id) + '">' + esc(t.label) + "</button>").join("");
  return '<div class="view"><section class="panel"><header><h2>Clause library</h2><span class="spacer"></span><span class="sub">' + list.length + " clauses</span></header><div class=\"body stack\">" +
    '<div class="chips">' + topics + "</div>" +
    '<div class="toolbar"><label class="inline">Search <input id="lib-q" type="search" value="' + esc(state.libQuery) + '" placeholder="deposit, arbitration, entry…"></label>' +
    '<label class="inline">Severity <select id="lib-sev"><option' + (state.libSeverity === "All" ? " selected" : "") + '>All</option><option' + (state.libSeverity === "High" ? " selected" : "") + '>High</option><option' + (state.libSeverity === "Medium" ? " selected" : "") + '>Medium</option><option' + (state.libSeverity === "Watch" ? " selected" : "") + ">Watch</option></select></label></div>" +
    '<div class="lib-grid">' + list.map((c) => '<article class="flag"><header><span class="tag ' + sevClass(c.severity) + '">' + esc(c.severity) + "</span><strong>" + esc(c.title) + '</strong><span class="spacer"></span><span class="sub muted">' + esc(c.category) + "</span></header>" +
      '<blockquote>' + esc(c.looksLike) + "</blockquote><p class=\"why\"><span class=\"k\">Why it matters.</span> " + esc(c.whyItHurts) + "</p>" +
      (isPro() ? '<div class="counter"><div class="k">Negotiation counter-language</div><p>' + esc(c.counterWording) + "</p></div>" : '<p class="small muted">Counter-language is a Pro workflow.</p>') +
      "</article>").join("") + "</div></div></section></div>";
}

function sampleSelect(id, value) {
  return '<select id="' + id + '"><option value="">Choose…</option>' + state.samples.map((s) => '<option value="' + esc(s.id) + '"' + (value === s.id ? " selected" : "") + ">" + esc(s.title || s.name) + "</option>").join("") +
    (state.saved.length ? '<optgroup label="Saved audits">' + state.saved.map((a) => '<option value="saved:' + esc(a.id) + '"' + (value === "saved:" + a.id ? " selected" : "") + ">" + esc(a.label) + "</option>").join("") + "</optgroup>" : "") +
    "</select>";
}
function textForChoice(choice) {
  if (!choice) return "";
  if (choice.startsWith("saved:")) { const a = state.saved.find((x) => x.id === choice.slice(6)); return a ? a.text : ""; }
  const s = state.samples.find((x) => x.id === choice);
  return s ? s.text : "";
}
function labelForChoice(choice) {
  if (!choice) return "";
  if (choice.startsWith("saved:")) { const a = state.saved.find((x) => x.id === choice.slice(6)); return a ? a.label : ""; }
  const s = state.samples.find((x) => x.id === choice);
  return s ? (s.title || s.name) : "";
}

function viewCompare() {
  if (!isPro()) {
    return '<div class="view"><div class="lockbox"><strong>Side-by-side clause comparison is a Pro workflow</strong><p>Compare two leases or a draft against a saved audit. Shared flags, flags unique to each lease, and the risk-score difference are listed together.</p><button class="primary" type="button" data-unlock="Side-by-side comparison">Unlock Pro</button></div></div>';
  }
  const ta = textForChoice(state.compareA), tb = textForChoice(state.compareB);
  const ra = ta ? scanLease(ta, state.clauses) : null;
  const rb = tb ? scanLease(tb, state.clauses) : null;
  const cmp = ra && rb ? compareAudits(ra, rb) : null;
  const col = (title, result) => '<section class="panel"><header><h2>' + esc(title || "Lease") + "</h2></header><div class=\"body stack\">" +
    (result ? '<div class="kpis compact"><div class="kpi"><div class="k">Risk score</div><div class="v">' + result.score + '</div><div class="n">' + esc(result.level) + '</div></div><div class="kpi"><div class="k">Flags</div><div class="v">' + result.flagCount + "</div></div></div><div class=\"lease-text short\">" + highlighted(result) + "</div>" : '<p class="empty">Choose a lease.</p>') + "</div></section>";
  const list = (title, flags) => "<section class=\"panel\"><header><h2>" + title + '</h2><span class="spacer"></span><span class="sub">' + flags.length + "</span></header><div class=\"body stack\">" + (flags.length ? flags.map((f) => '<div class="cmp-row"><span class="tag ' + sevClass(f.severity) + '">' + esc(f.severity) + "</span> " + esc(f.title) + "</div>").join("") : '<p class="muted small">None</p>') + "</div></section>";
  return '<div class="view"><section class="panel"><div class="body toolbar"><label class="inline">Lease A ' + sampleSelect("cmp-a", state.compareA) + '</label><label class="inline">Lease B ' + sampleSelect("cmp-b", state.compareB) + "</label>" +
    (cmp ? '<span class="sub">Score difference (B − A): ' + (cmp.scoreDelta > 0 ? "+" : "") + cmp.scoreDelta + "</span>" : "") + "</div></section>" +
    '<div class="cols c-2">' + col(labelForChoice(state.compareA) || "Lease A", ra) + col(labelForChoice(state.compareB) || "Lease B", rb) + "</div>" +
    (cmp ? '<div class="cols c-3">' + list("Shared flags", cmp.shared) + list("Only in A", cmp.onlyLeft) + list("Only in B", cmp.onlyRight) + "</div>" : "") + "</div>";
}

function viewSaved() {
  if (!isPro()) {
    return '<div class="view"><div class="lockbox"><strong>Saved lease audits are a Pro workflow</strong><p>Store audits in this browser, reopen them, and use them in comparisons and memos.</p><button class="primary" type="button" data-unlock="Saved audits">Unlock Pro</button></div></div>';
  }
  return '<div class="view"><section class="panel"><header><h2>Saved audits</h2><span class="spacer"></span><span class="sub">' + state.saved.length + " saved in this browser</span></header>" +
    (state.saved.length ? '<div class="table-wrap" style="max-height:none"><table class="grid"><thead><tr><th>Label</th><th>Saved</th><th class="num">Score</th><th>Level</th><th class="num">Flags</th><th></th></tr></thead><tbody>' +
      state.saved.map((a) => "<tr><td>" + esc(a.label) + "</td><td>" + esc((a.savedAt || "").slice(0, 10)) + '</td><td class="num">' + a.score + "</td><td>" + esc(a.level) + '</td><td class="num">' + a.flagCount + '</td><td><button class="small" type="button" data-open-saved="' + esc(a.id) + '">Open</button> <button class="small" type="button" data-del-saved="' + esc(a.id) + '">Delete</button></td></tr>').join("") +
      "</tbody></table></div>" : '<p class="empty">No saved audits yet. Scan a lease and choose Save audit.</p>') + "</section></div>";
}

function viewMemo() {
  const r = state.result;
  const md = r ? memoMarkdown(r, { label: state.label || "Current lease", date: new Date().toISOString().slice(0, 10), includeCounters: isPro() }) : "";
  return '<div class="view"><div class="cols c-2"><section class="panel"><header><h2>Lease Review Memo</h2><span class="spacer"></span>' + (isPro() ? "" : '<span class="tag pro">PRO</span>') + '</header><div class="body stack">' +
    (r ? '<p>Current audit: <strong>' + esc(state.label || "Current lease") + "</strong> · score " + r.score + "/100 · " + r.flagCount + " flags.</p>" : '<p class="muted">Scan a lease first. The memo uses the current audit.</p>') +
    '<div class="export-grid"><div class="export-item"><strong>Markdown memo</strong><p class="small muted">Findings, excerpts, explanations and counter-language.</p><button class="primary" type="button" data-memo="md"' + (r ? "" : " disabled") + ">Export Markdown</button></div>" +
    '<div class="export-item"><strong>JSON memo</strong><p class="small muted">Structured review record.</p><button type="button" data-memo="json"' + (r ? "" : " disabled") + ">Export JSON</button></div>" +
    '<div class="export-item"><strong>Printable memo</strong><p class="small muted">Print or save as PDF.</p><button type="button" data-memo="print"' + (r ? "" : " disabled") + ">Print / PDF</button></div>" +
    '<div class="export-item"><strong>Counter-request letter</strong><p class="small muted">A polite request covering the flagged clauses.</p><button type="button" data-memo="letter"' + (r ? "" : " disabled") + ">Copy letter</button></div></div>" +
    (isPro() ? "" : '<div class="notice pro">Memo export is a Pro workflow. The preview shows the memo structure without counter-language.</div>') +
    "</div></section><section class=\"panel\"><header><h2>Memo preview</h2></header><div class=\"body\"><pre class=\"preview\" id=\"memo-preview\">" + esc(md || "No audit yet.") + "</pre></div></section></div></div>";
}

function render() {
  $("#main").innerHTML = { audit: viewAudit, library: viewLibrary, compare: viewCompare, saved: viewSaved, memo: viewMemo }[state.view]();
  $$(".tab").forEach((t) => t.setAttribute("aria-selected", String(t.dataset.view === state.view)));
  $("#status-left").textContent = "Informational checklist, not legal advice · " + state.clauses.length + " clause patterns · " + (isPro() ? "Pro license active" : "Free tier");
}
function go(v) {
  state.view = VIEWS.includes(v) ? v : "audit";
  if (location.hash.slice(1) !== state.view) history.replaceState(null, "", "#" + state.view);
  render();
}
function setTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  $("#theme-toggle").textContent = theme === "dark" ? "Light" : "Dark";
  try { localStorage.setItem(LS.theme, theme); } catch {}
}
function captureDraft() {
  const ta = $("#lease");
  if (ta) state.text = ta.value;
  const lb = $("#label");
  if (lb) state.label = lb.value;
}
function runScan() {
  captureDraft();
  if (!state.text.trim()) return toast("Paste a lease or choose a sample");
  const sampleTexts = state.samples.map((s) => s.text);
  const isSample = sampleTexts.includes(state.text);
  if (!isPro() && !isSample && words(state.text) > FREE_PASTE_WORDS) {
    requirePro("Scanning pasted leases longer than " + FREE_PASTE_WORDS + " words");
    return;
  }
  state.result = scanLease(state.text, state.clauses);
  state.selected = state.result.flags[0] ? state.result.flags[0].clauseId : null;
  save(LS.draft, { text: state.text, label: state.label });
  render();
}

document.addEventListener("click", (e) => {
  const t = e.target.closest("button, article.flag, mark");
  if (!t) return;
  if (t.classList.contains("tab")) return go(t.dataset.view);
  if (t.id === "theme-toggle") return setTheme(document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark");
  if (t.id === "help-btn") return $("#help").showModal();
  if (t.hasAttribute("data-close")) return $("#help").close();
  if (t.dataset.unlock) return requirePro(t.dataset.unlock);
  if (t.hasAttribute("data-scan")) return runScan();
  if (t.hasAttribute("data-clear")) { state.text = ""; state.label = ""; state.result = null; save(LS.draft, null); return render(); }
  if (t.hasAttribute("data-save")) {
    captureDraft();
    if (!isPro() && !requirePro("Saved audits")) return;
    if (!state.result) return;
    const audit = { id: "audit-" + Date.now().toString(36), label: state.label || "Untitled lease", savedAt: new Date().toISOString(), text: state.text, score: state.result.score, level: state.result.level, flagCount: state.result.flagCount, counts: state.result.counts };
    state.saved = saveAudit(state.saved, audit);
    save(LS.saved, state.saved);
    toast("Audit saved");
    return;
  }
  if (t.dataset.topic) { state.topic = t.dataset.topic; return render(); }
  if (t.dataset.select || t.dataset.clause) {
    state.selected = t.dataset.select || t.dataset.clause;
    return render();
  }
  if (t.dataset.copyCounter) {
    const f = (state.result && state.result.flags.find((x) => x.clauseId === t.dataset.copyCounter)) || state.clauses.find((c) => c.id === t.dataset.copyCounter);
    const text = f ? (f.counterWording || "") : "";
    navigator.clipboard.writeText(text).then(() => toast("Counter-language copied")).catch(() => toast("Copy failed"));
    return;
  }
  if (t.dataset.openSaved) {
    const a = state.saved.find((x) => x.id === t.dataset.openSaved);
    if (!a) return;
    state.text = a.text; state.label = a.label; state.result = scanLease(a.text, state.clauses);
    return go("audit");
  }
  if (t.dataset.delSaved) {
    state.saved = state.saved.filter((x) => x.id !== t.dataset.delSaved);
    save(LS.saved, state.saved);
    return render();
  }
  if (t.dataset.memo) {
    if (!state.result) return toast("Scan a lease first");
    if (!isPro() && !requirePro("Lease Review Memo export")) return;
    const meta = { label: state.label || "Current lease", date: new Date().toISOString().slice(0, 10), includeCounters: true };
    if (t.dataset.memo === "md") download("lease-review-memo.md", memoMarkdown(state.result, meta), "text/markdown");
    if (t.dataset.memo === "json") download("lease-review-memo.json", memoJson(state.result, meta), "application/json");
    if (t.dataset.memo === "print") window.print();
    if (t.dataset.memo === "letter") {
      const letter = buildCounterEmail(state.result.flags, {});
      navigator.clipboard.writeText(letter).then(() => toast("Counter-request letter copied")).catch(() => download("lease-counter-request.txt", letter));
    }
  }
});

document.addEventListener("change", (e) => {
  const t = e.target;
  if (t.id === "sample" && t.value) {
    const s = state.samples.find((x) => x.id === t.value);
    if (!s) return;
    state.text = s.text; state.label = s.title || s.name;
    state.result = scanLease(state.text, state.clauses);
    render();
  }
  if (t.id === "lib-sev") { state.libSeverity = t.value; render(); }
  if (t.id === "cmp-a") { state.compareA = t.value; render(); }
  if (t.id === "cmp-b") { state.compareB = t.value; render(); }
});
document.addEventListener("input", (e) => {
  if (e.target.id === "lib-q") {
    state.libQuery = e.target.value;
    const pos = e.target.selectionStart;
    render();
    const q = $("#lib-q");
    if (q) { q.focus(); q.setSelectionRange(pos, pos); }
  }
  if (e.target.id === "lease") state.text = e.target.value;
  if (e.target.id === "label") state.label = e.target.value;
});

document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); return runScan(); }
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName);
  if (typing || e.ctrlKey || e.metaKey || e.altKey) return;
  if (/^[1-5]$/.test(e.key)) return go(VIEWS[Number(e.key) - 1]);
  if (e.key === "?") return $("#help").showModal();
  if (e.key === "d" || e.key === "D") return setTheme(document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark");
});

async function start() {
  let theme = "dark";
  try { theme = localStorage.getItem(LS.theme) || "dark"; } catch {}
  setTheme(theme);
  const [clauses, samples] = await Promise.all([
    fetch("data/clauses.json").then((r) => r.json()),
    fetch("data/samples.json").then((r) => r.json()),
  ]);
  state.clauses = Array.isArray(clauses) ? clauses : clauses.clauses;
  state.samples = Array.isArray(samples) ? samples : samples.samples;
  state.saved = load(LS.saved, []) || [];
  const draft = load(LS.draft, null);
  if (draft && draft.text) { state.text = draft.text; state.label = draft.label || ""; }
  else if (state.samples[0]) { state.text = state.samples[0].text; state.label = state.samples[0].title || state.samples[0].name; }
  if (state.text) state.result = scanLease(state.text, state.clauses);
  state.compareA = state.samples[0] ? state.samples[0].id : "";
  state.compareB = state.samples[4] ? state.samples[4].id : (state.samples[1] ? state.samples[1].id : "");
  if (window.ClayFolksPro && window.ClayFolksProConfig) {
    const cfg = window.ClayFolksProConfig;
    state.pro = window.ClayFolksPro.init({ app: cfg.slug, buyAppUrl: cfg.buyAppUrl, buyAllUrl: cfg.buyAllUrl, mount: "#pro-slot", freeLabel: "Free tier", onChange: () => render() });
  }
  go(location.hash.slice(1) || "audit");
  if ("serviceWorker" in navigator && location.protocol.startsWith("http")) navigator.serviceWorker.register("sw.js").catch(() => {});
}
start().catch((err) => { $("#main").innerHTML = '<div class="view"><p>Could not load: ' + esc(err.message) + "</p></div>"; });
