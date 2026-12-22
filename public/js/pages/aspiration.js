/* aspiration.html: page script (moved out of the HTML so the site can forbid inline scripts). */
const SUPABASE_URL = window.PW_CONFIG.SUPABASE_URL;
const SUPABASE_ANON_KEY = window.PW_CONFIG.SUPABASE_ANON_KEY;
// "var", not "const": supabase-js 2.x declares a global "var supabase" (the library); we replace it with the client.
var supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const tbody = document.querySelector('#aspirationTable tbody');
const wishTable = document.getElementById('aspirationTable');
const aspirationForm = document.getElementById('aspirationForm');
const buttonGroup = document.getElementById('buttonGroup');
const planBtn = document.getElementById('plan-btn') || document.createElement('button');
const emptyState = document.getElementById('aspirationEmpty');
const summary = document.getElementById('aspirationSummary');
const rowLoader = document.getElementById('rowLoader');

function formatINR(v){ const n = Number(v) || 0; return PW.formatINR(n, Math.abs(n - Math.round(n)) < 0.005 ? 0 : 2); }

// Insert a row in the table and attach raw values as data-attrs for easy edit/delete
function insertRow({ id, name, total_cost, timeline_years, monthly_savings, saved }) {
  const row = tbody.insertRow();
  row.dataset.id = id;
  row.dataset.price = total_cost;
  row.dataset.timeline = timeline_years;
  row.dataset.monthly = monthly_savings;

  row.innerHTML = `
    <td class="item-name">${PW.escapeHtml(name)}${Number(saved) > 0 ? `<span class="saved-line"><i class="fas fa-piggy-bank" aria-hidden="true"></i>${formatINR(saved)} saved from leftover money${Number(total_cost) > 0 ? ' (' + Math.min(100, Math.round(Number(saved) / Number(total_cost) * 100)) + '%)' : ''}</span>` : ''}</td>
    <td class="num editable-cost">${formatINR(total_cost)}</td>
    <td class="num editable-timeline">${timeline_years}</td>
    <td class="num monthly-savings editable-savings">${formatINR(monthly_savings)}</td>
    <td class="actions-cell">
      <button type="button" class="btn btn-outline btn-sm action-btn edit-btn" data-action="edit">Edit</button>
      <button type="button" class="btn btn-danger btn-sm action-btn delete-btn" data-action="delete">Delete</button>
    </td>
  `;
}

function updateSummary() {
  const rows = Array.from(tbody.querySelectorAll('tr'));
  const total = rows.reduce((sum, r) => sum + Number(r.dataset.price || 0), 0);
  const monthly = rows.reduce((sum, r) => sum + Number(r.dataset.monthly || 0), 0);

  document.getElementById('sumCount').textContent = rows.length;
  document.getElementById('sumTotal').textContent = PW.formatINR(total, 0);
  document.getElementById('sumMonthly').textContent = formatINR(monthly);

  summary.classList.toggle('is-visible', rows.length > 0);
}

function setTableVisible(visible) {
  wishTable.classList.toggle('is-visible', visible);
  emptyState.classList.toggle('is-visible', !visible);
}

function showForm() {
  aspirationForm.classList.add('is-visible');
  buttonGroup.classList.add('is-visible');
  planBtn.style.display = 'none';
  const first = document.getElementById('aspiration');
  if (first) first.focus();
}

// Pre-fills the form with an item picked from the Explore page.
function prefillFromSelection() {
  let picked = null;
  try {
    picked = JSON.parse(localStorage.getItem('selectedAspiration'));
  } catch (e) { picked = null; }
  if (!picked || !picked.name) return false;

  const numeric = Number(String(picked.price == null ? '' : picked.price).replace(/[^0-9.]/g, ''));
  document.getElementById('aspiration').value = picked.name;
  if (isFinite(numeric) && numeric > 0) {
    document.getElementById('totalCost').value = numeric;
  }
  document.getElementById('costPreview').textContent =
    '';

  try { localStorage.removeItem('selectedAspiration'); } catch (e) { /* ignore */ }
  showForm();
  PW.toastInfo('"' + picked.name + '" loaded from Explore. Add a timeline to save it.');
  return true;
}

// === Load Existing Aspirations ===
async function loadAspirations() {
  rowLoader.hidden = false;
  emptyState.classList.remove('is-visible');

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) { rowLoader.hidden = true; PW.toLogin(); return; }

  const { data, error } = await supabase
    .from('aspirations')
    .select('*')
    .eq('user_id', user.id)
    .order('created_at', { ascending: true });

  rowLoader.hidden = true;

  if (error) {
    console.error(error.message);
    PW.toastError('Could not load your aspirations: ' + error.message);
    setTableVisible(false);
    return;
  }

  tbody.innerHTML = '';
  if (data && data.length) {
    data.forEach(r => insertRow(r));
    setTableVisible(true);
  } else {
    setTableVisible(false);
  }
  updateSummary();
}

/**
 * Updates the 'spent' amount of the 'Goal Savings' category in the Supabase 'budgets' table.
 * If the category does not exist, it creates it without resetting the budgeted 'amount'.
 * @param {number} monthlyChange - The amount to add or subtract (use negative for subtraction/deletion).
 */
async function updateGoalSavings(monthlyChange) {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return false;

  const GOAL_CATEGORY = 'Goal Savings';

  // 1. Fetch the existing Goal Savings row
  let { data: goalRow, error: fetchError } = await supabase
    .from('budgets')
    .select('id, spent')
    .eq('user_id', user.id)
    .eq('category', GOAL_CATEGORY)
    .maybeSingle();

  if (fetchError && fetchError.code !== 'PGRST116' && fetchError.code !== '406') {
    console.error("Error fetching goal budget:", fetchError.message);
  }

  // Calculate new spent amount, ensuring it doesn't drop below zero
  const currentSpent = goalRow?.spent || 0;
  const newSpent = Math.max(0, currentSpent + monthlyChange);

  // Prepare data for upsert
  const upsertData = {
    user_id: user.id,
    category: GOAL_CATEGORY,
    spent: newSpent
  };

  // If the row was found, include its ID for a clean update
  if (goalRow?.id) {
    upsertData.id = goalRow.id;
  }

  // NOTE: We deliberately omit 'amount' (the budgeted value) here.
  // This prevents the 'amount' from being reset to 0 during an update.

  // 2. Insert (if missing) or Update (if exists) the spent amount
  const { error: upsertError } = await supabase
    .from('budgets')
    .upsert(upsertData, { onConflict: 'user_id, category' });

  if (upsertError) {
    console.error("Error updating goal budget:", upsertError.message);
    PW.toastError('Error updating Goal Savings budget: ' + upsertError.message);
    return false;
  }
  return true;
}

// === Add New Aspiration ===
async function addAspiration(e) {
  if (e) e.preventDefault();

  const nameEl = document.getElementById('aspiration');
  const costEl = document.getElementById('totalCost');
  const yearsEl = document.getElementById('timeline');

  const valid = [nameEl, costEl, yearsEl].map(PW.validateControl).every(Boolean);
  if (!valid) {
    PW.toastWarning('Check the highlighted fields.');
    return;
  }

  const typed = [nameEl.value, costEl.value, yearsEl.value];
  const nm = nameEl.value.trim();
  const c  = parseFloat(costEl.value);
  const y  = parseInt(yearsEl.value, 10);

  if (!nm || isNaN(c) || isNaN(y) || c <= 0 || y <= 0) {
    PW.toastWarning('Check the highlighted fields.');
    return;
  }

  const addBtn = document.getElementById('addBtn');
  PW.setLoading(addBtn, true);

  try {
    const monthly = c / (y * 12); // Years to Months conversion
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { PW.toLogin(); return; }

    if (editing) {
      const { error: updateError } = await supabase
        .from('aspirations')
        .update({ name: nm, total_cost: c, timeline_years: y, monthly_savings: monthly })
        .eq('id', editing.id);
      if (updateError) {
        PW.toastError('Could not save your changes: ' + updateError.message);
        return;
      }
      await updateGoalSavings(monthly - editing.monthly);
      finishEdit();
      await loadAspirations();
      PW.toastSuccess('"' + nm + '" updated. Goal Savings adjusted to match.');
      return;
    }

    // DB insert
    const { data, error } = await supabase
      .from('aspirations')
      .insert({
        user_id: user.id,
        name: nm,
        total_cost: c,
        timeline_years: y,
        monthly_savings: monthly
      })
      .select('id, name, total_cost, timeline_years, monthly_savings')
      .single();

    if (error) { PW.toastError(error.message); return; }

    // Update Goal Savings in Supabase
    const success = await updateGoalSavings(monthly); // Add monthly saving
    if (success) {
      PW.toastSuccess('Saved. ' + formatINR(monthly) + ' a month now goes to Goal Savings.');
    }

    // Show in UI
    setTableVisible(true);
    insertRow(data);
    updateSummary();

    // Clear form (what is already being typed for the next one stays)
    const cleared = [PW.clearIf(nameEl, typed[0]), PW.clearIf(costEl, typed[1]), PW.clearIf(yearsEl, typed[2])];
    if (cleared.every(Boolean)) {
      document.getElementById('costPreview').textContent = '';
      PW.resetValidation(document.getElementById('aspiration').form);
      nameEl.focus();
    }
  } finally {
    PW.setLoading(addBtn, false);
  }
}
window.addAspiration = addAspiration;

// === Edit Aspiration (moves the aspiration into the form for editing) ===
// Editing keeps the saved row untouched until "Save Changes" succeeds, so leaving the page mid-edit loses nothing.
let editing = null;   // { id, monthly, row }

function editAsp(btn) {
  const row = btn.closest('tr');
  if (editing && editing.row) editing.row.classList.remove('is-editing');
  editing = { id: row.dataset.id, monthly: Number(row.dataset.monthly) || 0, row };
  row.classList.add('is-editing');
  document.getElementById('aspiration').value = row.cells[0].textContent;
  document.getElementById('totalCost').value = row.dataset.price;
  document.getElementById('timeline').value = row.dataset.timeline;
  PW.resetValidation(document.getElementById('aspiration').form);
  document.getElementById('totalCost').dispatchEvent(new Event('input'));
  const addBtn = document.getElementById('addBtn');
  addBtn.innerHTML = '<i class="fas fa-floppy-disk" aria-hidden="true"></i> Save changes';
  document.getElementById('formTitle').textContent = 'Edit ' + row.cells[0].textContent;
  document.getElementById('cancelEditBtn').hidden = false;
  showForm();
}

function finishEdit() {
  if (editing && editing.row) editing.row.classList.remove('is-editing');
  editing = null;
  document.getElementById('addBtn').innerHTML = '<i class="fas fa-plus" aria-hidden="true"></i> Add goal';
  document.getElementById('formTitle').textContent = 'Plan a goal';
  document.getElementById('cancelEditBtn').hidden = true;
  ['aspiration', 'totalCost', 'timeline'].forEach(function (id) { document.getElementById(id).value = ''; });
  PW.resetValidation(document.getElementById('aspiration').form);
  document.getElementById('costPreview').textContent = '';
}

window.editAsp = editAsp;

// === Delete Aspiration ===
async function delAsp(btn) {
  const row = btn.closest('tr');
  const id  = row.dataset.id;
  const monthly = Number(row.dataset.monthly);
  const label = row.cells[0].textContent;

  const confirmed = await PW.confirm('Delete "' + label + '"? This also removes it from your Goal Savings budget.', {
    title: 'Delete aspiration',
    confirmLabel: 'Delete',
    cancelLabel: 'Keep'
  });
  if (!confirmed) return;

  // 1. Update Goal Savings in Supabase
  if (monthly) {
    await updateGoalSavings(-monthly);
  }

  // 2. Delete in DB from 'aspirations' table
  const { error } = await supabase.from('aspirations').delete().eq('id', id);
  if (error) { PW.toastError("Error deleting aspiration: " + error.message); return; }

  // 3. Remove from UI
  if (editing && editing.id === id) finishEdit();
  row.remove();
  updateSummary();
  if (!tbody.querySelector('tr')) setTableVisible(false);
  PW.toastSuccess('Aspiration deleted.');
}
window.delAsp = delAsp;

// === Global navigation / auth ===
async function initializeGlobalNavigation() {
  const profilePicEl = document.getElementById('profilePicture');
  const plusButton = document.querySelector('.plus-button');
  const profileDropdown = document.querySelector('.profile-dropdown');
  const logoutLink = document.getElementById('logoutLink');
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

  // Logout functionality
  if (logoutLink) {
    logoutLink.addEventListener('click', async (e) => {
      e.preventDefault();
      await supabase.auth.signOut();
      PW.toLogin();
    });
  }

  // 5. SHRINK ON SCROLL (RETAINED)
  window.addEventListener('scroll', function() {
    const navbar = document.querySelector('.navbar');
    if (!navbar) return;
    if (window.scrollY > 50) {
      navbar.classList.add('shrink');
    } else {
      navbar.classList.remove('shrink');
    }
  });

  await loadAspirations();
}

document.addEventListener('DOMContentLoaded', function () {
  // Reveal the form when the CTA is clicked
  planBtn.addEventListener('click', showForm);
  document.getElementById('emptyCta').addEventListener('click', showForm);
  document.getElementById('exploreBtn').addEventListener('click', function () {
    window.location.href = 'AExplore.html';
  });

  // Form submit handler
  aspirationForm.addEventListener('submit', addAspiration);
  document.getElementById('cancelEditBtn').addEventListener('click', finishEdit);

  // Delegated table actions (Edit / Delete)
  tbody.addEventListener('click', function (e) {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    if (btn.dataset.action === 'edit') editAsp(btn);
    if (btn.dataset.action === 'delete') delAsp(btn);
  });

  // Live cost preview + monthly estimate
  const costInput = document.getElementById('totalCost');
  const yearsInput = document.getElementById('timeline');
  const costPreview = document.getElementById('costPreview');
  function refreshPreview() {
    const v = parseFloat(costInput.value);
    const y = parseInt(yearsInput.value, 10);
    if (!v || !y || v <= 0 || y <= 0) {
      costPreview.textContent = '';
      return;
    }
    costPreview.innerHTML = `Save <strong>${formatINR(v / (y * 12))}</strong> a month for ${y} year${y === 1 ? '' : 's'}`;
  }
  costInput.addEventListener('input', refreshPreview);
  yearsInput.addEventListener('input', refreshPreview);


  initializeGlobalNavigation();

  // Load an item picked from the Explore page into the form
  prefillFromSelection();
});
