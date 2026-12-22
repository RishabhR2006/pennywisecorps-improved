/* monthly_review.html: page script (moved out of the HTML so the site can forbid inline scripts). */
// Supabase Configuration
const SUPABASE_URL = window.PW_CONFIG.SUPABASE_URL;
const SUPABASE_ANON_KEY = window.PW_CONFIG.SUPABASE_ANON_KEY;
// "var", not "const": supabase-js 2.x declares a global "var supabase" (the library); we replace it with the client.
var supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

let userId = null;
// Budgets have no month column: "spent" is always the running total for the month in progress.
// So only the current month is calculated live (and saved). Earlier months are shown from the record
// saved while that month was in progress, and are never recalculated or overwritten.
const THIS_MONTH = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
let currentMonth = THIS_MONTH;

function isThisMonth(date) {
    return date.getFullYear() === THIS_MONTH.getFullYear() && date.getMonth() === THIS_MONTH.getMonth();
}

async function showMonth(month) {
    const monthTitle = month.toLocaleString('en-US', { month: 'long', year: 'numeric' }) +
        (isThisMonth(month) ? ' (so far)' : '');
    document.getElementById('current-month-display').textContent = monthTitle;
    document.getElementById('insight-month-title').textContent = monthTitle;
    document.getElementById('next-month-btn').disabled = isThisMonth(month);

    if (isThisMonth(month)) return aggregateAndPersistSummary(month);

    if (!userId) { updateUIWithNoData(); return; }
    const { data, error } = await supabase
        .from('MonthlySummaries')
        .select('*')
        .eq('user_id', userId)
        .eq('month_year', monthKey(month))
        .maybeSingle();
    if (error) {
        console.error('Error loading saved summary:', error.message);
        PW.toastError('Could not load that month: ' + error.message);
    }
    if (data) updateUIWithData(data);
    else updateUIWithNoData();
}

// Helper to format currency
function formatINR(v) {
    if (typeof v !== 'number' || isNaN(v) || !isFinite(v)) return PW.money(0, 0);
    const whole = Math.abs(v - Math.round(v)) < 0.005;
    return PW.money(v, whole ? 0 : 2);
}

// Builds a local YYYY-MM-01 string without any UTC/timezone shifting.
function monthKey(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-01`;
}

/**
 * Aggregates live data, persists it to MonthlySummaries, and then loads the data.
 * This ensures the MonthlySummaries table is up-to-date for the month being viewed.
 */
async function aggregateAndPersistSummary(monthToFetch) {
  // 1. Set Loading State and Check Auth
  const compEl = document.getElementById('quick-status');
  compEl.classList.remove('positive', 'negative', 'neutral');
  compEl.classList.add('neutral');
  compEl.innerHTML = '<i class="fas fa-rotate" aria-hidden="true"></i> Working out your month...';

  if (!userId) {
    updateUIWithNoData();
    return;
  }

  const monthYearString = monthKey(monthToFetch);

  // --- AGGREGATION LOGIC (Reads from other tables) ---

  // A. Fetch Income from Profile
  const { data: profile } = await supabase
    .from('profiles')
    .select('salary')
    .eq('id', userId)
    .maybeSingle();
  const totalIncome = parseFloat(profile?.salary) || 0;

  // B. Fetch Budget Data (Current month's spending)
  const { data: budgets, error: budgetError } = await supabase
      .from('budgets')
      .select('category, amount, spent')
      .eq('user_id', userId);

  if (budgetError) {
      console.error("Error fetching budgets. Check RLS or Network:", budgetError.message);
      updateUIWithNoData();
      return;
  }

  let totalSpent = 0;
  let totalBudgeted = 0;
  let totalVariance = 0;
  let maxOverspentAmount = 0;
  let worstCategory = 'N/A';
  let mostSpent = 0;
  let towardGoals = 0;
  let mostCategory = 'N/A';

  const expenseBudgets = (budgets || []).filter(function (b) {
      return String(b.category).toLowerCase() !== 'income';
  });

  expenseBudgets.forEach(function (item) {
      const spent = Number(item.spent) || 0;
      const budgeted = Number(item.amount) || 0;
      const variance = budgeted - spent;
      const overspent = spent - budgeted;

      totalSpent += spent;
      // Money put toward wishes and goals is not overspending, whatever the plan says for it.
      if (String(item.category).toLowerCase() === 'goal savings') { towardGoals = spent; return; }
      totalBudgeted += budgeted;
      totalVariance += variance;
      if (spent > mostSpent) { mostSpent = spent; mostCategory = item.category; }

      if (budgeted > 0 && overspent > maxOverspentAmount) {
          maxOverspentAmount = overspent;
          worstCategory = item.category;
      }
  });

  if (worstCategory === 'N/A') worstCategory = mostCategory;   // nothing over budget: the biggest one instead

  if (!expenseBudgets.length) {      // nothing set up yet: no summary to save or show
      updateUIWithNoData();
      return;
  }

  const netFlow = totalIncome - totalSpent;

  // C. Get Last Month's Data for Comparison
  const lastMonthDate = new Date(monthToFetch.getFullYear(), monthToFetch.getMonth() - 1, 1);
  const { data: lastMonthSummary } = await supabase
    .from('MonthlySummaries')
    .select('total_expense')
    .eq('user_id', userId)
    .eq('month_year', monthKey(lastMonthDate))
    .maybeSingle();

  // No saved record for last month (or it was zero) means there is nothing to compare with: store null.
  const lastMonthExpense = Number(lastMonthSummary?.total_expense) || 0;
  const comparisonPercent = lastMonthExpense > 0
      ? ((totalSpent - lastMonthExpense) / lastMonthExpense) * 100
      : null;

  // --- PERSISTENCE LOGIC (Writes to MonthlySummaries table) ---
  const summaryData = {
      user_id: userId,
      month_year: monthYearString,
      total_expense: totalSpent,
      total_income: totalIncome,
      net_flow: netFlow,
      budget_variance: totalVariance,
      primary_category: worstCategory,
      max_overspent: maxOverspentAmount,
      comparison_percent: comparisonPercent,
      total_activities: expenseBudgets.length
  };

  const { data: persistedData, error: persistError } = await supabase
      .from('MonthlySummaries')
      .upsert(summaryData, { onConflict: 'user_id, month_year' })
      .select()
      .single();

  if (persistError) {
      console.error("Error saving summary:", persistError.message);
      // Still update UI with calculated data even if save fails
      updateUIWithData(summaryData, towardGoals);
      return;
  }

  // 4. Update UI with the newly persisted data
  updateUIWithData(persistedData, towardGoals);
}

// Function to update the UI with processed data and dynamic insights
function updateUIWithData(data, towardGoals) {
  // 1. Update Stat Boxes
  const netFlowEl = document.getElementById('net-flow');
  const varianceEl = document.getElementById('budget-variance');
  const netFlowAbsolute = Math.abs(data.net_flow);
  const varianceAbsolute = Math.abs(data.budget_variance);

  document.getElementById('total-expense').textContent = formatINR(data.total_expense);
  document.getElementById('total-income').textContent = formatINR(data.total_income);

  netFlowEl.textContent = formatINR(data.net_flow);
  netFlowEl.style.color = data.net_flow >= 0 ? 'var(--green-text)' : 'var(--danger-text)';

  varianceEl.textContent = formatINR(varianceAbsolute);
  varianceEl.style.color = data.budget_variance >= 0 ? 'var(--green-text)' : 'var(--danger-text)';

  document.getElementById('no-data-banner').classList.remove('is-visible');

  // 2. Update Comparison Teaser
  const compEl = document.getElementById('quick-status');
  const hasComparison = data.comparison_percent !== null && data.comparison_percent !== undefined;
  const percent = hasComparison ? Math.abs(Number(data.comparison_percent)).toFixed(1) : '0';

  compEl.classList.remove('positive', 'negative', 'neutral');
  if (!hasComparison) {
    compEl.classList.add('neutral');
    compEl.innerHTML = '<i class="fas fa-circle-info" aria-hidden="true"></i> No record for the month before, so nothing to compare with yet.';
  } else if (isThisMonth(currentMonth)) {
    // a few days against a whole month: say so, instead of praising a month that has only begun
    const more = data.comparison_percent > 0;
    compEl.classList.add(more ? 'negative' : 'neutral');
    compEl.innerHTML = more
      ? '<i class="fas fa-arrow-up" aria-hidden="true"></i> Already ' + percent + '% more than all of last month'
      : '<i class="fas fa-circle-info" aria-hidden="true"></i> So far ' + (Number(percent) ? percent + '% less than' : 'the same as') + ' all of last month';
  } else if (data.comparison_percent > 0) {
    compEl.classList.add('negative');
    compEl.innerHTML = '<i class="fas fa-arrow-up" aria-hidden="true"></i> Expenses up ' + percent + '% on the month before';
  } else if (data.comparison_percent < 0) {
    compEl.classList.add('positive');
    compEl.innerHTML = '<i class="fas fa-arrow-down" aria-hidden="true"></i> Expenses down ' + percent + '% on the month before';
  } else {
    compEl.classList.add('neutral');
    compEl.innerHTML = '<i class="fas fa-equals" aria-hidden="true"></i> Expenses the same as the month before';
  }

  // 3. Update Insights and Suggestions (Dynamic Content Generation)
  const known = !!data.primary_category && data.primary_category !== 'N/A';
  const category = known ? data.primary_category : 'None yet';

  // Insight 1: Primary Focus
  (document.getElementById('primary-category-value') || {}).textContent = category;
  const cat = '<span class="highlight">' + PW.escapeHtml(category) + '</span>';
  document.getElementById('primary-category-insight').innerHTML = data.max_overspent > 1
      ? 'Your biggest problem this month was ' + cat + ', which went <strong>' + formatINR(data.max_overspent) + '</strong> over its budget.'
      : known
        ? (data.budget_variance < 0 ? '' : 'Nothing went over its budget. ') + 'Your largest expense this month was ' + cat + '.'
        : 'Nothing went over its budget this month.';
  const goalNote = document.getElementById('goal-part');   // the Overview shows this money apart from spending
  if (goalNote) {
      goalNote.hidden = !(towardGoals > 0);
      goalNote.textContent = towardGoals > 0 ? 'Includes ' + formatINR(towardGoals) + ' put toward your wishes and goals' : '';
  }

  // Suggestion 1: how the month went against the budget
  if (data.budget_variance < 0) {
      document.getElementById('suggestion-1').innerHTML =
        '<strong>Over budget.</strong> You spent ' + formatINR(varianceAbsolute) + ' more than your total budget this month.';
  } else if (data.net_flow < 0) {
      document.getElementById('suggestion-1').innerHTML =
        '<strong>Spent more than you earned.</strong> Your expenses were higher than your income this month.';
  } else {
      document.getElementById('suggestion-1').innerHTML =
        '<strong>Under budget.</strong> Total spending stayed ' + formatINR(data.budget_variance) + ' below your budget.';
  }

  // Suggestion 2: one thing to do next month
  if (data.max_overspent > 5) {
    document.getElementById('suggestion-2').innerHTML =
      '<strong>Bring ' + PW.escapeHtml(category) + ' back into its budget.</strong> It went ' +
      formatINR(data.max_overspent) + ' over this month.';
  } else if (data.net_flow > 0) {
    document.getElementById('suggestion-2').innerHTML =
      '<strong>Put the surplus to work.</strong> You kept ' + formatINR(netFlowAbsolute) +
      '. Moving part of it into Goal Savings brings your <a href="wish.html">wishes</a> closer.';
  } else {
    document.getElementById('suggestion-2').innerHTML =
      '<strong>Set a weekly limit.</strong> A fixed amount each week for flexible spending helps you rebuild a buffer.';
  }
}

// Function to handle no data found
function updateUIWithNoData() {
    const netFlowEl = document.getElementById('net-flow');
    const varianceEl = document.getElementById('budget-variance');

    document.getElementById('total-expense').textContent = formatINR(0);
    document.getElementById('total-income').textContent = formatINR(0);
    netFlowEl.textContent = formatINR(0);
    netFlowEl.style.color = 'var(--gold-text)';
    varianceEl.textContent = formatINR(0);
    varianceEl.style.color = 'var(--gold-text)';

    document.getElementById('no-data-banner').classList.add('is-visible');

    const compEl = document.getElementById('quick-status');
    compEl.classList.remove('positive', 'negative');
    compEl.classList.add('neutral');
    compEl.innerHTML = '<i class="fas fa-circle-info" aria-hidden="true"></i> No recap for this month';

    (document.getElementById('primary-category-value') || {}).textContent = 'None';
    document.getElementById('primary-category-insight').textContent = isThisMonth(currentMonth)
        ? 'Nothing to review yet this month. Set up your budget and record some spending, then come back.'
        : 'No recap was saved for ' + document.getElementById('current-month-display').textContent +
          '. A recap is saved each time you open this page during that month.';
    document.getElementById('suggestion-1').innerHTML =
        '<strong>Start here.</strong> Record what you spend on the <a href="BudgetTrack.html">Spending</a> page.';
    document.getElementById('suggestion-2').textContent =
        'Check that your profile has your salary or pocket money, and your budget has categories.';
}

// --- Navigation Handlers (Month Switching) ---
document.getElementById('prev-month-btn').addEventListener('click', function () {
    currentMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() - 1, 1);
    showMonth(currentMonth);
});

document.getElementById('next-month-btn').addEventListener('click', function () {
    const nextMonth = new Date(currentMonth.getFullYear(), currentMonth.getMonth() + 1, 1);
    if (nextMonth > THIS_MONTH) {
        PW.toastInfo('You cannot review a future month yet.');
        return;
    }

    currentMonth = nextMonth;
    showMonth(currentMonth);
});

// --- GLOBAL NAVIGATION SCRIPT (Handles Auth/PFP) ---
const initializeGlobalNavigation = async () => {
    const profilePicEl = document.getElementById('profilePicture');
    const plusButton = document.querySelector('.plus-button');
    const profileDropdown = document.querySelector('.profile-dropdown');
    const logoutLink = document.getElementById('logoutLink');

    const { data: { user } } = await supabase.auth.getUser();

    // 1. AUTHENTICATION CHECK & REDIRECT
    if (!user) {
        PW.toLogin();
        return;
    }
    userId = user.id;

    // 2. FETCH PROFILE DATA
    const { data: profile } = await supabase
        .from('profiles')
        .select('avatar_base64')
        .eq('id', user.id)
        .maybeSingle();

    // 3. UPDATE UI (PFP)
    if (profile && profilePicEl) {
        if (profile.avatar_base64 && profile.avatar_base64 !== 'PFP.png') {
            profilePicEl.src = profile.avatar_base64;
        } else {
            profilePicEl.src = 'PFP.png';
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
  if (!navbar) return;
  if (window.scrollY > 50) {
    navbar.classList.add('shrink');
  } else {
    navbar.classList.remove('shrink');
  }
});

document.addEventListener('DOMContentLoaded', function () {
});

// --- INIT ---
async function monthlyReviewInit() {
    await initializeGlobalNavigation();

    if (userId) {
      showMonth(currentMonth);
    }
}
document.addEventListener("DOMContentLoaded", monthlyReviewInit);
