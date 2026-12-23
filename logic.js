/* ScreenSight core logic — pure, deterministic, no DOM.
   Works in the browser (window.ScreenSightLogic) and in Node (module.exports)
   so the same reconciliation/gap code is unit-tested by test.mjs.
   ALL data here is SYNTHETIC demo data, generated from a fixed seed. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.ScreenSightLogic = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /* ---------- deterministic RNG (mulberry32) ---------- */
  function rng(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const pick = (r, arr) => arr[Math.floor(r() * arr.length)];
  const DAY = 86400000;
  const iso = (t) => new Date(t).toISOString().slice(0, 10);
  const daysBetween = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

  const SITES = [
    { id: "IN-01", name: "Bengaluru", country: "India" },
    { id: "IN-02", name: "Hyderabad", country: "India" },
    { id: "IN-03", name: "Pune", country: "India" },
    { id: "DE-01", name: "Berlin", country: "Germany" },
    { id: "US-01", name: "Boston", country: "USA" },
    { id: "US-02", name: "Austin", country: "USA" },
    { id: "GB-01", name: "London", country: "UK" },
    { id: "JP-01", name: "Osaka", country: "Japan" },
  ];
  const STATUSES = ["Screening", "Eligible", "Randomised", "Screen failure", "Pending review"];
  const OWNERS = ["Unassigned", "Data Management", "Clinical Development", "Site team", "Vendor (Lab)", "Vendor (ECG)"];

  /* ---------- synthetic dataset ----------
     CRF records (what the site entered) + vendor feeds (lab / ECG) that
     deliberately contain mismatches, missing rows and stale refreshes so the
     reconciliation engine has real work to do. Fixed "today" keeps the demo
     and tests reproducible. */
  const TODAY = "2027-02-16"; // Build-phase demo date

  function generateData(seed) {
    const r = rng(seed == null ? 20270216 : seed);
    const today = Date.parse(TODAY);
    const subjects = [], labFeed = [], ecgFeed = [];
    const N = 132;
    for (let i = 0; i < N; i++) {
      const site = SITES[i % SITES.length];
      const id = site.id + "-" + String(1001 + Math.floor(i / SITES.length) * 7 + (i % 3)).slice(0, 4) + "-" + (i + 1);
      const screenedDaysAgo = 3 + Math.floor(r() * 42);
      const screeningDate = iso(today - screenedDaysAgo * DAY);
      const consentOffset = r() < 0.04 ? 1 + Math.floor(r() * 3) : -Math.floor(r() * 2); // consent after screening = gap
      const age = 21 + Math.floor(r() * 58);
      const labResult = pick(r, ["Normal", "Normal", "Normal", "Normal", "Normal", "Normal", "Abnormal — not clinically significant", "Abnormal — not clinically significant", "Abnormal — clinically significant"]);
      const ecgResult = pick(r, ["Normal", "Normal", "Normal", "Normal", "Normal", "Normal", "Abnormal — not clinically significant", "Abnormal — not clinically significant", "Abnormal — clinically significant"]);
      const status = screenedDaysAgo < 10 ? pick(r, ["Screening", "Pending review"])
        : pick(r, STATUSES.concat(["Eligible", "Randomised"]));
      const subj = {
        id, siteId: site.id, siteName: site.name, country: site.country,
        status, screeningDate,
        consentDate: r() < 0.03 ? null : iso(Date.parse(screeningDate) + consentOffset * DAY),
        age, sex: r() < 0.52 ? "F" : "M",
        eligibility: status === "Screen failure" ? "Not eligible"
          : status === "Pending review" || status === "Screening" ? "Pending" : "Eligible",
        crfLab: { sampleDate: iso(Date.parse(screeningDate) + 1 * DAY), result: labResult },
        crfEcg: { date: iso(Date.parse(screeningDate) + 1 * DAY), result: ecgResult },
        lastCrfUpdate: iso(today - Math.floor(r() * 6) * DAY),
      };
      subjects.push(subj);

      /* vendor lab feed: ~8% missing, ~10% result mismatch, refresh age varies */
      if (r() >= 0.05) {
        const mismatch = r() < 0.06;
        labFeed.push({
          subjectId: id, siteId: r() < 0.03 ? pick(r, SITES).id : site.id,
          sampleDate: subj.crfLab.sampleDate,
          result: mismatch ? (labResult === "Normal" ? "Abnormal — clinically significant" : "Normal") : labResult,
          age: r() < 0.04 ? age + pick(r, [-2, 2, 5]) : age,
          receivedDate: iso(Date.parse(screeningDate) + (2 + Math.floor(r() * 5)) * DAY),
          feedUpdated: iso(today - (r() < 0.08 ? 15 + Math.floor(r() * 20) : Math.floor(r() * 6)) * DAY),
        });
      }
      /* vendor ECG feed: ~7% missing, ~9% mismatch */
      if (r() >= 0.05) {
        const mismatch = r() < 0.06;
        ecgFeed.push({
          subjectId: id, siteId: site.id,
          date: subj.crfEcg.date,
          result: mismatch ? (ecgResult === "Normal" ? "Abnormal — clinically significant" : "Normal") : ecgResult,
          receivedDate: iso(Date.parse(screeningDate) + (2 + Math.floor(r() * 4)) * DAY),
          feedUpdated: iso(today - (r() < 0.07 ? 15 + Math.floor(r() * 18) : Math.floor(r() * 6)) * DAY),
        });
      }
    }
    /* a couple of orphan vendor rows (subject unknown to CRF) */
    labFeed.push({ subjectId: "IN-01-9999-X", siteId: "IN-01", sampleDate: "2027-02-10", result: "Normal", age: 44, receivedDate: "2027-02-12", feedUpdated: "2027-02-15" });
    ecgFeed.push({ subjectId: "US-02-8888-X", siteId: "US-02", date: "2027-02-09", result: "Normal", receivedDate: "2027-02-11", feedUpdated: "2027-02-14" });
    return { subjects, labFeed, ecgFeed, today: TODAY, synthetic: true };
  }

  /* ---------- gap rules ---------- */
  const RULES = [
    { id: "R01", name: "Missing vendor lab result", severity: "High", owner: "Vendor (Lab)" },
    { id: "R02", name: "Missing vendor ECG result", severity: "High", owner: "Vendor (ECG)" },
    { id: "R03", name: "Lab result mismatch (CRF vs vendor)", severity: "Critical", owner: "Data Management" },
    { id: "R04", name: "ECG result mismatch (CRF vs vendor)", severity: "Critical", owner: "Data Management" },
    { id: "R05", name: "Stale vendor feed (>14 days)", severity: "Medium", owner: "Data Management" },
    { id: "R06", name: "Consent missing or after screening", severity: "Critical", owner: "Site team" },
    { id: "R07", name: "Eligibility pending >21 days", severity: "Medium", owner: "Clinical Development" },
    { id: "R08", name: "Clinically significant result but marked eligible", severity: "Critical", owner: "Clinical Development" },
    { id: "R09", name: "Site / age mismatch (CRF vs vendor)", severity: "Medium", owner: "Data Management" },
    { id: "R10", name: "Orphan vendor record (no CRF subject)", severity: "High", owner: "Data Management" },
    { id: "R11", name: "Screening window overdue (>45 days, not randomised)", severity: "Low", owner: "Site team" },
  ];
  const ruleById = Object.fromEntries(RULES.map((x) => [x.id, x]));
  const SEV_RANK = { Critical: 0, High: 1, Medium: 2, Low: 3 };

  function issue(ruleId, subj, detail, detectedAgoDays) {
    const rule = ruleById[ruleId];
    return {
      id: ruleId + ":" + subj.id,
      ruleId, ruleName: rule.name, severity: rule.severity,
      subjectId: subj.id, siteId: subj.siteId, siteName: subj.siteName || "",
      status: subj.status || "—", detail,
      suggestedOwner: rule.owner,
      detectedDate: iso(Date.parse(TODAY) - (detectedAgoDays || 0) * DAY),
      ageDays: detectedAgoDays || 0,
    };
  }

  /* ---------- reconciliation engine ---------- */
  function reconcile(data) {
    const labBy = new Map(data.labFeed.map((x) => [x.subjectId, x]));
    const ecgBy = new Map(data.ecgFeed.map((x) => [x.subjectId, x]));
    const known = new Set(data.subjects.map((s) => s.id));
    const issues = [];
    for (const s of data.subjects) {
      const lab = labBy.get(s.id), ecg = ecgBy.get(s.id);
      const sinceScreen = daysBetween(s.screeningDate, data.today);
      if (!lab) issues.push(issue("R01", s, "CRF lab sample " + s.crfLab.sampleDate + " has no matching vendor lab record.", Math.max(0, sinceScreen - 4)));
      if (!ecg) issues.push(issue("R02", s, "CRF ECG " + s.crfEcg.date + " has no matching vendor ECG record.", Math.max(0, sinceScreen - 4)));
      if (lab && lab.result !== s.crfLab.result)
        issues.push(issue("R03", s, "CRF: “" + s.crfLab.result + "” vs vendor lab: “" + lab.result + "”.", Math.max(0, daysBetween(lab.receivedDate, data.today))));
      if (ecg && ecg.result !== s.crfEcg.result)
        issues.push(issue("R04", s, "CRF: “" + s.crfEcg.result + "” vs vendor ECG: “" + ecg.result + "”.", Math.max(0, daysBetween(ecg.receivedDate, data.today))));
      const stale = [];
      if (lab && daysBetween(lab.feedUpdated, data.today) > 14) stale.push("lab feed last updated " + lab.feedUpdated);
      if (ecg && daysBetween(ecg.feedUpdated, data.today) > 14) stale.push("ECG feed last updated " + ecg.feedUpdated);
      if (stale.length) issues.push(issue("R05", s, "Stale refresh: " + stale.join("; ") + ".", 3));
      if (!s.consentDate) issues.push(issue("R06", s, "No informed-consent date recorded in CRF.", sinceScreen));
      else if (daysBetween(s.screeningDate, s.consentDate) > 0)
        issues.push(issue("R06", s, "Consent dated " + s.consentDate + ", after screening on " + s.screeningDate + ".", sinceScreen));
      if (s.eligibility === "Pending" && sinceScreen > 21)
        issues.push(issue("R07", s, "Eligibility still pending " + sinceScreen + " days after screening.", sinceScreen - 21));
      const cs = (x) => /clinically significant$/.test(x) && !/not clinically/.test(x);
      if (s.eligibility === "Eligible" && (cs(s.crfLab.result) || cs(s.crfEcg.result) || (lab && cs(lab.result)) || (ecg && cs(ecg.result))))
        issues.push(issue("R08", s, "Clinically significant lab/ECG result present but subject marked Eligible — confirm eligibility decision.", 2));
      if (lab && (lab.siteId !== s.siteId || lab.age !== s.age))
        issues.push(issue("R09", s, "Vendor lab shows site " + lab.siteId + ", age " + lab.age + "; CRF shows site " + s.siteId + ", age " + s.age + ".", 4));
      if (sinceScreen > 45 && s.status !== "Randomised" && s.status !== "Screen failure")
        issues.push(issue("R11", s, "Screened " + sinceScreen + " days ago and still “" + s.status + "” — screening window may expire.", sinceScreen - 45));
    }
    for (const row of data.labFeed.concat(data.ecgFeed)) {
      if (!known.has(row.subjectId)) {
        const site = SITES.find((x) => x.id === row.siteId) || { name: "" };
        issues.push(issue("R10", { id: row.subjectId, siteId: row.siteId, siteName: site.name, status: "—" },
          "Vendor record received " + row.receivedDate + " with no matching CRF subject.", daysBetween(row.receivedDate, data.today)));
      }
    }
    issues.sort((a, b) => SEV_RANK[a.severity] - SEV_RANK[b.severity] || b.ageDays - a.ageDays || a.id.localeCompare(b.id));
    return issues;
  }

  /* ---------- KPIs ---------- */
  function computeKpis(subjects, issues, workflow) {
    workflow = workflow || {};
    const stateOf = (i) => (workflow[i.id] && workflow[i.id].status) || "Open";
    const open = issues.filter((i) => stateOf(i) !== "Resolved");
    const resolved = issues.length - open.length;
    const bySeverity = { Critical: 0, High: 0, Medium: 0, Low: 0 };
    open.forEach((i) => bySeverity[i.severity]++);
    const subjectsWithGaps = new Set(open.map((i) => i.subjectId)).size;
    const meanAge = open.length ? open.reduce((a, i) => a + i.ageDays, 0) / open.length : 0;
    /* time-to-detect proxy: days from screening to detection for dated issues */
    const subjBy = new Map(subjects.map((s) => [s.id, s]));
    const detect = issues.filter((i) => subjBy.has(i.subjectId))
      .map((i) => Math.max(0, daysBetween(subjBy.get(i.subjectId).screeningDate, i.detectedDate)));
    return {
      subjects: subjects.length,
      totalIssues: issues.length,
      open: open.length, resolved,
      pctClosed: issues.length ? Math.round((resolved / issues.length) * 100) : 100,
      bySeverity, subjectsWithGaps,
      cleanSubjects: subjects.length - subjectsWithGaps,
      meanOpenAgeDays: Math.round(meanAge * 10) / 10,
      meanTimeToDetectDays: detect.length ? Math.round((detect.reduce((a, b) => a + b, 0) / detect.length) * 10) / 10 : 0,
    };
  }

  function filterIssues(issues, workflow, f) {
    workflow = workflow || {}; f = f || {};
    return issues.filter((i) => {
      const w = workflow[i.id] || {};
      if (f.site && i.siteId !== f.site) return false;
      if (f.status && i.status !== f.status) return false;
      if (f.severity && i.severity !== f.severity) return false;
      if (f.rule && i.ruleId !== f.rule) return false;
      if (f.state && (w.status || "Open") !== f.state) return false;
      if (f.q && !(i.subjectId + " " + i.ruleName + " " + i.detail).toLowerCase().includes(f.q.toLowerCase())) return false;
      return true;
    });
  }

  /* Weekly review queue: oldest + most severe open issues first, capped. */
  function weeklyQueue(issues, workflow, cap) {
    workflow = workflow || {};
    return issues
      .filter((i) => ((workflow[i.id] || {}).status || "Open") !== "Resolved")
      .slice()
      .sort((a, b) => SEV_RANK[a.severity] - SEV_RANK[b.severity] || b.ageDays - a.ageDays)
      .slice(0, cap || 25);
  }

  return { generateData, reconcile, computeKpis, filterIssues, weeklyQueue, RULES, SITES, STATUSES, OWNERS, TODAY, daysBetween };
});
