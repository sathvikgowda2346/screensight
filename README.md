# ScreenSight — Integrated Screening & Baseline Data Review Platform

**Novartis India NEST 3.0 · PS-02 · Team SoloCircuit (Sathvik Gowda V R)**
Head-start MVP for the Build phase. Abstract submitted 23 Dec 2026.

> Not another dashboard — a reconciliation and gap-resolution workflow.

## How to open

Double-click **`index.html`**. That's it — plain HTML/CSS/JS, no build step,
no internet, no libraries. Works on laptop and phone browsers, fully offline.

## What it does

Screening CRFs and vendor (lab / ECG) feeds usually live in separate listings
and Excel files, so gaps are found late. ScreenSight unifies them:

1. **Ingest** — screening CRF records + vendor lab/ECG feeds, refreshed on the
   LSH/DTS cadence (the *Simulate vendor refresh* button re-runs the demo feed).
2. **Reconcile** — every CRF record is matched against the vendor feeds.
   Mismatches, missing records, stale feeds and protocol gaps are flagged
   with the evidence (CRF value vs vendor value) attached.
3. **Resolve** — each gap is an owned issue: assign it, comment, mark
   in-progress/resolved. Every action lands in the audit trail.

### Features

- **Synthetic dataset, clearly labelled** — 132 subjects across 8 sites
  (Bengaluru, Hyderabad, Pune, Berlin, Boston, Austin, London, Osaka),
  generated deterministically in JS from a fixed seed. No real patient data.
- **KPI header** — subjects screened, open gaps, critical open, subjects with
  gaps, mean time-to-detect, mean open-gap age, % gaps closed.
- **Filters** — search, site, subject status, severity, rule, workflow state.
- **Dashboard** — open gaps by severity and by site, full subject table with
  per-subject open-gap counts.
- **11 gap rules** with severity and suggested owner:
  R01 missing vendor lab · R02 missing vendor ECG · R03 lab mismatch ·
  R04 ECG mismatch · R05 stale vendor feed (>14 d) · R06 consent missing/after
  screening · R07 eligibility pending >21 d · R08 clinically significant result
  but marked eligible · R09 site/age mismatch · R10 orphan vendor record ·
  R11 screening window overdue.
- **Issue workflow** — assign (Data Management / Clinical Development / Site
  team / Vendor), comment, resolve/reopen; persisted in `localStorage`.
- **Weekly review queue** — the 25 most severe, oldest open gaps: the agenda
  for the weekly DM + Clinical Development review.
- **Audit trail** — every assignment, comment and status change, timestamped.

## Files

| File | Purpose |
|---|---|
| `index.html` | Page structure |
| `style.css` | Styling (responsive, phone + desktop) |
| `logic.js` | Pure core: synthetic data generation, reconciliation engine, gap rules, KPIs, filtering. Runs in browser **and** Node. |
| `app.js` | UI wiring, workflow state, localStorage persistence |
| `test.mjs` | Node test suite for the logic |

## Tests

```bash
node test.mjs
```

23 checks: determinism, rule coverage, clean-subject edge case (zero issues),
consent/eligibility flags, KPI maths, filtering, weekly-queue ordering.
All passing at time of writing (demo data: 97 issues, 76/132 subjects with
gaps, mean time-to-detect 13.4 days).

## Notes / next steps for Build phase

- Swap the synthetic generator for CSV/Excel + API ingestion using the
  template schema provided with the problem statement.
- Serverless backend (API + Lambda-style functions + DynamoDB-style store)
  with scheduled LSH/DTS refresh and role-based access, per the abstract.
- Success metrics already instrumented in the KPI header: time-to-detect a
  gap, % gaps closed before last-patient-first-treatment, review hours saved.
