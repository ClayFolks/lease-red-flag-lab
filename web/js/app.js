// Made by Farbod Yekta.
import {
  scanLease,
  filterClauses,
  addFees,
  buildCounterEmail,
  formatMoney,
  CATEGORIES,
} from "./scanner.js";

/* ---------- Free vs Pro ----------
 * Free: scan 1 sample lease (the mostly balanced baseline) or a short pasted excerpt (up to 80 words),
 * the Lease Risk Score and highlighted flags, and the first 11 of 44 encyclopedia clauses (25%).
 * Pro (license key): full paste-and-scan of any lease, the other 4 samples, the counter-email builder,
 * the other 33 clauses, the move-in checklist, the hidden monthly cost adder, and saved scans.
 */
const FREE_SAMPLE_ID = "tenant-friendly-baseline";
const FREE_EXCERPT_WORDS = 80;
const FREE_CLAUSE_COUNT = 11;
const gate = window.ClayFolksGate;
let pro = null;
function isPro() { return !!(pro && pro.isUnlocked()); }
function unlock(feature) { if (pro) pro.requirePro(feature); }
function wordCount(text) { const t = String(text || "").trim(); return t ? t.split(/\s+/).length : 0; }
function clauseLocked(id) {
  if (isPro()) return false;
  return state.clauses.findIndex((c) => c.id === id) >= FREE_CLAUSE_COUNT;
}

const KEYS = {
  saved: "lease-red-flag-lab-saved-v1",
  checklist: "lease-red-flag-lab-checklist-v1",
  fees: "lease-red-flag-lab-fees-v1",
};

const state = {
  clauses: [],
  samples: [],
  checklist: { phases: [], defaultFees: [] },
  tab: "scanner",
  current: null,
  currentText: "",
  currentSample: null,
  apiAvailable: false,
  library: { q: "", category: "All", severity: "All" },
  checked: {},
  baseRent: 1850,
  fees: [],
  saved: [],
};

const $ = (id) => document.getElementById(id);

function esc(str) {
  return String(str == null ? "" : str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function sevClass(s) {
  return "sev-" + String(s || "").toLowerCase();
}

function showToast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.classList.add("show");
  clearTimeout(showToast._t);
  showToast._t = setTimeout(() => el.classList.remove("show"), 2400);
}

function readStore(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeStore(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage may be unavailable in private or restricted modes.
  }
}

async function copyText(text, okMsg) {
  try {
    await navigator.clipboard.writeText(text);
    showToast(okMsg || "Copied");
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    try { document.execCommand("copy"); showToast(okMsg || "Copied"); } catch { showToast("Copy failed"); }
    ta.remove();
  }
}

/* ---------- Data loading with REST API + static JSON fallback ---------- */
async function fetchJson(url, options) {
  const res = await fetch(url, options);
  if (!res.ok) throw new Error("HTTP " + res.status);
  return res.json();
}

async function loadResource(name) {
  try {
    const data = await fetchJson("api/" + name);
    state.apiAvailable = true;
    return data;
  } catch {
    return fetchJson("data/" + name + ".json");
  }
}

async function scanText(text) {
  if (state.apiAvailable) {
    try {
      return await fetchJson("api/scan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
    } catch {
      // fall through to local scan
    }
  }
  const local = scanLease(text, state.clauses);
  local.counterEmail = buildCounterEmail(local.flags);
  return local;
}

function updateEngineBadge() {
  const b = $("engine-badge");
  b.classList.remove("api", "local");
  if (state.apiAvailable) {
    b.classList.add("api");
    b.textContent = "REST API scanner";
  } else {
    b.classList.add("local");
    b.textContent = "Offline scanner · local JSON";
  }
}

/* ---------- Tabs ---------- */
function setTab(tab) {
  if (!isPro() && (tab === "checklist" || tab === "saved")) {
    unlock(tab === "checklist" ? "The move-in checklist and hidden cost adder" : "Saved scans");
    return;
  }
  state.tab = tab;
  document.querySelectorAll(".nav-tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === tab));
  document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === "view-" + tab));
  window.scrollTo({ top: 0 });
}

/* ---------- Scanner ---------- */
function renderSamples() {
  $("sample-row").innerHTML = state.samples
    .map((s) => {
      const locked = !isPro() && s.id !== FREE_SAMPLE_ID;
      return '<button type="button" class="sample-chip' + (state.currentSample === s.id ? " active" : "") + (locked ? " cf-locked-item" : "") + '" data-sample="' + esc(s.id) + '"' +
        (locked ? ' data-cf-locked="1" data-cf-feature="More sample leases"' : "") + ' title="' + esc(s.blurb) + '">' + esc(s.title) + (locked ? " " + gate.pill : "") + "</button>";
    })
    .join("");
  if (!isPro() && gate && !$("sample-row").parentNode.querySelector(":scope > .cf-excerpt-note")) {
    const note = document.createElement("p");
    note.className = "cf-excerpt-note cf-lock-note";
    note.innerHTML = "Free: scan the balanced baseline sample or a short pasted excerpt (up to " + FREE_EXCERPT_WORDS + " words). " +
      '<span data-cf-locked="1" data-cf-feature="Full lease scanning" role="button" tabindex="0" style="cursor:pointer">Full leases ' + gate.pill + "</span>";
    $("sample-row").insertAdjacentElement("afterend", note);
  }
  const note = $("sample-row").parentNode.querySelector(":scope > .cf-excerpt-note");
  if (note) note.hidden = isPro();
}

function updateWordCount() {
  const t = $("lease-text").value.trim();
  $("word-count").textContent = (t ? t.split(/\s+/).length : 0) + " words";
}

const GAUGE_LEN = Math.PI * 85;
const TONE_COLORS = { clean: "#059669", low: "#059669", moderate: "#2563eb", elevated: "#d97706", high: "#dc2626" };

function renderScore(result) {
  const fill = $("gauge-fill");
  fill.setAttribute("stroke-dasharray", String(GAUGE_LEN));
  if (!result) {
    fill.setAttribute("stroke-dashoffset", String(GAUGE_LEN));
    $("gauge-score").textContent = "–";
    $("risk-level").className = "risk-level";
    $("risk-level").textContent = "Not scanned yet";
    ["high", "medium", "watch"].forEach((k) => ($("count-" + k).textContent = "0"));
    $("category-bars").innerHTML = "";
    return;
  }
  fill.setAttribute("stroke-dashoffset", String(GAUGE_LEN * (1 - result.score / 100)));
  fill.setAttribute("stroke", TONE_COLORS[result.tone] || "#94a3b8");
  $("gauge-score").textContent = String(result.score);
  $("risk-level").className = "risk-level " + result.tone;
  $("risk-level").textContent = result.level;
  $("count-high").textContent = String(result.counts.High || 0);
  $("count-medium").textContent = String(result.counts.Medium || 0);
  $("count-watch").textContent = String(result.counts.Watch || 0);
  const max = Math.max(1, ...CATEGORIES.map((c) => result.byCategory[c] || 0));
  $("category-bars").innerHTML = CATEGORIES.map((c) => {
    const n = result.byCategory[c] || 0;
    return '<div class="cat-bar-row"><span>' + esc(c) + '</span><div class="cat-bar-track"><div class="cat-bar-fill" style="width:' + (n / max) * 100 + '%"></div></div><span class="cat-bar-count num">' + n + "</span></div>";
  }).join("");
}

function renderHighlighted(result) {
  $("highlighted-text").innerHTML = result.segments
    .map((s) =>
      s.highlight
        ? '<mark class="' + sevClass(s.severity) + '" data-clause="' + esc(s.clauseId) + '" title="Jump to this flag">' + esc(s.text) + "</mark>"
        : esc(s.text)
    )
    .join("");
}

function flagHtml(f, prefix) {
  return (
    '<article class="flag ' + sevClass(f.severity) + '" id="' + prefix + esc(f.clauseId) + '">' +
    '<div class="flag-top"><div><h3 class="flag-title">' + esc(f.title) + '</h3><div class="flag-meta">' + esc(f.category) +
    (f.occurrences > 1 ? " · " + f.occurrences + " mentions" : "") + '</div></div>' +
    '<span class="sev-badge ' + sevClass(f.severity) + '">' + esc(f.severity) + "</span></div>" +
    (f.excerpt ? '<p class="excerpt">“' + esc(f.excerpt) + "”</p>" : "") +
    '<p><span class="label">Why it hurts:</span> ' + esc(f.whyItHurts) + "</p>" +
    '<div class="counter"><span class="label">Polite counter-wording:</span> ' + esc(f.counterWording) +
    '<div class="counter-actions"><button type="button" class="btn-outline btn-sm" data-copy="' + esc(f.clauseId) + '">Copy counter-wording</button></div></div>' +
    "</article>"
  );
}

function renderResults(result) {
  state.current = result;
  renderScore(result);
  $("results").hidden = false;
  $("email-card").hidden = false;
  applyEmailGate();
  renderHighlighted(result);
  $("flag-count-pill").textContent = String(result.flagCount);
  $("flag-list").innerHTML = result.flags.length
    ? result.flags.map((f) => flagHtml(f, "flag-")).join("")
    : '<div class="empty">No known red-flag patterns found. Still read every page and addendum, and complete the checklist.</div>';
  $("counter-email").value = result.counterEmail || buildCounterEmail(result.flags);
}

async function runScan() {
  const text = $("lease-text").value;
  if (!text.trim()) {
    showToast("Paste lease text or pick a sample first");
    return;
  }
  if (!isPro()) {
    const sample = state.samples.find((s) => s.id === FREE_SAMPLE_ID);
    const isBaseline = state.currentSample === FREE_SAMPLE_ID || (sample && text.trim() === sample.text.trim());
    if (!isBaseline && wordCount(text) > FREE_EXCERPT_WORDS) {
      unlock("Full lease scanning");
      showToast("Free scans cover a short excerpt (up to " + FREE_EXCERPT_WORDS + " words) or the baseline sample");
      return;
    }
    if (state.currentSample && state.currentSample !== FREE_SAMPLE_ID) {
      unlock("More sample leases");
      return;
    }
  }
  state.currentText = text;
  const result = await scanText(text);
  renderResults(result);
  showToast(result.flagCount + " red flag" + (result.flagCount === 1 ? "" : "s") + " · score " + result.score);
}

function clearScan() {
  $("lease-text").value = "";
  $("scan-label").value = "";
  state.current = null;
  state.currentSample = null;
  state.currentText = "";
  $("results").hidden = true;
  $("email-card").hidden = true;
  renderScore(null);
  renderSamples();
  updateWordCount();
}

function applyEmailGate() {
  const card = $("email-card");
  if (!card || !gate) return;
  let panel = card.querySelector(":scope > .cf-email-lock");
  if (!isPro() && !panel) {
    panel = document.createElement("div");
    panel.className = "cf-email-lock";
    panel.innerHTML = gate.panel("The polite counter-email builder is part of Pro", "Turn the flags found in your lease into a ready-to-send, polite request to your landlord.");
    card.appendChild(panel);
  }
  if (isPro() && panel) panel.remove();
  Array.from(card.children).forEach((ch) => { if (ch !== panel) ch.hidden = !isPro() && !card.hidden ? true : false; });
  if (isPro()) Array.from(card.children).forEach((ch) => { ch.hidden = false; });
}

function applyGating() {
  const locked = !isPro();
  document.querySelectorAll(".nav-tab").forEach((b) => {
    if (gate) gate.markTab(b, locked && (b.dataset.tab === "checklist" || b.dataset.tab === "saved"));
  });
  const saveBtn = $("save-scan-btn");
  if (saveBtn && gate) gate.markTab(saveBtn, locked);
  applyEmailGate();
  if (locked && (state.tab === "checklist" || state.tab === "saved")) {
    state.tab = "scanner";
    document.querySelectorAll(".nav-tab").forEach((b) => b.classList.toggle("active", b.dataset.tab === "scanner"));
    document.querySelectorAll(".view").forEach((v) => v.classList.toggle("active", v.id === "view-scanner"));
  }
}

/* ---------- Saved scans ---------- */
function persistSaved() {
  writeStore(KEYS.saved, state.saved);
  $("saved-count-pill").textContent = String(state.saved.length);
}

function saveCurrentScan() {
  if (!state.current) return;
  const sample = state.samples.find((s) => s.id === state.currentSample);
  const label = $("scan-label").value.trim() || (sample ? sample.title : "Lease scan " + (state.saved.length + 1));
  const r = state.current;
  state.saved.unshift({
    id: "scan-" + Date.now(),
    label,
    savedAt: new Date().toISOString(),
    text: state.currentText,
    score: r.score,
    level: r.level,
    tone: r.tone,
    counts: r.counts,
    flagCount: r.flagCount,
    flagTitles: r.flags.map((f) => f.title),
    email: $("counter-email").value,
  });
  state.saved = state.saved.slice(0, 50);
  persistSaved();
  renderSaved();
  showToast("Scan saved");
}

function scoreToneClass(tone) {
  if (tone === "high") return "sev-high";
  if (tone === "elevated") return "sev-medium";
  if (tone === "moderate") return "sev-watch";
  return "sev-clean";
}

function renderSaved() {
  const list = $("saved-list");
  if (!state.saved.length) {
    list.innerHTML = '<div class="empty" style="grid-column:1/-1">No saved scans yet. Scan a lease and press “Save scan”.</div>';
    return;
  }
  list.innerHTML = state.saved
    .map((s) => {
      const d = new Date(s.savedAt);
      const when = isNaN(d) ? "" : d.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });
      return (
        '<div class="saved-item" data-id="' + esc(s.id) + '"><div class="saved-top"><h3 class="saved-title">' + esc(s.label) + '</h3>' +
        '<span class="saved-score num ' + scoreToneClass(s.tone) + '">' + esc(s.score) + "</span></div>" +
        '<div class="saved-meta">' + esc(s.level) + " · " + esc(s.flagCount) + " flags · " + esc(when) + "</div>" +
        '<div class="saved-meta">' + esc((s.flagTitles || []).slice(0, 3).join(" · ")) + ((s.flagTitles || []).length > 3 ? " · …" : "") + "</div>" +
        '<div class="saved-actions"><button type="button" class="btn-primary btn-sm" data-open="' + esc(s.id) + '">Open</button>' +
        '<button type="button" class="btn-outline btn-sm" data-copy-email="' + esc(s.id) + '">Copy email</button>' +
        '<button type="button" class="btn-outline btn-sm btn-danger" data-delete="' + esc(s.id) + '">Delete</button></div></div>'
      );
    })
    .join("");
}

async function openSaved(id) {
  const s = state.saved.find((x) => x.id === id);
  if (!s) return;
  setTab("scanner");
  $("lease-text").value = s.text;
  $("scan-label").value = s.label;
  state.currentText = s.text;
  state.currentSample = null;
  updateWordCount();
  renderSamples();
  const result = await scanText(s.text);
  renderResults(result);
  if (s.email) $("counter-email").value = s.email;
}

/* ---------- Library ---------- */
function renderLibrary() {
  renderLibraryInner();
}

function renderLibraryInner() {
  const chips = ["All", ...CATEGORIES];
  $("category-chips").innerHTML = chips
    .map((c) => '<button type="button" class="chip' + (state.library.category === c ? " active" : "") + '" data-category="' + esc(c) + '">' + esc(c) + "</button>")
    .join("");
  const list = filterClauses(state.clauses, state.library);
  $("library-count").textContent = list.length + " of " + state.clauses.length + " trap clauses" +
    (isPro() ? "" : " · " + FREE_CLAUSE_COUNT + " readable on Free");
  $("library-list").innerHTML = list.length
    ? list
        .map(
          (c) =>
            clauseLocked(c.id)
              ? '<article class="lib-card cf-locked-item" data-cf-locked="1" data-cf-feature="The full clause encyclopedia" role="button" tabindex="0"><div class="flag-top"><div><h3>' + esc(c.title) + " " + gate.pill +
                '</h3><div class="flag-meta">' + esc(c.category) + '</div></div><span class="sev-badge ' + sevClass(c.severity) + '">' + esc(c.severity) + "</span></div>" +
                '<p class="muted">This clause entry is part of Pro. Unlock Pro to read what it looks like, why it hurts and the polite counter-wording.</p></article>'
              :
            '<article class="lib-card ' + sevClass(c.severity) + '"><div class="flag-top"><div><h3>' + esc(c.title) + '</h3><div class="flag-meta">' + esc(c.category) +
            '</div></div><span class="sev-badge ' + sevClass(c.severity) + '">' + esc(c.severity) + "</span></div>" +
            '<p><span class="label">What it usually looks like:</span></p><p class="looks-like">' + esc(c.looksLike) + "</p>" +
            '<p><span class="label">Why it hurts:</span> ' + esc(c.whyItHurts) + "</p>" +
            '<div class="counter"><span class="label">Polite counter-wording:</span> ' + esc(c.counterWording) +
            '<div class="counter-actions"><button type="button" class="btn-outline btn-sm" data-copy="' + esc(c.id) + '">Copy counter-wording</button></div></div></article>'
        )
        .join("")
    : '<div class="empty" style="grid-column:1/-1">No clauses match these filters.</div>';
}

/* ---------- Checklist ---------- */
function allChecklistItems() {
  return state.checklist.phases.flatMap((p) => p.items);
}

function renderChecklist() {
  const items = allChecklistItems();
  const done = items.filter((i) => state.checked[i.id]).length;
  const pct = items.length ? Math.round((done / items.length) * 100) : 0;
  $("checklist-progress").style.width = pct + "%";
  $("checklist-summary").textContent = done + " of " + items.length + " done (" + pct + "%)";
  $("checklist-phases").innerHTML = state.checklist.phases
    .map((p) => {
      const pd = p.items.filter((i) => state.checked[i.id]).length;
      return (
        '<div class="phase"><h3>' + esc(p.title) + '<span class="num">' + pd + "/" + p.items.length + "</span></h3>" +
        p.items
          .map(
            (i) =>
              '<label class="check-item' + (state.checked[i.id] ? " done" : "") + '"><input type="checkbox" data-check="' + esc(i.id) + '"' + (state.checked[i.id] ? " checked" : "") +
              '><span><span class="ci-label">' + esc(i.label) + '</span><br><span class="ci-detail">' + esc(i.detail) + "</span></span></label>"
          )
          .join("") +
        "</div>"
      );
    })
    .join("");
}

/* ---------- Fee adder ---------- */
function renderFeeRows() {
  $("fee-rows").innerHTML = state.fees
    .map(
      (f, idx) =>
        '<div class="fee-row"><input type="checkbox" data-fee-toggle="' + idx + '"' + (f.enabled !== false ? " checked" : "") + ' aria-label="Include ' + esc(f.label) + '">' +
        (f.custom
          ? '<input type="text" data-fee-label="' + idx + '" value="' + esc(f.label) + '" aria-label="Fee name">'
          : '<span class="fee-label">' + esc(f.label) + "</span>") +
        '<input type="number" min="0" step="1" data-fee-amount="' + idx + '" value="' + esc(f.amount) + '" aria-label="' + esc(f.label) + ' amount">' +
        (f.custom ? '<button type="button" class="fee-remove" data-fee-remove="' + idx + '" aria-label="Remove fee">×</button>' : "<span></span>") +
        "</div>"
    )
    .join("");
}

function renderFeeTotals() {
  const t = addFees(state.baseRent, state.fees);
  $("fee-base").textContent = formatMoney(t.baseRent);
  $("fee-junk").textContent = formatMoney(t.junkFees);
  $("fee-monthly").textContent = formatMoney(t.monthlyTotal);
  $("fee-annual").textContent = formatMoney(t.annualTotal);
  $("fee-markup").textContent = t.baseRent > 0
    ? "Add-on fees raise your rent by " + t.markupPct + "% (" + formatMoney(t.annualJunkFees) + " per year)."
    : "Enter your base rent to see the markup.";
  // Pure-SVG stacked comparison bars: advertised rent vs true monthly cost.
  const max = Math.max(1, t.monthlyTotal);
  const W = 250;
  const baseW = (t.baseRent / max) * W;
  const junkW = (t.junkFees / max) * W;
  $("fee-chart").innerHTML =
    '<text x="0" y="16" font-size="12" fill="#475569">Advertised rent</text>' +
    '<rect x="0" y="24" width="' + baseW.toFixed(1) + '" height="22" rx="5" fill="#0f172a"/>' +
    '<text x="' + (baseW + 6).toFixed(1) + '" y="40" font-size="12" font-weight="700" fill="#0f172a">' + esc(formatMoney(t.baseRent)) + "</text>" +
    '<text x="0" y="72" font-size="12" fill="#475569">True monthly cost</text>' +
    '<rect x="0" y="80" width="' + baseW.toFixed(1) + '" height="22" rx="5" fill="#0f172a"/>' +
    (junkW > 0 ? '<rect x="' + baseW.toFixed(1) + '" y="80" width="' + junkW.toFixed(1) + '" height="22" rx="4" fill="#fb7185"/>' : "") +
    '<text x="' + (baseW + junkW + 6).toFixed(1) + '" y="96" font-size="12" font-weight="700" fill="#9f1239">' + esc(formatMoney(t.monthlyTotal)) + "</text>";
  writeStore(KEYS.fees, { baseRent: state.baseRent, fees: state.fees });
}

/* ---------- Events ---------- */
function bindEvents() {
  document.querySelectorAll(".nav-tab").forEach((b) => b.addEventListener("click", () => setTab(b.dataset.tab)));
  document.addEventListener("click", (e) => {
    const el = e.target.closest && e.target.closest("[data-cf-locked]");
    if (el && !isPro()) {
      e.preventDefault();
      e.stopPropagation();
      unlock(el.getAttribute("data-cf-feature") || "This");
    }
  }, true);
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const el = e.target.closest && e.target.closest('[data-cf-locked][role="button"]');
    if (el && !isPro()) { e.preventDefault(); unlock(el.getAttribute("data-cf-feature") || "This"); }
  });

  $("sample-row").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-sample]");
    if (!btn) return;
    const s = state.samples.find((x) => x.id === btn.dataset.sample);
    if (!s) return;
    if (!isPro() && s.id !== FREE_SAMPLE_ID) { unlock("More sample leases"); return; }
    state.currentSample = s.id;
    $("lease-text").value = s.text;
    $("scan-label").value = s.title;
    updateWordCount();
    renderSamples();
    runScan();
  });

  $("lease-text").addEventListener("input", () => {
    updateWordCount();
    if (state.currentSample) {
      state.currentSample = null;
      renderSamples();
    }
  });
  $("scan-btn").addEventListener("click", runScan);
  $("clear-btn").addEventListener("click", clearScan);
  $("save-scan-btn").addEventListener("click", () => { if (!isPro()) { unlock("Saved scans"); return; } saveCurrentScan(); });
  $("copy-email-btn").addEventListener("click", () => copyText($("counter-email").value, "Counter-email copied"));

  document.body.addEventListener("click", (e) => {
    const copyBtn = e.target.closest("[data-copy]");
    if (copyBtn) {
      const c = state.clauses.find((x) => x.id === copyBtn.dataset.copy);
      if (c) copyText(c.counterWording, "Counter-wording copied");
      return;
    }
    const mark = e.target.closest("mark[data-clause]");
    if (mark) {
      const el = $("flag-" + mark.dataset.clause);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        el.classList.remove("flash");
        void el.offsetWidth;
        el.classList.add("flash");
      }
    }
  });

  $("library-search").addEventListener("input", (e) => { state.library.q = e.target.value; renderLibrary(); });
  $("library-severity").addEventListener("change", (e) => { state.library.severity = e.target.value; renderLibrary(); });
  $("category-chips").addEventListener("click", (e) => {
    const chip = e.target.closest("[data-category]");
    if (!chip) return;
    state.library.category = chip.dataset.category;
    renderLibrary();
  });

  $("checklist-phases").addEventListener("change", (e) => {
    const id = e.target.dataset && e.target.dataset.check;
    if (!id) return;
    state.checked[id] = e.target.checked;
    writeStore(KEYS.checklist, state.checked);
    renderChecklist();
  });
  $("reset-checklist-btn").addEventListener("click", () => {
    state.checked = {};
    writeStore(KEYS.checklist, state.checked);
    renderChecklist();
    showToast("Checklist reset");
  });

  $("base-rent").addEventListener("input", (e) => { state.baseRent = Math.max(0, Number(e.target.value) || 0); renderFeeTotals(); });
  $("fee-rows").addEventListener("input", (e) => {
    const d = e.target.dataset;
    if (d.feeAmount !== undefined) state.fees[+d.feeAmount].amount = Math.max(0, Number(e.target.value) || 0);
    if (d.feeLabel !== undefined) state.fees[+d.feeLabel].label = e.target.value;
    renderFeeTotals();
  });
  $("fee-rows").addEventListener("change", (e) => {
    const d = e.target.dataset;
    if (d.feeToggle !== undefined) { state.fees[+d.feeToggle].enabled = e.target.checked; renderFeeTotals(); }
  });
  $("fee-rows").addEventListener("click", (e) => {
    const btn = e.target.closest("[data-fee-remove]");
    if (!btn) return;
    state.fees.splice(+btn.dataset.feeRemove, 1);
    renderFeeRows();
    renderFeeTotals();
  });
  $("add-fee-btn").addEventListener("click", () => {
    state.fees.push({ id: "custom-" + Date.now(), label: "Custom fee", amount: 0, enabled: true, custom: true });
    renderFeeRows();
    renderFeeTotals();
  });

  $("saved-list").addEventListener("click", (e) => {
    const open = e.target.closest("[data-open]");
    if (open) return openSaved(open.dataset.open);
    const cp = e.target.closest("[data-copy-email]");
    if (cp) {
      const s = state.saved.find((x) => x.id === cp.dataset.copyEmail);
      if (s) copyText(s.email || "", "Counter-email copied");
      return;
    }
    const del = e.target.closest("[data-delete]");
    if (del) {
      state.saved = state.saved.filter((x) => x.id !== del.dataset.delete);
      persistSaved();
      renderSaved();
      showToast("Scan deleted");
    }
  });
  $("clear-saved-btn").addEventListener("click", () => {
    if (!state.saved.length) return;
    state.saved = [];
    persistSaved();
    renderSaved();
    showToast("Saved scans cleared");
  });
}

/* ---------- Init ---------- */
async function init() {
  if (window.ClayFolksPro && window.ClayFolksProConfig) {
    const cfg = window.ClayFolksProConfig;
    pro = window.ClayFolksPro.init({
      app: cfg.slug, buyAppUrl: cfg.buyAppUrl, buyAllUrl: cfg.buyAllUrl,
      freeLabel: "Free · 11 of 44 clauses",
      onChange: function () {
        if (!state.clauses.length) return;
        applyGating();
        renderSamples();
        renderLibrary();
        if (state.current) renderResults(state.current);
      }
    });
  }
  try {
    const [clausesRes, samplesRes, checklist] = await Promise.all([
      loadResource("clauses"),
      loadResource("samples"),
      loadResource("checklist"),
    ]);
    state.clauses = clausesRes.clauses || clausesRes;
    state.samples = samplesRes.samples || samplesRes;
    state.checklist = checklist;
  } catch (err) {
    showToast("Could not load lease data");
    return;
  }
  updateEngineBadge();
  $("clause-count-pill").textContent = String(state.clauses.length);

  state.saved = readStore(KEYS.saved, []);
  if (!Array.isArray(state.saved)) state.saved = [];
  state.checked = readStore(KEYS.checklist, {}) || {};
  const feeStore = readStore(KEYS.fees, null);
  state.fees = (state.checklist.defaultFees || []).map((f) => Object.assign({ enabled: true }, f));
  if (feeStore && Array.isArray(feeStore.fees)) {
    state.fees = feeStore.fees;
    state.baseRent = Number(feeStore.baseRent) || 0;
    $("base-rent").value = String(state.baseRent);
  }

  bindEvents();
  renderSamples();
  renderLibrary();
  renderChecklist();
  renderFeeRows();
  renderFeeTotals();
  renderSaved();
  persistSaved();

  // Deep links for sharing and screenshots: ?sample=<id>&tab=<tab>
  const params = new URLSearchParams(location.search);
  const tab = params.get("tab");
  const sampleId = params.get("sample");
  if (sampleId) {
    const s = state.samples.find((x) => x.id === sampleId);
    if (s) {
      state.currentSample = s.id;
      $("lease-text").value = s.text;
      $("scan-label").value = s.title;
      updateWordCount();
      renderSamples();
      await runScan();
    }
  }
  if (params.get("demo") === "saved" && state.saved.length === 0) {
    for (const id of ["suburban-townhome", "private-landlord-duplex", "downtown-highrise"]) {
      const s = state.samples.find((x) => x.id === id);
      if (!s) continue;
      state.currentSample = s.id;
      $("lease-text").value = s.text;
      $("scan-label").value = s.title;
      state.currentText = s.text;
      renderResults(await scanText(s.text));
      saveCurrentScan();
    }
    clearScan();
  }
  applyGating();
  renderSamples();
  if (tab && ["scanner", "library", "checklist", "saved"].includes(tab)) setTab(tab);
  const focus = params.get("focus");
  if (focus) {
    const el = $(focus);
    if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - 12 });
  }

  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
}

init();

// ---------- v2 Severity Chart, Printable Report & Theme ----------
(function wireLrfV2() {
  try {
    const t = localStorage.getItem("lrf.theme");
    if (t === "dark" || t === "light") document.documentElement.setAttribute("data-theme", t);
  } catch {}
  const themeBtn = document.getElementById("theme-toggle");
  if (themeBtn) themeBtn.addEventListener("click", () => {
    const cur = document.documentElement.getAttribute("data-theme");
    const next = cur === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    try { localStorage.setItem("lrf.theme", next); } catch {}
  });
  const updateSevBar = () => {
    const box = document.getElementById("severity-chart");
    if (!box || !state.lastResult) return;
    const bd = severityBreakdown(state.lastResult.flags);
    if (!bd.total) { box.innerHTML = ""; return; }
    box.innerHTML = '<div class="sev-bar-track">' + bd.items.filter(i => i.count > 0).map(i =>
      '<div class="sev-bar-seg" style="width:' + i.pct + '%;background:' + i.color + '" title="' + i.severity + ': ' + i.count + ' (' + i.pct + '%)"></div>'
    ).join("") + '</div>';
  };
  const scanBtn = document.getElementById("scan-btn");
  if (scanBtn) scanBtn.addEventListener("click", () => setTimeout(updateSevBar, 80));
  const sampleRow = document.getElementById("sample-row");
  if (sampleRow) sampleRow.addEventListener("click", () => setTimeout(updateSevBar, 120));
  const printBtn = document.getElementById("print-report-btn");
  if (printBtn) printBtn.addEventListener("click", () => window.print());
  const dlBtn = document.getElementById("download-report-btn");
  if (dlBtn) dlBtn.addEventListener("click", () => {
    if (!state.lastResult) return;
    const lbl = (document.getElementById("scan-label")?.value || "").trim();
    const txt = formatPrintableReport(state.lastResult, lbl);
    const blob = new Blob([txt], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "lease-red-flag-report.txt";
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
})();
