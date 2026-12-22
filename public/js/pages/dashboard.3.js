/* dashboard.html: page script (moved out of the HTML so the site can forbid inline scripts). */
  // Supabase Configuration
  const SUPABASE_URL = window.PW_CONFIG.SUPABASE_URL;
const SUPABASE_ANON_KEY = window.PW_CONFIG.SUPABASE_ANON_KEY;
  // "var", not "const": supabase-js 2.x declares a global "var supabase" (the library); we replace it with the client.
  var supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

  let userId = null;
  let totalSalary = 0;
  let totalBudgeted = 0;
  let totalSpent = 0;
  let totalGoalSavings = 0;
  let categoryData = [];

  const T = window.PWTheme || { c: function (x) { return x; }, chart: function (x) { return x; } };   // light/dark colours (js/pw-theme.js)

  // Semantic chart palette — reuses the existing PennyWise brand colours.
  const CHART_COLORS = {
    spent: '#ff3366',
    spentHover: '#ff5c85',
    savings: '#ffcf4a',
    savingsHover: '#ffe033',
    remaining: '#3a3d42',
    remainingHover: '#4a4e54',
    budgetLeft: '#4cc9f0',
    budgetLeftHover: '#7dd8f5',
    budgeted: 'rgba(255,255,255,0.16)',
    actual: '#ff3366'
  };

  // --- Custom Chart.js plugins (no extra dependency) ---

  // Draws the monthly salary in the centre of the doughnut chart.
  const doughnutCenterText = {
    id: 'doughnutCenterText',
    afterDraw(chart, args, opts) {
      if (chart.config.type !== 'doughnut') return;
      const value = opts && opts.value;
      if (value === undefined || value === null) return;
      const { ctx, chartArea } = chart;
      if (!chartArea) return;
      const x = (chartArea.left + chartArea.right) / 2;
      const y = (chartArea.top + chartArea.bottom) / 2;

      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      ctx.fillStyle = T.c('#f7f2ee');
      ctx.font = "500 24px 'Geist', sans-serif";
      ctx.fillText(PW.money(value, 0), x, y - 8);

      ctx.fillStyle = T.c('#9a918e');
      ctx.font = "400 12.5px 'Geist', sans-serif";
      ctx.fillText(opts.label || 'Monthly income', x, y + 16);
      ctx.restore();
    }
  };

  // ₹950 / ₹12.4k / ₹1.2L (rupees) or $950 / $12.4k / $1.2M: short enough to sit above narrow bars.
  function compactINR(v) {
    const n = Number(v) || 0;
    const sym = PW.moneySymbol();
    if (PW.currency() === 'INR' && Math.abs(n) >= 100000) return sym + (n / 100000).toFixed(n % 100000 === 0 ? 0 : 1) + 'L';
    if (PW.currency() !== 'INR' && Math.abs(n) >= 1000000) return sym + (n / 1000000).toFixed(n % 1000000 === 0 ? 0 : 1) + 'M';
    if (Math.abs(n) >= 1000) return sym + (n / 1000).toFixed(n % 1000 === 0 ? 0 : 1) + 'k';
    return sym + Math.round(n);
  }

  // Draws value labels on top of bars for quick scanning.
  const barValueLabels = {
    id: 'barValueLabels',
    afterDatasetsDraw(chart, args, opts) {
      if (!opts || !opts.enabled || chart.width < 520) return; // too tight on narrow screens
      const { ctx } = chart;
      ctx.save();
      ctx.font = "500 11.5px 'Geist', sans-serif";
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';

      chart.data.datasets.forEach((dataset, di) => {
        const meta = chart.getDatasetMeta(di);
        if (meta.hidden) return;
        meta.data.forEach((bar, i) => {
          const raw = dataset.data[i];
          if (!raw) return;
          ctx.fillStyle = T.c(di === 0 ? '#9a918e' : '#f7f2ee');
          ctx.fillText(compactINR(raw), bar.x, bar.y - 4);
        });
      });
      ctx.restore();
    }
  };

  if (window.Chart) {
    Chart.register(doughnutCenterText, barValueLabels);
    Chart.defaults.font.family = "'Geist', sans-serif";
    Chart.defaults.color = T.c('#9a918e');
  }

  // --- Core Dashboard Functions (Custom Logic for Charts) ---
  async function loadDashboardData() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return; // Handled by global navigation
      userId = user.id;

      // 1. Fetch Profile Data (Name, Salary, PFP)
      const { data: profile, error: profileError } = await supabase
          .from('profiles')
          .select('first_name, salary, avatar_base64')
          .eq('id', userId)
          .maybeSingle();

      if (profileError && profileError.code !== 'PGRST116') {
          console.error("Error loading profile:", profileError.message);
          PW.toastError("Could not load your profile. Some data may be missing.");
      }

      totalSalary = parseFloat(profile?.salary) || 0;

      // 2. FETCH MONTHLY SUMMARY TEASER (PEEK UI)
      const today = new Date();
      // Determine the start of the last *complete* month
      const lastMonth = new Date(today.getFullYear(), today.getMonth() - 1, 1);
      const monthYearString = `${lastMonth.getFullYear()}-${String(lastMonth.getMonth() + 1).padStart(2, '0')}-01`;
      const lastMonthName = lastMonth.toLocaleString('en-US', { month: 'long', year: 'numeric' });

      // Update CTA card title
      document.getElementById('cta-title').textContent = `${lastMonthName} recap`;

      const { data: summary, error: summaryError } = await supabase
          .from('MonthlySummaries')
          .select('comparison_percent, primary_category')
          .eq('user_id', userId)
          .eq('month_year', monthYearString)
          .maybeSingle();

      if (summaryError && summaryError.code !== 'PGRST116') {
          console.error("Error loading monthly summary:", summaryError.message);
      }

      const teaserEl = document.getElementById('monthly-summary-teaser');
      const statusEl = document.getElementById('cta-status');

      if (summary && summary.comparison_percent !== null && summary.comparison_percent !== undefined) {
          const percent = Math.abs(summary.comparison_percent).toFixed(1);
          const biggest = summary.primary_category && summary.primary_category !== 'N/A' ? summary.primary_category : '';

          statusEl.classList.remove('status-positive', 'status-negative', 'status-neutral');

          if (summary.comparison_percent < 0) {
              // Spent less
              statusEl.classList.add('status-positive');
              statusEl.innerHTML = `<i class="fas fa-arrow-down" aria-hidden="true"></i> ${percent}% less`;
              teaserEl.textContent = biggest ? `You spent less than the month before. Biggest category: ${biggest}.` : 'You spent less than the month before.';
          } else if (summary.comparison_percent > 0) {
              // Spent more
              statusEl.classList.add('status-negative');
              statusEl.innerHTML = `<i class="fas fa-arrow-up" aria-hidden="true"></i> ${percent}% more`;
              teaserEl.textContent = biggest ? `You spent more than the month before, mostly on ${biggest}.` : 'You spent more than the month before.';
          } else {
              // Spent the same
              statusEl.classList.add('status-positive');
              statusEl.innerHTML = `<i class="fas fa-check" aria-hidden="true"></i> Steady`;
              teaserEl.textContent = `You spent about the same as the month before.`;
          }
      } else if (summary) {
          // Last month is saved, but there is no month before it to compare with
          statusEl.classList.remove('status-positive', 'status-negative');
          statusEl.classList.add('status-neutral');
          statusEl.innerHTML = `<i class="fas fa-check" aria-hidden="true"></i> Ready`;
          teaserEl.textContent = 'Last month is saved. See how it went.';
      } else {
          // No summary data yet
          statusEl.classList.remove('status-positive', 'status-negative');
          statusEl.classList.add('status-neutral');
          statusEl.innerHTML = `<i class="fas fa-calendar" aria-hidden="true"></i> This month`;
          document.getElementById('cta-title').textContent = 'Monthly review';
          teaserEl.textContent = 'No recap saved for last month. See how this month is going so far.';
      }
      // END OF MONTHLY SUMMARY TEASER LOGIC

      // 3. Fetch Budget Data (Used for Charts)
      const { data: budgets, error: budgetError } = await supabase
          .from('budgets')
          .select('category, amount, spent')
          .eq('user_id', userId)
          .order('category', { ascending: true });

      if (budgetError) {
          console.error("Error loading budgets:", budgetError.message);
          PW.toastError("Could not load your budget data.");
          return;
      }

      // Process Budget Data
      categoryData = budgets || [];
      categoryData = categoryData.map(c => ({ ...c, amount: Number(c.amount) || 0, spent: Number(c.spent) || 0 }));
      totalBudgeted = categoryData.reduce((sum, item) => sum + item.amount, 0);
      totalSpent = categoryData.reduce((sum, item) => sum + item.spent, 0);

      // Extract Goal Savings separately
      const goalSavingsItem = categoryData.find(c => c.category === 'Goal Savings');
      totalGoalSavings = goalSavingsItem ? goalSavingsItem.spent : 0;

      // After loading data, initialize custom chart logic
      initializeCharts();
      renderOverview();
  }

  // --- Chart Initialization (Updated to use Supabase global variables) ---
  let pieChartInstance, barChartInstance;

  function initializeCharts() {
      // Destroy existing charts if they exist (prevents errors on re-initialization)
      if (pieChartInstance) pieChartInstance.destroy();
      if (barChartInstance) barChartInstance.destroy();

      const pieEmpty = document.getElementById('pieEmpty');
      const barEmpty = document.getElementById('barEmpty');
      const hasBudgets = categoryData.length > 0;

      pieEmpty.classList.toggle('is-visible', !hasBudgets);
      barEmpty.classList.toggle('is-visible', !hasBudgets);
      if (!hasBudgets) { pieChartInstance = barChartInstance = null; return; }

      // --- Data Preparation ---
      // Slices add up to the salary: spent + goal savings + budgeted-but-unspent + not budgeted.
      // Per category, whatever is larger of budget and spending counts as "used"; overspending one
      // category does not eat into another category's unspent budget.
      const nonGoalSpent = totalSpent - totalGoalSavings;
      const budgetLeft = categoryData.reduce((sum, c) => sum + Math.max(0, c.amount - c.spent), 0);
      const usedOrBudgeted = categoryData.reduce((sum, c) => sum + Math.max(c.amount, c.spent), 0);
      const remainingIncome = Math.max(0, totalSalary - usedOrBudgeted);

      // Pie Chart - Showing Income Allocation
      const pieCtx = document.getElementById('pieChart').getContext('2d');
      pieChartInstance = new Chart(pieCtx, T.chart({
          type: 'doughnut',
          data: {
              labels: ['Spent', 'Goal savings', 'Budgeted, not yet spent', 'Not budgeted'],
              datasets: [{
                  data: [
                      Math.max(0, nonGoalSpent),
                      Math.max(0, totalGoalSavings),
                      budgetLeft,
                      remainingIncome
                  ],
                  backgroundColor: [CHART_COLORS.spent, CHART_COLORS.savings, CHART_COLORS.budgetLeft, CHART_COLORS.remaining],
                  borderWidth: 3,
                  borderColor: '#161616',
                  hoverBackgroundColor: [CHART_COLORS.spentHover, CHART_COLORS.savingsHover, CHART_COLORS.budgetLeftHover, CHART_COLORS.remainingHover],
                  hoverOffset: 6
              }]
          },
          options: {
              responsive: true,
              maintainAspectRatio: false,
              cutout: '74%',
              animation: {
                  animateRotate: true,
                  duration: 1200,
                  easing: 'easeOutQuart'
              },
              plugins: {
                  legend: {
                      position: 'bottom',
                      labels: {
                          color: '#c9cdd2',
                          font: { family: 'Geist', size: 13, weight: '500' },
                          padding: 18,
                          usePointStyle: true,
                          pointStyle: 'circle',
                          boxWidth: 9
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
                      bodyFont: { family: 'Geist', size: 13 },
                      titleFont: { family: 'Geist', size: 14, weight: '600' },
                      callbacks: {
                          label: function(context) {
                              const label = context.label || '';
                              const value = Number(context.raw) || 0;
                              const shown = context.dataset.data.reduce((a, b) => a + (Number(b) || 0), 0);
                              const percentage = shown > 0 ? Math.round((value / shown) * 100) : 0;
                              return `${label}: ${PW.formatINR(value, 0)} (${percentage}%)`;
                          }
                      }
                  },
                  doughnutCenterText: {
                      value: totalSalary,
                      currencyPrefix: '',
                      label: 'monthly income'
                  }
              }
          }
      }));

      // Bar Chart - Showing Budget vs Actual Spending by Category
      const barCtx = document.getElementById('barChart').getContext('2d');
      barChartInstance = new Chart(barCtx, T.chart({
          type: 'bar',
          data: {
              labels: categoryData.map(c => c.category),
              datasets: [{
                  label: 'Budgeted',
                  data: categoryData.map(c => c.amount),
                  backgroundColor: CHART_COLORS.budgeted,
                  borderWidth: 0,
                  borderRadius: 5,
                  hoverBackgroundColor: 'rgba(255,255,255,0.24)'
              },
              {
                  label: 'Spent',
                  data: categoryData.map(c => c.spent),
                  backgroundColor: CHART_COLORS.actual,
                  borderWidth: 0,
                  borderRadius: 5,
                  hoverBackgroundColor: CHART_COLORS.spentHover
              }]
          },
          options: {
              responsive: true,
              maintainAspectRatio: false,
              animation: {
                  duration: 1200,
                  easing: 'easeOutQuart'
              },
              interaction: {
                  mode: 'index',
                  intersect: false
              },
              scales: {
                  x: {
                      grid: { display: false },
                      border: { display: false },
                      ticks: {
                          color: '#9a918e',
                          font: { family: 'Geist', size: 12 },
                          maxRotation: 40,
                          autoSkip: false
                      }
                  },
                  y: {
                      grid: { color: 'rgba(255,255,255,0.06)' },
                      border: { display: false },
                      ticks: {
                          color: '#9a918e',
                          font: { family: 'Geist', size: 12 },
                          maxTicksLimit: 6,
                          callback: function(value) { return compactINR(value); }
                      },
                      beginAtZero: true,
                      grace: '12%'
                  }
              },
              plugins: {
                  legend: {
                      position: 'top',
                      align: 'end',
                      labels: {
                          color: '#c9cdd2',
                          font: { family: 'Geist', size: 13, weight: '500' },
                          usePointStyle: true,
                          pointStyle: 'circle',
                          boxWidth: 9,
                          padding: 16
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
                      bodyFont: { family: 'Geist', size: 13 },
                      titleFont: { family: 'Geist', size: 14, weight: '600' },
                      callbacks: {
                          label: function(context) {
                              const label = context.dataset.label || '';
                              return `${label}: ${PW.money(context.raw || 0, 0)}`;
                          }
                      }
                  },
                  barValueLabels: { enabled: true }
              }
          }
      }));

      // Labels are measured with whatever font is ready; measure again once the web font has loaded.
      if (document.fonts && document.fonts.status !== 'loaded') {
          document.fonts.ready.then(function () {
              if (pieChartInstance) pieChartInstance.update('none');
              if (barChartInstance) barChartInstance.update('none');
          });
      }
  }

  // The four numbers at the top of the page.
  function renderOverview() {
      const set = (id, text) => { const el = document.getElementById(id); if (el) el.textContent = text; };
      const now = new Date();
      const daysLeft = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate() - now.getDate() + 1;   // today counts, as in Safe to spend
      const goalRow = categoryData.find(c => c.category === 'Goal Savings');
      const expenseBudget = totalBudgeted - (goalRow ? goalRow.amount : 0);
      const expenseSpent = Math.max(0, totalSpent - totalGoalSavings);
      const left = expenseBudget - expenseSpent;
      set('statSalary', totalSalary ? PW.formatINR(totalSalary, 0) : 'Not set');
      set('statSalaryNote', totalSalary ? 'Salary or pocket money, monthly' : 'Add it on your profile');
      set('statSpent', PW.formatINR(expenseSpent, 0));
      set('statSpentNote', expenseBudget ? 'of ' + PW.formatINR(expenseBudget, 0) + ' budgeted' : 'No budget set yet');
      set('statLeftLabel', left < 0 ? 'Over budget by' : 'Left to spend');
      set('statLeft', PW.formatINR(Math.abs(left), 0));
      set('statLeftNote', daysLeft + (daysLeft === 1 ? ' day' : ' days') + ' left this month');
      set('statGoals', PW.formatINR(totalGoalSavings, 0));
      document.getElementById('statLeftCard')?.classList.toggle('is-over', left < 0);
      renderMonthGlance();
  }

  // "This month so far": spending against budget and days left, from the user's own data.
  function renderMonthGlance() {
      const text = document.getElementById('month-glance');
      const bar = document.getElementById('month-glance-bar');
      if (!text || !bar) return;
      const now = new Date();
      const goalRow = categoryData.find(c => c.category === 'Goal Savings');
      const budget = totalBudgeted - (goalRow ? goalRow.amount : 0);
      const spent = Math.max(0, totalSpent - totalGoalSavings);
      const monthPct = Math.round((now.getDate() / new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()) * 100);
      const marker = document.getElementById('month-marker');
      if (marker) marker.style.left = monthPct + '%';
      const pctEl = document.getElementById('month-glance-pct');
      if (!budget) {
          text.textContent = `No budget yet. Split your monthly money into categories and this bar fills as you record spending.`;
          if (pctEl) pctEl.textContent = '0%';
          bar.style.width = '0';
          return;
      }
      const pct = Math.round((spent / budget) * 100);
      if (pctEl) pctEl.textContent = pct + '%';
      const pace = pct > monthPct + 5 ? 'ahead of the month' : pct < monthPct - 5 ? 'behind the month, which is good' : 'in step with the month';
      text.textContent = `${PW.formatINR(spent, 0)} of ${PW.formatINR(budget, 0)} spent, ${monthPct}% of the way through the month. ` +
          `Your spending is ${pace}.`;
      bar.parentElement.classList.toggle('is-over', spent > budget);
      bar.style.width = Math.min(100, pct) + '%';
  }

  // --- Overriding Global Init with Custom Dashboard Init ---
  async function dashboardInit() {
      await initializeGlobalNavigation(); // Run Auth & Nav setup first

      // Manually run custom dashboard data load after global init
      await loadDashboardData();
  }

  // Call init on DOM load, but global navigation handler ensures auth check runs first.
  document.addEventListener("DOMContentLoaded", dashboardInit);

  // --- REUSABLE GLOBAL NAVIGATION SCRIPT ---
  const initializeGlobalNavigation = async () => {
      const profilePicEl = document.getElementById('profilePicture');
      const plusButton = document.querySelector('.plus-button');
      const profileDropdown = document.querySelector('.profile-dropdown');
      const logoutLink = document.querySelector('.profile-menu a[href="Login.html"]');
      const nameDisplayEl = document.getElementById('First');

      const { data: { user } } = await supabase.auth.getUser();

      // 1. AUTHENTICATION CHECK & REDIRECT
      if (!user) {
          const path = window.location.pathname;
          if (path.includes('dashboard') || path.includes('pf') || path.includes('BudgetTrack') || path.includes('recharge') || path.includes('wish') || path.includes('aspiration')) {
              PW.toLogin();
          }
          return;
      }

      // 2. FETCH PROFILE DATA
      const { data: profile } = await supabase
          .from('profiles')
          .select('first_name, avatar_base64')
          .eq('id', user.id)
          .maybeSingle();

      // 3. UPDATE UI (PFP & NAME)
      if (profile) {
          if (nameDisplayEl) {
              nameDisplayEl.textContent = profile.first_name || 'User';
          }

          if (profilePicEl) {
              if (profile.avatar_base64 && profile.avatar_base64 !== 'PFP.png') {
                  profilePicEl.src = profile.avatar_base64;
              } else {
                  profilePicEl.src = 'PFP.png';
              }
          }
      }

      // 4. DROPDOWN & LOGOUT LOGIC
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
  };

  // 5. SHRINK ON SCROLL (RETAINED)
  window.addEventListener('scroll', function() {
    var navbar = document.querySelector('.navbar');
    if (window.scrollY > 50) {
      navbar.classList.add('shrink');
    } else {
      navbar.classList.remove('shrink');
    }
  });

  // Respect reduced-motion preference: pause decorative video and skip autoplay.
  if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const heroVideo = document.getElementById('heroVideo');
    if (heroVideo) heroVideo.pause();
  }

  // Newsletter form — provide feedback instead of a silent page reload.
