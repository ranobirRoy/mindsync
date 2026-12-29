// MindSync Stress Screening System, website version.
// Everything runs in the browser. Nothing the user enters is sent or saved.
// The scoring follows the same steps as logic.py in the Streamlit version.
const M = window.MODEL;

// Link of the usability form (Google Form with the System Usability Scale). Paste the link between the quotes.
// While it is empty the "Rate this app" button is not shown. Only the link is opened; no answer or result is passed on.
const FEEDBACK_FORM_URL = "";

// Step 1: Scoring.
function areaLabel(share) { return share < 1 / 3 ? "Low" : share < 2 / 3 ? "Moderate" : "High"; }

function assess(pssAnswers, causeAnswers) {
  const scores = pssAnswers.map((a, i) => (M.pss_questions[i].reverse ? 4 - a : a));
  const hit = M.stress_lookup[scores.join("")];
  const cm = M.cause_model;
  const pressure = Object.fromEntries(M.cause_questions.map(q => [q.id, q.pressure]));
  const x = cm.questions.map(q => (causeAnswers[q] === pressure[q] ? 1 : 0));
  const contrib = x.map((xi, i) => cm.coef[i] * (xi - cm.mean[i]) / cm.scale[i]);
  const logit = cm.intercept + contrib.reduce((s, v) => s + v, 0);
  const pHigher = 1 / (1 + Math.exp(-logit));
  const shap = {}, xs = {};
  cm.questions.forEach((q, i) => { shap[q] = contrib[i]; xs[q] = x[i]; });
  const areas = {};
  for (const a of M.areas) {
    const qs = M.cause_questions.filter(q => q.area === a).map(q => q.id);
    const n = qs.reduce((s, q) => s + xs[q], 0);
    areas[a] = { share: n / qs.length, label: areaLabel(n / qs.length), pressure_answers: n, questions: qs.length };
  }
  const tips = [];
  for (const a of M.areas) {
    const fired = [];
    for (const r of M.rules) {
      if (r.area !== a) continue;
      const on = r.questions.filter(q => xs[q] === 1);
      if (on.length) fired.push([Math.max(...on.map(q => shap[q])), r]);
    }
    fired.sort((u, v) => v[0] - u[0]);
    fired.slice(0, 2).forEach(f => tips.push(f[1]));
  }
  const total = x.reduce((s, v) => s + v, 0);
  return {
    pss4_scores: scores, pss4_total: scores.reduce((s, v) => s + v, 0),
    level: hit.level, level_name: M.level3_names[hit.level], level_prob: hit.prob,
    p_higher: pHigher, cause_label: M.level2_names[pHigher >= 0.5 ? 1 : 0],
    shap, pressure: xs, areas, tips,
    general_tip: total ? null : M.general_tip, high_note: hit.level === 2 ? M.high_note : null,
  };
}
window.assess = assess;

// Step 2: Helpers for building the page.
const el = (tag, attrs = {}, html = "") => { const e = document.createElement(tag); Object.assign(e, attrs); if (html) e.innerHTML = html; return e; };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const pct = v => Math.round(v * 100) + "%";
function table(headers, rows, cls = () => "") {
  // The wrapper lets a wide table scroll sideways on a phone instead of widening the page.
  return `<div class="table-wrap"><table><tr>${headers.map(h => `<th>${esc(h)}</th>`).join("")}</tr>` +
    rows.map(r => `<tr class="${cls(r)}">${r.map(c => `<td${/^[\d<]/.test(String(c)) ? ' class="num"' : ""}>${esc(c)}</td>`).join("")}</tr>`).join("") + "</table></div>";
}
function question(name, number, text, options, area) {
  const box = el("div", { className: "q" });
  box.dataset.name = name;
  box.innerHTML = `<p>${number}. ${esc(text)}${area ? ` <span class="area">(${esc(area)})</span>` : ""}</p>`;
  const opts = el("div", { className: "opts" });
  options.forEach((o, i) => opts.innerHTML += `<label><input type="radio" id="${name}_${i}" name="${name}" value="${i}">${esc(o)}</label>`);
  box.appendChild(opts);
  return box;
}

// Step 3: User Information page.
// Name: letters (Bangla or English), spaces, dots, hyphens and apostrophes only. Phone: digits, with an optional + at the start.
document.getElementById("user_name").addEventListener("input", e => {
  e.target.value = e.target.value.replace(/[^\p{L}\p{M} .'-]/gu, "");
});
document.getElementById("user_phone").addEventListener("input", e => {
  const v = e.target.value;
  e.target.value = (v.trim().startsWith("+") ? "+" : "") + v.replace(/\D/g, "");
});
// A question marked as missed loses its red border as soon as it is answered.
document.addEventListener("change", e => {
  const box = e.target.closest(".q");
  if (box) box.classList.remove("missing");
  if (!document.querySelector(".q.missing")) document.getElementById("missing").hidden = true;
});
M.pss_questions.forEach((q, i) => document.getElementById("pss").appendChild(question(q.id, i + 1, q.text, M.pss_options)));
M.cause_questions.forEach((q, i) => document.getElementById("causes").appendChild(question(q.id, i + 5, q.text, q.options, q.area)));
document.getElementById("safety").textContent = M.safety;

// Gmail check (Google's rules): 6 to 30 characters before @gmail.com, only a-z, 0-9 and dots,
// no dot at the start or end and no two dots in a row. An empty field is fine because it is optional.
function gmailOk(value) {
  const v = value.trim().toLowerCase();
  if (!v) return true;
  const m = v.match(/^([a-z0-9.]{6,30})@gmail\.com$/);
  return Boolean(m) && !/^\.|\.$|\.\./.test(m[1]);
}
const emailBox = document.getElementById("user_email");
function showGmailError(on) {
  document.getElementById("email_field").classList.toggle("invalid", on);
  document.getElementById("email_error").hidden = !on;
  if (on) emailBox.setAttribute("aria-invalid", "true");
  else emailBox.removeAttribute("aria-invalid");
}
emailBox.addEventListener("input", () => {
  if (gmailOk(emailBox.value)) showGmailError(false);
});

document.getElementById("form").addEventListener("submit", ev => {
  ev.preventDefault();
  const pick = name => { const c = document.querySelector(`input[name="${name}"]:checked`); return c ? Number(c.value) : null; };
  const pss = M.pss_questions.map(q => pick(q.id));
  const causes = {};
  M.cause_questions.forEach(q => { const v = pick(q.id); causes[q.id] = v === null ? null : q.options[v]; });
  const missed = [...document.querySelectorAll(".q")].filter(b => !b.querySelector("input:checked"));
  missed.forEach(b => b.classList.add("missing"));
  document.getElementById("missing").hidden = !missed.length;
  if (missed.length) { missed[0].scrollIntoView({ behavior: "smooth", block: "center" }); return; }
  if (!gmailOk(emailBox.value)) {
    // An invalid Gmail turns the field red with a short message; the result waits until it is fixed or emptied.
    showGmailError(true);
    emailBox.scrollIntoView({ behavior: "smooth", block: "center" });
    emailBox.focus({ preventScroll: true });
    return;
  }
  const person = {
    Name: document.getElementById("user_name").value.trim(),
    Gmail: document.getElementById("user_email").value.trim(),
    Phone: document.getElementById("user_phone").value.trim(),
    Gender: document.getElementById("user_gender").value,
  };
  showResult(assess(pss, causes), person);
});

function feedbackBlock() {
  if (!/^https:\/\//.test(FEEDBACK_FORM_URL)) return "";
  return `<div class="feedback">
      <h2>Was this app easy to use?</h2>
      <p>Answer a short form about the app. It takes about two minutes and does not ask for your name or your result.</p>
      <a class="feedback-link" href="${esc(FEEDBACK_FORM_URL)}" target="_blank" rel="noopener noreferrer">Rate this app</a>
    </div>`;
}

// Plain words for the one-line explanation under each result.
const LEVEL_WORDS = { Low: "low", Moderate: "medium", High: "high" };
const CAUSE_WORDS = { Lower: "lower", Higher: "higher" };

function showResult(r, person = {}) {
  const text = M.short_names;
  const maxAbs = Math.max(...Object.values(r.shap).map(Math.abs));
  const shapRows = Object.entries(r.shap).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).map(([q, v]) => {
    const w = (Math.abs(v) / maxAbs) * 50;
    const style = v >= 0 ? `left:50%;width:${w}%` : `left:${50 - w}%;width:${w}%`;
    return `<div class="shap-row"><span>${esc(text[q])}</span><div class="shap-track"><div class="mid"></div><div class="shap-bar ${v >= 0 ? "pos" : "neg"}" style="${style}"></div></div><span>${v >= 0 ? "+" : ""}${v.toFixed(2)}</span></div>`;
  }).join("");
  const areaRows = Object.entries(r.areas).map(([a, v]) =>
    `<div class="bar-row"><span>${esc(a)}</span><div class="bar-track"><div class="bar ${v.label}" style="width:${Math.max(v.share * 100, 2)}%"></div></div><span class="${v.label}"><b>${v.label}</b> (${v.pressure_answers} of ${v.questions})</span></div>`).join("");
  const tips = (r.general_tip ? `<div class="tip">${esc(r.general_tip)}</div>` : "") +
    r.tips.map(t => `<div class="tip"><b>${esc(t.area)}:</b> ${esc(t.text)}<div class="src">Rule ${t.id}, source ${esc(t.source)}</div></div>`).join("");
  const box = document.getElementById("result");
  const today = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const details = Object.entries(person).filter(([, v]) => v)
    .map(([k, v]) => `<div><span>${k}</span>${esc(v)}</div>`).join("");
  box.innerHTML = `
    <p class="print-only print-title">MindSync Stress Screening: result report</p>
    <div class="report-head">
      <h2>Your result</h2>
      <button type="button" id="download_pdf" class="secondary">Download PDF</button>
    </div>
    <p id="pdf_note" class="warn" hidden>PDF download does not work inside this preview. Open the page from its own file (index.html) or from its website link, then press Download PDF and choose "Save as PDF".</p>
    <div class="person">${details}<div><span>Date</span>${today}</div></div>
    <div class="cards">
      <div class="card"><div class="label">Stress level (PSS-4 screening)</div><div class="value ${r.level_name}">${r.level_name}</div>
        <div class="plain">Your answers suggest a ${LEVEL_WORDS[r.level_name]} level of stress in the last month. This is not a diagnosis.</div>
        <div class="small">PSS-4 score ${r.pss4_total} of 16. Model confidence: ${M.level3_names.map((n, i) => `${n} ${pct(r.level_prob[i])}`).join(", ")}</div></div>
      <div class="card"><div class="label">Stress from your life situation</div><div class="value ${r.cause_label}">${r.cause_label}</div>
        <div class="plain">Your answers about study and daily life are similar to those of students who more often had ${CAUSE_WORDS[r.cause_label]} stress. This is an estimate, not a diagnosis.</div>
        <div class="small">Chance of higher stress: ${pct(r.p_higher)} (Logistic Regression on the 14 questions in Part 2)</div></div>
    </div>
    <p class="note">The two estimates use different questions, so they can disagree: the first reads how you have felt in the last month, the second looks only at your life situation.</p>
    ${r.high_note ? `<div class="alert">${esc(r.high_note)}</div>` : ""}
    <h2>Where the pressure comes from</h2>${areaRows}
    <h2>Which answers moved the result</h2>${shapRows}
    <p class="note">Red bars pushed the estimate towards higher stress, green bars towards lower stress (SHAP values of the Logistic Regression model, log-odds).</p>
    <h2>What may help</h2>${tips}`;
  box.innerHTML += feedbackBlock();
  box.innerHTML += `<p class="safety print-only">${esc(M.safety)}</p>`;
  box.hidden = false;
  // The browser's own print dialog saves the page as a PDF ("Save as PDF").
  document.getElementById("download_pdf").addEventListener("click", () => {
    // Inside an embedded viewer (such as the claude.ai preview) printing is blocked, so say so instead of doing nothing.
    if (window.self !== window.top) {
      document.getElementById("pdf_note").hidden = false;
      return;
    }
    window.print();
  });
  box.scrollIntoView({ behavior: "smooth" });
}

// Step 4: Model Information page.
(function () {
  const used = { "A": "SVM", "B": "Logistic Regression" };
  const why = {
    "A": "TabPFN has the highest accuracy, macro F1 and AUC, but it finds only 74% of high-stress students. SVM finds about 89% of them and has the highest balanced accuracy, so it misses fewer students who need attention. For a screening tool this matters most.",
    "B": "Logistic Regression has the highest macro F1 and AUC of the six models and is also the simplest, so its results are easy to explain.",
  };
  const cols = ["Model", "Accuracy", "Balanced accuracy", "Macro F1", "AUC", "Recall (highest level)"];
  let html = `<h1>Model Information</h1><p class="lead">Data: 379 medical students in Dhaka [R04], [R05]. Each model was tested with nested cross-validation (5 folds repeated 5 times, settings tuned inside each training part). Values are mean ± SD over 25 test folds. Six models are compared with a majority baseline: four established ones (Logistic Regression, SVM, Random Forest, XGBoost) and two recent ones, CatBoost [R33] and the pre-trained tabular model TabPFN [R32].</p>`;
  for (const t of ["A", "B"]) {
    const rows = M.performance.filter(p => p.Task.startsWith(t + ":"));
    html += `<h2>${esc(rows[0].Task)}</h2>` + table(cols, rows.map(p => cols.map(c => p[c])), r => (r[0] === used[t] ? "used" : ""));
    html += `<p><b>Used in the app: ${used[t]}.</b> ${why[t]}</p>`;
    if (t === "B") html += `<p class="note">${esc(M.cause_note)}</p>`;
  }
  const fcols = Object.keys(M.friedman[0]);
  html += `<h2>Friedman test</h2>` + table(fcols, M.friedman.map(f => fcols.map(c => f[c])));
  html += `<p class="note">The PSS-4 items are part of the PSS-10, so task A is a short-form screening estimate, not a prediction from lifestyle.</p><h2>Figures</h2><div class="figs">`;
  [["fig_model_comparison.png", "Model comparison"], ["fig_confusion_stress_level.png", "Confusion matrices, stress level"],
   ["fig_confusion_causes.png", "Confusion matrices, causes"], ["fig_roc_stress_level.png", "ROC curves, stress level"],
   ["fig_roc_causes.png", "ROC curves, causes"], ["fig_shap_questions.png", "SHAP importance by question (Random Forest)"],
   ["fig_shap_areas.png", "SHAP importance by area (Random Forest)"]]
    .forEach(([f, c]) => html += `<figure><img src="figures/${f}" alt="${c}" loading="lazy"><figcaption>${c}</figcaption></figure>`);
  document.getElementById("model").innerHTML = html + "</div>";
})();

// Step 5: Evidence page.
(function () {
  let html = `<h2 class="section-title">Evidence</h2><p class="lead">Each part of the system and the research it is based on. Numbers refer to the reference list below.</p>`;
  html += table(["System part", "Based on"], M.evidence.map(([p, ids]) => [p, ids.map(i => `[${i}]`).join(", ")]));
  html += `<h2>Advice rules</h2>` + table(["Rule", "Area", "Advice", "Source"], M.rules.map(r => [r.id, r.area, r.text, r.source]));
  html += `<h2>References</h2><div class="refs">` + Object.entries(M.references).map(([k, v]) => `<p>[${k}] ${esc(v)}</p>`).join("") + "</div>";
  html += `<p class="note">Helplines: ${M.helpline_sources.map(esc).join(" | ")}</p>`;
  document.getElementById("model").insertAdjacentHTML("beforeend", html);
})();

// Step 6: Page switching.
document.querySelectorAll(".tab").forEach(b => b.addEventListener("click", () => {
  document.querySelectorAll(".tab").forEach(x => x.classList.toggle("active", x === b));
  document.querySelectorAll(".page").forEach(p => p.classList.toggle("active", p.id === b.dataset.page));
  window.scrollTo(0, 0);
}));

// Step 7: Hide the header when scrolling down, show it again when scrolling up.
(function () {
  const header = document.querySelector("header");
  let last = window.scrollY;
  window.addEventListener("scroll", () => {
    const y = window.scrollY;
    if (y > last && y > header.offsetHeight) header.classList.add("hidden");
    else if (y < last) header.classList.remove("hidden");
    last = y;
  }, { passive: true });
})();
