/* reports.js – Full-stack Citizen Water Reports persisted via /api/reports. */
const MAX_IMAGE_KB = 300;
const CATEGORY_ICON = {
  "No water supply": "fa-ban",
  "Low water pressure": "fa-gauge-low",
  "Borewell drying": "fa-oil-well",
  "Pipeline leakage": "fa-faucet-drip",
  "Water contamination": "fa-biohazard"
};
const STATUS_CLASS = { "Open": "status-open", "Under Review": "status-review", "Resolved": "status-resolved" };
let imageData = "";
let allReports = [];

function check(id, ok) {
  $("#" + id).closest(".form-group").classList.toggle("invalid", !ok);
  return ok;
}

function renderReports() {
  const filter = $("#reportFilter").value;
  const list = filter === "all" ? allReports : allReports.filter(r => r.category === filter);
  $("#reportCount").textContent = allReports.length;

  $("#reportList").innerHTML = list.length
    ? list.map(r => `<article class="report-item">
        <div class="report-head">
          <strong><i class="fa-solid ${CATEGORY_ICON[r.category] || "fa-droplet"}"></i> ${esc(r.category)}</strong>
          <span class="status-pill ${STATUS_CLASS[r.status] || "status-open"}">${esc(r.status || "Open")}</span>
        </div>
        <div class="report-meta">
          <span>${esc(r.name)}</span><span>•</span><span>${esc(r.locality)}</span><span>•</span>
          <span>${new Date(r.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</span>
        </div>
        <p style="margin:.3rem 0">${esc(r.description)}</p>
        ${r.image ? `<img class="report-thumb" src="${r.image}" alt="Uploaded evidence photo">` : ""}
        <div class="report-actions">
          <label class="muted" style="font-size:.8rem">Status:
            <select class="status-select" data-status-id="${r.id}" aria-label="Update report status">
              <option value="Open" ${r.status === "Open" ? "selected" : ""}>Open</option>
              <option value="Under Review" ${r.status === "Under Review" ? "selected" : ""}>Under Review</option>
              <option value="Resolved" ${r.status === "Resolved" ? "selected" : ""}>Resolved</option>
            </select>
          </label>
          <button class="link-button" data-delete="${r.id}"><i class="fa-solid fa-trash"></i> Delete</button>
        </div>
      </article>`).join("")
    : `<div class="empty-state"><i class="fa-regular fa-clipboard" style="font-size:2rem"></i><p>No reports match this filter yet.</p></div>`;
}

async function fetchReports() {
  try {
    const data = await AQUA.api("/api/reports");
    allReports = data.reports || [];
    renderReports();
  } catch (err) {
    showToast("Could not load reports from server", "error");
  }
}

document.addEventListener("DOMContentLoaded", async () => {
  await AQUA.loadLocalities();
  $("#repLocality").innerHTML = '<option value="">Select a locality</option>' + AQUA.localities.map(l => `<option value="${esc(l.name)}">${esc(l.name)}</option>`).join("");
  await fetchReports();

  $("#repImage").addEventListener("change", e => {
    const file = e.target.files[0];
    imageData = "";
    $("#imagePreview").innerHTML = "";
    if (!file) return;
    if (!file.type.startsWith("image/")) { check("repImage", false); $("#repImage").value = ""; return; }
    if (file.size > MAX_IMAGE_KB * 1024) {
      showToast(`Image is larger than ${MAX_IMAGE_KB} KB. Choose a smaller photo.`, "error");
      e.target.value = "";
      return;
    }
    check("repImage", true);
    const reader = new FileReader();
    reader.onload = () => {
      imageData = reader.result;
      $("#imagePreview").innerHTML = `<img class="report-thumb" src="${imageData}" alt="Preview of selected photo">`;
    };
    reader.readAsDataURL(file);
  });

  $("#reportForm").addEventListener("submit", async e => {
    e.preventDefault();
    const name = $("#repName").value.trim();
    const locality = $("#repLocality").value;
    const category = $("#repCategory").value;
    const description = $("#repDescription").value.trim();

    const ok = [
      check("repName", name.length >= 2),
      check("repLocality", !!locality),
      check("repCategory", !!category),
      check("repDescription", description.length >= 15)
    ].every(Boolean);
    if (!ok) { showToast("Please fix the highlighted fields", "error"); return; }

    try {
      await AQUA.api("/api/reports", {
        method: "POST",
        body: JSON.stringify({ name, locality, category, description, image: imageData })
      });
      e.target.reset();
      imageData = "";
      $("#imagePreview").innerHTML = "";
      $("#successMessage").classList.remove("hidden");
      setTimeout(() => $("#successMessage").classList.add("hidden"), 5000);
      showToast("Report saved to server");
      await fetchReports();
    } catch (err) {
      showToast(err.message || "Failed to submit report", "error");
    }
  });

  $("#reportList").addEventListener("change", async e => {
    const sel = e.target.closest("[data-status-id]");
    if (!sel) return;
    try {
      await AQUA.api(`/api/reports/${sel.dataset.statusId}`, {
        method: "PATCH",
        body: JSON.stringify({ status: sel.value })
      });
      showToast(`Status updated to ${sel.value}`);
      await fetchReports();
    } catch (err) {
      showToast(err.message || "Failed to update status", "error");
    }
  });

  $("#reportList").addEventListener("click", async e => {
    const btn = e.target.closest("[data-delete]");
    if (!btn) return;
    try {
      await AQUA.api(`/api/reports/${btn.dataset.delete}`, { method: "DELETE" });
      showToast("Report deleted");
      await fetchReports();
    } catch (err) {
      showToast(err.message || "Delete failed", "error");
    }
  });

  $("#reportFilter").addEventListener("change", renderReports);

  $("#clearReports").addEventListener("click", async () => {
    if (!allReports.length) { showToast("There are no reports to clear", "error"); return; }
    if (!confirm("Delete all saved reports from the server?")) return;
    try {
      await AQUA.api("/api/reports", { method: "DELETE" });
      showToast("All reports cleared");
      await fetchReports();
    } catch (err) {
      showToast(err.message || "Failed to clear reports", "error");
    }
  });
});
