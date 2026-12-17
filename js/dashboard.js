/* dashboard.js – live KPI cards, Chart.js analytics, and locality table from /api/dashboard. */
let charts = [];
let dashSeries = {
  months: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  gw: { high: [33,34,35,36,37,36,34,32,31,32,33,34], moderate: [27,28,28,29,30,29,27,26,25,26,27,28], low: [21,22,22,23,23,22,21,20,19,20,21,21] },
  rain: [3,12,18,26,41,108,164,144,160,100,24,6],
  rainNormal: [6,10,14,27,38,98,165,152,150,100,30,8],
  consumption: { labels: ["Domestic","Commercial","Industrial","Irrigation","Public use"], data: [48,18,14,12,8] },
  demand: [1380,1400,1450,1500,1560,1520,1450,1440,1420,1430,1400,1390],
  supply: [1290,1280,1270,1260,1240,1300,1350,1360,1350,1330,1310,1300]
};

function renderStats(kpis) {
  const L = AQUA.localities;
  const high = kpis ? kpis.high_risk : L.filter(l => l.risk === "high").length;
  const avg = kpis ? kpis.avg_groundwater : (L.reduce((s, l) => s + l.gw, 0) / L.length).toFixed(1);
  const rainDelta = kpis ? kpis.rainfall_delta_pct : -12;
  const demandRatio = kpis ? kpis.demand_supply_ratio_pct : 112;
  const openReports = kpis ? `${kpis.open_reports} open (${kpis.total_reports} total)` : "–";

  const set = (id, v) => { const el = $("#" + id); if (el) el.textContent = v; };
  set("statTotal", kpis ? kpis.total_localities : L.length);
  set("statHigh", high);
  set("statGw", avg + " m");
  set("statRain", `${rainDelta > 0 ? "+" : ""}${rainDelta}% vs normal`);
  set("statDemand", `${demandRatio}% of supply`);
  set("statReports", openReports);
}

function chartDefaults() {
  Chart.defaults.font.family = "Plus Jakarta Sans, Inter, sans-serif";
  Chart.defaults.color = cssVar("--text-muted");
  Chart.defaults.borderColor = cssVar("--border");
}

function buildCharts() {
  if (typeof Chart === "undefined") return;
  charts.forEach(c => c.destroy());
  charts = [];
  chartDefaults();
  const opts = (extra = {}) => ({ responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "bottom" } }, ...extra });

  charts.push(new Chart($("#gwChart"), {
    type: "line",
    data: {
      labels: dashSeries.months,
      datasets: [
        { label: "High-stress localities", data: dashSeries.gw.high, borderColor: "#D94848", tension: .35 },
        { label: "Moderate", data: dashSeries.gw.moderate, borderColor: "#E89624", tension: .35 },
        { label: "Lower stress", data: dashSeries.gw.low, borderColor: "#22A06B", tension: .35 }
      ]
    },
    options: opts({ scales: { y: { reverse: true, title: { display: true, text: "Depth below ground (m)" } } } })
  }));

  charts.push(new Chart($("#rainChart"), {
    type: "bar",
    data: {
      labels: dashSeries.months,
      datasets: [
        { label: "Rainfall 2026 (mm)", data: dashSeries.rain, backgroundColor: "#1282A2", borderRadius: 5 },
        { label: "Normal (mm)", data: dashSeries.rainNormal, backgroundColor: "#00B4D8", borderRadius: 5 }
      ]
    },
    options: opts()
  }));

  charts.push(new Chart($("#consumptionChart"), {
    type: "doughnut",
    data: {
      labels: dashSeries.consumption.labels,
      datasets: [{ data: dashSeries.consumption.data, backgroundColor: ["#0F2942", "#1282A2", "#00B4D8", "#22A06B", "#E89624"], borderWidth: 0 }]
    },
    options: opts({ cutout: "62%" })
  }));

  charts.push(new Chart($("#demandChart"), {
    type: "line",
    data: {
      labels: dashSeries.months,
      datasets: [
        { label: "Demand (MLD)", data: dashSeries.demand, borderColor: "#D94848", backgroundColor: "rgba(217,72,72,.12)", fill: true, tension: .3 },
        { label: "Availability (MLD)", data: dashSeries.supply, borderColor: "#1282A2", backgroundColor: "rgba(18,130,162,.12)", fill: true, tension: .3 }
      ]
    },
    options: opts()
  }));
}

function renderTable() {
  const q = ($("#tableSearch").value || "").toLowerCase();
  const r = $("#tableRisk").value;
  const rows = AQUA.localities.filter(l => (l.name.toLowerCase().includes(q) || (l.zone || "").toLowerCase().includes(q)) && (r === "all" || l.risk === r));
  $("#localityTable").innerHTML = rows.length
    ? rows.map(l => `<tr>
        <td><strong>${esc(l.name)}</strong><br><small class="muted">${esc(l.zone || "")}</small></td>
        <td class="mono">${l.gw} m</td>
        <td class="mono">${l.demand_mld ?? "–"} / ${l.supply_mld ?? "–"} MLD</td>
        <td><span class="risk-pill risk-${l.risk}">${AQUA.riskLabel[l.risk]}</span></td>
        <td>${l.report_count || 0}</td>
        <td>
          <a href="monitoring.html?q=${encodeURIComponent(l.name)}">Map</a> ·
          <a href="prediction.html?locality=${encodeURIComponent(l.name)}">Predict</a>
        </td>
      </tr>`).join("")
    : `<tr><td colspan="6" class="empty-state">No localities match your filters. Clear the search to see all ten.</td></tr>`;
}

async function loadDashboard() {
  let kpis = null;
  try {
    const data = await AQUA.api("/api/dashboard");
    if (Array.isArray(data.localities)) AQUA.localities = data.localities;
    if (data.series) dashSeries = data.series;
    kpis = data.kpis;
  } catch (e) {
    // Fallback to preloaded data if API unreachable
  }
  renderStats(kpis);
  renderTable();
  buildCharts();
}

document.addEventListener("DOMContentLoaded", () => {
  loadDashboard();
  document.addEventListener("themechange", buildCharts);
  $("#tableSearch").addEventListener("input", renderTable);
  $("#tableRisk").addEventListener("change", renderTable);
  const clear = $("#resetPrefs");
  if (clear) clear.addEventListener("click", () => {
    try { localStorage.removeItem("aquaai-theme"); } catch (e) {}
    applyTheme("light");
    showToast("Preferences reset");
  });
});
