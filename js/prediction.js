/* prediction.js – Connects to POST /api/predict (Random Forest ensemble) + GET /api/predictions. */
function validateField(id, min, max) {
  const el = $("#" + id), group = el.closest(".form-group");
  const v = el.value.trim();
  const ok = v !== "" && (min === undefined || (Number(v) >= min && Number(v) <= max));
  group.classList.toggle("invalid", !ok);
  return ok;
}

async function loadHistory() {
  const box = $("#predictionHistory");
  if (!box) return;
  try {
    const data = await AQUA.api("/api/predictions");
    const items = data.predictions || [];
    box.innerHTML = items.length
      ? items.map(p => `<div class="history-row">
          <div>
            <strong>${esc(p.locality)}</strong>
            <div class="muted" style="font-size:.8rem">${p.groundwater}m depth · ${esc(p.rainfall)} rain · ${p.consumption} LPCD · ${esc(p.growth)} growth</div>
          </div>
          <div style="text-align:right">
            <span class="risk-pill risk-${p.level}">${p.score}/100</span>
            <div class="muted" style="font-size:.74rem">${p.confidence}% consensus</div>
          </div>
        </div>`).join("")
      : `<div class="empty-state">No predictions logged yet. Run your first analysis above.</div>`;
  } catch (e) {
    box.innerHTML = `<div class="empty-state">Unable to load prediction history.</div>`;
  }
}

function renderPredictionResult(r, input) {
  const out = $("#predictResult");
  const color = AQUA.riskColor[r.level];
  const probs = r.probabilities || { low: 0, moderate: 0, high: 0 };
  const info = r.model_info || {};
  out.innerHTML = `
    <div class="flex" style="justify-content:space-between;align-items:flex-start">
      <div>
        <h3 style="margin-bottom:.2rem">${esc(input.locality)}</h3>
        <p class="muted" style="margin:0">ML ensemble water stress forecast</p>
      </div>
      <span class="demo-badge live"><i class="fa-solid fa-microchip"></i> ${r.confidence}% tree consensus</span>
    </div>
    <div class="flex" style="justify-content:space-between;margin-top:1rem">
      <span class="risk-pill risk-${r.level}">${AQUA.riskLabel[r.level]}</span>
      <span class="score-number mono" style="color:${color}">${r.score}<small style="font-size:1rem;color:var(--text-muted)">/100</small></span>
    </div>
    <div class="score-meter"><div class="score-fill" style="background:${color}"></div></div>
    <div class="prob-grid">
      <div class="prob-box"><span>Low Tier</span><strong style="color:var(--success)">${probs.low ?? 0}%</strong></div>
      <div class="prob-box"><span>Moderate Tier</span><strong style="color:var(--warning)">${probs.moderate ?? 0}%</strong></div>
      <div class="prob-box"><span>High Tier</span><strong style="color:var(--danger)">${probs.high ?? 0}%</strong></div>
    </div>
    <h4>Feature attribution</h4>
    <ul class="factor-list">${r.factors.map(f => `<li><span>${esc(f.label)}<br><small class="muted">${esc(f.note)}</small></span><strong class="mono">+${f.points}</strong></li>`).join("")}</ul>
    <h4>Recommended interventions</h4>
    <ul class="check-list">${(r.recommendations || []).map(t => `<li>${esc(t)}</li>`).join("")}</ul>
    <p class="muted" style="font-size:.8rem;margin:0"><i class="fa-solid fa-brain"></i> ${esc(info.algorithm || "RandomForest Ensemble")} · R² = ${info.regressor_r2 ?? "–"} · Accuracy = ${info.classifier_accuracy ? Math.round(info.classifier_accuracy * 100) + "%" : "–"}</p>
  `;
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const fill = $(".score-fill", out);
    if (fill) fill.style.width = r.score + "%";
  }));
}

document.addEventListener("DOMContentLoaded", async () => {
  const form = $("#predictForm"), out = $("#predictResult");
  await AQUA.loadLocalities();
  const sel = $("#predLocality");
  sel.innerHTML = '<option value="">Select a locality</option>' + AQUA.localities.map(l => `<option value="${esc(l.name)}">${esc(l.name)} (${esc(l.zone || "")})</option>`).join("");

  const paramLoc = new URLSearchParams(location.search).get("locality");
  if (paramLoc) {
    const match = AQUA.localities.find(l => l.name.toLowerCase() === paramLoc.toLowerCase());
    if (match) {
      sel.value = match.name;
      $("#predGroundwater").value = match.gw;
    }
  }

  sel.addEventListener("change", () => {
    const match = AQUA.localities.find(l => l.name === sel.value);
    if (match && !$("#predGroundwater").value) $("#predGroundwater").value = match.gw;
  });

  loadHistory();

  form.addEventListener("submit", async e => {
    e.preventDefault();
    const ok = [
      validateField("predLocality"),
      validateField("predRainfall"),
      validateField("predGroundwater", 5, 60),
      validateField("predConsumption", 50, 400),
      validateField("predGrowth")
    ].every(Boolean);
    if (!ok) { showToast("Please fix the highlighted fields", "error"); return; }

    const input = {
      locality: sel.value,
      rainfall: $("#predRainfall").value,
      groundwater: +$("#predGroundwater").value,
      consumption: +$("#predConsumption").value,
      growth: $("#predGrowth").value
    };
    out.innerHTML = '<div class="spinner" role="status" aria-label="Running ML model"></div>';
    try {
      const result = await AQUA.api("/api/predict", { method: "POST", body: JSON.stringify(input) });
      renderPredictionResult(result, input);
      loadHistory();
      showToast("ML risk analysis complete");
    } catch (err) {
      out.innerHTML = $("#emptyTemplate").innerHTML;
      showToast(err.message || "Prediction failed", "error");
    }
  });

  form.addEventListener("reset", () => {
    out.innerHTML = $("#emptyTemplate").innerHTML;
    $$(".invalid").forEach(g => g.classList.remove("invalid"));
  });
});
