/* AExplore.html: page script (moved out of the HTML so the site can forbid inline scripts). */
// Base URL of the Node.js API server - change to your deployed server URL
// The pages and /api/search are served by the same server (server.js), so use relative URLs.
const API_BASE_URL = '';

const TYPE_LABELS = {
  car: 'Car',
  land: 'Land / Plot',
  apartment: 'Apartment',
  house: 'Independent House',
  business: 'Business for Sale',
  commercial: 'Commercial Property',
  gold: 'Gold',
  custom: 'Custom Search'
};

// --- Recent searches (localStorage) ---
const RECENT_KEY = 'pwRecentInvestments';

function loadRecentSearches() {
  let items = [];
  try {
    items = JSON.parse(localStorage.getItem(RECENT_KEY)) || [];
  } catch (e) { items = []; }
  const host = document.getElementById('recentSearches');
  if (!host) return;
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
      document.getElementById('investment-type').value = entry.type;
      document.getElementById('investment-type').dispatchEvent(new Event('change'));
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
  const investmentType = document.getElementById('investment-type');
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

  // Load profile picture from localStorage if available
  try {
    const profilePic = document.getElementById('profilePicture');
    const profileData = JSON.parse(localStorage.getItem('profileData'));
    if (profileData && profileData.profilePicture && profilePic) {
      profilePic.src = profileData.profilePicture;
    }
  } catch (e) {
    console.error('Error parsing profile data from localStorage:', e);
  }

  // Navbar shrink on scroll
  window.addEventListener('scroll', function() {
    const navbar = document.querySelector('.navbar');
    if (navbar) {
      if (window.scrollY > 50) navbar.classList.add('shrink');
      else navbar.classList.remove('shrink');
    }
  });

  investmentType.addEventListener('change', () => {
    const type = investmentType.value;
    dynamicFieldsContainer.innerHTML = '';
    customInputGroup.style.display = 'none';
    PW.validateControl(investmentType);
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
      case 'car':
        dynamicFields.insertAdjacentHTML('beforeend', `
          <div class="input-group">
            <label for="car-brand">Brand</label>
            <input type="text" id="car-brand" placeholder="e.g. Maruti, Hyundai, Tata">
          </div>
          <div class="input-group">
            <label for="car-model">Model</label>
            <input type="text" id="car-model" placeholder="e.g. Swift, i20, Nexon">
          </div>
          <div class="input-group">
            <label for="car-type">Type</label>
            <select id="car-type">
              <option value="">Any type</option>
              <option value="hatchback">Hatchback</option>
              <option value="sedan">Sedan</option>
              <option value="suv">SUV</option>
              <option value="coupe">Coupe</option>
              <option value="convertible">Convertible</option>
            </select>
          </div>
          <div class="input-group">
            <label for="car-fuel">Fuel Type</label>
            <select id="car-fuel">
              <option value="">Any fuel</option>
              <option value="petrol">Petrol</option>
              <option value="diesel">Diesel</option>
              <option value="cng">CNG</option>
              <option value="electric">Electric</option>
              <option value="hybrid">Hybrid</option>
            </select>
          </div>
          <div class="input-group">
            <label for="car-year">Year (optional)</label>
            <input type="number" id="car-year" placeholder="e.g. 2018" min="1990" max="${new Date().getFullYear()}">
          </div>
        `);
        break;
      case 'land':
        dynamicFields.insertAdjacentHTML('beforeend', `
          <div class="input-group">
            <label for="land-area">Area (sq.ft)</label>
            <input type="number" id="land-area" placeholder="e.g. 1000" min="0">
          </div>
          <div class="input-group">
            <label for="land-type">Plot Type</label>
            <select id="land-type">
              <option value="">Any type</option>
              <option value="residential">Residential</option>
              <option value="commercial">Commercial</option>
              <option value="agricultural">Agricultural</option>
              <option value="industrial">Industrial</option>
            </select>
          </div>
          <div class="input-group">
            <label for="land-price-range">Price Range</label>
            <select id="land-price-range">
              <option value="">Any price</option>
              <option value="0-1000000">Under ₹10 Lakhs</option>
              <option value="1000000-5000000">₹10-50 Lakhs</option>
              <option value="5000000-10000000">₹50 Lakhs - 1 Crore</option>
              <option value="10000000-50000000">₹1-5 Crore</option>
              <option value="50000000-100000000">Above ₹5 Crore</option>
            </select>
          </div>
        `);
        break;
      case 'apartment':
        dynamicFields.insertAdjacentHTML('beforeend', `
          <div class="input-group">
            <label for="apartment-type">Type</label>
            <select id="apartment-type">
              <option value="">Any type</option>
              <option value="1bhk">1BHK</option>
              <option value="2bhk">2BHK</option>
              <option value="3bhk">3BHK</option>
              <option value="4bhk">4BHK</option>
              <option value="penthouse">Penthouse</option>
            </select>
          </div>
          <div class="input-group">
            <label for="apartment-area">Area (sq.ft)</label>
            <input type="number" id="apartment-area" placeholder="e.g. 800" min="0">
          </div>
          <div class="input-group">
            <label for="apartment-furnishing">Furnishing</label>
            <select id="apartment-furnishing">
              <option value="">Any furnishing</option>
              <option value="unfurnished">Unfurnished</option>
              <option value="semi-furnished">Semi-Furnished</option>
              <option value="fully-furnished">Fully Furnished</option>
            </select>
          </div>
          <div class="input-group">
            <label for="apartment-floor">Floor (optional)</label>
            <input type="number" id="apartment-floor" placeholder="e.g. 5" min="0">
          </div>
        `);
        break;
      case 'house':
        dynamicFields.insertAdjacentHTML('beforeend', `
          <div class="input-group">
            <label for="house-type">Type</label>
            <select id="house-type">
              <option value="">Any type</option>
              <option value="villa">Villa</option>
              <option value="bungalow">Bungalow</option>
              <option value="row-house">Row House</option>
              <option value="farm-house">Farm House</option>
            </select>
          </div>
          <div class="input-group">
            <label for="house-bedrooms">Bedrooms</label>
            <select id="house-bedrooms">
              <option value="">Any</option>
              <option value="1">1</option>
              <option value="2">2</option>
              <option value="3">3</option>
              <option value="4">4</option>
              <option value="5+">5+</option>
            </select>
          </div>
          <div class="input-group">
            <label for="house-area">Area (sq.ft)</label>
            <input type="number" id="house-area" placeholder="e.g. 1500" min="0">
          </div>
          <div class="input-group">
            <label for="house-furnishing">Furnishing</label>
            <select id="house-furnishing">
              <option value="">Any furnishing</option>
              <option value="unfurnished">Unfurnished</option>
              <option value="semi-furnished">Semi-Furnished</option>
              <option value="fully-furnished">Fully Furnished</option>
            </select>
          </div>
        `);
        break;
      case 'business':
        dynamicFields.insertAdjacentHTML('beforeend', `
          <div class="input-group">
            <label for="business-type">Business Type</label>
            <input type="text" id="business-type" placeholder="e.g. Restaurant, Retail Store">
          </div>
          <div class="input-group">
            <label for="business-industry">Industry</label>
            <select id="business-industry">
              <option value="">Any industry</option>
              <option value="food">Food & Beverage</option>
              <option value="retail">Retail</option>
              <option value="manufacturing">Manufacturing</option>
              <option value="service">Service</option>
              <option value="technology">Technology</option>
            </select>
          </div>
          <div class="input-group">
            <label for="business-age">Business Age (years)</label>
            <input type="number" id="business-age" placeholder="e.g. 5" min="0">
          </div>
          <div class="input-group">
            <label for="business-revenue">Annual Revenue (₹)</label>
            <input type="number" id="business-revenue" placeholder="e.g. 5000000" min="0">
          </div>
        `);
        break;
      case 'commercial':
        dynamicFields.insertAdjacentHTML('beforeend', `
          <div class="input-group">
            <label for="commercial-type">Property Type</label>
            <select id="commercial-type">
              <option value="">Any type</option>
              <option value="office">Office Space</option>
              <option value="retail">Retail Shop</option>
              <option value="warehouse">Warehouse</option>
              <option value="hotel">Hotel</option>
              <option value="industrial">Industrial</option>
            </select>
          </div>
          <div class="input-group">
            <label for="commercial-area">Area (sq.ft)</label>
            <input type="number" id="commercial-area" placeholder="e.g. 2000" min="0">
          </div>
          <div class="input-group">
            <label for="commercial-price-range">Price Range</label>
            <select id="commercial-price-range">
              <option value="">Any price</option>
              <option value="0-5000000">Under ₹50 Lakhs</option>
              <option value="5000000-20000000">₹50 Lakhs - 2 Crore</option>
              <option value="20000000-50000000">₹2-5 Crore</option>
              <option value="50000000-100000000">₹5-10 Crore</option>
              <option value="100000000-500000000">Above ₹10 Crore</option>
            </select>
          </div>
        `);
        break;
      case 'gold':
        dynamicFields.insertAdjacentHTML('beforeend', `
          <div class="input-group">
            <label for="gold-weight">Weight (grams)</label>
            <input type="number" id="gold-weight" placeholder="e.g. 10" step="0.01" min="0">
          </div>
          <div class="input-group">
            <label for="gold-purity">Purity</label>
            <select id="gold-purity">
              <option value="">Any purity</option>
              <option value="18">18K</option>
              <option value="22">22K</option>
              <option value="24">24K</option>
            </select>
          </div>
          <div class="input-group">
            <label for="gold-type">Type</label>
            <select id="gold-type">
              <option value="">Any type</option>
              <option value="jewelry">Jewelry</option>
              <option value="coins">Coins</option>
              <option value="bars">Bars</option>
              <option value="antique">Antique</option>
            </select>
          </div>
        `);
        break;
    }
    // extra specs for all except custom
    if (investmentType.value !== 'custom') {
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
    const type = investmentType.value;
    if (!type) {
      PW.validateControl(investmentType);
      PW.toastWarning('Choose what you are looking for.');
      investmentType.focus();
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
          case 'car':
            formData.brand = document.getElementById('car-brand')?.value || '';
            formData.model = document.getElementById('car-model')?.value || '';
            formData.type = document.getElementById('car-type')?.value || '';
            formData.fuel = document.getElementById('car-fuel')?.value || '';
            formData.year = document.getElementById('car-year')?.value || '';
            break;
          case 'land':
            formData.area = document.getElementById('land-area')?.value || '';
            formData.type = document.getElementById('land-type')?.value || '';
            formData.priceRange = document.getElementById('land-price-range')?.value || '';
            break;
          case 'apartment':
            formData.type = document.getElementById('apartment-type')?.value || '';
            formData.area = document.getElementById('apartment-area')?.value || '';
            formData.furnishing = document.getElementById('apartment-furnishing')?.value || '';
            formData.floor = document.getElementById('apartment-floor')?.value || '';
            break;
          case 'house':
            formData.type = document.getElementById('house-type')?.value || '';
            formData.bedrooms = document.getElementById('house-bedrooms')?.value || '';
            formData.area = document.getElementById('house-area')?.value || '';
            formData.furnishing = document.getElementById('house-furnishing')?.value || '';
            break;
          case 'business':
            formData.type = document.getElementById('business-type')?.value || '';
            formData.industry = document.getElementById('business-industry')?.value || '';
            formData.age = document.getElementById('business-age')?.value || '';
            formData.revenue = document.getElementById('business-revenue')?.value || '';
            break;
          case 'commercial':
            formData.type = document.getElementById('commercial-type')?.value || '';
            formData.area = document.getElementById('commercial-area')?.value || '';
            formData.priceRange = document.getElementById('commercial-price-range')?.value || '';
            break;
          case 'gold':
            formData.weight = document.getElementById('gold-weight')?.value || '';
            formData.purity = document.getElementById('gold-purity')?.value || '';
            formData.type = document.getElementById('gold-type')?.value || '';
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
              <button type="button" class="btn btn-primary btn-sm result-add-btn" title="Add this to your long-term goals">
                <i class="fas fa-plus" aria-hidden="true"></i> Add to goals
              </button>
            </div>
          `;

          const selectItem = () => {
            localStorage.setItem('selectedAspiration', JSON.stringify({
              name: r.title,
              details: r.details,
              price: r.price,
              source: r.source,
              url: r.url,
              location: r.location,
              type: type
            }));
            el.classList.add('selected');
            PW.toastSuccess('Added. Opening your goals...');
            setTimeout(function () { window.location.href = 'aspiration.html'; }, 700);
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
