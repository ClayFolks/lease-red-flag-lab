# Lease Red-Flag Lab

An interactive apartment-lease clause checker that scans pasted lease text (or one of 5 realistic sample leases) to flag hidden fees, auto-renewal traps, unfair repair-shifting, and security-deposit pitfalls in plain English, with a Lease Risk Score and polite counter-wording you can send a landlord before signing.

**Live Demo:** [https://clayfolks.github.io/lease-red-flag-lab/](https://clayfolks.github.io/lease-red-flag-lab/)

> Lease Red-Flag Lab is an informational checklist, not legal advice. Lease laws vary by state and city.

## Key Features

- **Paste & Scan Lease Text:** Paste any lease paragraph or load one of 5 sample leases. A pattern and keyword scanner highlights matched clauses by severity (**High**, **Medium**, **Watch**), computes a Lease Risk Score (0–100) shown on a pure-SVG gauge, breaks flags down by category, and explains each flag in plain English. Click a highlight to jump to its flag.
- **Clause Encyclopedia (44 Trap Clauses):** Searchable, filterable library across Fees & Penalties, Auto-Renewal & Notice, Security Deposit, Repairs & Entry, Subletting & Guests, and Liability Waivers. Each clause shows "What it usually looks like", "Why it hurts", and one-click copyable polite counter-wording.
- **Polite Counter-Email:** Builds a ready-to-edit email that combines the counter-wording for every flag found in your scan.
- **Move-In & Pre-Signing Checklist:** Interactive checklist covering before signing, signing, move-in day, and move-out (photos, deposit receipt, utility split, pet/parking addendum, notice deadline), saved in \`localStorage\`.
- **Hidden Monthly Cost Adder:** Totals junk fees such as trash valet, amenity, pest, parking, pet rent, and damage-waiver charges on top of base rent, with a pure-SVG comparison of advertised rent vs. true monthly cost.
- **Saved Scans:** Save scanned lease summaries and custom counter-emails in \`localStorage\`, then reopen, copy, or delete them.
- **Offline-Ready PWA:** Installable, works offline, and falls back to bundled JSON plus the local scanner when the REST API is unavailable (for example on GitHub Pages).

## Screenshots

| Scan a Lease | Risk Score & Highlighted Results |
| --- | --- |
| ![Scan a lease](docs/screenshots/scanner.png) | ![Risk score and highlighted results](docs/screenshots/results.png) |

| Clause Library | Checklist & Hidden Monthly Cost Adder |
| --- | --- |
| ![Clause library](docs/screenshots/library.png) | ![Checklist and fee adder](docs/screenshots/checklist.png) |

| Mobile Viewport |
| --- |
| <img src="docs/screenshots/mobile.png" alt="Mobile view" width="320"> |

## Stack & Project Structure

- \`web/\` — Zero-build plain HTML, CSS, and ES-module JavaScript PWA with relative paths, \`manifest.webmanifest\`, and offline \`sw.js\`.
- \`data/\` — Canonical JSON datasets (\`clauses.json\`, \`samples.json\`, \`checklist.json\`), synced to \`web/data/\` and \`mobile/data/\` via \`npm run sync\`.
- \`api/\` — Express RESTful API (\`/api/health\`, \`/api/clauses\`, \`/api/clauses/:id\`, \`/api/samples\`, \`/api/samples/:id\`, \`/api/checklist\`, \`/api/scan\`, \`/api/fees\`) that also serves \`/web\`.
- \`mobile/\` — Complete React Native (Expo) app with Scanner, Clause Library, Checklist & Fees, and Saved Scans tabs, sharing the same scanner engine and JSON data.
- \`tests/\` — Node built-in test runner suite covering scanner matching, risk-score math, fee-adder math, data integrity, REST API endpoints, PWA/manifest checks, and credit rules.

## Running Locally

### 1. Web App + REST API
\`\`\`bash
npm install
npm test
npm start
# Open http://localhost:3000
\`\`\`

### 2. Scan via the REST API
\`\`\`bash
curl -X POST http://localhost:3000/api/scan \
  -H "Content-Type: application/json" \
  -d '{"sampleId":"downtown-highrise"}'

curl "http://localhost:3000/api/clauses?severity=High"
\`\`\`

### 3. Sync Canonical Data (after editing \`data/\` or \`web/js/scanner.js\`)
\`\`\`bash
npm run sync
\`\`\`

### 4. React Native (Expo) Mobile App
\`\`\`bash
cd mobile
npm install
npm start
\`\`\`

## License

MIT License — see [LICENSE](LICENSE) for details.
