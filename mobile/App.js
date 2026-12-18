// Made by Farbod Yekta.
import React, { useMemo, useState } from "react";
import {
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { StatusBar } from "expo-status-bar";

import clausesData from "./data/clauses.json";
import samplesData from "./data/samples.json";
import checklistData from "./data/checklist.json";
import {
  CATEGORIES,
  addFees,
  buildCounterEmail,
  filterClauses,
  formatMoney,
  scanLease,
} from "./src/scanner";

const TABS = [
  { id: "scanner", label: "Scanner" },
  { id: "library", label: "Library" },
  { id: "checklist", label: "Checklist" },
  { id: "saved", label: "Saved" },
];

const SEV_COLORS = {
  High: { bg: "#fee2e2", fg: "#991b1b", bar: "#dc2626" },
  Medium: { bg: "#fef3c7", fg: "#92400e", bar: "#d97706" },
  Watch: { bg: "#dbeafe", fg: "#1e40af", bar: "#2563eb" },
};

function sev(s) {
  return SEV_COLORS[s] || SEV_COLORS.Watch;
}

function Pill({ label, active, onPress }) {
  return (
    <TouchableOpacity onPress={onPress} style={[styles.pill, active && styles.pillActive]}>
      <Text style={[styles.pillText, active && styles.pillTextActive]}>{label}</Text>
    </TouchableOpacity>
  );
}

function FlagCard({ flag }) {
  const c = sev(flag.severity);
  return (
    <View style={[styles.flag, { borderLeftColor: c.bar }]}>
      <View style={styles.rowBetween}>
        <View style={{ flex: 1 }}>
          <Text style={styles.flagTitle}>{flag.title}</Text>
          <Text style={styles.muted}>{flag.category}</Text>
        </View>
        <View style={[styles.badge, { backgroundColor: c.bg }]}>
          <Text style={[styles.badgeText, { color: c.fg }]}>{flag.severity}</Text>
        </View>
      </View>
      {flag.excerpt ? <Text style={styles.excerpt}>“{flag.excerpt}”</Text> : null}
      {flag.looksLike && !flag.excerpt ? <Text style={styles.excerpt}>{flag.looksLike}</Text> : null}
      <Text style={styles.body}>
        <Text style={styles.bold}>Why it hurts: </Text>
        {flag.whyItHurts}
      </Text>
      <View style={styles.counter}>
        <Text style={styles.counterText}>
          <Text style={styles.bold}>Polite counter-wording: </Text>
          {flag.counterWording}
        </Text>
      </View>
    </View>
  );
}

function ScoreBar({ score, tone }) {
  const color = tone === "high" ? "#dc2626" : tone === "elevated" ? "#d97706" : tone === "moderate" ? "#2563eb" : "#059669";
  return (
    <View style={styles.scoreTrack}>
      <View style={[styles.scoreFill, { width: Math.max(2, score) + "%", backgroundColor: color }]} />
    </View>
  );
}

export default function App() {
  const [tab, setTab] = useState("scanner");
  const [text, setText] = useState(samplesData[0].text);
  const [sampleId, setSampleId] = useState(samplesData[0].id);
  const [result, setResult] = useState(() => scanLease(samplesData[0].text, clausesData));
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("All");
  const [checked, setChecked] = useState({});
  const [baseRent, setBaseRent] = useState("1850");
  const [fees, setFees] = useState(() => checklistData.defaultFees.map((f) => Object.assign({ enabled: true }, f)));
  const [saved, setSaved] = useState([]);

  const library = useMemo(() => filterClauses(clausesData, { q: query, category }), [query, category]);
  const totals = useMemo(() => addFees(baseRent, fees), [baseRent, fees]);
  const email = useMemo(() => (result ? buildCounterEmail(result.flags) : ""), [result]);
  const allItems = checklistData.phases.flatMap((p) => p.items);
  const doneCount = allItems.filter((i) => checked[i.id]).length;

  function loadSample(s) {
    setSampleId(s.id);
    setText(s.text);
    setResult(scanLease(s.text, clausesData));
  }

  function saveScan() {
    if (!result) return;
    const sample = samplesData.find((s) => s.id === sampleId);
    setSaved((prev) => [
      {
        id: String(Date.now()),
        label: sample ? sample.title : "Pasted lease " + (prev.length + 1),
        text,
        score: result.score,
        level: result.level,
        flagCount: result.flagCount,
        email,
      },
      ...prev,
    ]);
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar style="light" />
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Lease Red-Flag Lab</Text>
        <Text style={styles.headerSub}>Spot lease traps before you sign</Text>
      </View>
      <View style={styles.disclaimer}>
        <Text style={styles.disclaimerText}>Educational checklist only, not legal advice.</Text>
      </View>

      <ScrollView style={styles.content} contentContainerStyle={{ padding: 14, paddingBottom: 30 }}>
        {tab === "scanner" && (
          <View>
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Sample leases</Text>
              <View style={styles.pillWrap}>
                {samplesData.map((s) => (
                  <Pill key={s.id} label={s.title} active={sampleId === s.id} onPress={() => loadSample(s)} />
                ))}
              </View>
              <TextInput
                style={styles.textarea}
                multiline
                value={text}
                onChangeText={(v) => {
                  setText(v);
                  setSampleId(null);
                }}
                placeholder="Paste lease text…"
              />
              <TouchableOpacity style={styles.primaryBtn} onPress={() => setResult(scanLease(text, clausesData))}>
                <Text style={styles.primaryBtnText}>Scan for red flags</Text>
              </TouchableOpacity>
            </View>

            {result && (
              <View style={styles.card}>
                <View style={styles.rowBetween}>
                  <Text style={styles.sectionTitle}>Lease Risk Score</Text>
                  <Text style={styles.scoreBig}>{result.score}/100</Text>
                </View>
                <ScoreBar score={result.score} tone={result.tone} />
                <Text style={styles.level}>{result.level}</Text>
                <View style={styles.countRow}>
                  {["High", "Medium", "Watch"].map((k) => (
                    <View key={k} style={[styles.countBox, { backgroundColor: sev(k).bg }]}>
                      <Text style={[styles.countNum, { color: sev(k).fg }]}>{result.counts[k] || 0}</Text>
                      <Text style={[styles.countLabel, { color: sev(k).fg }]}>{k}</Text>
                    </View>
                  ))}
                </View>
                <TouchableOpacity style={styles.secondaryBtn} onPress={saveScan}>
                  <Text style={styles.secondaryBtnText}>Save scan</Text>
                </TouchableOpacity>
              </View>
            )}

            {result &&
              result.flags.map((f) => <FlagCard key={f.clauseId} flag={f} />)}

            {result && result.flags.length > 0 && (
              <View style={styles.card}>
                <Text style={styles.sectionTitle}>Polite counter-email</Text>
                <Text style={styles.email}>{email}</Text>
              </View>
            )}
          </View>
        )}

        {tab === "library" && (
          <View>
            <TextInput style={styles.input} value={query} onChangeText={setQuery} placeholder="Search clauses…" />
            <View style={styles.pillWrap}>
              {["All", ...CATEGORIES].map((c) => (
                <Pill key={c} label={c} active={category === c} onPress={() => setCategory(c)} />
              ))}
            </View>
            <Text style={styles.muted}>{library.length} of {clausesData.length} trap clauses</Text>
            {library.map((c) => (
              <FlagCard key={c.id} flag={c} />
            ))}
          </View>
        )}

        {tab === "checklist" && (
          <View>
            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Move-in & pre-signing checklist</Text>
              <Text style={styles.muted}>{doneCount} of {allItems.length} done</Text>
              {checklistData.phases.map((p) => (
                <View key={p.id} style={{ marginTop: 10 }}>
                  <Text style={styles.phaseTitle}>{p.title}</Text>
                  {p.items.map((i) => (
                    <TouchableOpacity
                      key={i.id}
                      style={styles.checkRow}
                      onPress={() => setChecked((prev) => Object.assign({}, prev, { [i.id]: !prev[i.id] }))}
                    >
                      <View style={[styles.checkbox, checked[i.id] && styles.checkboxOn]}>
                        {checked[i.id] ? <Text style={styles.checkmark}>✓</Text> : null}
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.checkLabel, checked[i.id] && styles.checkDone]}>{i.label}</Text>
                        <Text style={styles.muted}>{i.detail}</Text>
                      </View>
                    </TouchableOpacity>
                  ))}
                </View>
              ))}
            </View>

            <View style={styles.card}>
              <Text style={styles.sectionTitle}>Hidden Monthly Cost Adder</Text>
              <Text style={styles.label}>Base monthly rent ($)</Text>
              <TextInput style={styles.input} keyboardType="numeric" value={baseRent} onChangeText={setBaseRent} />
              {fees.map((f, idx) => (
                <View key={f.id} style={styles.feeRow}>
                  <TouchableOpacity
                    onPress={() =>
                      setFees((prev) => prev.map((x, i) => (i === idx ? Object.assign({}, x, { enabled: x.enabled === false }) : x)))
                    }
                    style={[styles.checkbox, f.enabled !== false && styles.checkboxRose]}
                  >
                    {f.enabled !== false ? <Text style={styles.checkmark}>✓</Text> : null}
                  </TouchableOpacity>
                  <Text style={styles.feeLabel}>{f.label}</Text>
                  <TextInput
                    style={styles.feeInput}
                    keyboardType="numeric"
                    value={String(f.amount)}
                    onChangeText={(v) =>
                      setFees((prev) => prev.map((x, i) => (i === idx ? Object.assign({}, x, { amount: Number(v) || 0 }) : x)))
                    }
                  />
                </View>
              ))}
              <View style={styles.totalRow}><Text style={styles.muted}>Base rent</Text><Text style={styles.totalVal}>{formatMoney(totals.baseRent)}</Text></View>
              <View style={styles.totalRow}><Text style={styles.muted}>Add-on fees</Text><Text style={styles.totalVal}>{formatMoney(totals.junkFees)}</Text></View>
              <View style={[styles.totalRow, styles.grand]}><Text style={styles.bold}>True monthly cost</Text><Text style={styles.grandVal}>{formatMoney(totals.monthlyTotal)}</Text></View>
              <View style={styles.totalRow}><Text style={styles.muted}>True yearly cost</Text><Text style={styles.totalVal}>{formatMoney(totals.annualTotal)}</Text></View>
              <Text style={styles.muted}>Add-on fees raise your rent by {totals.markupPct}%.</Text>
            </View>
          </View>
        )}

        {tab === "saved" && (
          <View>
            {saved.length === 0 ? (
              <View style={styles.card}>
                <Text style={styles.muted}>No saved scans yet. Scan a lease and tap “Save scan”.</Text>
              </View>
            ) : (
              saved.map((s) => (
                <View key={s.id} style={styles.card}>
                  <View style={styles.rowBetween}>
                    <Text style={styles.flagTitle}>{s.label}</Text>
                    <Text style={styles.scoreBig}>{s.score}</Text>
                  </View>
                  <Text style={styles.muted}>{s.level} · {s.flagCount} flags</Text>
                  <View style={styles.actionRow}>
                    <TouchableOpacity
                      style={styles.smallBtn}
                      onPress={() => {
                        setText(s.text);
                        setSampleId(null);
                        setResult(scanLease(s.text, clausesData));
                        setTab("scanner");
                      }}
                    >
                      <Text style={styles.smallBtnText}>Open</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={styles.smallBtn} onPress={() => setSaved((prev) => prev.filter((x) => x.id !== s.id))}>
                      <Text style={styles.smallBtnText}>Delete</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))
            )}
          </View>
        )}
      </ScrollView>

      <View style={styles.tabBar}>
        {TABS.map((t) => (
          <TouchableOpacity key={t.id} style={[styles.tabBtn, tab === t.id && styles.tabBtnActive]} onPress={() => setTab(t.id)}>
            <Text style={[styles.tabText, tab === t.id && styles.tabTextActive]}>{t.label}</Text>
          </TouchableOpacity>
        ))}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#f4f6f9" },
  header: { backgroundColor: "#0f172a", paddingHorizontal: 16, paddingTop: 14, paddingBottom: 12 },
  headerTitle: { color: "#f8fafc", fontSize: 20, fontWeight: "700" },
  headerSub: { color: "#94a3b8", fontSize: 13, marginTop: 2 },
  disclaimer: { backgroundColor: "#fff7ed", paddingHorizontal: 16, paddingVertical: 6, borderBottomWidth: 1, borderColor: "#fed7aa" },
  disclaimerText: { color: "#9a3412", fontSize: 12 },
  content: { flex: 1 },
  card: { backgroundColor: "#ffffff", borderRadius: 12, padding: 14, marginBottom: 12, borderWidth: 1, borderColor: "#e2e8f0" },
  sectionTitle: { fontSize: 16, fontWeight: "700", color: "#0f172a", marginBottom: 6 },
  pillWrap: { flexDirection: "row", flexWrap: "wrap", marginBottom: 8 },
  pill: { paddingHorizontal: 11, paddingVertical: 6, borderRadius: 999, backgroundColor: "#e2e8f0", marginRight: 6, marginBottom: 6 },
  pillActive: { backgroundColor: "#0f172a" },
  pillText: { color: "#334155", fontWeight: "600", fontSize: 12 },
  pillTextActive: { color: "#ffffff" },
  textarea: { minHeight: 170, borderWidth: 1, borderColor: "#cbd5e1", borderRadius: 8, padding: 10, textAlignVertical: "top", fontSize: 13, backgroundColor: "#f8fafc" },
  input: { borderWidth: 1, borderColor: "#cbd5e1", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, fontSize: 14, backgroundColor: "#ffffff", marginBottom: 8 },
  primaryBtn: { backgroundColor: "#0f172a", borderRadius: 8, paddingVertical: 12, alignItems: "center", marginTop: 10 },
  primaryBtnText: { color: "#ffffff", fontWeight: "700", fontSize: 15 },
  secondaryBtn: { borderWidth: 1, borderColor: "#cbd5e1", borderRadius: 8, paddingVertical: 9, alignItems: "center", marginTop: 12 },
  secondaryBtnText: { color: "#0f172a", fontWeight: "700" },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  scoreBig: { fontSize: 24, fontWeight: "800", color: "#0f172a" },
  scoreTrack: { height: 12, backgroundColor: "#e2e8f0", borderRadius: 999, overflow: "hidden", marginTop: 4 },
  scoreFill: { height: "100%", borderRadius: 999 },
  level: { marginTop: 6, fontWeight: "700", color: "#334155" },
  countRow: { flexDirection: "row", marginTop: 10 },
  countBox: { flex: 1, alignItems: "center", paddingVertical: 8, borderRadius: 8, marginRight: 6 },
  countNum: { fontSize: 18, fontWeight: "800" },
  countLabel: { fontSize: 11, fontWeight: "700", textTransform: "uppercase" },
  flag: { backgroundColor: "#ffffff", borderRadius: 10, borderWidth: 1, borderColor: "#e2e8f0", borderLeftWidth: 4, padding: 12, marginBottom: 10 },
  flagTitle: { fontSize: 15, fontWeight: "700", color: "#0f172a" },
  muted: { fontSize: 12, color: "#64748b", marginTop: 2 },
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  badgeText: { fontSize: 11, fontWeight: "800", textTransform: "uppercase" },
  excerpt: { fontStyle: "italic", color: "#475569", marginTop: 6, fontSize: 13 },
  body: { marginTop: 6, fontSize: 13, color: "#0f172a", lineHeight: 19 },
  bold: { fontWeight: "700" },
  counter: { marginTop: 8, backgroundColor: "#f0fdf4", borderWidth: 1, borderColor: "#bbf7d0", borderRadius: 8, padding: 8 },
  counterText: { color: "#14532d", fontSize: 13, lineHeight: 19 },
  email: { fontSize: 12, color: "#334155", lineHeight: 18 },
  phaseTitle: { fontWeight: "700", fontSize: 14, color: "#0f172a", marginBottom: 4 },
  checkRow: { flexDirection: "row", alignItems: "flex-start", paddingVertical: 6 },
  checkbox: { width: 20, height: 20, borderRadius: 5, borderWidth: 1.5, borderColor: "#94a3b8", marginRight: 10, alignItems: "center", justifyContent: "center" },
  checkboxOn: { backgroundColor: "#059669", borderColor: "#059669" },
  checkboxRose: { backgroundColor: "#e11d48", borderColor: "#e11d48" },
  checkmark: { color: "#ffffff", fontSize: 13, fontWeight: "800" },
  checkLabel: { fontSize: 13, fontWeight: "600", color: "#0f172a" },
  checkDone: { textDecorationLine: "line-through", color: "#64748b" },
  label: { fontSize: 12, fontWeight: "600", color: "#475569", marginBottom: 4 },
  feeRow: { flexDirection: "row", alignItems: "center", marginBottom: 6 },
  feeLabel: { flex: 1, fontSize: 13, color: "#0f172a" },
  feeInput: { width: 80, borderWidth: 1, borderColor: "#cbd5e1", borderRadius: 6, paddingHorizontal: 8, paddingVertical: 5, textAlign: "right" },
  totalRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 },
  totalVal: { fontWeight: "700", color: "#0f172a" },
  grand: { borderTopWidth: 1, borderBottomWidth: 1, borderColor: "#cbd5e1", marginVertical: 4, paddingVertical: 6 },
  grandVal: { fontWeight: "800", color: "#9f1239" },
  actionRow: { flexDirection: "row", marginTop: 10 },
  smallBtn: { flex: 1, borderWidth: 1, borderColor: "#cbd5e1", borderRadius: 8, paddingVertical: 7, alignItems: "center", marginRight: 8 },
  smallBtnText: { fontWeight: "700", fontSize: 13, color: "#0f172a" },
  tabBar: { flexDirection: "row", backgroundColor: "#ffffff", borderTopWidth: 1, borderColor: "#e2e8f0" },
  tabBtn: { flex: 1, paddingVertical: 12, alignItems: "center" },
  tabBtnActive: { borderTopWidth: 3, borderTopColor: "#e11d48" },
  tabText: { fontSize: 12, fontWeight: "600", color: "#64748b" },
  tabTextActive: { color: "#0f172a", fontWeight: "700" },
});
