/* ott.html: page script (moved out of the HTML so the site can forbid inline scripts). */
// Supabase Configuration (Centralized)
const SUPABASE_URL = window.PW_CONFIG.SUPABASE_URL;
const SUPABASE_ANON_KEY = window.PW_CONFIG.SUPABASE_ANON_KEY;
// "var", not "const": supabase-js 2.x declares a global "var supabase" (the library); we replace it with the client.
var supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

let streamingServices = []; // Will hold data fetched from Supabase

const mediaGrid = document.getElementById('media-grid');
const mediaEmpty = document.getElementById('mediaEmpty');
const rowLoader = document.getElementById('rowLoader');

// Format number to Indian place value system
function formatINR(value) {
  return '₹' + Number(value).toLocaleString('en-IN');
}

// Plans are stored as a JSONB array; guard against missing/empty values.
function plansOf(service) {
  const plans = service && Array.isArray(service.plans) ? service.plans : [];
  return plans.filter(function (plan) {
    return plan && typeof plan.price === 'number' && isFinite(plan.price);
  });
}

// Get minimum price from plans
function getMinPrice(plans) {
  const list = Array.isArray(plans) ? plans : [];
  if (!list.length) return 0;
  return Math.min.apply(null, list.map(function (plan) { return plan.price; }));
}

function cheapestPlan(service) {
  const list = plansOf(service);
  if (!list.length) return null;
  return list.reduce(function (min, plan) {
    return plan.price < min.price ? plan : min;
  });
}

function safeUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw, window.location.href);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') return parsed.href;
  } catch (e) { /* invalid URL */ }
  return '';
}

// --- Load Services from Supabase ---
async function loadServices() {
    rowLoader.hidden = false;

    const { data, error } = await supabase
        .from('media_services')
        .select('name, logo_url, link_url, plans')
        .order('name', { ascending: true }); // Default sort by name

    rowLoader.hidden = true;

    if (error) {
        console.error("Error loading streaming services:", error.message);
        streamingServices = [];
        displayMediaCards([]);
        PW.toastError('Could not load streaming services: ' + error.message);
        return;
    }

    streamingServices = data || [];
    // Initial display after data is loaded
    displayMediaCards(sortMedia('price-asc'));
}

// Which plan the visitor says they pay for, per service (kept in this browser only).
const PICKS_KEY = 'pw_ott_picks';
function loadPicks() {
    try { return JSON.parse(localStorage.getItem(PICKS_KEY)) || {}; } catch (e) { return {}; }
}
function savePicks(picks) {
    try { localStorage.setItem(PICKS_KEY, JSON.stringify(picks)); } catch (e) { /* storage blocked */ }
}

function updateTotal() {
    const picks = loadPicks();
    let total = 0, count = 0;
    streamingServices.forEach(function (service) {
        const chosen = plansOf(service).find(function (p) { return p.name === picks[service.name]; });
        if (chosen) { total += chosen.price; count += 1; }
    });
    document.getElementById('total-amount').textContent = formatINR(total);
    document.getElementById('total-note').textContent = count
        ? 'a month, across ' + count + ' service' + (count === 1 ? '' : 's')
        : 'Choose the plan you pay for on each service below.';
}

// Display media cards
function displayMediaCards(services) {
    mediaGrid.innerHTML = '';
    const picks = loadPicks();
    if (!services.length) {
        mediaEmpty.classList.add('is-visible');
        updateTotal();
        return;
    }
    mediaEmpty.classList.remove('is-visible');

    services.forEach(function (service, index) {
        const plan = cheapestPlan(service);

        // A service without a usable plan is still listed, but without a price.
        const price = plan ? plan.price : null;
        const logoUrl = safeUrl(service.logo_url);
        const linkUrl = safeUrl(service.link_url);

        const card = document.createElement('div');
        card.className = 'media-card';
        // A logo from the database wins; otherwise the app's own logo for known services; otherwise the initial.
        const brand = logoUrl ? { src: logoUrl, fill: false } : PW.brandLogo(service.name);
        const initial = PW.escapeHtml(String(service.name || '?').charAt(0));
        const logoHtml = brand
          ? `<span class="media-logo-tile${brand.fill ? ' is-fill' : ''}" data-initial="${initial}"><img src="${PW.escapeHtml(brand.src)}" alt="" class="media-logo" width="52" height="52" loading="lazy"></span>`
          : `<span class="media-logo-tile is-initial" aria-hidden="true">${initial}</span>`;

        const plans = plansOf(service);
        const selectId = 'plan-' + index;
        const planHtml = plans.length
          ? `<label class="media-plan-label" for="${selectId}">Your plan</label>
             <select class="media-plan-select" id="${selectId}">
               <option value="">Not subscribed</option>
               ${plans.map(function (p) {
                 const sel = picks[service.name] === p.name ? ' selected' : '';
                 return `<option value="${PW.escapeHtml(p.name)}"${sel}>${PW.escapeHtml(p.name)}${p.resolution ? ' · ' + PW.escapeHtml(p.resolution) : ''} · ${formatINR(p.price)}</option>`;
               }).join('')}
             </select>`
          : '<span class="pw-badge pw-badge-neutral">No plans listed</span>';

        card.classList.toggle('is-picked', !!picks[service.name]);
        card.innerHTML = `
            <div class="media-top">
                ${logoHtml}
                <div class="media-details">
                    <h3 class="media-name">${PW.escapeHtml(service.name || '')}</h3>
                    <p class="media-price">${price !== null ? 'From ' + formatINR(price) + ' a month' : 'No price listed'}</p>
                </div>
            </div>
            <div class="media-plan pw-field">${planHtml}</div>
            <div class="media-btn-container">
                <a class="btn btn-outline btn-sm media-btn repeat-btn" href="repeat.html" hidden><i class="fas fa-repeat" aria-hidden="true"></i> Repeat monthly</a>
                ${linkUrl
                  ? `<a href="${PW.escapeHtml(linkUrl)}" target="_blank" rel="noopener noreferrer" class="btn btn-ghost btn-sm media-btn">
                        See all plans <i class="fas fa-arrow-up-right-from-square" aria-hidden="true"></i>
                     </a>`
                  : ''}
            </div>
        `;

        // If a logo fails to load, fall back to the service's initial instead of an empty tile.
        const logoImg = card.querySelector('.media-logo');
        if (logoImg) {
            logoImg.addEventListener('error', function () {
                const tile = logoImg.parentNode;
                tile.className = 'media-logo-tile is-initial';
                tile.setAttribute('aria-hidden', 'true');
                tile.textContent = tile.dataset.initial || '?';
            }, { once: true });
        }

        const select = card.querySelector('.media-plan-select');
        // With a plan picked: "Repeat monthly" makes it a repeating payment (prices here are Indian rupees, so only in INR).
        const repeatBtn = card.querySelector('.repeat-btn');
        function updateRepeat() {
            const plan = select ? plans.filter(function (p) { return p.name === select.value; })[0] : null;
            const show = !!(plan && Number(plan.price) > 0 && PW.currency() === 'INR');
            repeatBtn.hidden = !show;
            if (show) {
                repeatBtn.href = 'repeat.html?' + new URLSearchParams({ name: (service.name + ' ' + plan.name).slice(0, 60), amount: String(plan.price), day: String(new Date().getDate()), source: 'ott' }).toString() + '#add';
                repeatBtn.setAttribute('aria-label', 'Make ' + service.name + ' ' + plan.name + ' a repeating payment');
            }
        }
        if (select) {
            select.addEventListener('change', function () {
                const current = loadPicks();
                if (select.value) current[service.name] = select.value; else delete current[service.name];
                savePicks(current);
                card.classList.toggle('is-picked', !!select.value);
                updateTotal();
                updateRepeat();
            });
        }
        updateRepeat();
        mediaGrid.appendChild(card);
    });

    updateTotal();
}

// Sort media services (Logic uses the global streamingServices array)
function sortMedia(sortBy) {
    let sortedServices = [...streamingServices];

    switch(sortBy) {
        case 'price-asc':
            sortedServices.sort((a, b) =>
                getMinPrice(plansOf(a)) - getMinPrice(plansOf(b))
            );
            break;
        case 'price-desc':
            sortedServices.sort((a, b) =>
                getMinPrice(plansOf(b)) - getMinPrice(plansOf(a))
            );
            break;
        case 'name-asc':
            sortedServices.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
            break;
        case 'name-desc':
            sortedServices.sort((a, b) => String(b.name || '').localeCompare(String(a.name || '')));
            break;
    }

    return sortedServices;
}

// Handle sort change
document.addEventListener('DOMContentLoaded', () => {
    document.getElementById('sort-by').addEventListener('change', (e) => {
        const sortedServices = sortMedia(e.target.value);
        displayMediaCards(sortedServices);
    });

});

// --- GLOBAL NAVIGATION SCRIPT ---
const initializeGlobalNavigation = async () => {
    const profilePicEl = document.getElementById('profilePicture');
    const plusButton = document.querySelector('.plus-button');
    const profileDropdown = document.querySelector('.profile-dropdown');
    const logoutLink = document.getElementById('logoutLink');
    const nameDisplayEl = document.getElementById('First'); // Not used on this page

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

// --- START PAGE LOAD ---
// Custom OTT Init: Runs Navigation setup first, then loads the services.
const ottInit = async () => {
    await initializeGlobalNavigation();
    await loadServices();
};

document.addEventListener("DOMContentLoaded", ottInit);
