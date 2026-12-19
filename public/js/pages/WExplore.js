/* WExplore.html: page script (moved out of the HTML so the site can forbid inline scripts). */
// Base URL of the Node.js API server - change to your deployed server URL
// The pages and /api/search are served by the same server (server.js), so use relative URLs.
const API_BASE_URL = '';

const TYPE_LABELS = {
  mobile: 'Mobile Phone',
  'two-wheeler': 'Two Wheeler',
  clothing: 'Luxury Clothing / Accessories',
  electronics: 'Electronics',
  watch: 'Luxury Watch',
  custom: 'Custom Search'
};

// --- Recent searches (localStorage) ---
const RECENT_KEY = 'pwRecentSearches';

function loadRecentSearches() {
  let items = [];
  try {
    items = JSON.parse(localStorage.getItem(RECENT_KEY)) || [];
  } catch (e) { items = []; }
  const host = document.getElementById('recentSearches');
  if (!host) return;
  // Keep only the label chips; the first span is the "Recent:" caption.
  host.innerHTML = '<span class="recent-searches-label">Recent searches</span>';
  if (!items.length) {
    host.classList.remove('is-visible');
    return;
  }
  items.slice(0, 5).forEach(function (entry) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'pw-chip';
    chip.textContent = entry.label;
    chip.addEventListener('click', function () {
      document.getElementById('item-type').value = entry.type;
      document.getElementById('item-type').dispatchEvent(new Event('change'));
      if (entry.location) document.getElementById('location').value = entry.location;
      searchBtn.click();
    });
    host.appendChild(chip);
  });
  host.classList.add('is-visible');
}

function saveRecentSearch(type, label, location) {
  let items = [];
  try {
    items = JSON.parse(localStorage.getItem(RECENT_KEY)) || [];
  } catch (e) { items = []; }
  items = items.filter(function (i) { return i.label !== label; });
  items.unshift({ type: type, label: label, location: location || '' });
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(items.slice(0, 5)));
  } catch (e) { /* storage unavailable — ignore */ }
  loadRecentSearches();
}

// Formats a price that may arrive as a number or an already-prefixed string.
function formatPrice(value) {
  if (value === null || value === undefined) return '₹0';
  const raw = String(value).trim();
  if (raw.charAt(0) === '₹') return raw;
  const num = Number(raw.replace(/[^0-9.]/g, ''));
  if (!isFinite(num)) return raw;
  return '₹' + num.toLocaleString('en-IN');
}

function showSkeletons() {
  const host = document.getElementById('results-container');
  let html = '';
  for (let i = 0; i < 3; i++) {
    html += `
      <div class="result-skeleton">
        <div class="pw-skeleton pw-skeleton-title"></div>
        <div class="pw-skeleton pw-skeleton-line medium"></div>
        <div class="pw-skeleton pw-skeleton-line"></div>
        <div class="pw-skeleton pw-skeleton-line short"></div>
      </div>`;
  }
  host.innerHTML = html;
}

document.addEventListener('DOMContentLoaded', () => {
  loadRecentSearches();

  // Elements
  const searchBtn = document.getElementById('search-btn');
  const itemType = document.getElementById('item-type');
  const locationInput = document.getElementById('location');
  const resultsContainer = document.getElementById('results-container');
  const loadingElement = document.getElementById('loading');
  const dynamicFieldsContainer = document.getElementById('dynamic-fields-container');
  const customInputGroup = document.getElementById('custom-input-group');
  const customInput = document.getElementById('custom-input');

  // Plus button functionality
  const plusButton = document.querySelector('.plus-button');
  const profileDropdown = document.querySelector('.profile-dropdown');

  if (plusButton) {
    plusButton.addEventListener('click', function(e) {
      e.stopPropagation();
      this.classList.toggle('active');
    });
  }

  // Profile dropdown functionality
  if (profileDropdown) {
    profileDropdown.addEventListener('click', function(e) {
      e.stopPropagation();
      this.classList.toggle('active');
    });
  }

  // Close dropdowns when clicking outside
  document.addEventListener('click', () => {
    if (plusButton) plusButton.classList.remove('active');
    if (profileDropdown) profileDropdown.classList.remove('active');
  });

  // Navbar shrink on scroll
  window.addEventListener('scroll', function() {
    const navbar = document.querySelector('.navbar');
    if (navbar) {
      if (window.scrollY > 50) navbar.classList.add('shrink');
      else navbar.classList.remove('shrink');
    }
  });

  itemType.addEventListener('change', () => {
    const type = itemType.value;
    dynamicFieldsContainer.innerHTML = '';
    customInputGroup.style.display = 'none';
    PW.validateControl(itemType);
    if (type === 'custom') {
      customInputGroup.style.display = 'block';
      customInput.focus();
      return;
    }
    if (!type) return;
    const dynamicFields = document.createElement('fieldset');
    dynamicFields.className = 'dynamic-fields';
    const legend = document.createElement('legend');
    legend.textContent = TYPE_LABELS[type] || 'Filters';
    dynamicFields.appendChild(legend);
    switch(type) {
      case 'mobile':
        dynamicFields.insertAdjacentHTML('beforeend', `
          <div class="input-group">
            <label for="mobile-brand">Brand</label>
            <select id="mobile-brand">
              <option value="">Any brand</option>
              <option value="apple">Apple</option>
              <option value="samsung">Samsung</option>
              <option value="oneplus">OnePlus</option>
              <option value="xiaomi">Xiaomi</option>
              <option value="realme">Realme</option>
              <option value="oppo">Oppo</option>
            </select>
          </div>
          <div class="input-group">
            <label for="mobile-model">Model (optional)</label>
            <input type="text" id="mobile-model" placeholder="e.g. iPhone 13, Galaxy S22">
          </div>
          <div class="input-group">
            <label for="mobile-storage">Storage</label>
            <select id="mobile-storage">
              <option value="">Any storage</option>
              <option value="64">64GB</option>
              <option value="128">128GB</option>
              <option value="256">256GB</option>
              <option value="512">512GB</option>
            </select>
          </div>
          <div class="input-group">
            <label for="mobile-condition">Condition</label>
            <select id="mobile-condition">
              <option value="">Any condition</option>
              <option value="new">New</option>
              <option value="refurbished">Refurbished</option>
              <option value="used">Used</option>
            </select>
          </div>
        `);
        break;
      case 'two-wheeler':
        dynamicFields.insertAdjacentHTML('beforeend', `
          <div class="input-group">
            <label for="bike-brand">Brand</label>
            <select id="bike-brand">
              <option value="">Any brand</option>
              <option value="royal-enfield">Royal Enfield</option>
              <option value="bajaj">Bajaj</option>
              <option value="tvs">TVS</option>
              <option value="hero">Hero</option>
              <option value="honda">Honda</option>
              <option value="yamaha">Yamaha</option>
            </select>
          </div>
          <div class="input-group">
            <label for="bike-model">Model (optional)</label>
            <input type="text" id="bike-model" placeholder="e.g. Classic 350, Pulsar 220">
          </div>
          <div class="input-group">
            <label for="bike-type">Type</label>
            <select id="bike-type">
              <option value="">Any type</option>
              <option value="scooter">Scooter</option>
              <option value="motorcycle">Motorcycle</option>
              <option value="sports">Sports Bike</option>
              <option value="cruiser">Cruiser</option>
            </select>
          </div>
          <div class="input-group">
            <label for="bike-year">Year (optional)</label>
            <input type="number" id="bike-year" placeholder="e.g. 2020" min="2000" max="${new Date().getFullYear()}">
          </div>
        `);
        break;
      case 'clothing':
        dynamicFields.insertAdjacentHTML('beforeend', `
          <div class="input-group">
            <label for="clothing-type">Type</label>
            <select id="clothing-type">
              <option value="">Any type</option>
              <option value="shirt">Shirt</option>
              <option value="t-shirt">T-Shirt</option>
              <option value="jeans">Jeans</option>
              <option value="jacket">Jacket</option>
              <option value="sneakers">Sneakers</option>
              <option value="accessory">Accessory</option>
            </select>
          </div>
          <div class="input-group">
            <label for="clothing-brand">Brand (optional)</label>
            <input type="text" id="clothing-brand" placeholder="e.g. Gucci, Louis Vuitton">
          </div>
          <div class="input-group">
            <label for="clothing-size">Size (optional)</label>
            <input type="text" id="clothing-size" placeholder="e.g. M, 42, 10">
          </div>
          <div class="input-group">
            <label for="clothing-condition">Condition</label>
            <select id="clothing-condition">
              <option value="">Any condition</option>
              <option value="new">New</option>
              <option value="used">Used</option>
              <option value="vintage">Vintage</option>
            </select>
          </div>
        `);
        break;
      case 'electronics':
        dynamicFields.insertAdjacentHTML('beforeend', `
          <div class="input-group">
            <label for="electronics-type">Type</label>
            <select id="electronics-type">
              <option value="">Any type</option>
              <option value="laptop">Laptop</option>
              <option value="tablet">Tablet</option>
              <option value="camera">Camera</option>
              <option value="headphones">Headphones</option>
              <option value="speaker">Speaker</option>
            </select>
          </div>
          <div class="input-group">
            <label for="electronics-brand">Brand (optional)</label>
            <input type="text" id="electronics-brand" placeholder="e.g. Apple, Sony">
          </div>
          <div class="input-group">
            <label for="electronics-model">Model (optional)</label>
            <input type="text" id="electronics-model" placeholder="e.g. MacBook Air, WH-1000XM4">
          </div>
          <div class="input-group">
            <label for="electronics-condition">Condition</label>
            <select id="electronics-condition">
              <option value="">Any condition</option>
              <option value="new">New</option>
              <option value="refurbished">Refurbished</option>
              <option value="used">Used</option>
            </select>
          </div>
        `);
        break;
      case 'watch':
        dynamicFields.insertAdjacentHTML('beforeend', `
          <div class="input-group">
            <label for="watch-brand">Brand</label>
            <select id="watch-brand">
              <option value="">Any brand</option>
              <option value="rolex">Rolex</option>
              <option value="omega">Omega</option>
              <option value="titan">Titan</option>
              <option value="rado">Rado</option>
              <option value="fossil">Fossil</option>
            </select>
          </div>
          <div class="input-group">
            <label for="watch-model">Model (optional)</label>
            <input type="text" id="watch-model" placeholder="e.g. Submariner, Speedmaster">
          </div>
          <div class="input-group">
            <label for="watch-type">Type</label>
            <select id="watch-type">
              <option value="">Any type</option>
              <option value="analog">Analog</option>
              <option value="digital">Digital</option>
              <option value="smart">Smartwatch</option>
              <option value="chronograph">Chronograph</option>
            </select>
          </div>
          <div class="input-group">
            <label for="watch-condition">Condition</label>
            <select id="watch-condition">
              <option value="">Any condition</option>
              <option value="new">New</option>
              <option value="used">Used</option>
              <option value="vintage">Vintage</option>
            </select>
          </div>
        `);
        break;
    }
    // extra specs for all except custom
    if (itemType.value !== 'custom') {
      const extraSpecs = document.createElement('div');
      extraSpecs.className = 'input-group';
      extraSpecs.innerHTML = `
        <label for="extra-specs">Anything else (optional)</label>
        <input type="text" id="extra-specs" placeholder="Colour, size, features...">
      `;
      dynamicFields.appendChild(extraSpecs);
    }
    dynamicFieldsContainer.appendChild(dynamicFields);
  });

  // Enter key triggers search
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target.matches('input, select') &&
        e.target.closest('.search-container')) {
      e.preventDefault();
      searchBtn.click();
    }
  });

  searchBtn.addEventListener('click', async () => {
    const type = itemType.value;
    if (!type) {
      PW.validateControl(itemType);
      PW.toastWarning('Choose what you are looking for.');
      itemType.focus();
      return;
    }

    loadingElement.classList.add('is-visible');
    searchBtn.classList.add('is-loading');
    resultsContainer.innerHTML = '';
    showSkeletons();

    try {
      // Collect search parameters
      let queryParams = '';
      let searchLabel = TYPE_LABELS[type] || type;
      if (type === 'custom') {
        const customSearch = customInput.value.trim();
        if (!customSearch) {
          PW.validateControl(customInput);
          PW.toastWarning('Type what you are looking for.');
          loadingElement.classList.remove('is-visible');
          searchBtn.classList.remove('is-loading');
          resultsContainer.innerHTML = '';
          customInput.focus();
          return;
        }
        searchLabel = customSearch;
        queryParams = `query=${encodeURIComponent(customSearch)}`;
      } else {
        // Get all form data based on type
        const formData = {};

        switch(type) {
          case 'mobile':
            formData.brand = document.getElementById('mobile-brand')?.value || '';
            formData.model = document.getElementById('mobile-model')?.value || '';
            formData.storage = document.getElementById('mobile-storage')?.value || '';
            formData.condition = document.getElementById('mobile-condition')?.value || '';
            break;
          case 'two-wheeler':
            formData.brand = document.getElementById('bike-brand')?.value || '';
            formData.model = document.getElementById('bike-model')?.value || '';
            formData.type = document.getElementById('bike-type')?.value || '';
            formData.year = document.getElementById('bike-year')?.value || '';
            break;
          case 'clothing':
            formData.type = document.getElementById('clothing-type')?.value || '';
            formData.brand = document.getElementById('clothing-brand')?.value || '';
            formData.size = document.getElementById('clothing-size')?.value || '';
            formData.condition = document.getElementById('clothing-condition')?.value || '';
            break;
          case 'electronics':
            formData.type = document.getElementById('electronics-type')?.value || '';
            formData.brand = document.getElementById('electronics-brand')?.value || '';
            formData.model = document.getElementById('electronics-model')?.value || '';
            formData.condition = document.getElementById('electronics-condition')?.value || '';
            break;
          case 'watch':
            formData.brand = document.getElementById('watch-brand')?.value || '';
            formData.model = document.getElementById('watch-model')?.value || '';
            formData.type = document.getElementById('watch-type')?.value || '';
            formData.condition = document.getElementById('watch-condition')?.value || '';
            break;
        }

        // Add extra specs if available
        const extraSpecs = document.getElementById('extra-specs')?.value || '';
        if (extraSpecs) {
          formData.specs = extraSpecs;
        }

        // Convert to query string
        queryParams = new URLSearchParams(formData).toString();
      }

      // Add location if specified
      const location = locationInput.value.trim();
      const locationParam = location ? `&location=${encodeURIComponent(location)}` : '';

      // Call the API
      const response = await fetch(`${API_BASE_URL}/api/search?type=${type}${queryParams ? '&' + queryParams : ''}${locationParam}`);

      if (!response.ok) {
        throw new Error(`Server returned ${response.status}: ${response.statusText}`);
      }

      const results = await response.json();

      saveRecentSearch(type, searchLabel, location);

      // Display results
      if (!results.length) {
        resultsContainer.innerHTML = `
          <div class="no-results">
            <i class="fas fa-search" aria-hidden="true"></i>
            <h3>Nothing found</h3>
            <p>Try fewer filters, or a different type.</p>
          </div>
        `;
      } else {
        // These listings are examples bundled with the app, not live offers: say so, and say when
        // nothing matched the filters exactly.
        const exact = !results[0].closestMatch;
        resultsContainer.innerHTML = `
          <div class="notice results-notice" role="note">
            <i class="fas fa-circle-info" aria-hidden="true"></i>
            <span>${exact ? '' : '<strong>No exact matches</strong> for those filters, so here are other listings in this category. '}
            Sample listings for planning: prices are examples, not live offers. Check the store for today's price.</span>
          </div>`;
        results.forEach((r, index) => {
          const el = document.createElement('div');
          el.className = 'result-item';
          el.tabIndex = 0;
          el.setAttribute('role', 'article');

          const source = PW.escapeHtml(r.source || '');
          const title = PW.escapeHtml(r.title || '');
          const details = PW.escapeHtml(r.details || r.snippet || '');
          const loc = PW.escapeHtml(r.location || '—');

          el.innerHTML = `
            <div class="result-head">
              <div class="result-title">${title}</div>
              <div class="result-price">${formatPrice(r.price)}</div>
            </div>
            <div class="result-meta">
              <span class="pw-badge pw-badge-neutral">${source}</span>
              <span class="result-date">Example price</span>
            </div>
            <div class="result-details">
              ${details}<br>
              <strong>Location:</strong> ${loc}
            </div>
            <div class="result-actions">
              <a href="${PW.escapeHtml(/^https?:\/\//i.test(r.url || '') ? r.url : '#')}" target="_blank" rel="noopener noreferrer" class="btn btn-ghost btn-sm result-link">
                <i class="fas fa-external-link-alt" aria-hidden="true"></i> View on ${source}
              </a>
              <button type="button" class="btn btn-primary btn-sm result-add-btn" title="Add this item to your wishes">
                <i class="fas fa-plus" aria-hidden="true"></i> Add to wishes
              </button>
            </div>
          `;

          const selectItem = () => {
            localStorage.setItem('selectedWish', JSON.stringify({
              name: r.title,
              details: r.details,
              price: r.price,
              source: r.source,
              url: r.url,
              location: r.location,
              type: type
            }));
            el.classList.add('selected');
            PW.toastSuccess('Added. Opening your wishes...');
            setTimeout(function () { window.location.href = 'wish.html'; }, 700);
          };

          // Keep the double-click functionality to select an item
          el.addEventListener('dblclick', selectItem);

          // Explicit, discoverable alternative to double-click
          el.querySelector('.result-add-btn').addEventListener('click', selectItem);

          // Keyboard activation
          el.addEventListener('keydown', function (e) {
            if (e.key === 'Enter') {
              e.preventDefault();
              selectItem();
            }
          });

          resultsContainer.appendChild(el);
        });
      }
    } catch (error) {
      console.error('Error fetching search results:', error);
      resultsContainer.innerHTML = `
        <div class="no-results">
          <i class="fas fa-exclamation-triangle" aria-hidden="true"></i>
          <h3>The search did not work</h3>
          <p>Try again in a minute.</p>
          <p class="error-detail">${PW.escapeHtml(error.message)}</p>
        </div>
      `;
      PW.toastError('The search did not work. Try again.');
    } finally {
      loadingElement.classList.remove('is-visible');
      searchBtn.classList.remove('is-loading');
    }
  });

});
