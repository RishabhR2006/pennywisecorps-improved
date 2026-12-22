/* recharge.html: page script (moved out of the HTML so the site can forbid inline scripts). */
// Supabase Configuration
const SUPABASE_URL = window.PW_CONFIG.SUPABASE_URL;
const SUPABASE_ANON_KEY = window.PW_CONFIG.SUPABASE_ANON_KEY;
// "var", not "const": supabase-js 2.x declares a global "var supabase" (the library); we replace it with the client.
var supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

let userId = null;
let bills = [];
// No city until the person picks one: a wrong company's payment page is worse than none. Remembered on this device.
const CITY_KEY = 'pw_bill_city';
let currentLocation = '';
try { currentLocation = localStorage.getItem(CITY_KEY) || ''; } catch (e) { /* storage off */ }
let editingBillId = null;

// --- DOM Elements ---
const servicesGrid = document.getElementById('services-grid');
const locationSelect = document.getElementById('location-select');
const addBillBtn = document.getElementById('add-bill-btn');
const billModal = document.getElementById('bill-modal');
const closeModal = document.getElementById('close-modal');
const cancelBill = document.getElementById('cancel-bill');
const billForm = document.getElementById('bill-form');
const modalTitle = document.getElementById('modal-title');
const saveBillBtn = document.getElementById('save-bill');
const emojiSelect = document.getElementById('emoji-select');
const emojiDropdown = document.getElementById('emoji-dropdown');
const billIconInput = document.getElementById('bill-icon');
const rowLoader = document.getElementById('rowLoader');
const billsEmpty = document.getElementById('billsEmpty');

// Sorting Buttons (for resetting 'active' state)
const sortPriceAsc = document.getElementById('sort-price-asc');
const sortPriceDesc = document.getElementById('sort-price-desc');
const sortDueAsc = document.getElementById('sort-due-asc');
const sortDueDesc = document.getElementById('sort-due-desc');

// --- Payment Gateway Data (Remains Local) ---
const paymentGateways = {
  // Checked 21 Dec 2026. Some cities have more than one electricity company: people can put their own link on the bill.
  electricity: {
    delhi:     { url:'https://www.bsesdelhi.com' },
    mumbai:    { url:'https://www.mahadiscom.in' },
    bangalore: { url:'https://bescom.karnataka.gov.in' },
    hyderabad: { url:'https://tgsouthernpower.org' },
    chennai:   { url:'https://www.tnpdcl.org' },
    kolkata:   { url:'https://www.cesc.co.in' }
  },
  mobile:     { default:{ url:'https://www.jio.com' } },
  rent:       { default:{ url:'https://www.nobroker.in/pay-rent' } },
  water: {
    delhi:     { url:'https://delhijalboard.delhi.gov.in' },
    mumbai:    { url:'https://www.mcgm.gov.in' },
    bangalore: { url:'https://bwssb.karnataka.gov.in' },
    hyderabad: { url:'https://www.hyderabadwater.gov.in' },
    chennai:   { url:'https://cmwssb.tn.gov.in' },
    kolkata:   { url:'https://www.kmcgov.in' }
  },
  network:    { default:{ url:'https://www.actcorp.in' } },
  media:      { default:{ url:'' } },
  custom:     { default:{ url:'' } }
};

// Only allow http(s) URLs to be used as links.
function safeUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw, window.location.href);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return parsed.href;
  } catch (e) { /* invalid URL */ }
  return '';
}

function daysUntil(dateStr) {
  const due = new Date(dateStr + 'T00:00:00');
  if (isNaN(due.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((due - today) / 86400000);
}

// --- NEW HELPER: Records Expense in 'budgets' table ---
async function recordBudgetExpense(categoryName, amount) {
    if (!userId) return false;

    // 1. Fetch the existing budget row by category
    let { data: budgetRow, error: fetchError } = await supabase
        .from('budgets')
        .select('id, spent')
        .eq('user_id', userId)
        .eq('category', categoryName)
        .maybeSingle();

    // If not found, log a warning and return (cannot record expense against unallocated budget)
    if (fetchError && fetchError.code !== 'PGRST116' && fetchError.code !== '406') {
        console.error("Error fetching budget for expense recording:", fetchError.message);
        PW.toastError(`Error fetching budget for ${categoryName}. Please set a budget first.`);
        return false;
    }

    // 2. Calculate new spent amount
    const currentSpent = budgetRow?.spent || 0;
    const newSpent = currentSpent + amount;

    // 3. Upsert (Update existing spent or create new budget entry if missing)
    const upsertData = {
        user_id: userId,
        category: categoryName,
        spent: newSpent,
        // Only update spent. Budgeted 'amount' remains untouched.
    };

    if (budgetRow?.id) {
        upsertData.id = budgetRow.id;
    }

    const { error: upsertError } = await supabase
        .from('budgets')
        .upsert(upsertData, { onConflict: 'user_id, category' });

    if (upsertError) {
        console.error("Error recording expense:", upsertError.message);
        PW.toastError(`Error recording expense against ${categoryName}: ${upsertError.message}`);
        return false;
    }
    return true;
}

// --- NEW CORE FUNCTION: Triggered by Pay Button ---
async function recordBillPayment(billId, amount, billType) {
    const bill = bills.find(function (b) { return b.id === billId; });
    const label = bill ? bill.bill_name : 'this bill';
    const confirmed = await PW.confirm(
      'Record ' + PW.formatINR(amount, 0) + ' as spent and remove "' + label + '" from your bills?',
      { title: 'Mark as paid', confirmLabel: 'Mark as paid', cancelLabel: 'Not yet' });
    if (!confirmed) return;
    // Map bill_type (e.g., 'electricity') to budget category (e.g., 'Electricity')
    let categoryName = billType.charAt(0).toUpperCase() + billType.slice(1);

    if (billType === 'network') categoryName = 'Network';
    if (billType === 'mobile') categoryName = 'Mobile';
    if (billType === 'media') categoryName = 'Media'; // OTT is media category

    // 1. Record the expense against the budget category
    const success = await recordBudgetExpense(categoryName, amount);

    if (!success) {
        // Error toast already handled in recordBudgetExpense
        return;
    }

    // 2. Delete/Archive the bill from the active list
    const { error } = await supabase.from('bills').delete().eq('id', billId);

    if (error) {
        PW.toastError("Expense recorded, but failed to delete bill: " + error.message);
    } else {
        PW.toastSuccess(`Paid: ${PW.formatINR(amount, 0)} added to your spending.`);
        await loadBills(); // Reload the active bills list
    }
}
window.recordBillPayment = recordBillPayment; // Expose globally

// --- Supabase CRUD Operations (Simplified) ---

async function loadBills() {
  rowLoader.hidden = false;

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) { rowLoader.hidden = true; return; }
  userId = user.id;

  const { data, error } = await supabase
    .from('bills')
    .select('*')
    .eq('user_id', userId)
    .order('due_date', { ascending: true });

  rowLoader.hidden = true;

  if (error) {
    console.error("Error loading bills:", error.message);
    PW.toastError('Could not load your bills: ' + error.message);
    bills = [];
    renderBills();
    return;
  }

  bills = data || [];
  renderBills();
}

async function saveBill(data) {
  const billPayload = {
    user_id: userId,
    bill_type: data.type,
    bill_name: data.name,
    amount: parseFloat(data.amount),
    due_date: data.due,
    payment_link: data.paymentLink,
    notes: data.notes,
    icon_emoji: data.icon
  };

  PW.setLoading(saveBillBtn, true);

  let error;
  if (editingBillId) {
    ({ error } = await supabase.from('bills').update(billPayload).eq('id', editingBillId));
  } else {
    ({ error } = await supabase.from('bills').insert(billPayload));
  }

  PW.setLoading(saveBillBtn, false);

  if (error) {
    PW.toastError("Error saving bill: " + error.message);
  } else {
    closeModalDialog();
    PW.toastSuccess(editingBillId ? 'Bill updated.' : 'Bill added.');
    await loadBills();
  }
}

async function deleteBill(id) {
  const bill = bills.find(function (b) { return b.id === id; });
  const label = bill ? bill.bill_name : 'this bill';

  const confirmed = await PW.confirm('Delete "' + label + '"? This cannot be undone.', {
    title: 'Delete bill',
    confirmLabel: 'Delete',
    cancelLabel: 'Keep'
  });
  if (!confirmed) return;

  const { error } = await supabase
    .from('bills')
    .delete()
    .eq('id', id);

  if (error) {
    PW.toastError("Error deleting bill: " + error.message);
  } else {
    PW.toastSuccess('Bill deleted.');
    await loadBills();
  }
}
window.deleteBill = deleteBill;

// --- UI Rendering Functions (Crucially updated Pay Button) ---

// A bill that comes every month can become a repeating payment (repeat.html opens with it filled in).
function repeatLink(bill) {
  const day = bill.due_date ? new Date(String(bill.due_date) + 'T00:00:00').getDate() : new Date().getDate();
  return 'repeat.html?' + new URLSearchParams({ name: String(bill.bill_name || 'Bill').slice(0, 60), amount: String(Number(bill.amount) || ''), day: String(day), source: 'bill' }).toString() + '#add';
}

function renderBills() {
  servicesGrid.innerHTML = '';

  const total = bills.reduce(function (sum, b) { return sum + Number(b.amount || 0); }, 0);
  let soon = 0;
  let overdue = 0;
  bills.forEach(function (b) {
    const d = daysUntil(b.due_date);
    if (d === null) return;
    if (d < 0) overdue++;
    else if (d <= 7) soon++;
  });

  document.getElementById('sumCount').textContent = bills.length;
  document.getElementById('sumTotal').textContent = PW.formatINR(total, 0);
  document.getElementById('sumSoon').textContent = soon;
  document.getElementById('sumOverdue').textContent = overdue;

  if (!bills.length) {
    billsEmpty.classList.add('is-visible');
    return;
  }
  billsEmpty.classList.remove('is-visible');

  bills.forEach(function (b, index) {
    const card = createBillCard(b);
    servicesGrid.appendChild(card);
  });
}

function createBillCard(bill) {
  const card = document.createElement('div');
  card.className = `service-card ${bill.bill_type}`;
  card.dataset.price = bill.amount;
  card.dataset.due = bill.due_date;
  card.dataset.id = bill.id;

  const dueDate = new Date(String(bill.due_date) + 'T00:00:00');
  const fd = isNaN(dueDate.getTime())
    ? '—'
    : dueDate.toLocaleDateString('en-IN', { day:'numeric', month:'short', year:'numeric' });
  const gw = getPaymentInfo(bill);

  const days = daysUntil(bill.due_date);
  let dueBadge = '';
  if (days !== null) {
    if (days < 0) {
      dueBadge = '<span class="pw-badge pw-badge-error">Overdue</span>';
    } else if (days === 0) {
      dueBadge = '<span class="pw-badge pw-badge-warning">Due today</span>';
    } else if (days <= 7) {
      dueBadge = `<span class="pw-badge pw-badge-warning">In ${days} ${days === 1 ? 'day' : 'days'}</span>`;
    }
  }

  const customLink = safeUrl(bill.payment_link);
  const gatewayLink = safeUrl(gw.url);

  let actionBtn = '';
  if (bill.bill_type === 'media') {
    actionBtn = '<a href="ott.html" class="btn btn-outline btn-sm service-btn">Compare plans</a>';
  } else if (customLink || gatewayLink) {
    actionBtn = `<a href="${PW.escapeHtml(customLink || gatewayLink)}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm service-btn pay-btn">
            <i class="fas fa-arrow-up-right-from-square" aria-hidden="true"></i> Pay online</a>`;
  }
  actionBtn += `<button type="button" class="btn btn-primary btn-sm service-btn paid-btn"><i class="fas fa-check" aria-hidden="true"></i> Mark as paid</button>`;

  const linkRow = customLink
    ? `<div class="service-payment-link">Link: <a href="${PW.escapeHtml(customLink)}" target="_blank" rel="noopener noreferrer">${PW.escapeHtml(bill.payment_link)}</a></div>`
    : (gatewayLink && bill.bill_type !== 'media'
        ? `<div class="service-payment-link">Pay at: <a href="${PW.escapeHtml(gatewayLink)}" target="_blank" rel="noopener noreferrer">${PW.escapeHtml(gw.url)}</a></div>`
        : '');

  // Netflix, Prime Video, YouTube and JioHotstar bills show the service's logo; every other bill keeps its emoji.
  const emoji = PW.escapeHtml(bill.icon_emoji || '💰');
  const brand = PW.brandLogo(bill.bill_name);
  const iconHtml = brand
    ? `<div class="service-icon has-logo${brand.fill ? ' is-fill' : ''}" aria-hidden="true" data-emoji="${emoji}"><img src="${PW.escapeHtml(brand.src)}" alt="" class="service-logo" width="44" height="44"></div>`
    : `<div class="service-icon" aria-hidden="true">${emoji}</div>`;

  card.innerHTML = `
    ${iconHtml}
    <div class="service-main">
      <h3 class="service-title">${PW.escapeHtml(bill.bill_name || '')}</h3>
      <div class="service-due"><span>Due: ${PW.escapeHtml(fd)}</span>${dueBadge}</div>
      ${linkRow}
      ${bill.notes ? `<div class="service-notes">${PW.escapeHtml(bill.notes)}</div>` : ''}
    </div>
    <div class="service-price num">${PW.formatINR(bill.amount, 0)}</div>
    <div class="service-actions">
      ${actionBtn}
      <a class="btn btn-ghost btn-sm btn-icon service-btn repeat-btn" href="${PW.escapeHtml(repeatLink(bill))}" aria-label="Make ${PW.escapeHtml(bill.bill_name || 'this bill')} a repeating payment" title="Repeat every month"><i class="fas fa-repeat" aria-hidden="true"></i></a>
      <button type="button" class="btn btn-ghost btn-sm btn-icon service-btn edit-btn" aria-label="Edit ${PW.escapeHtml(bill.bill_name || 'bill')}"><i class="fas fa-pen" aria-hidden="true"></i></button>
      <button type="button" class="btn btn-ghost btn-sm btn-icon service-btn delete-btn" data-action="delete" aria-label="Delete ${PW.escapeHtml(bill.bill_name || 'bill')}"><i class="fas fa-trash-can" aria-hidden="true"></i></button>
    </div>
  `;

  // If a logo fails to load, show the bill's emoji instead.
  const logoImg = card.querySelector('.service-logo');
  if (logoImg) {
    logoImg.addEventListener('error', function () {
      const tile = logoImg.parentNode;
      tile.className = 'service-icon';
      tile.textContent = tile.dataset.emoji || '💰';
    }, { once: true });
  }

  card.querySelector('.paid-btn').addEventListener('click', function () {
    recordBillPayment(bill.id, Number(bill.amount) || 0, String(bill.bill_type || 'custom'));
  });
  card.querySelector('.edit-btn').addEventListener('click', function () { editBill(bill.id); });
  card.querySelector('.delete-btn').addEventListener('click', function () { deleteBill(bill.id); });

  return card;
}

function getPaymentInfo(bill) {
  const type = bill.bill_type;
  const local = paymentGateways[type]?.[currentLocation];
  if (local) return local;
  return paymentGateways[type]?.default || { url:'' };
}

// --- Sorting and Modal Logic ---

function openModalDialog() {
  billModal.classList.add('is-open');
  document.body.style.overflow = 'hidden';
}

function closeModalDialog() {
  billModal.classList.remove('is-open');
  document.body.style.overflow = '';
}

function syncEmojiSelection(emoji) {
  billIconInput.value = emoji;
  emojiSelect.value = emoji;
  Array.from(emojiDropdown.querySelectorAll('.emoji-option')).forEach(function (opt) {
    opt.classList.toggle('is-selected', opt.dataset.emoji === emoji);
  });
}

function editBill(id) {
  const bill = bills.find(function (b) { return b.id === id; });
  if (!bill) return;

  editingBillId = id;
  iconPicked = true;
  modalTitle.textContent = 'Edit bill';

  document.getElementById('bill-id').value           = bill.id;
  document.getElementById('bill-type').value         = bill.bill_type;
  document.getElementById('bill-name').value         = bill.bill_name;
  document.getElementById('bill-amount').value       = bill.amount;
  document.getElementById('bill-due').value          = bill.due_date;
  document.getElementById('bill-payment-link').value = bill.payment_link || '';
  document.getElementById('bill-notes').value        = bill.notes || '';
  syncEmojiSelection(bill.icon_emoji || '💰');
  saveBillBtn.textContent = 'Save changes';
  openModalDialog();
}

// The picture follows the type (Electricity: a bolt) until the person picks one themselves.
const TYPE_ICONS = { electricity: '⚡', mobile: '📱', rent: '🏠', water: '💧', network: '📶', media: '🎬', custom: '💰' };
let iconPicked = false;

function addBill() {
  editingBillId = null;
  iconPicked = false;
  modalTitle.textContent = 'Add a bill';
  billForm.reset();
  syncEmojiSelection('💰');
  saveBillBtn.textContent = 'Add bill';
  openModalDialog();
  const first = document.getElementById('bill-type');
  if (first) first.focus();
}

function sortByPrice(desc) {
  bills.sort((a, b) => desc ? Number(b.amount) - Number(a.amount) : Number(a.amount) - Number(b.amount));
  renderBills();
}
function sortByDue(asc) {
  bills.sort((a, b) => asc ? String(a.due_date).localeCompare(String(b.due_date)) : String(b.due_date).localeCompare(String(a.due_date)));
  renderBills();
}
function resetSortButtons() {
  [sortPriceAsc, sortPriceDesc, sortDueAsc, sortDueDesc].forEach(btn => btn.classList.remove('active'));
}

// --- Consolidated Event Listeners & Global Navigation ---

document.addEventListener('DOMContentLoaded', () => {
  // Reset sort buttons and apply default sort (Due Date Soonest)
  resetSortButtons();
  sortDueAsc.classList.add('active');

  // UI Control Listeners
  sortPriceAsc.addEventListener('click', () => {
    resetSortButtons(); sortPriceAsc.classList.add('active'); sortByPrice(false);
  });
  sortPriceDesc.addEventListener('click', () => {
    resetSortButtons(); sortPriceDesc.classList.add('active'); sortByPrice(true);
  });
  sortDueAsc.addEventListener('click', () => {
    resetSortButtons(); sortDueAsc.classList.add('active'); sortByDue(true);
  });
  sortDueDesc.addEventListener('click', () => {
    resetSortButtons(); sortDueDesc.classList.add('active'); sortByDue(false);
  });

  locationSelect.value = currentLocation;
  if (locationSelect.selectedIndex < 0) { locationSelect.value = ''; currentLocation = ''; }
  locationSelect.addEventListener('change', () => {
    currentLocation = locationSelect.value;
    try { localStorage.setItem(CITY_KEY, currentLocation); } catch (e) { /* storage off */ }
    renderBills();
  });
  addBillBtn.addEventListener('click', addBill);
  document.getElementById('emptyCta').addEventListener('click', addBill);
  closeModal.addEventListener('click', closeModalDialog);
  cancelBill.addEventListener('click', closeModalDialog);

  billForm.addEventListener('submit', e => {
    e.preventDefault();

    const controls = [
      document.getElementById('bill-type'),
      document.getElementById('bill-name'),
      document.getElementById('bill-amount'),
      document.getElementById('bill-due')
    ];
    const valid = controls.map(PW.validateControl).every(Boolean);

    const linkEl = document.getElementById('bill-payment-link');
    const linkValue = linkEl.value.trim();
    if (linkValue && !safeUrl(linkValue)) {
      PW.toastWarning('Payment link must be a valid http(s) URL.');
      return;
    }
    if (!valid) {
      PW.toastWarning('Check the highlighted fields.');
      return;
    }

    const data = {
      type: document.getElementById('bill-type').value,
      name: document.getElementById('bill-name').value.trim(),
      amount: document.getElementById('bill-amount').value,
      due: document.getElementById('bill-due').value,
      paymentLink: linkValue,
      notes: document.getElementById('bill-notes').value.trim(),
      icon: document.getElementById('bill-icon').value
    };
    saveBill(data);
  });

  // Click on the backdrop closes the dialog
  billModal.addEventListener('click', e => {
    if (e.target === billModal) closeModalDialog();
  });

  // --- Emoji Picker Logic ---
  document.getElementById('bill-type').addEventListener('change', function () {
    if (!iconPicked && TYPE_ICONS[this.value]) syncEmojiSelection(TYPE_ICONS[this.value]);
  });
  emojiSelect.addEventListener('change', function () {
    iconPicked = true;
    syncEmojiSelection(emojiSelect.value);
  });
  Array.from(emojiDropdown.querySelectorAll('.emoji-option')).forEach(function (opt) {
    opt.addEventListener('click', function () {
      iconPicked = true;
      syncEmojiSelection(opt.dataset.emoji);
    });
  });

});

// --- Custom Init Function to control the flow ---
async function rechargeInit() {
    // 1. Authenticate and load PFP/Nav
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return; // Authentication redirect handled by global nav

    // 2. Load Bills ONLY if authenticated
    await loadBills();
}

// --- REUSABLE GLOBAL NAVIGATION SCRIPT ---
const initializeGlobalNavigation = async () => {
    const profilePicEl = document.getElementById('profilePicture');
    const plusButton = document.querySelector('.plus-button');
    const profileDropdown = document.querySelector('.profile-dropdown');
    const logoutLink = document.getElementById('logoutLink');
    const nameDisplayEl = document.getElementById('First'); // For Dashboard greeting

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
  if (!navbar) return;
  if (window.scrollY > 50) {
    navbar.classList.add('shrink');
  } else {
    navbar.classList.remove('shrink');
  }
});

// Execute global navigation setup first, then let rechargeInit handle the rest
initializeGlobalNavigation();
document.addEventListener("DOMContentLoaded", rechargeInit);
