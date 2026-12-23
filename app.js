/* ScreenSight UI — all data synthetic, everything runs locally. */
(function () {
  "use strict";
  const L = window.ScreenSightLogic;
  const $ = (s) => document.querySelector(s);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  let seed = 20270216;
  let data = L.generateData(seed);
  let issues = L.reconcile(data);

  /* workflow + audit persisted locally */
  const LS_KEY = "screensight-workflow-v1";
  let store = { workflow: {}, audit: [] };
  try { store = Object.assign(store, JSON.parse(localStorage.getItem(LS_KEY) || "{}")); } catch (e) { /* fresh */ }
  const save = () => { try { localStorage.setItem(LS_KEY, JSON.stringify(store)); } catch (e) {} };
  function audit(action, issue, extra) {
    store.audit.unshift({ when: new Date().toISOString(), action, issueId: issue.id,
      subjectId: issue.subjectId, rule: issue.ruleId + " " + issue.ruleName, extra: extra || "" });
    save();
  }
  const wf = (i) => store.workflow[i.id] || (store.workflow[i.id] = { status: "Open", owner: i.suggestedOwner, comments: [] });

  /* filters */
  const filters = { q: "", site: "", status: "", severity: "", rule: "", state: "" };
  function fillSelect(sel, values) {
    values.forEach((v) => { const o = document.createElement("option"); o.value = v[0]; o.textContent = v[1]; sel.appendChild(o); });
  }
  fillSelect($("#f-site"), L.SITES.map((s) => [s.id, s.id + " · " + s.name]));
  fillSelect($("#f-status"), L.STATUSES.map((s) => [s, s]));
  fillSelect($("#f-rule"), L.RULES.map((r) => [r.id, r.id + " · " + r.name]));
  [["#f-q", "q", "input"], ["#f-site", "site", "change"], ["#f-status", "status", "change"],
   ["#f-severity", "severity", "change"], ["#f-rule", "rule", "change"], ["#f-state", "state", "change"]]
    .forEach(([sel, key, ev]) => $(sel).addEventListener(ev, (e) => { filters[key] = e.target.value; render(); }));

  /* tabs */
  document.querySelectorAll(".tab").forEach((t) => t.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach((x) => x.classList.toggle("active", x === t));
    ["dashboard", "issues", "queue", "rules", "audit"].forEach((v) =>
      $("#view-" + v).classList.toggle("hidden", v !== t.dataset.tab));
  }));

  $("#btn-refresh").addEventListener("click", () => {
    seed += 1; data = L.generateData(seed); issues = L.reconcile(data);
    render();
  });
  $("#btn-reset").addEventListener("click", () => {
    if (!confirm("Clear all saved assignments, comments and audit history?")) return;
    store = { workflow: {}, audit: [] }; save(); render();
  });

  const SEV_COLOR = { Critical: "#c0392b", High: "#e67e22", Medium: "#d4a017", Low: "#5b8db8" };

  function renderKpis() {
    const k = L.computeKpis(data.subjects, issues, store.workflow);
    $("#tab-issue-count").textContent = k.open;
    $("#kpis").innerHTML = [
      ["Subjects screened", k.subjects, ""],
      ["Open gaps", k.open, k.open ? "alert" : "good"],
      ["Critical open", k.bySeverity.Critical, k.bySeverity.Critical ? "alert" : "good"],
      ["Subjects with gaps", k.subjectsWithGaps + " / " + k.subjects, ""],
      ["Mean time-to-detect", k.meanTimeToDetectDays + " d", ""],
      ["Mean open-gap age", k.meanOpenAgeDays + " d", ""],
      ["Gaps closed", k.pctClosed + "%", "good"],
    ].map(([l, v, cls]) => `<div class="kpi ${cls}"><div class="v">${esc(v)}</div><div class="l">${esc(l)}</div></div>`).join("");
    $("#feed-meta").textContent =
      `Demo snapshot ${data.today} · ${data.subjects.length} CRF subjects · ${data.labFeed.length} vendor lab rows · ${data.ecgFeed.length} vendor ECG rows · ${issues.length} gaps from ${L.RULES.length} rules.`;
    return k;
  }

  function bars(el, rows) {
    const max = Math.max(1, ...rows.map((r) => r[1]));
    el.innerHTML = rows.map(([label, v, color]) =>
      `<div class="bar-row"><span>${esc(label)}</span><span class="bar"><i style="width:${Math.round(v / max * 100)}%;background:${color}"></i></span><strong>${v}</strong></div>`).join("");
  }

  function renderDashboard() {
    const open = issues.filter((i) => (store.workflow[i.id] || {}).status !== "Resolved");
    bars($("#chart-severity"), ["Critical", "High", "Medium", "Low"].map((s) =>
      [s, open.filter((i) => i.severity === s).length, SEV_COLOR[s]]));
    bars($("#chart-site"), L.SITES.map((s) =>
      [s.id + " " + s.name, open.filter((i) => i.siteId === s.id).length, "#0b5fa5"]));

    const gapCount = {};
    open.forEach((i) => { gapCount[i.subjectId] = (gapCount[i.subjectId] || 0) + 1; });
    const rows = data.subjects.filter((s) =>
      (!filters.site || s.siteId === filters.site) &&
      (!filters.status || s.status === filters.status) &&
      (!filters.q || s.id.toLowerCase().includes(filters.q.toLowerCase())));
    $("#subject-count").textContent = `— showing ${rows.length} of ${data.subjects.length}`;
    $("#subject-table tbody").innerHTML = rows.map((s) => {
      const g = gapCount[s.id] || 0;
      const short = (x) => x.replace("Abnormal — not clinically significant", "Abn. (NCS)")
                            .replace("Abnormal — clinically significant", "Abn. (CS)");
      return `<tr><td><strong>${esc(s.id)}</strong></td><td>${esc(s.siteId)} ${esc(s.siteName)}</td>
        <td>${esc(s.status)}</td><td>${esc(s.screeningDate)}</td>
        <td>${s.consentDate ? esc(s.consentDate) : '<span style="color:var(--crit);font-weight:700">missing</span>'}</td>
        <td>${esc(s.eligibility)}</td><td>${esc(short(s.crfLab.result))}</td><td>${esc(short(s.crfEcg.result))}</td>
        <td><span class="gap-badge ${g ? "has" : ""}">${g}</span></td></tr>`;
    }).join("");
  }

  function issueCard(i) {
    const w = wf(i);
    const stateCls = w.status.replace(" ", "");
    const owners = L.OWNERS.map((o) => `<option ${o === w.owner ? "selected" : ""}>${esc(o)}</option>`).join("");
    const comments = (w.comments || []).map((c) =>
      `<li>${esc(c.text)} <span class="who">— ${esc(c.by)}, ${esc(c.when.slice(0, 16).replace("T", " "))}</span></li>`).join("");
    return `<article class="issue sev-${i.severity} ${w.status === "Resolved" ? "resolved" : ""}" data-id="${esc(i.id)}">
      <div class="issue-head">
        <span class="sev sev-${i.severity}">${i.severity}</span>
        <h3>${esc(i.ruleId)} · ${esc(i.ruleName)}</h3>
        <span class="state ${stateCls}">${esc(w.status)}</span>
      </div>
      <div class="meta">Subject <strong>${esc(i.subjectId)}</strong> · ${esc(i.siteId)} ${esc(i.siteName)} ·
        subject status ${esc(i.status)} · detected ${esc(i.detectedDate)} · open ${i.ageDays}d</div>
      <p class="detail">${esc(i.detail)}</p>
      <div class="issue-actions">
        <label>Owner <select data-act="owner">${owners}</select></label>
        <label>Status <select data-act="status">
          ${["Open", "In progress", "Resolved"].map((s) => `<option ${s === w.status ? "selected" : ""}>${s}</option>`).join("")}
        </select></label>
        <div class="comment-row">
          <input data-act="comment" type="text" placeholder="Add a comment… (Enter to post)" aria-label="Add a comment">
          <button class="btn primary small" data-act="post">Comment</button>
        </div>
      </div>
      ${comments ? `<ul class="comments">${comments}</ul>` : ""}
    </article>`;
  }

  function bindIssueList(el) {
    el.querySelectorAll(".issue").forEach((card) => {
      const issue = issues.find((i) => i.id === card.dataset.id);
      if (!issue) return;
      const w = wf(issue);
      card.querySelector('[data-act="owner"]').addEventListener("change", (e) => {
        w.owner = e.target.value; audit("Assigned to " + w.owner, issue); render();
      });
      card.querySelector('[data-act="status"]').addEventListener("change", (e) => {
        w.status = e.target.value;
        audit(w.status === "Resolved" ? "Resolved" : "Status → " + w.status, issue); render();
      });
      const post = () => {
        const input = card.querySelector('[data-act="comment"]');
        const text = input.value.trim(); if (!text) return;
        w.comments = w.comments || [];
        w.comments.push({ text, by: w.owner, when: new Date().toISOString() });
        audit("Comment", issue, text); render();
      };
      card.querySelector('[data-act="post"]').addEventListener("click", post);
      card.querySelector('[data-act="comment"]').addEventListener("keydown", (e) => { if (e.key === "Enter") post(); });
    });
  }

  function renderIssues() {
    const list = L.filterIssues(issues, store.workflow, filters);
    $("#issue-count").textContent = `${list.length} issue(s) match the current filters, most severe first.`;
    $("#issue-list").innerHTML = list.length ? list.map(issueCard).join("")
      : '<div class="card" style="margin:0">No issues match. 🎉</div>';
    bindIssueList($("#issue-list"));
  }

  function renderQueue() {
    const q = L.weeklyQueue(issues, store.workflow, 25);
    $("#queue-list").innerHTML = q.length ? q.map(issueCard).join("")
      : '<div class="card" style="margin:0">Queue clear — nothing open. 🎉</div>';
    bindIssueList($("#queue-list"));
  }

  function renderRules() {
    $("#rules-list").innerHTML = L.RULES.map((r) => {
      const n = issues.filter((i) => i.ruleId === r.id &&
        (store.workflow[i.id] || {}).status !== "Resolved").length;
      return `<div class="rule-row"><span><span class="sev sev-${r.severity}">${r.severity}</span>
        <strong>${r.id}</strong> ${esc(r.name)} <span class="muted">→ ${esc(r.owner)}</span></span>
        <strong>${n} open</strong></div>`;
    }).join("");
  }

  function renderAudit() {
    $("#audit-list").innerHTML = store.audit.length ? store.audit.map((a) =>
      `<div class="audit-row"><strong>${esc(a.action)}</strong> · ${esc(a.rule)} · subject ${esc(a.subjectId)}
       ${a.extra ? "· “" + esc(a.extra) + "”" : ""}<br><span class="when">${esc(a.when.slice(0, 19).replace("T", " "))}</span></div>`).join("")
      : '<p class="muted">No actions yet — assign, comment on, or resolve an issue and it will be recorded here.</p>';
  }

  function render() {
    renderKpis(); renderDashboard(); renderIssues(); renderQueue(); renderRules(); renderAudit();
  }
  render();
})();
