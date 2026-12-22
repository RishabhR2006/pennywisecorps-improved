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
        <p>Split your salary or pocket money into categories first. Then record what you spend here.</p>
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
          <label for="spendRemark">What was it for? <span class="muted">(optional)</span></label>
          <input type="text" id="spendRemark" maxlength="50" autocomplete="off" placeholder="rent, eggs, petrol...">
        </div>
        <div class="pw-field">
          <label for="categoryDropdown">Category</label>
          <select id="categoryDropdown"></select>
          <p class="cat-why" id="spendWhy" aria-live="polite"></p>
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
      <p class="track-paylink"><a class="link" href="pay.html"><i class="fas fa-qrcode" aria-hidden="true"></i> Pay with UPI and file it here by itself</a></p>
      <div id="remaining-budget" class="remaining">
        <span id="remainingLabel">Remaining budget</span>
        <span id="remainingAmount" class="num">${PW.formatINR(remaining, 0)}</span>
      </div>
    `;
    document.getElementById("editSection").style.display = "block";
    document.getElementById("chartSection").style.display = "block";

    document.getElementById("addSpendingBtn").addEventListener("click", () => { addSpending(); });
    const remarkInput = document.getElementById("spendRemark");
    let remarkTimer = null;
    remarkInput.addEventListener("input", () => { if (!remarkInput.value.trim()) pickedByHand = false; clearTimeout(remarkTimer); remarkTimer = setTimeout(guessCategory, 120); spendRef = null; });
    remarkInput.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); document.getElementById("spendingInput").focus(); } });
    document.getElementById("categoryDropdown").addEventListener("change", () => { pickedByHand = true; spendRef = null; showWhy(); });
    document.getElementById("spendingInput").addEventListener("input", () => { spendRef = null; });
    pickedByHand = false; lastGuess = null;
  document.getElementById("spendingInput").addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); addSpending(); }
    });

    newCat = PWPay.newCategoryBox(document.getElementById("categoryDropdown"), "spendNewCat");
    newCat.input.addEventListener("input", () => { pickedByHand = true; spendRef = null; });
    newCat.input.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); document.getElementById("spendingInput").focus(); } });
    fillCategoryList();
  }

  // The list keeps what is chosen when the numbers are loaded again after a save.
  let newCat = null;
  function fillCategoryList() {
    const dropdown = document.getElementById("categoryDropdown");
    const keep = dropdown.value;
    dropdown.innerHTML = PWPay.categoryOptions(budgetData);
    dropdown.value = keep;
    if (dropdown.selectedIndex < 0) dropdown.value = "";
    if (!dropdown.value && budgetData.length === 1) dropdown.value = budgetData[0].id;
    newCat.sync();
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
      salaryEl.textContent = PW.money(totalSalary, 0);
      PW.countUp(salaryEl, totalSalary, { money: true, decimals: 0, duration: 800 });
      if (!totalSalary) salaryEl.textContent = 'Not set';

      // Set up start budgeting button
      document.getElementById("startBudgetingBtn").addEventListener("click", function() {
          window.location.href = "detail.html";
      });

      // Categories the person chose for remarks before (shared with the Pay with UPI page)
      PWPay.loadRules(supabase).then(r => { rules = r; });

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
      if (document.getElementById("spendRemark")) fillCategoryList(); else showBudgetForm();
      renderChart();
      updateRemaining();
      renderEditList();
  }

  // --- Remark -> category (same matching as the Pay with UPI page; runs on this device) ---
  let rules = { remark: {}, payee: {} };
  let pickedByHand = false;
  let lastGuess = null;
  let spendRef = null;   // kept until a save succeeds, so pressing Add twice or retrying never adds it twice

  function spendCategories() {
    return budgetData.map(b => b.category).filter(c => String(c).toLowerCase() !== 'income');
  }

  function guessCategory() {
    const input = document.getElementById("spendRemark");
    if (!input || !window.PWRemark) return;
    lastGuess = PWRemark.resolve(input.value, { categories: spendCategories(), rules, model: window.PW_REMARK_MODEL || null });
    if (!pickedByHand) {
      const b = lastGuess.category ? budgetData.find(x => x.category === lastGuess.category) : null;
      const missing = b ? "" : PWPay.missingCategory(lastGuess);
      document.getElementById("categoryDropdown").value = b ? b.id : (budgetData.length === 1 && !missing ? budgetData[0].id : "");
      if (missing) newCat.open(missing); else newCat.clear();
    }
    showWhy();
  }

  function showWhy() {
    const out = document.getElementById("spendWhy");
    const input = document.getElementById("spendRemark");
    if (!out || !input) return;
    const chosen = budgetData.find(b => b.id === document.getElementById("categoryDropdown").value);
    const r = lastGuess;
    let cls = "", icon = "", text = "";
    if (!input.value.trim()) { out.className = "cat-why"; out.innerHTML = ""; return; }
    if (document.getElementById("categoryDropdown").value === PWPay.NEW_CAT) {
      const auto = !pickedByHand;
      out.className = "cat-why" + (auto ? " is-guess" : "");
      out.innerHTML = auto ? '<i class="fas fa-circle-question" aria-hidden="true"></i><span>Nothing in your plan fits this yet. Add this category, or choose another.</span>' : "";
      return;
    }
    if (pickedByHand && chosen) { icon = "fa-hand-pointer"; text = "You chose " + chosen.category + ". PennyWise will remember it."; }
    else if (r && r.category && chosen && chosen.category === r.category) {
      if (r.source === "remembered") { cls = "is-sure"; icon = "fa-bookmark"; text = "You filed this under " + r.category + " before."; }
      else if (r.source === "name") { cls = "is-sure"; icon = "fa-check"; text = "Matches your " + r.category + " category."; }
      else if (r.sure) { cls = "is-sure"; icon = "fa-wand-magic-sparkles"; text = "Looks like " + (r.kind && r.kind.label ? r.kind.label.toLowerCase() : r.category) + "."; }
      else { cls = "is-guess"; icon = "fa-circle-question"; text = "Best guess: " + r.category + ". Change it if that is wrong."; }
    } else { icon = "fa-circle-info"; text = "Not sure where this goes. Pick the category and PennyWise will remember."; }
    out.className = "cat-why" + (cls ? " " + cls : "");
    out.innerHTML = '<i class="fas ' + icon + '" aria-hidden="true"></i><span>' + PW.escapeHtml(text) + "</span>";
  }

  // 3. Add Spending: adds to the category and keeps it in this month's payment list, in one step on the server
  async function addSpending() {
      const dropdown = document.getElementById("categoryDropdown");
      const spendingInput = document.getElementById("spendingInput");
      const amt = parseFloat(spendingInput.value) || 0;

      if (!PW.validateControl(spendingInput)) {
          return;
      }

      if (amt <= 0) {
          showAlert("Enter an amount greater than zero.", "error");
          return;
      }

      if (!dropdown.value) {
          showAlert("Choose a category for this.", "error");
          dropdown.focus();
          return;
      }

      const remarkEl = document.getElementById("spendRemark");
      const typed = { remark: remarkEl.value, amount: spendingInput.value };
      const remark = typed.remark.trim().slice(0, 140);
      const picked = pickedByHand, guessed = lastGuess;   // the person may be typing the next one before this is saved
      const btn = document.getElementById("addSpendingBtn");
      if (btn && btn.classList.contains("is-loading")) return;
      if (!spendRef) spendRef = PWPay.newRef();
      PW.setLoading(btn, true);
      let budgetItem, madeNew = false;
      try {
          budgetItem = await newCat.resolve(supabase, budgetData);
          if (!budgetData.some(b => b.id === budgetItem.id)) { madeNew = true; budgetData.push(budgetItem); }   // a retry finds it
          await PWPay.record(supabase, { ref: spendRef, budgetId: budgetItem.id, amount: Math.round(amt * 100) / 100, remark, method: 'manual' });
      } catch (error) {
          PW.setLoading(btn, false);
          showAlert("Could not add that spending: " + (error && error.message ? error.message : "please try again."), "error");
          return;
      }
      PW.setLoading(btn, false);
      spendRef = null;

      // Remember the category for this remark when the person chose or confirmed it.
      const key = window.PWRemark ? PWRemark.key(remark) : "";
      if (key && (picked || !(guessed && guessed.sure)) && !(guessed && guessed.source === "remembered" && !picked)) {
          rules.remark[key] = budgetItem.category;
          PWPay.saveRule(supabase, "remark", key, budgetItem.category);
      }

      // Ready for the next one (unless the next one is already being typed)
      if (PW.clearIf(remarkEl, typed.remark)) {
          pickedByHand = false; lastGuess = null;
          dropdown.value = "";
          newCat.clear();
          showWhy();
      }
      PW.clearIf(spendingInput, typed.amount);

      // Update local state and UI
      await loadBudgets();

      // Check for over-budget categories (a category made just now has no budget yet, so nothing to be over)
      if (!madeNew) checkOverBudget();

      showAlert(`${PW.money(amt, amt % 1 ? 2 : 0)} added to ${budgetItem.category}.` + (madeNew ? " Give it a budget under Change budget." : ""), "success");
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
      // money carried over from last month or moved in (plus) / moved out (minus) this month
      const adj = Number(b.adjust) || 0;
      const adjChip = Math.abs(adj) >= 0.5
        ? `<span class="adjust-chip ${adj > 0 ? 'is-plus' : 'is-minus'}" title="${adj > 0 ? 'Added this month: left over from last month or moved in' : 'Moved to other categories this month'}">${adj > 0 ? '+' : '\u2212'}${PW.formatINR(Math.abs(adj), 0)}</span>`
        : '';

      const div = document.createElement("div");
      div.className = "budget-item" + (over ? " is-over" : "");
      div.innerHTML = `
        <div class="budget-item-head">
          <h3 class="budget-item-name">${name} ${badge}${adjChip}</h3>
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
                      label += PW.money(context.raw || 0, 0);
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
                      return PW.money(value, 0);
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
  // Export PDF: a clean, printable summary built from the numbers (not a snapshot of the screen, which has open
  // panels, animations and dark colours that do not print well). Category names and remarks are set as text.
  function pdfEl(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  }
  function pdfRow(cells) {
    const tr = document.createElement("tr");
    cells.forEach((c) => tr.appendChild(c));
    return tr;
  }
  async function monthPayments(limit) {
    try {
      const now = new Date();
      const start = new Date(now.getFullYear(), now.getMonth(), 1).toISOString();
      const res = await supabase.from("payments")
        .select("paid_at, amount, category, remark, payee_name, payee_vpa")
        .eq("user_id", userId).gte("paid_at", start)
        .order("paid_at", { ascending: false }).limit(limit + 1);
      return res.error ? [] : (res.data || []);
    } catch (e) {
      return [];   // older database without the payments list: the summary still has every category
    }
  }
  async function buildPdfSheet() {
    const now = new Date();
    const money = (n) => PW.formatINR(n, 0);
    const sheet = pdfEl("div", "pdf-sheet");
    sheet.appendChild(pdfEl("p", "pdf-brand", "PennyWise"));
    sheet.appendChild(pdfEl("h1", null, "Budget summary"));
    sheet.appendChild(pdfEl("p", "pdf-sub", now.toLocaleDateString("en-IN", { month: "long", year: "numeric" })
      + " \u00b7 made on " + now.toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" })));

    const left = totalBudgeted - totalSpent;
    const totals = pdfEl("div", "pdf-totals");
    [["Budgeted", money(totalBudgeted), false], ["Spent", money(totalSpent), false],
     [left < 0 ? "Over budget by" : "Left to spend", money(Math.abs(left)), left < 0]].forEach(([label, value, over]) => {
      const box = pdfEl("div", "pdf-total" + (over ? " is-over" : ""));
      box.appendChild(pdfEl("span", null, label));
      box.appendChild(pdfEl("strong", null, value));
      totals.appendChild(box);
    });
    sheet.appendChild(totals);

    sheet.appendChild(pdfEl("h2", null, "Categories"));
    const table = pdfEl("table", "pdf-table");
    const head = pdfEl("thead");
    head.appendChild(pdfRow([pdfEl("th", null, "Category"), pdfEl("th", "num", "Budget"), pdfEl("th", "num", "Spent"),
      pdfEl("th", "num", "Left"), pdfEl("th", null, "Used")]));
    table.appendChild(head);
    const body = pdfEl("tbody");
    budgetData.forEach((b) => {
      const pct = b.amount > 0 ? Math.round((b.spent / b.amount) * 100) : (b.spent > 0 ? 100 : 0);
      const over = b.spent > b.amount;
      const used = pdfEl("td");
      const bar = pdfEl("span", "pdf-bar");
      const filled = Math.max(0, Math.min(100, pct)), tone = over ? "#b42318" : "#e11d48";
      bar.style.backgroundImage = "linear-gradient(90deg, " + tone + " 0%, " + tone + " " + filled + "%, transparent " + filled + "%)";
      used.appendChild(bar);
      used.appendChild(pdfEl("span", over ? "over" : "muted", b.amount > 0 ? pct + "%" : "no budget"));
      const leftCell = pdfEl("td", "num" + (over ? " over" : ""), over ? "\u2212" + money(b.spent - b.amount) : money(b.amount - b.spent));
      body.appendChild(pdfRow([pdfEl("td", null, b.category), pdfEl("td", "num", money(b.amount)), pdfEl("td", "num", money(b.spent)), leftCell, used]));
    });
    table.appendChild(body);
    sheet.appendChild(table);

    const LIMIT = 60;
    const pays = await monthPayments(LIMIT);
    if (pays.length) {
      sheet.appendChild(pdfEl("h2", null, "Payments this month"));
      const pt = pdfEl("table", "pdf-table");
      const ph = pdfEl("thead");
      ph.appendChild(pdfRow([pdfEl("th", null, "Date"), pdfEl("th", null, "Paid to"), pdfEl("th", null, "For"),
        pdfEl("th", null, "Category"), pdfEl("th", "num", "Amount")]));
      pt.appendChild(ph);
      const pb = pdfEl("tbody");
      pays.slice(0, LIMIT).forEach((p) => {
        const when = new Date(p.paid_at).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
        pb.appendChild(pdfRow([pdfEl("td", "muted", when), pdfEl("td", null, p.payee_name || p.payee_vpa || "\u2014"),
          pdfEl("td", null, p.remark || "\u2014"), pdfEl("td", null, p.category || "\u2014"), pdfEl("td", "num", money(Number(p.amount) || 0))]));
      });
      pt.appendChild(pb);
      sheet.appendChild(pt);
      if (pays.length > LIMIT) sheet.appendChild(pdfEl("p", "pdf-note", "Showing the latest " + LIMIT + " payments. Pay with UPI lists them all."));
    }
    sheet.appendChild(pdfEl("p", "pdf-foot", "Amounts in Indian rupees. Made with PennyWise, pennywisecorps.pages.dev"));
    return sheet;
  }

  let pdfBusy = false;
  async function downloadPDF() {
    if (pdfBusy) return;
    if (!budgetData.length) { showAlert("Add a budget first, then export it.", "info"); return; }
    pdfBusy = true;
    const stamp = (function (d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); })(new Date()); // today's date where the person is, not in UTC
    const opt = {
      margin: 10,
      filename: `pennywise-budget-summary-${stamp}.pdf`,
      image: { type: 'jpeg', quality: 0.96 },
      html2canvas: { scale: 2, backgroundColor: '#ffffff' },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
      pagebreak: { mode: ['css', 'legacy'], avoid: ['tr', '.pdf-totals'] }
    };
    showAlert("Making your PDF...", "info");
    const cap = window.Capacitor;
    const inApp = !!(cap && typeof cap.isNativePlatform === "function" && cap.isNativePlatform());
    const holder = pdfEl("div", "pdf-holder");
    holder.setAttribute("aria-hidden", "true");
    let pdf = null;
    try {
      const sheet = await buildPdfSheet();
      holder.appendChild(sheet);
      document.body.appendChild(holder);
      if (document.fonts && document.fonts.ready) await document.fonts.ready;
      const worker = html2pdf().set(opt).from(sheet);
      if (!inApp) {
        await worker.save();
        showAlert("PDF downloaded.", "success");
      } else {
        pdf = await worker.outputPdf("blob");
      }
    } catch (e) {
      showAlert("Could not make the PDF. Please try again.", "error");
    } finally {
      holder.remove();
      pdfBusy = false;
    }
    if (!pdf) return;
    // Inside the phone app the web view cannot download: hand the PDF to the app to save.
    const file = pdf.type === "application/pdf" ? pdf : new Blob([pdf], { type: "application/pdf" });
    try {
      const saved = await PW.saveFile(file, opt.filename);
      if (saved.how === "downloads") showAlert("PDF saved to your phone's Downloads folder.", "success");
    } catch (err) {
      if (!err || !err.cancelled) showAlert(err && err.message ? err.message : "Could not save the PDF. Please try again.", "error");
    }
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
      if (b.amount > 0 && b.spent > b.amount) {   // no budget set for it yet: nothing to be over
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
