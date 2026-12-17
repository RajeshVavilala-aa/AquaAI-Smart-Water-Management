/* monitoring.js – Leaflet + OpenStreetMap map hydrated from /api/localities. */
let map, markers = {}, activeFilter = "all";

function popupHtml(l) {
  return `<div class="map-popup">
    <h4>${esc(l.name)} <small class="muted">(${esc(l.zone || "Hyderabad")})</small></h4>
    <p><b>Groundwater depth:</b> ${l.gw} m below ground</p>
    <p><b>Demand / Supply:</b> ${l.demand_mld ?? "–"} / ${l.supply_mld ?? "–"} MLD</p>
    <p><b>Risk category:</b> <span class="risk-pill risk-${l.risk}">${AQUA.riskLabel[l.risk]}</span></p>
    <p><b>Citizen reports logged:</b> ${l.report_count ?? 0}</p>
    <p><b>Suggested action:</b> ${esc(l.solution)}</p>
    <p style="margin-top:.5rem"><a href="prediction.html?locality=${encodeURIComponent(l.name)}"><strong>Run AI Risk Prediction &rarr;</strong></a></p>
  </div>`;
}

function initMap() {
  map = L.map("map", { scrollWheelZoom: false }).setView([17.43, 78.42], 11);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 18, attribution: "&copy; OpenStreetMap contributors" }).addTo(map);
  map.on("click", () => map.scrollWheelZoom.enable());
  AQUA.localities.forEach(l => {
    markers[l.name] = L.circleMarker([l.lat, l.lng], {
      radius: 11, color: "#fff", weight: 2.5,
      fillColor: AQUA.riskColor[l.risk], fillOpacity: .95
    }).addTo(map).bindPopup(popupHtml(l)).bindTooltip(l.name);
  });
}

function applyFilters(query = "") {
  const q = query.toLowerCase();
  const visible = AQUA.localities.filter(l => (activeFilter === "all" || l.risk === activeFilter) && (l.name.toLowerCase().includes(q) || (l.zone || "").toLowerCase().includes(q)));
  AQUA.localities.forEach(l => {
    const m = markers[l.name];
    if (m) (visible.includes(l) ? m.addTo(map) : m.remove());
  });
  $("#localityList").innerHTML = visible.length
    ? visible.map(l => `<button class="locality-item" data-name="${esc(l.name)}">
        <div class="flex" style="justify-content:space-between">
          <span class="risk-pill risk-${l.risk}">${AQUA.riskLabel[l.risk]}</span>
          <small>${l.report_count || 0} reports</small>
        </div>
        <strong style="display:block;margin-top:.4rem">${esc(l.name)}</strong>
        <small>${esc(l.zone || "")} · Groundwater: ${l.gw} m</small>
      </button>`).join("")
    : `<div class="empty-state">No locality matches. Try another name or choose "All".</div>`;
  if (query && visible.length === 1) focusLocality(visible[0].name);
  return visible;
}

function focusLocality(name) {
  const l = AQUA.localities.find(x => x.name === name);
  if (!l || !markers[name]) return;
  map.flyTo([l.lat, l.lng], 13, { duration: .8 });
  markers[name].openPopup();
  $("#map").scrollIntoView({ behavior: "smooth", block: "center" });
}

document.addEventListener("DOMContentLoaded", async () => {
  await AQUA.loadLocalities();
  if (typeof L === "undefined") {
    $("#map").innerHTML = '<div class="empty-state">The map library could not load. Check your internet connection and refresh.</div>';
    return;
  }
  initMap();
  applyFilters();

  $$("[data-filter]").forEach(chip => chip.addEventListener("click", () => {
    activeFilter = chip.dataset.filter;
    $$("[data-filter]").forEach(c => c.classList.toggle("active", c === chip));
    applyFilters($("#mapSearch").value);
  }));

  $("#mapSearch").addEventListener("input", e => applyFilters(e.target.value));
  $("#localityList").addEventListener("click", e => {
    const b = e.target.closest(".locality-item");
    if (b) focusLocality(b.dataset.name);
  });

  const search = q => {
    $("#mapSearch").value = q;
    const v = applyFilters(q);
    if (!v.length) showToast(`No locality named "${q}"`, "error");
  };
  document.addEventListener("localitysearch", e => search(e.detail));
  const q = new URLSearchParams(location.search).get("q");
  if (q) search(q);

  $("#resetMap").addEventListener("click", () => {
    activeFilter = "all";
    $$("[data-filter]").forEach(c => c.classList.toggle("active", c.dataset.filter === "all"));
    $("#mapSearch").value = "";
    applyFilters();
    map.flyTo([17.43, 78.42], 11);
  });
});
