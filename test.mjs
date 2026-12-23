/* ScreenSight logic tests — run: node test.mjs */
import { createRequire } from "node:module";
const L = createRequire(import.meta.url)("./logic.js");

let pass = 0, fail = 0;
const ok = (name, cond) => { cond ? pass++ : fail++; console.log((cond ? "PASS" : "FAIL") + "  " + name); };

const data = L.generateData();
const data2 = L.generateData();
ok("dataset is synthetic-labelled", data.synthetic === true);
ok("deterministic: same seed, same subjects", JSON.stringify(data.subjects) === JSON.stringify(data2.subjects));
ok("132 subjects across 8 sites", data.subjects.length === 132 && new Set(data.subjects.map(s => s.siteId)).size === 8);
ok("vendor feeds present", data.labFeed.length > 100 && data.ecgFeed.length > 100);

const issues = L.reconcile(data);
ok("reconciliation finds gaps", issues.length > 40);
ok("every issue has rule/severity/owner/detail", issues.every(i => i.ruleId && i.severity && i.suggestedOwner && i.detail));
ok("issue ids unique", new Set(issues.map(i => i.id)).size === issues.length);
ok("sorted Critical first", issues[0].severity === "Critical");
const rulesHit = new Set(issues.map(i => i.ruleId));
ok("at least 8 of 11 gap rules fire on demo data (" + [...rulesHit].sort().join(",") + ")", rulesHit.size >= 8);
ok("orphan vendor records flagged (R10)", issues.some(i => i.ruleId === "R10"));
ok("mismatches flagged (R03/R04)", issues.some(i => i.ruleId === "R03") && issues.some(i => i.ruleId === "R04"));
ok("missing vendor rows flagged (R01/R02)", issues.some(i => i.ruleId === "R01") && issues.some(i => i.ruleId === "R02"));

/* hand-built edge case: clean subject => no issues */
const clean = {
  today: L.TODAY, synthetic: true,
  subjects: [{ id: "X-1", siteId: "IN-01", siteName: "Bengaluru", status: "Eligible", screeningDate: "2027-02-10",
    consentDate: "2027-02-09", age: 40, sex: "F", eligibility: "Eligible",
    crfLab: { sampleDate: "2027-02-11", result: "Normal" }, crfEcg: { date: "2027-02-11", result: "Normal" }, lastCrfUpdate: "2027-02-15" }],
  labFeed: [{ subjectId: "X-1", siteId: "IN-01", sampleDate: "2027-02-11", result: "Normal", age: 40, receivedDate: "2027-02-13", feedUpdated: "2027-02-15" }],
  ecgFeed: [{ subjectId: "X-1", siteId: "IN-01", date: "2027-02-11", result: "Normal", receivedDate: "2027-02-13", feedUpdated: "2027-02-15" }],
};
ok("clean subject produces zero issues", L.reconcile(clean).length === 0);

/* hand-built: consent after screening + CS result but eligible */
const bad = structuredClone(clean);
bad.subjects[0].consentDate = "2027-02-12";
bad.subjects[0].crfLab.result = "Abnormal — clinically significant";
bad.labFeed[0].result = "Abnormal — clinically significant";
const badIssues = L.reconcile(bad).map(i => i.ruleId);
ok("consent-after-screening flagged (R06)", badIssues.includes("R06"));
ok("CS-result-but-eligible flagged (R08)", badIssues.includes("R08"));

const kpis = L.computeKpis(data.subjects, issues, {});
ok("KPIs: open = total when nothing resolved", kpis.open === issues.length && kpis.pctClosed === 0);
const wf = { [issues[0].id]: { status: "Resolved" }, [issues[1].id]: { status: "Resolved" } };
const k2 = L.computeKpis(data.subjects, issues, wf);
ok("KPIs: resolving 2 updates open/% closed", k2.open === issues.length - 2 && k2.resolved === 2 && k2.pctClosed > 0);
ok("KPIs: severity buckets sum to open", Object.values(k2.bySeverity).reduce((a, b) => a + b, 0) === k2.open);
ok("time-to-detect is a sane number", kpis.meanTimeToDetectDays >= 0 && kpis.meanTimeToDetectDays < 60);

ok("filter by severity works", L.filterIssues(issues, {}, { severity: "Critical" }).every(i => i.severity === "Critical"));
ok("filter by site works", L.filterIssues(issues, {}, { site: "IN-01" }).every(i => i.siteId === "IN-01"));
ok("filter by resolved state works", L.filterIssues(issues, wf, { state: "Resolved" }).length === 2);
const q = L.weeklyQueue(issues, wf, 25);
ok("weekly queue capped, open only, severe first", q.length === 25 && q[0].severity === "Critical" && !q.some(i => wf[i.id]));

console.log("\n" + pass + " passed, " + fail + " failed · demo data: " + issues.length + " issues, " +
  kpis.subjectsWithGaps + "/" + kpis.subjects + " subjects with gaps, mean time-to-detect " + kpis.meanTimeToDetectDays + "d");
process.exit(fail ? 1 : 0);
