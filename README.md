# Lease Red-Flag Lab

Residential Lease Clause Auditor & Tenant Protection Workbench. Paste a residential lease or load a sample, detect catalogued red-flag clauses, score them High, Medium or Watch, read a plain-English explanation, and prepare negotiation counter-language and a Lease Review Memo.

**Live app:** https://clayfolks.github.io/lease-red-flag-lab/

This is an informational checklist, not legal advice. Lease rules vary by state and city.

## Free vs. Pro

**Free for everyone:**

- Scan the sample leases and pasted text up to 450 words
- Highlighted matches, risk score, and High / Medium / Watch counts
- Plain-English explanation of each flagged clause
- Clause library grouped by security deposit, automatic renewal, early termination, maintenance and habitability, attorney fees, entry notice, subletting, junk fees, and arbitration waivers

**Pro unlocks:**

- Scanning longer pasted leases
- Negotiation counter-language for each flag
- Side-by-side comparison of two leases
- Saved audits in the browser
- Lease Review Memo export as Markdown, JSON, or a printable PDF view, plus a counter-request letter

- [$4.99 App Pro License](https://payhip.com/b/8Evhi)
- [$29.99 ClayFolks All-Access Pass](https://payhip.com/b/DQT94)

To activate, click **Unlock Pro** and paste the license key from the Payhip download. Existing keys remain valid.

## Features

- Pattern-based detection across 44 clause patterns
- Severity scoring and a 0–100 risk score
- Structured clause library with topic and severity filters
- Side-by-side comparison of shared and unique flags
- Saved audits in `localStorage`
- Markdown, JSON and printable memo export
- Light and dark mode, keyboard shortcuts, responsive layout
- Installable offline PWA

## Programming languages and tech stack

- **JavaScript (ES modules):** scanner, audit helpers, and workbench UI
- **HTML and CSS:** responsive editorial layout with light and dark themes
- **JSON:** clause catalog, sample leases and checklist
- **Service worker and web manifest:** installable PWA
- **Node.js `node:test`:** scanner, audit, data, API, Pro gate and PWA tests
- **Express:** optional REST API in `api/`
- **React Native (Expo):** companion app in `mobile/`

## Run it

```bash
npm install
npm test
python3 -m http.server -d web 8080
```

## License

Copyright (c) 2026 ClayFolks
