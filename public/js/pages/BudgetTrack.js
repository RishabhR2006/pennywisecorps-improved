/* BudgetTrack.html: page script (moved out of the HTML so the site can forbid inline scripts). */
  // Supabase Configuration
  const SUPABASE_URL = window.PW_CONFIG.SUPABASE_URL;
const SUPABASE_ANON_KEY = window.PW_CONFIG.SUPABASE_ANON_KEY;
  // "var", not "const": supabase-js 2.x declares a global "var supabase" (the library); we replace it with the client.
  var supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

  const PWT = window.PWTheme || { c: function (x) { return x; }, chart: function (x) { return x; } };   // light/dark colours (js/pw-theme.js)

  // Global State
  let userId = null;
  let totalSalary = 0;
  let totalBudgeted = 0;
  let totalSpent = 0;
  let remaining = 0; // Remaining total salary after all allocations
  let chart;
  let budgetData = []; // To store budgets fetched from Supabase

  const CHART_COLORS = {
    budgeted: 'rgba(255,255,255,0.16)',
    budgetedHover: 'rgba(255,255,255,0.24)',
    spent: '#ff3366',
    spentHover: '#ff5c85',
    grid: 'rgba(255,255,255,0.06)',
    tick: '#9a918e'
  };

  // Helper functions for UI
  function showNoBudgetMessage() {
    const budgetContent = document.getElementById("budgetContent");
    budgetContent.innerHTML = `
      <div class="pw-empty">
        <div class="pw-empty-icon"><i class="fas fa-sliders" aria-hidden="true"></i></div>
        <h3>No budget yet</h3>
        <p>Split your salary into categories first. Then record what you spend here.</p>
        <a class="btn btn-primary" href="detail.html">Plan your budget</a>
      </div>
    `;
    document.querySelector('.track')?.classList.add('is-empty');
    document.getElementById("editSection").style.display = "none";
    document.getElementById("chartSection").style.display = "none";
  }

  function showBudgetForm() {
    const budgetContent = document.getElementById("budgetContent");
    document.querySelector('.track')?.classList.remove('is-empty');
    budgetContent.innerHTML = `
      <div class="form-grid">
        <div class="pw-field">
          <label for="categoryDropdown">Category</label>
          <select id="categoryDropdown"></select>
        </div>
        <div class="pw-field">
          <label for="spendingInput">Amount spent</label>
          <div class="money">
            <input type="number" id="spendingInput" placeholder="0" min="0" step="0.01" inputmode="decimal"
                   data-pw-type="number" data-pw-min="0.01" data-pw-min-message="Enter an amount greater than zero.">
          </div>
          <span class="pw-error-text" id="spendingInput-error"></span>
        </div>
        <button class="btn btn-primary btn-block" type="button" id="addSpendingBtn"><i class="fas fa-plus" aria-hidden="true"></i>Add spending</button>
      </div>
      <div id="remaining-budget" class="remaining">
        <span id="remainingLabel">Remaining budget</span>
        <span id="remainingAmount" class="num">${PW.formatINR(remaining, 0)}</span>
      </div>
    `;
    document.getElementById("editSection").style.display = "block";
    document.getElementById("chartSection").style.display = "block";

    document.getElementById("addSpendingBtn").addEventListener("click", () => { addSpending(); });
  document.getElementById("spendingInput").addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); addSpending(); }
    });

    // Populate category dropdown
    const dropdown = document.getElementById("categoryDropdown");
    dropdown.innerHTML = "";
    budgetData.forEach((b) => {
      const option = document.createElement("option");
      option.value = b.id; // Use Supabase ID as value
      option.textContent = b.category;
      dropdown.appendChild(option);
    });
  }

  // --- Core Supabase Functions ---

  // 1. Initialize and Load Data
  async function init() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
          PW.toLogin();
          return;
      }
      userId = user.id;

      // Fetch Profile Data (for Salary)
      const { data: profile, error: profileError } = await supabase
          .from('profiles')
          .select('salary')
          .eq('id', userId)
          .maybeSingle();

      if (profileError && profileError.code !== 'PGRST116') {
          console.error("Error loading profile:", profileError.message);
          showAlert("Could not load your profile. Please refresh and try again.", "error");
      }

      totalSalary = parseFloat(profile?.salary) || 0;
      const salaryEl = document.getElementById("monthlySalary");
      salaryEl.textContent = `₹${totalSalary.toLocaleString('en-IN')}`;
      PW.countUp(salaryEl, totalSalary, { prefix: '₹', decimals: 0, duration: 800 });
      if (!totalSalary) salaryEl.textContent = 'Not set';

      // Set up start budgeting button
      document.getElementById("startBudgetingBtn").addEventListener("click", function() {
          window.location.href = "detail.html";
      });

      await loadBudgets();

      setTimeout(checkOverBudget, 1000); // Check for alerts after load
  }

  // 2. Load Budgets from Supabase
  async function loadBudgets() {
      const { data: budgets, error } = await supabase
          .from('budgets')
          .select('*') // Get all columns
          .eq('user_id', userId)
          .order('category', { ascending: true });

      if (error) {
          console.error("Error loading budgets:", error.message);
          showAlert("Error loading budgets: " + error.message, "error");
          return;
      }

      budgetData = (budgets || []).map(b => ({ ...b, amount: Number(b.amount) || 0, spent: Number(b.spent) || 0 }));

      if (budgetData.length === 0) {
          showNoBudgetMessage();
          return;
      }

      // Calculate totals based on loaded data
      totalBudgeted = budgetData.reduce((sum, item) => sum + item.amount, 0);
      totalSpent = budgetData.reduce((sum, item) => sum + item.spent, 0);
      remaining = totalBudgeted - totalSpent;

      // Render UI
      showBudgetForm();
      renderChart();
      updateRemaining();
      renderEditList();
  }

  // 3. Add Spending (Update 'spent' column in Supabase)
  async function addSpending() {
      const selectedBudgetId = document.getElementById("categoryDropdown").value;
      const spendingInput = document.getElementById("spendingInput");
      const amt = parseFloat(spendingInput.value) || 0;

      if (!PW.validateControl(spendingInput)) {
          return;
      }

      if (amt <= 0) {
          showAlert("Enter an amount greater than zero.", "error");
          return;
      }

      const budgetItem = budgetData.find(b => b.id === selectedBudgetId);
      if (!budgetItem) {
          showAlert("Selected category not found.", "error");
          return;
      }

      const newSpent = budgetItem.spent + amt;

      // Update Supabase
      const { error } = await supabase
          .from('budgets')
          .update({ spent: newSpent })
          .eq('id', selectedBudgetId);

      if (error) {
          showAlert("Error adding spending: " + error.message, "error");
          return;
      }

      // Update local state and UI
      await loadBudgets();

      // Check for over-budget categories
      checkOverBudget();

      // Reset input
      spendingInput.value = "";
      showAlert(`₹${amt.toLocaleString('en-IN')} added to ${budgetItem.category}.`, "success");
  }

  // 4. Update Budget (Edit Allocated Amount)
  async function updateBudget(budgetId, newAmount) {
      const amount = parseFloat(newAmount) || 0;

      if (amount < 0) {
          showAlert("Budget amount cannot be negative.", "error");
          return;
      }

      // Update Supabase
      const { error } = await supabase
          .from('budgets')
          .update({ amount: amount })
          .eq('id', budgetId);

      if (error) {
          showAlert("Error updating budget: " + error.message, "error");
          return;
      }

      // Update UI
      await loadBudgets();
      checkOverBudget();
      showAlert("Budget saved.", "success");
  }

  // 5. Update Spent (Edit Spent Amount)
  async function updateSpent(budgetId, newSpent) {
      const spent = parseFloat(newSpent) || 0;

      if (spent < 0) {
          showAlert("Spent amount cannot be negative.", "error");
          return;
      }

      // Update Supabase
      const { error } = await supabase
          .from('budgets')
          .update({ spent: spent })
          .eq('id', budgetId);

      if (error) {
          showAlert("Error updating spending: " + error.message, "error");
          return;
      }

      // Update UI
      await loadBudgets();
      checkOverBudget();
      showAlert("Spending saved.", "success");
  }

  // 6. Save Data (This function now only triggers the alert, as changes are saved instantly)
  function saveData() {
      showAlert("All changes saved successfully!", "success");
  }


  // --- UI Rendering Functions (Updated to use Supabase IDs) ---

  function updateRemaining() {
      // Recalculates based on the global state updated by loadBudgets
      const remainingAmount = totalBudgeted - totalSpent;
      document.getElementById("remainingLabel").textContent = remainingAmount < 0 ? "Over budget by" : "Remaining budget";
      document.getElementById("remainingAmount").textContent = PW.formatINR(Math.abs(remainingAmount), 0);

      // Change color if remaining is low
      const remainingElement = document.getElementById("remaining-budget");
      remainingElement.dataset.state = remainingAmount < 0 ? "over"
          : (remainingAmount < totalBudgeted * 0.2 ? "low" : "ok");
  }

  // Renders each budget category as a polished card with a progress ring,
  // progress bar and inline editing fields.
  function renderEditList() {
    const editList = document.getElementById("editList");
    editList.innerHTML = "";

    budgetData.forEach((b) => {
      const amount = Number(b.amount) || 0;
      const spent = Number(b.spent) || 0;
      const realPct = amount > 0 ? Math.round((spent / amount) * 100) : (spent > 0 ? 100 : 0);
      const pct = Math.min(100, realPct);
      const over = spent > amount;
      const full = !over && amount > 0 && spent === amount;
      const near = !over && !full && pct >= 80;
      const statusText = over
        ? `${PW.formatINR(spent - amount, 0)} over`
        : (full ? 'Nothing left' : `${PW.formatINR(amount - spent, 0)} left`);
      const badge = over
        ? '<span class="pw-badge pw-badge-error">Over budget</span>'
        : (full ? '<span class="pw-badge pw-badge-warning">Fully used</span>'
          : (near ? '<span class="pw-badge pw-badge-warning">Nearly used</span>' : ''));
      const name = PW.escapeHtml(b.category);

      const div = document.createElement("div");
      div.className = "budget-item" + (over ? " is-over" : "");
      div.innerHTML = `
        <div class="budget-item-head">
          <h3 class="budget-item-name">${name} ${badge}</h3>
          <span class="budget-item-amounts num"><strong>${PW.formatINR(spent, 0)}</strong> of ${PW.formatINR(amount, 0)}</span>
        </div>
        <div class="pw-progress">
          <div class="pw-progress-bar ${over ? 'is-danger' : (full || near ? 'is-warning' : '')}" style="width:${pct}%"></div>
        </div>
        <div class="budget-item-meta">
          <span class="budget-item-status">${statusText}</span>
          <span class="num">${realPct}% used</span>
        </div>
        <details class="budget-item-edit">
          <summary>Edit amounts</summary>
          <div class="form-grid two">
            <div class="pw-field">
              <label>Budget</label>
              <div class="money"><input type="number" value="${amount}" min="0" step="0.01" inputmode="decimal"
                class="budget-edit-budget" aria-label="${name} budget amount"></div>
            </div>
            <div class="pw-field">
              <label>Spent</label>
              <div class="money"><input type="number" value="${spent}" min="0" step="0.01" inputmode="decimal"
                class="budget-edit-spend" aria-label="${name} amount spent"></div>
            </div>
          </div>
          <p class="pw-help-text">Saved when you leave the field.</p>
        </details>
      `;
      div.querySelector('.budget-edit-budget').addEventListener('change', function () { updateBudget(b.id, this.value); });
      div.querySelector('.budget-edit-spend').addEventListener('change', function () { updateSpent(b.id, this.value); });
      editList.appendChild(div);
    });
  }

  function renderChart() {
      const ctx = document.getElementById("budgetChart").getContext("2d");
      if (chart) chart.destroy();

      // Prepare data for chart
      const categories = budgetData.map(b => b.category);
      const budgeted = budgetData.map(b => b.amount);
      const spent = budgetData.map(b => b.spent || 0);

      chart = new Chart(ctx, PWT.chart({
          type: "bar",
          data: {
          labels: categories,
          datasets: [
              {
              label: "Budgeted",
              data: budgeted,
              backgroundColor: CHART_COLORS.budgeted,
              borderWidth: 0,
              borderRadius: 4,
              barPercentage: 0.75,
              categoryPercentage: 0.75
              },
              {
              label: "Spent",
              data: spent,
              backgroundColor: CHART_COLORS.spent,
              borderWidth: 0,
              borderRadius: 4,
              barPercentage: 0.75,
              categoryPercentage: 0.75
              }
          ]
          },
          options: {
          indexAxis: 'y',
          responsive: true,
          maintainAspectRatio: false,
          interaction: { mode: 'index', intersect: false },
          plugins: {
              legend: {
                  position: 'top',
                  align: 'end',
                  labels: {
                      color: "#c9cdd2",
                      font: {
                      family: "'Geist', sans-serif",
                      size: 13,
                      weight: '500'
                      },
                      padding: 16,
                      boxWidth: 9,
                      usePointStyle: true,
                      pointStyle: 'circle'
                  }
              },
              tooltip: {
                  backgroundColor: '#1c1c1c',
                  borderColor: 'rgba(255,255,255,0.14)',
                  borderWidth: 1,
                  titleColor: '#ffffff',
                  bodyColor: '#e2e6ea',
                  padding: 12,
                  cornerRadius: 10,
                  displayColors: true,
                  usePointStyle: true,
                  titleFont: {
                      family: "'Geist', sans-serif",
                      size: 14,
                      weight: '600'
                  },
                  bodyFont: {
                      family: "'Geist', sans-serif",
                      size: 13
                  },
                  callbacks: {
                      label: function(context) {
                      let label = context.dataset.label || '';
                      if (label) {
                          label += ': ';
                      }
                      label += '₹' + Number(context.raw || 0).toLocaleString('en-IN');
                      return label;
                      }
                  }
              }
          },
          scales: {
              x: {
              ticks: {
                  color: CHART_COLORS.tick,
                  font: {
                  family: "'Geist', sans-serif",
                  size: 12,
                  weight: '500'
                  },
                  padding: 6,
                  callback: function(value) {
                      return '₹' + Number(value).toLocaleString('en-IN');
                  }
              },
              grid: {
                  color: CHART_COLORS.grid,
                  drawBorder: false
              },
              beginAtZero: true
              },
              y: {
              ticks: {
                  color: CHART_COLORS.tick,
                  font: {
                  family: "'Geist', sans-serif",
                  size: 12,
                  weight: '500'
                  },
                  padding: 8,
                  callback: function(value) {
                      const name = String(this.getLabelForValue(value));
                      return name.length > 16 ? name.slice(0, 15) + '…' : name;
                  }
              },
              grid: {
                  display: false,
                  drawBorder: false
              }
              }
          },
          layout: { padding: { left: 4, right: 8 } },
          animation: {
              duration: 1100,
              easing: 'easeOutQuart'
          }
          }
      }));
      // One bar pair per category: size the chart to the number of categories.
      document.getElementById("chartContainer").style.height = Math.max(220, categories.length * 56 + 70) + "px";
      chart.resize();
      if (document.fonts && document.fonts.status !== 'loaded') {
          document.fonts.ready.then(function () { if (chart) chart.update('none'); });
      }
  }

  // --- Utility Functions ---
  function downloadPDF() {
    const element = document.getElementById("report");
    const stamp = new Date().toISOString().slice(0, 10);
    const opt = {
      margin: 10,
      filename: `pennywise-budget-summary-${stamp}.pdf`,
      image: { type: 'jpeg', quality: 0.98 },
      html2canvas: { scale: 2, backgroundColor: PWT.c('#0b0a0c') },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' }
    };

    showAlert("Making your PDF...", "info");

    html2pdf().set(opt).from(element).save().then(() => {
      showAlert("PDF downloaded.", "success");
    }).catch(() => {
      showAlert("Could not generate the PDF. Please try again.", "error");
    });
  }

  // Toast-based notification system (replaces blocking alert dialogs).
  function showAlert(message, type = "error") {
    if (window.PW && typeof PW.toast === "function") {
      const map = { error: "error", success: "success", info: "info", warning: "warning" };
      PW.toast(message, map[type] || "info", type === "error" ? 5000 : 3200);
      return;
    }
    // Fallback for environments where pw-ui.js is unavailable.
    const existing = document.querySelector(".custom-alert");
    if (existing) existing.remove();

    const colors = {
      error: "#d9534f",
      success: "#4CAF50",
      info: "#2196F3"
    };

    const alertEl = document.createElement("div");
    alertEl.className = "custom-alert";
    alertEl.textContent = message;
    alertEl.style.position = "fixed";
    alertEl.style.bottom = "20px";
    alertEl.style.left = "50%";
    alertEl.style.transform = "translateX(-50%)";
    alertEl.style.backgroundColor = colors[type];
    alertEl.style.color = "white";
    alertEl.style.padding = "12px 24px";
    alertEl.style.borderRadius = "8px";
    alertEl.style.boxShadow = "0 4px 15px rgba(0,0,0,0.2)";
    alertEl.style.zIndex = "9999";
    alertEl.style.fontWeight = "500";

    document.body.appendChild(alertEl);

    setTimeout(() => {
      alertEl.remove();
    }, 3000);
  }

  function checkOverBudget() {
    document.querySelectorAll('.over-budget-notification').forEach(el => el.remove());
    let region = document.querySelector('.budget-alerts');
    if (!region) {
      region = document.createElement('div');
      region.className = 'budget-alerts';
      document.body.appendChild(region);
    }

    budgetData.forEach(b => {
      if (b.spent > b.amount) {
        const overAmount = b.spent - b.amount;

        const notification = document.createElement('div');
        notification.className = 'over-budget-notification';
        notification.setAttribute('role', 'alert');
        notification.innerHTML = `
          <i class="fas fa-exclamation-triangle" aria-hidden="true"></i>
          <div>
            <strong>${PW.escapeHtml(b.category)} is over budget</strong>
            by ${PW.formatINR(overAmount, 0)} this month.
          </div>
          <button class="close-btn" aria-label="Dismiss alert">&times;</button>
        `;

        notification.querySelector('.close-btn').addEventListener('click', () => {
          notification.remove();
        });

        region.appendChild(notification);

        setTimeout(() => {
          if (notification.parentNode) {
            notification.remove();
          }
        }, 8000);
      }
    });
  }


  // --- Global Function Exposure ---
  window.addSpending = addSpending;
  window.updateBudget = updateBudget;
  window.updateSpent = updateSpent;
  window.saveData = saveData;
  window.downloadPDF = downloadPDF;

  // Initialize the page when loaded
  document.addEventListener("DOMContentLoaded", init);

  // Resize chart on window resize
  window.addEventListener('resize', function() {
    if (chart) {
      chart.resize();
    }
  });

  // Navbar: profile picture, dropdowns, logout
  document.addEventListener('DOMContentLoaded', function () {
    const profilePicEl = document.getElementById('profilePicture');
    const plusButton = document.querySelector('.plus-button');
    const profileDropdown = document.querySelector('.profile-dropdown');
    const logoutLink = document.querySelector('.profile-menu a[href="Login.html"]');

    supabase.auth.getUser().then(({ data: { user } }) => {
      if (!user) return;
      supabase.from('profiles').select('avatar_base64').eq('id', user.id).maybeSingle().then(({ data: profile }) => {
        if (profile && profilePicEl) {
          profilePicEl.src = (profile.avatar_base64 && profile.avatar_base64 !== 'PFP.png')
            ? profile.avatar_base64 : 'PFP.png';
        }
      });
    });

    if (plusButton) {
      plusButton.addEventListener('click', e => {
        e.stopPropagation();
        plusButton.classList.toggle('active');
        profileDropdown?.classList.remove('active');
      });
    }

    if (profileDropdown) {
      profileDropdown.addEventListener('click', e => {
        e.stopPropagation();
        profileDropdown.classList.toggle('active');
        plusButton?.classList.remove('active');
      });
    }

    document.addEventListener('click', () => {
      if (plusButton) plusButton.classList.remove('active');
      if (profileDropdown) profileDropdown.classList.remove('active');
    });

    if (logoutLink) {
      logoutLink.addEventListener('click', async (e) => {
        e.preventDefault();
        await supabase.auth.signOut();
        PW.toLogin();
      });
    }

    window.addEventListener('scroll', function() {
      const navbar = document.querySelector('.navbar');
      if (navbar) {
        if (window.scrollY > 50) navbar.classList.add('shrink');
        else navbar.classList.remove('shrink');
      }
    });

  });

// Buttons that used inline onclick="..." (blocked by the Content-Security-Policy) are wired here.
document.getElementById('exportPdfBtn').addEventListener('click', function () { downloadPDF(); });
