/* calculator.js – interactive household water-saving calculator with live sliders. */
const BENCHMARK_LPCD = 135, MIN_REDUCTION = 0.15;

function calculate() {
  const members = +$("#calcMembers").value;
  const perPerson = +$("#calcPerPerson").value;
  const monthlyInput = $("#calcMonthly").value.trim();
  const valid = (id, ok) => { $("#" + id).closest(".form-group").classList.toggle("invalid", !ok); return ok; };
  const okM = valid("calcMembers", members >= 1 && members <= 30);
  const okP = valid("calcPerPerson", perPerson >= 20 && perPerson <= 500);
  const okMo = valid("calcMonthly", monthlyInput === "" || +monthlyInput > 0);
  if (!(okM && okP && okMo)) { showToast("Please correct the highlighted fields", "error"); return; }

  const daily = members * perPerson;
  const monthly = monthlyInput ? +monthlyInput : daily * 30;
  const perPersonMonthly = monthly / 30 / members;
  const targetPerPerson = Math.min(perPersonMonthly * (1 - MIN_REDUCTION), BENCHMARK_LPCD);
  const targetMonthly = Math.round(targetPerPerson * members * 30);
  const savings = Math.max(0, Math.round(monthly - targetMonthly));
  const pct = monthly ? Math.round(savings / monthly * 100) : 0;
  const fmt = n => Math.round(n).toLocaleString("en-IN");

  $("#resDaily").textContent = fmt(daily) + " L";
  $("#resMonthly").textContent = fmt(monthly) + " L";
  $("#resTarget").textContent = fmt(targetMonthly) + " L / month";
  $("#resSavings").textContent = fmt(savings) + " L / month (" + pct + "%)";
  $("#resBar").style.width = Math.min(100, pct * 2) + "%";
  $("#calcResults").classList.remove("hidden");
  $("#calcEmpty").classList.add("hidden");
  $("#calcNote").textContent = monthlyInput
    ? "Monthly figure uses the water bill value you entered."
    : `Estimated as ${members} members × ${perPerson} L/day × 30 days.`;
}

function bindSlider(inputId, rangeId) {
  const num = $("#" + inputId), range = $("#" + rangeId);
  if (!num || !range) return;
  range.addEventListener("input", () => { num.value = range.value; calculate(); });
  num.addEventListener("input", () => {
    const v = +num.value;
    if (!Number.isNaN(v)) range.value = Math.min(+range.max, Math.max(+range.min, v));
  });
}

document.addEventListener("DOMContentLoaded", () => {
  bindSlider("calcMembers", "calcMembersRange");
  bindSlider("calcPerPerson", "calcPerPersonRange");
  calculate();

  $("#calcForm").addEventListener("submit", e => { e.preventDefault(); calculate(); });
  $("#calcForm").addEventListener("reset", () => {
    setTimeout(() => {
      $("#calcMembersRange").value = $("#calcMembers").value;
      $("#calcPerPersonRange").value = $("#calcPerPerson").value;
      calculate();
    }, 0);
    $$(".invalid").forEach(g => g.classList.remove("invalid"));
  });
});
