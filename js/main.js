/* ==========================================================
   main.js – shared behaviour and API helpers for every AquaAI page
   ========================================================== */
const FALLBACK_LOCALITIES = [
  { name: "Gachibowli", lat: 17.4401, lng: 78.3489, risk: "moderate", gw: 28.4, zone: "IT Corridor", demand_mld: 142, supply_mld: 128, report_count: 0, solution: "Community rainwater harvesting for apartment clusters." },
  { name: "Madhapur", lat: 17.4486, lng: 78.3908, risk: "high", gw: 34.1, zone: "West Core", demand_mld: 168, supply_mld: 132, report_count: 1, solution: "Groundwater recharge pits and tanker-demand scheduling." },
  { name: "Kondapur", lat: 17.4600, lng: 78.3640, risk: "moderate", gw: 30.2, zone: "West Growth", demand_mld: 136, supply_mld: 124, report_count: 0, solution: "Greywater recycling in large residential complexes." },
  { name: "Narsingi", lat: 17.3920, lng: 78.3570, risk: "low", gw: 21.3, zone: "Outer West", demand_mld: 78, supply_mld: 86, report_count: 0, solution: "Maintain recharge structures and monitor borewell use." },
  { name: "Quthbullapur", lat: 17.5030, lng: 78.4480, risk: "high", gw: 36.8, zone: "North Industrial", demand_mld: 158, supply_mld: 121, report_count: 1, solution: "Pipeline leak audits and lake-bed recharge restoration." },
  { name: "Malkajgiri", lat: 17.4500, lng: 78.5260, risk: "moderate", gw: 27.9, zone: "North-East", demand_mld: 124, supply_mld: 118, report_count: 0, solution: "Smart distribution valves to balance supply across zones." },
  { name: "Uppal", lat: 17.4058, lng: 78.5591, risk: "high", gw: 33.5, zone: "East Corridor", demand_mld: 151, supply_mld: 119, report_count: 0, solution: "AI-based leakage detection and rooftop harvesting drives." },
  { name: "Bachupally", lat: 17.5440, lng: 78.3670, risk: "moderate", gw: 29.7, zone: "North-West", demand_mld: 112, supply_mld: 105, report_count: 0, solution: "Wastewater recycling for gardens and construction use." },
  { name: "Serilingampally", lat: 17.4830, lng: 78.3160, risk: "low", gw: 22.6, zone: "West Peri-Urban", demand_mld: 96, supply_mld: 102, report_count: 0, solution: "Lake restoration and continued recharge monitoring." },
  { name: "Shamshabad", lat: 17.2403, lng: 78.4294, risk: "low", gw: 20.4, zone: "South Peri-Urban", demand_mld: 68, supply_mld: 79, report_count: 0, solution: "Smart irrigation to protect groundwater in peri-urban farms." }
];

const AQUA = {
  localities: [...FALLBACK_LOCALITIES],
  riskLabel: { high: "High water stress", moderate: "Moderate water stress", low: "Lower water stress" },
  riskColor: { high: "#D94848", moderate: "#E89624", low: "#22A06B" },
  async api(path, options = {}) {
    const res = await fetch(path, {
      headers: { "Content-Type": "application/json", ...(options.headers || {}) },
      ...options
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
    return data;
  },
  async loadLocalities() {
    try {
      const data = await AQUA.api("/api/localities");
      if (Array.isArray(data.localities) && data.localities.length) {
        AQUA.localities = data.localities;
      }
    } catch (e) {
      // Keep fallback localities if opened offline
    }
    const list = document.getElementById("localityOptions");
    if (list) list.innerHTML = AQUA.localities.map(l => `<option value="${l.name}"></option>`).join("");
    return AQUA.localities;
  }
};

/* ---------- Helpers ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const cssVar = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function showToast(message, type = "success") {
  let area = $(".toast-area");
  if (!area) { area = document.createElement("div"); area.className = "toast-area"; document.body.appendChild(area); }
  const toast = document.createElement("div");
  toast.className = "toast " + type;
  toast.innerHTML = `<i class="fa-solid ${type === "error" ? "fa-circle-exclamation" : "fa-circle-check"}"></i><span></span>`;
  toast.lastChild.textContent = message;
  area.appendChild(toast);
  setTimeout(() => toast.remove(), 3500);
}

/* ---------- Theme toggle ---------- */
function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  $$("[data-theme-toggle] i").forEach(i => i.className = theme === "dark" ? "fa-solid fa-sun" : "fa-solid fa-moon");
  const box = $("#darkModeSetting"); if (box) box.checked = theme === "dark";
  document.dispatchEvent(new CustomEvent("themechange"));
}
function initTheme() {
  let saved = "light";
  try { saved = localStorage.getItem("aquaai-theme") || "light"; } catch (e) {}
  applyTheme(saved);
  $$("[data-theme-toggle]").forEach(btn => btn.addEventListener("click", () => {
    const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
    try { localStorage.setItem("aquaai-theme", next); } catch (e) {}
    applyTheme(next);
  }));
  const box = $("#darkModeSetting");
  if (box) box.addEventListener("change", () => $("[data-theme-toggle]").click());
}

/* ---------- Public navbar ---------- */
function initNavbar() {
  const toggle = $("#menuToggle"), links = $("#navLinks");
  if (!toggle || !links) return;
  toggle.addEventListener("click", () => {
    const open = links.classList.toggle("open");
    toggle.setAttribute("aria-expanded", open);
  });
  $$("a", links).forEach(a => a.addEventListener("click", () => links.classList.remove("open")));
}

/* ---------- Dashboard sidebar ---------- */
function initSidebar() {
  const toggle = $("#sidebarToggle"), body = document.body;
  if (!toggle) return;
  const mobile = () => window.matchMedia("(max-width: 1024px)").matches;
  toggle.addEventListener("click", () => {
    if (mobile()) body.classList.toggle("sidebar-open");
    else body.classList.toggle("sidebar-collapsed");
  });
  const overlay = $(".sidebar-overlay");
  if (overlay) overlay.addEventListener("click", () => body.classList.remove("sidebar-open"));
  $$(".sidebar a").forEach(a => a.addEventListener("click", () => body.classList.remove("sidebar-open")));
  const markActive = () => {
    const file = location.pathname.split("/").pop() || "index.html";
    let found = false;
    $$(".sidebar a").forEach(a => {
      const href = a.getAttribute("href");
      const on = href === file + location.hash || (!location.hash && href === file);
      a.classList.toggle("active", on); if (on) found = true;
    });
    if (!found) $$(".sidebar a").find(a => a.getAttribute("href") === file)?.classList.add("active");
  };
  markActive(); window.addEventListener("hashchange", markActive);
}

/* ---------- Dropdowns ---------- */
function initDropdowns() {
  $$("[data-dropdown]").forEach(btn => {
    const menu = document.getElementById(btn.dataset.dropdown);
    if (!menu) return;
    btn.addEventListener("click", e => {
      e.stopPropagation();
      $$(".dropdown.open").forEach(d => { if (d !== menu) d.classList.remove("open"); });
      menu.classList.toggle("open");
    });
  });
  document.addEventListener("click", e => { if (!e.target.closest(".dropdown")) $$(".dropdown.open").forEach(d => d.classList.remove("open")); });
  document.addEventListener("keydown", e => { if (e.key === "Escape") $$(".dropdown.open").forEach(d => d.classList.remove("open")); });
  const clear = $("#markAllRead"), badge = $("#notifBadge");
  if (clear && badge) clear.addEventListener("click", () => { badge.remove(); $$(".dropdown-item.unread").forEach(i => i.classList.remove("unread")); showToast("All notifications marked as read"); });
}

/* ---------- Topbar locality search ---------- */
function initSearch() {
  const form = $("#searchForm"), input = $("#localitySearch");
  if (!form) return;
  const list = $("#localityOptions");
  if (list) list.innerHTML = AQUA.localities.map(l => `<option value="${l.name}"></option>`).join("");
  const toggle = $("#searchToggle");
  if (toggle) toggle.addEventListener("click", () => { form.classList.toggle("open"); input.focus(); });
  form.addEventListener("submit", e => {
    e.preventDefault();
    const q = input.value.trim();
    if (!q) { showToast("Type a locality name to search", "error"); return; }
    if ($("#map")) document.dispatchEvent(new CustomEvent("localitysearch", { detail: q }));
    else location.href = "monitoring.html?q=" + encodeURIComponent(q);
  });
}

/* ---------- Smooth scroll & count-up ---------- */
function initSmoothScroll() {
  $$('a[href*="#"]').forEach(a => a.addEventListener("click", e => {
    const url = new URL(a.href, location.href);
    if (url.pathname !== location.pathname) return;
    const target = url.hash && document.querySelector(url.hash);
    if (target) { e.preventDefault(); target.scrollIntoView({ behavior: "smooth" }); history.replaceState(null, "", url.hash); window.dispatchEvent(new HashChangeEvent("hashchange")); }
  }));
}

function initCounters() {
  const els = $$("[data-count]"); if (!els.length || !("IntersectionObserver" in window)) return;
  const io = new IntersectionObserver(entries => entries.forEach(en => {
    if (!en.isIntersecting) return; io.unobserve(en.target);
    const end = parseFloat(en.target.dataset.count), suffix = en.target.dataset.suffix || "", t0 = performance.now();
    const step = t => { const p = Math.min((t - t0) / 900, 1); en.target.textContent = Math.round(end * p).toLocaleString() + suffix; if (p < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }), { threshold: .4 });
  els.forEach(el => io.observe(el));
}

function initLearnMore() {
  $$("[data-learn-more]").forEach(btn => btn.addEventListener("click", () => {
    const panel = document.getElementById(btn.dataset.learnMore);
    const open = panel.classList.toggle("open");
    btn.innerHTML = open ? 'Show less <i class="fa-solid fa-chevron-up"></i>' : 'Learn more <i class="fa-solid fa-chevron-down"></i>';
  }));
}

function initSolutionFilters() {
  const chips = $$("[data-solution-filter]");
  if (!chips.length) return;
  chips.forEach(chip => chip.addEventListener("click", () => {
    const filter = chip.dataset.solutionFilter;
    chips.forEach(c => c.classList.toggle("active", c === chip));
    $$("#solutionGrid .solution-card").forEach(card => {
      const cat = card.dataset.category || "";
      card.classList.toggle("hidden", filter !== "all" && cat !== filter);
    });
  }));
}

document.addEventListener("DOMContentLoaded", () => {
  initTheme(); initNavbar(); initSidebar(); initDropdowns(); initSearch();
  initSmoothScroll(); initCounters(); initLearnMore(); initSolutionFilters();
  AQUA.loadLocalities();
});
