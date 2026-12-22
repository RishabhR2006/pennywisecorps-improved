/* detail.html: page script (moved out of the HTML so the site can forbid inline scripts). */
const SUPABASE_URL = window.PW_CONFIG.SUPABASE_URL;
const SUPABASE_ANON_KEY = window.PW_CONFIG.SUPABASE_ANON_KEY;
// "var", not "const": supabase-js 2.x declares a global "var supabase" (the library); we replace it with the client.
  var supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

let totalSalary = 0;
let remainingBudget = 0;
let budgetData = []; // Holds data fetched from Supabase
let chart;
let userId;
let salaryMissing = false;

const PWT = window.PWTheme || { c: function (x) { return x; }, chart: function (x) { return x; } };   // light/dark colours (js/pw-theme.js)

// Semantic, accessible palette for the allocation chart.
const CHART_COLORS = [
  "#ff3366", "#ffcf4a", "#4cc9f0", "#4caf50", "#ff8a3d",
  "#f7f2ee", "#8ecae6", "#c2185b", "#e9c46a", "#2a9d8f",
  "#ffb3c6", "#9aa0a6"
];
const UNPLANNED_COLOR = "#33363b";
// Whole rupees without decimals, anything else to the paisa.
function money(v) { const n = Number(v) || 0; return PW.formatINR(n, Number.isInteger(n) ? 0 : 2); }

// Calculates the remaining budget based on total salary and current budgeted items.
function calculateRemaining(salary, budgets) {
  const totalBudgeted = budgets.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  return salary - totalBudgeted;
}

// === UI Updates ===
function updateBudgetList() {
  const list = document.getElementById("budgetList");
  list.innerHTML = "";

  if (!budgetData.length) {
    list.innerHTML = `
      <div class="budget-empty">
        <i class="fas fa-wallet" aria-hidden="true"></i>
        <span>No categories yet. Add your first one to start your plan.</span>
      </div>`;
    return;
  }

  budgetData.forEach(function (item, index) {
    const div = document.createElement("div");
    div.className = "budget-item";
    div.innerHTML = `
      <span class="budget-dot" style="background:${CHART_COLORS[index % CHART_COLORS.length]}" aria-hidden="true"></span>
      <span class="budget-item-label">${PW.escapeHtml(item.category)}</span>
      <span class="budget-item-amount num">${money(item.amount)}</span>
      <button type="button" class="btn btn-ghost btn-icon delete-btn" data-id="${PW.escapeHtml(item.id)}" data-amount="${Number(item.amount)}"
              aria-label="Delete ${PW.escapeHtml(item.category)} budget"><i class="fas fa-trash-can" aria-hidden="true"></i></button>`;
    div.querySelector('button').addEventListener('click', function () {
      deleteBudget(this.dataset.id, Number(this.dataset.amount));
    });
    list.appendChild(div);
  });
}

function updateRemainingText() {
  const el = document.getElementById("remainingBudget");
  const planned = budgetData.reduce((sum, item) => sum + Number(item.amount || 0), 0);
  document.getElementById("salaryStat").textContent = salaryMissing ? "Not set" : money(totalSalary);
  document.getElementById("plannedStat").textContent = money(planned);
  document.getElementById("salaryNotice").hidden = !salaryMissing;
  document.getElementById("remainingLabel").textContent = remainingBudget < 0 ? "Planned over income by" : "Left to plan";
  el.textContent = salaryMissing ? money(0) : money(Math.abs(remainingBudget));
  el.closest('.stat').classList.toggle('is-over', remainingBudget < 0);
}

function updateChart() {
  const container = document.getElementById("chartContainer");
  if (!budgetData.length) {
    container.style.display = "none";
    return;
  }
  container.style.display = "";
  const ctx = document.getElementById("userBudgetChart").getContext("2d");
  if (chart) chart.destroy();

  // Include the remaining budget as a chart segment (only when positive, so
  // labels and data always stay the same length).
  const chartData = budgetData.map(function (item) { return Number(item.amount || 0); });
  const chartLabels = budgetData.map(function (item) { return item.category; });
  if (remainingBudget > 0) {
    chartData.push(remainingBudget);
    chartLabels.push('Not planned yet');
  }

  chart = new Chart(ctx, PWT.chart({
      type: "doughnut",
      data: {
          labels: chartLabels,
          datasets: [{
              data: chartData,
              backgroundColor: chartData.map(function (_, i) { return i < budgetData.length ? CHART_COLORS[i % CHART_COLORS.length] : UNPLANNED_COLOR; }),
              borderColor: "#161616",
              borderWidth: 3,
              hoverOffset: 6
          }]
      },
      options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
              legend: { display: false },
              tooltip: {
                  backgroundColor: "#1c1c1c",
                  titleColor: "#f7f2ee",
                  bodyColor: "#c9cdd2",
                  borderColor: "rgba(255,255,255,0.14)",
                  borderWidth: 1,
                  padding: 12,
                  displayColors: true,
                  usePointStyle: true,
                  callbacks: {
                      label: function (context) {
                          const value = Number(context.raw || 0);
                          return ' ' + context.label + ': ' + money(value);
                      }
                  }
              }
          },
          cutout: '72%',
          animation: { animateScale: true, animateRotate: true }
      }
  }));
}

// === Supabase CRUD Operations and Initialization ===

async function initialize() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
      PW.toLogin();
      return;
  }
  userId = user.id;

  // 1. Get profile data (Salary and Name)
  const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('salary, first_name')
      .eq('id', userId)
      .maybeSingle();

  if (profileError && profileError.code !== 'PGRST116') {
      console.error("Error loading profile:", profileError.message);
  }

  // Set Salary (Fallback if missing)
  // No made-up default: planning against a salary the user never entered gives wrong numbers.
  totalSalary = parseFloat(profile?.salary) || 0;
  salaryMissing = totalSalary <= 0;

  // Update Greeting
  const firstName = profile?.first_name || '';
  if (firstName) {
      document.getElementById('allocationTitle').textContent = `Plan your budget, ${firstName}`;
  }

  // Calculate and display recommended savings (15% of salary)
  const recommendedSavings = totalSalary * 0.15;
  document.getElementById("recommendedSavings").textContent = money(Math.round(recommendedSavings));

  // 2. Load existing budget data
  await loadBudgets();

  // 3. Update UI
  updateRemainingText();
  updateChart();
}

async function loadBudgets() {
  const { data: budgets, error } = await supabase
      .from('budgets')
      .select('id, category, amount, spent')
      .eq('user_id', userId)
      .order('category', { ascending: true });

  if (error) {
      console.error("Error loading budgets:", error.message);
      PW.toastError('Could not load your budgets: ' + error.message);
      return;
  }

  budgetData = budgets || [];
  remainingBudget = calculateRemaining(totalSalary, budgetData);
  updateBudgetList();
  updateRemainingText();
}

async function addBudget(e) {
  if (e) e.preventDefault();

  const categoryEl = document.getElementById("budgetCategory");
  const customEl = document.getElementById("customCategory");
  const amountEl = document.getElementById("budgetAmount");

  const amountValid = PW.validateControl(amountEl);
  if (!amountValid) return;

  let category = categoryEl.value;
  const customCategory = customEl.value.trim();
  const typed = { custom: customEl.value, amount: amountEl.value };
  const amount = parseFloat(amountEl.value) || 0;

  if (customCategory) category = customCategory;
  category = category.trim();

  if (!category || amount <= 0) {
    PW.toastWarning('Please choose a category and enter an amount.');
    return;
  }
  if (salaryMissing) {
    PW.toastWarning('Add your monthly salary or pocket money on your profile first.');
    return;
  }
  if (amount > remainingBudget) {
    PW.toastWarning('That is more than you have left to plan (' + money(remainingBudget) + ').');
    return;
  }

  // Find if category already exists to decide on upsert payload
  const existing = budgetData.find(b => String(b.category).toLowerCase() === category.toLowerCase());

  // Amount to be saved/updated
  const newBudgetAmount = (existing ? Number(existing.amount) : 0) + amount;

  if (existing) category = existing.category;   // "food" adds to Food: names are the same whatever the capitals

  const upsertData = {
    user_id: userId,
    category: category,
    amount: newBudgetAmount,
    spent: existing?.spent || 0 // Keep existing spent value, esp for 'Goal Savings'
  };

  // If updating, include the existing ID
  if (existing) {
      upsertData.id = existing.id;
  }

  const btn = document.getElementById('addBudgetBtn');
  PW.setLoading(btn, true);

  // Use upsert to insert new or update existing budget item
  const { error } = await supabase
      .from('budgets')
      .upsert(upsertData, { onConflict: 'user_id, category' })
      .select('*')
      .single();

  PW.setLoading(btn, false);

  if (error) {
      PW.toastError("Could not save that budget: " + error.message);
      return;
  }

  // Update local state and UI after successful DB operation
  await loadBudgets();
  updateChart();

  // Clear input fields (what is already being typed for the next one stays)
  PW.clearIf(amountEl, typed.amount);
  PW.clearIf(customEl, typed.custom);

  PW.toastSuccess(money(amount) + ' planned for ' + category + '.');
}

async function deleteBudget(budgetId, itemAmount) {
  const item = budgetData.find(function (b) { return b.id === budgetId; });
  const label = item ? item.category : 'this budget';

  const confirmed = await PW.confirm('Remove "' + label + '" from your budget plan? Anything recorded as spent in it goes too.', {
    title: 'Delete budget',
    confirmLabel: 'Delete',
    cancelLabel: 'Keep'
  });
  if (!confirmed) return;

  // Delete from Supabase
  const { error } = await supabase
      .from('budgets')
      .delete()
      .eq('id', budgetId);

  if (error) {
      PW.toastError("Error deleting budget: " + error.message);
      return;
  }

  // Update local state and UI after successful DB operation
  remainingBudget += itemAmount;
  budgetData = budgetData.filter(item => item.id !== budgetId);

  updateRemainingText();
  updateBudgetList();
  updateChart();
  PW.toastSuccess(label + ' removed from your plan.');
}

function goToSummary() {
  window.location.href = "BudgetTrack.html";
}

function goBack() {
  window.location.href = "dashboard.html";
}

// Expose functions globally for HTML onclick attributes
window.addBudget = addBudget;
window.deleteBudget = deleteBudget;
window.goToSummary = goToSummary;
window.goBack = goBack;

document.addEventListener('DOMContentLoaded', function () {
  document.getElementById('budgetForm').addEventListener('submit', addBudget);

  // Show the Goal Savings banner when that category is selected
  document.getElementById("budgetCategory").addEventListener("change", function () {
      document.getElementById("savingsBanner").classList.toggle('is-visible', this.value === "Goal Savings");
  });
});

// Initialize when page loads
window.addEventListener('load', initialize);

// Buttons that used inline onclick="..." (blocked by the Content-Security-Policy) are wired here.
document.getElementById('backBtn').addEventListener('click', function () { goBack(); });
document.getElementById('summaryBtn').addEventListener('click', function () { goToSummary(); });
