const express = require('express');
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

// Load environment variables
dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.disable('x-powered-by');                 // do not advertise "Express" to scanners
app.set('trust proxy', 'loopback, linklocal, uniquelocal'); // so req.secure is right behind a hosting proxy
app.use(express.json({ limit: '10kb' }));    // the API takes no large bodies

// The one Supabase project the pages may talk to, read from public/js/config.js so it is written down once.
const SUPABASE_ORIGIN = (() => {
  try {
    const src = fs.readFileSync(path.join(__dirname, 'public', 'js', 'config.js'), 'utf8');
    const m = src.match(/SUPABASE_URL:\s*['"](https:\/\/[a-z0-9-]+\.supabase\.co)['"]/i);
    if (m) return m[1];
  } catch (e) { /* fall through */ }
  console.warn('Could not read SUPABASE_URL from public/js/config.js; allowing any *.supabase.co project.');
  return 'https://*.supabase.co';
})();

// Content-Security-Policy: what each page may load and talk to. Anything not listed is blocked, so injected
// scripts, unknown trackers and data sent to strange hosts are refused by the browser.
// - No inline scripts: every page script lives in public/js (public/js/pages for page scripts).
// - Third-party script hosts: supabase-js (unpkg), Chart.js (jsDelivr), html2pdf + Font Awesome (cdnjs).
// - Images only from this site (plus data:/blob: for avatars). A logo_url on another host falls back to the initial;
//   add that host to img-src if you start using one.
const CSP = [
  "default-src 'self'",
  "script-src 'self' https://unpkg.com https://cdn.jsdelivr.net https://cdnjs.cloudflare.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdnjs.cloudflare.com https://cdn.jsdelivr.net",
  "font-src 'self' https://fonts.gstatic.com https://cdnjs.cloudflare.com data:",
  "img-src 'self' data: blob:",
  "media-src 'self' blob:",
  `connect-src 'self' ${SUPABASE_ORIGIN} ${SUPABASE_ORIGIN.replace('https://', 'wss://')}`,
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'"
].join('; ');

// Browser features the app never uses are switched off.
const PERMISSIONS = [
  'accelerometer=()', 'autoplay=(self)', 'bluetooth=()', 'camera=()', 'display-capture=()',
  'geolocation=()', 'gyroscope=()', 'hid=()', 'magnetometer=()', 'microphone=()', 'midi=()', 'payment=()',
  'serial=()', 'usb=()'
].join(', ');

// Security and privacy headers for every response. Registered BEFORE express.static so static files get them too.
app.use((req, res, next) => {
  res.setHeader('Content-Security-Policy', CSP + (req.secure ? '; upgrade-insecure-requests' : ''));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');                       // no page can be framed (clickjacking)
  res.setHeader('Referrer-Policy', 'no-referrer');                // page addresses are never sent to other sites
  res.setHeader('Permissions-Policy', PERMISSIONS);
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');     // other tabs cannot reach into this one
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');   // other sites cannot embed these files
  res.setHeader('Origin-Agent-Cluster', '?1');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');  // a private app stays out of search engines
  if (req.secure) res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  next();
});

// Pages and API answers are never stored in the browser cache or by proxies, so the Back button after logging
// out, or the next person on a shared computer, cannot bring up someone's money pages from the cache.
app.use((req, res, next) => {
  const p = req.path.toLowerCase();
  if (p === '/' || p.endsWith('.html') || p.startsWith('/api/') || !path.extname(p)) {
    res.setHeader('Cache-Control', 'no-store');
  }
  next();
});

// A light rate limit on the API: at most 120 requests a minute from one address.
const API_WINDOW_MS = 60 * 1000, API_MAX = 120;
const apiHits = new Map();
setInterval(() => apiHits.clear(), API_WINDOW_MS).unref();
app.use('/api', (req, res, next) => {
  const key = req.ip || 'unknown';
  const n = (apiHits.get(key) || 0) + 1;
  apiHits.set(key, n);
  if (n > API_MAX) {
    res.setHeader('Retry-After', '60');
    return res.status(429).json({ error: 'Too many requests. Try again in a minute.' });
  }
  next();
});

app.use(express.static(path.join(__dirname, 'public'), { dotfiles: 'deny', index: false }));

// Comprehensive mock data for all categories with at least 4 items each
const MOCK_DATA = {
  // Short-term goals (WExplore)
  mobile: [
    {
      title: "Apple iPhone 15 Pro (256GB, Titanium)",
      price: 134900,
      snippet: "Latest iPhone with A17 Pro chip, titanium design, and pro camera system. Brand new with warranty.",
      source: "flipkart.com",
      date: "2023-11-15",
      brand: "apple",
      model: "iphone 15 pro",
      storage: "256",
      condition: "new",
      location: "Mumbai"
    },
    {
      title: "Samsung Galaxy S23 Ultra (512GB, Phantom Black)",
      price: 124999,
      snippet: "Flagship Android phone with 200MP camera, S Pen included, and Snapdragon 8 Gen 2 processor.",
      source: "amazon.in",
      date: "2023-10-22",
      brand: "samsung",
      model: "galaxy s23 ultra",
      storage: "512",
      condition: "new",
      location: "Delhi"
    },
    {
      title: "OnePlus 12 (256GB, Silky Black)",
      price: 69999,
      snippet: "2024 flagship with Hasselblad camera, 120Hz LTPO display, and 100W fast charging.",
      source: "oneplusstore.in",
      date: "2023-12-05",
      brand: "oneplus",
      model: "12",
      storage: "256",
      condition: "new",
      location: "Bangalore"
    },
    {
      title: "Google Pixel 8 Pro (128GB, Obsidian)",
      price: 89999,
      snippet: "AI-powered smartphone with Tensor G3 chip and best-in-class computational photography.",
      source: "reliancedigital.in",
      date: "2023-11-28",
      brand: "google",
      model: "pixel 8 pro",
      storage: "128",
      condition: "new",
      location: "Hyderabad"
    },
    {
      title: "iPhone 14 (128GB, Purple) - Like New",
      price: 62999,
      snippet: "Refurbished with 100% battery health. Includes original box and 6-month warranty.",
      source: "olx.in",
      date: "2023-10-10",
      brand: "apple",
      model: "iphone 14",
      storage: "128",
      condition: "refurbished",
      location: "Pune"
    }
  ],
  'two-wheeler': [
    {
      title: "Royal Enfield Hunter 350 (2023)",
      price: 189000,
      snippet: "Metro Rebel edition with 500km on odometer. Single owner, showroom condition.",
      source: "bikewale.com",
      date: "2023-11-20",
      brand: "royal-enfield",
      model: "hunter 350",
      type: "motorcycle",
      year: "2023",
      location: "Chennai"
    },
    {
      title: "Bajaj Pulsar N250 (2022)",
      price: 145000,
      snippet: "Well-maintained with 8000km. Recent service done. Dual-channel ABS.",
      source: "olx.in",
      date: "2023-10-15",
      brand: "bajaj",
      model: "pulsar n250",
      type: "motorcycle",
      year: "2022",
      location: "Bangalore"
    },
    {
      title: "TVS Apache RTR 160 4V (2023)",
      price: 135000,
      snippet: "Race edition with dual-tone colors. 3000km run. First owner.",
      source: "bikedekho.com",
      date: "2023-09-30",
      brand: "tvs",
      model: "apache rtr 160",
      type: "motorcycle",
      year: "2023",
      location: "Mumbai"
    },
    {
      title: "Honda Activa 6G (2023)",
      price: 85000,
      snippet: "Top variant with 110cc engine. 2000km run. Excellent condition.",
      source: "olx.in",
      date: "2023-11-05",
      brand: "honda",
      model: "activa 6g",
      type: "scooter",
      year: "2023",
      location: "Delhi"
    },
    {
      title: "Yamaha MT-15 V2 (2023)",
      price: 167000,
      snippet: "Blue color, single owner, 5000km run. Excellent condition with all documents.",
      source: "bikewale.com",
      date: "2023-12-10",
      brand: "yamaha",
      model: "mt-15",
      type: "motorcycle",
      year: "2023",
      location: "Hyderabad"
    }
  ],
  clothing: [
    {
      title: "Louis Vuitton Monogram Neverfull MM Bag",
      price: 145000,
      snippet: "Authentic LV tote with pouch. Original receipt and dust bag included.",
      source: "farfetch.com",
      date: "2023-10-18",
      brand: "louis vuitton",
      type: "bag",
      condition: "new",
      location: "Mumbai"
    },
    {
      title: "Gucci GG Marmont Small Shoulder Bag",
      price: 112000,
      snippet: "Black leather with gold GG hardware. Includes authenticity card.",
      source: "mytheresa.com",
      date: "2023-11-12",
      brand: "gucci",
      type: "bag",
      condition: "new",
      location: "Delhi"
    },
    {
      title: "Prada Re-Nylon Belt Bag",
      price: 85000,
      snippet: "Black re-nylon with silver-tone logo plaque. Unisex design.",
      source: "prada.com",
      date: "2023-11-25",
      brand: "prada",
      type: "bag",
      condition: "new",
      location: "Bangalore"
    },
    {
      title: "Burberry Vintage Check Cashmere Scarf",
      price: 45000,
      snippet: "100% cashmere in classic beige/black/red check. Excellent condition.",
      source: "vestiairecollective.com",
      date: "2023-10-05",
      brand: "burberry",
      type: "accessory",
      condition: "used",
      location: "Chennai"
    },
    {
      title: "Dior B23 High-Top Sneakers",
      price: 95000,
      snippet: "White and oblique pattern, size 42. Brand new in original box.",
      source: "dior.com",
      date: "2023-12-15",
      brand: "dior",
      type: "sneakers",
      condition: "new",
      location: "Mumbai"
    }
  ],
  electronics: [
    {
      title: "MacBook Pro 14-inch M3 Pro (2023)",
      price: 199900,
      snippet: "12-core CPU, 18-core GPU, 18GB unified memory, 1TB SSD. Space Gray.",
      source: "apple.com",
      date: "2023-11-10",
      brand: "apple",
      model: "macbook pro 14",
      type: "laptop",
      condition: "new",
      location: "Bangalore"
    },
    {
      title: "Sony WH-1000XM5 Wireless Headphones",
      price: 28990,
      snippet: "Industry-leading noise cancellation with 30hr battery life. Brand new.",
      source: "sonycenter.in",
      date: "2023-10-28",
      brand: "sony",
      model: "wh-1000xm5",
      type: "headphones",
      condition: "new",
      location: "Delhi"
    },
    {
      title: "iPad Pro 12.9-inch (M2, 256GB)",
      price: 109900,
      snippet: "Liquid Retina XDR display with Apple Pencil compatibility. Space Gray.",
      source: "amazon.in",
      date: "2023-11-20",
      brand: "apple",
      model: "ipad pro",
      type: "tablet",
      condition: "new",
      location: "Hyderabad"
    },
    {
      title: "Bose QuietComfort Ultra Earbuds",
      price: 27900,
      snippet: "Immersive audio with world-class noise cancellation. Black color.",
      source: "bose.com",
      date: "2023-12-01",
      brand: "bose",
      model: "quietcomfort ultra",
      type: "earbuds",
      condition: "new",
      location: "Mumbai"
    },
    {
      title: "Samsung Galaxy Tab S9 Ultra (512GB)",
      price: 114999,
      snippet: "14.6-inch Dynamic AMOLED 2X display with S Pen included.",
      source: "samsungshop.in",
      date: "2023-11-15",
      brand: "samsung",
      model: "galaxy tab s9 ultra",
      type: "tablet",
      condition: "new",
      location: "Bangalore"
    }
  ],
  watch: [
    {
      title: "Rolex Submariner Date 126610LN",
      price: 1250000,
      snippet: "Black dial, Oystersteel, 41mm. Complete set with box and papers.",
      source: "chrono24.com",
      date: "2023-10-15",
      brand: "rolex",
      model: "submariner",
      type: "analog",
      condition: "used",
      location: "Mumbai"
    },
    {
      title: "Omega Seamaster Diver 300M Co-Axial",
      price: 485000,
      snippet: "Blue dial on bracelet. 42mm, recent service with warranty.",
      source: "omegawatches.com",
      date: "2023-11-05",
      brand: "omega",
      model: "seamaster",
      type: "analog",
      condition: "used",
      location: "Delhi"
    },
    {
      title: "Titan Edge Ceramic Ultra-Thin",
      price: 18999,
      snippet: "World's slimmest watch at 3.5mm thickness. Black ceramic case.",
      source: "titan.co.in",
      date: "2023-12-10",
      brand: "titan",
      model: "edge ceramic",
      type: "analog",
      condition: "new",
      location: "Bangalore"
    },
    {
      title: "Apple Watch Ultra 2 (49mm, GPS+Cellular)",
      price: 89900,
      snippet: "Titanium case with Ocean Band. Latest model with all features.",
      source: "apple.com",
      date: "2023-11-20",
      brand: "apple",
      model: "watch ultra 2",
      type: "smart",
      condition: "new",
      location: "Hyderabad"
    },
    {
      title: "Fossil Gen 6 Smartwatch",
      price: 24995,
      snippet: "44mm stainless steel case with Wear OS. Heart rate and GPS.",
      source: "fossilindia.com",
      date: "2023-10-30",
      brand: "fossil",
      model: "gen 6",
      type: "smart",
      condition: "new",
      location: "Chennai"
    }
  ],
  // Long-term investments (AExplore)
  car: [
    {
      title: "2022 Hyundai Creta SX(O) Diesel Automatic",
      price: 1850000,
      snippet: "Top variant with 25,000km. Single owner with full service history.",
      source: "cars24.com",
      date: "2023-11-10",
      brand: "hyundai",
      model: "creta",
      type: "suv",
      fuel: "diesel",
      year: "2022",
      location: "Bangalore"
    },
    {
      title: "2020 Mahindra Thar 4WD AT",
      price: 1450000,
      snippet: "Petrol automatic with hard top. Adventure-ready with accessories.",
      source: "olx.in",
      date: "2023-10-25",
      brand: "mahindra",
      model: "thar",
      type: "suv",
      fuel: "petrol",
      year: "2020",
      location: "Pune"
    },
    {
      title: "2021 Tata Harrier XZ",
      price: 1650000,
      snippet: "Kaziranga edition, 35,000km, diesel automatic. Excellent condition.",
      source: "spinny.com",
      date: "2023-12-05",
      brand: "tata",
      model: "harrier",
      type: "suv",
      fuel: "diesel",
      year: "2021",
      location: "Delhi"
    },
    {
      title: "2019 Honda City VX CVT",
      price: 950000,
      snippet: "Petrol automatic, 45,000km, single owner. All service records available.",
      source: "cardekho.com",
      date: "2023-11-15",
      brand: "honda",
      model: "city",
      type: "sedan",
      fuel: "petrol",
      year: "2019",
      location: "Mumbai"
    },
    {
      title: "2023 Kia Seltos HTK+ Petrol",
      price: 1250000,
      snippet: "Brand new with 500km, white color. Immediate delivery available.",
      source: "kiashowroom.com",
      date: "2023-12-12",
      brand: "kia",
      model: "seltos",
      type: "suv",
      fuel: "petrol",
      year: "2023",
      location: "Hyderabad"
    }
  ],
  land: [
    {
      title: "2400 sqft Residential Plot in Hyderabad",
      price: 7200000,
      snippet: "Corner plot in gated community with 40ft road access. Clear title.",
      source: "magicbricks.com",
      date: "2023-11-05",
      area: "2400",
      type: "residential",
      location: "Hyderabad"
    },
    {
      title: "1 Acre Agricultural Land in Nashik",
      price: 3500000,
      snippet: "Good soil quality with water access. Suitable for vineyards or farming.",
      source: "99acres.com",
      date: "2023-10-18",
      area: "43560",
      type: "agricultural",
      location: "Nashik"
    },
    {
      title: "5000 sqft Commercial Plot in Noida",
      price: 12500000,
      snippet: "Prime location on main road. Approved for commercial construction.",
      source: "commercialproperty.com",
      date: "2023-12-01",
      area: "5000",
      type: "commercial",
      location: "Noida"
    },
    {
      title: "8000 sqft Residential Plot in Bangalore",
      price: 18500000,
      snippet: "East-facing plot in premium layout. Ready for construction.",
      source: "housing.com",
      date: "2023-11-20",
      area: "8000",
      type: "residential",
      location: "Bangalore"
    },
    {
      title: "2 Acre Farm Land near Pune",
      price: 6500000,
      snippet: "With small cottage and borewell. Peaceful location with good access.",
      source: "99acres.com",
      date: "2023-10-30",
      area: "87120",
      type: "agricultural",
      location: "Pune"
    }
  ],
  apartment: [
    {
      title: "3BHK Luxury Apartment in Worli, Mumbai",
      price: 48500000,
      snippet: "Sea-facing apartment with premium amenities in tower with 70% occupancy.",
      source: "99acres.com",
      date: "2023-10-15",
      type: "3bhk",
      area: "1850",
      furnishing: "semi-furnished",
      location: "Mumbai"
    },
    {
      title: "2BHK Ready-to-Move Flat in Bangalore",
      price: 12500000,
      snippet: "Gated community with clubhouse, parking, and 24/7 security.",
      source: "housing.com",
      date: "2023-11-20",
      type: "2bhk",
      area: "1200",
      furnishing: "unfurnished",
      location: "Bangalore"
    },
    {
      title: "4BHK Ultra-Luxury Apartment in Delhi",
      price: 85000000,
      snippet: "Penthouse with private terrace and panoramic city views. Ready to move.",
      source: "magicbricks.com",
      date: "2023-12-05",
      type: "4bhk",
      area: "3200",
      furnishing: "fully-furnished",
      location: "Delhi"
    },
    {
      title: "1BHK Investment Flat in Pune",
      price: 6500000,
      snippet: "Under construction project with possession in 2025. Good rental potential.",
      source: "99acres.com",
      date: "2023-11-10",
      type: "1bhk",
      area: "650",
      furnishing: "unfurnished",
      location: "Pune"
    },
    {
      title: "2BHK Resale Flat in Hyderabad",
      price: 8500000,
      snippet: "Well-maintained with wooden flooring. 5th floor with lift access.",
      source: "nobroker.in",
      date: "2023-10-25",
      type: "2bhk",
      area: "1100",
      furnishing: "semi-furnished",
      location: "Hyderabad"
    }
  ],
  house: [
    {
      title: "4BHK Independent Villa in Hyderabad",
      price: 28500000,
      snippet: "3000 sqft with private garden and swimming pool. Gated community.",
      source: "magicbricks.com",
      date: "2023-11-12",
      type: "villa",
      bedrooms: "4",
      area: "3000",
      furnishing: "fully-furnished",
      location: "Hyderabad"
    },
    {
      title: "5BHK Luxury Bungalow in Bangalore",
      price: 45000000,
      snippet: "5500 sqft built-up area with home theater and servant quarters.",
      source: "housing.com",
      date: "2023-12-10",
      type: "bungalow",
      bedrooms: "5",
      area: "5500",
      furnishing: "fully-furnished",
      location: "Bangalore"
    },
    {
      title: "3BHK Row House in Pune",
      price: 12500000,
      snippet: "1800 sqft with private terrace. Ready to move in premium society.",
      source: "99acres.com",
      date: "2023-11-25",
      type: "row-house",
      bedrooms: "3",
      area: "1800",
      furnishing: "semi-furnished",
      location: "Pune"
    },
    {
      title: "6BHK Farmhouse in Delhi NCR",
      price: 85000000,
      snippet: "2 acre property with landscaped gardens and private pool.",
      source: "magicbricks.com",
      date: "2023-10-30",
      type: "farm-house",
      bedrooms: "6",
      area: "8000",
      furnishing: "fully-furnished",
      location: "Gurgaon"
    },
    {
      title: "3BHK Duplex in Mumbai Suburbs",
      price: 35000000,
      snippet: "2400 sqft with private parking and modern interiors.",
      source: "housing.com",
      date: "2023-12-15",
      type: "duplex",
      bedrooms: "3",
      area: "2400",
      furnishing: "fully-furnished",
      location: "Mumbai"
    }
  ],
  business: [
    {
      title: "Profitable Cafe for Sale in South Delhi",
      price: 4500000,
      snippet: "Established 5 years with loyal customer base. 1200 sqft with all equipment included.",
      source: "bizbazaar.com",
      date: "2023-10-30",
      type: "cafe",
      industry: "food",
      age: "5",
      revenue: "3500000",
      location: "Delhi"
    },
    {
      title: "Popular Salon & Spa in Bangalore",
      price: 2800000,
      snippet: "Premium location with 8 staff members. 1800 sqft with all equipment.",
      source: "businessforsale.com",
      date: "2023-11-15",
      type: "salon",
      industry: "beauty",
      age: "3",
      revenue: "2500000",
      location: "Bangalore"
    },
    {
      title: "Electronics Repair Shop in Mumbai",
      price: 1500000,
      snippet: "Established business with regular customers. Includes all tools and inventory.",
      source: "bizbazaar.com",
      date: "2023-12-05",
      type: "electronics repair",
      industry: "service",
      age: "7",
      revenue: "1800000",
      location: "Mumbai"
    },
    {
      title: "Profitable Gym in Hyderabad",
      price: 6500000,
      snippet: "2000 sqft fitness center with 300+ members. Includes all equipment.",
      source: "businessforsale.com",
      date: "2023-11-20",
      type: "gym",
      industry: "fitness",
      age: "4",
      revenue: "5000000",
      location: "Hyderabad"
    },
    {
      title: "Franchise Bakery in Pune",
      price: 3500000,
      snippet: "Popular bakery chain outlet with trained staff. Turnkey operation.",
      source: "bizbazaar.com",
      date: "2023-10-25",
      type: "bakery",
      industry: "food",
      age: "2",
      revenue: "3000000",
      location: "Pune"
    }
  ],
  commercial: [
    {
      title: "1500 sqft Retail Space in High Street, Bangalore",
      price: 25000000,
      snippet: "Ground floor with high footfall. Ideal for fashion or electronics store.",
      source: "commercialproperty.com",
      date: "2023-11-15",
      type: "retail",
      area: "1500",
      location: "Bangalore"
    },
    {
      title: "5000 sqft Office Space in Gurgaon",
      price: 35000000,
      snippet: "Grade A building with 24/7 power backup and security. Ready to occupy.",
      source: "commercialproperty.com",
      date: "2023-12-10",
      type: "office",
      area: "5000",
      location: "Gurgaon"
    },
    {
      title: "2000 sqft Medical Shop in Chennai",
      price: 18000000,
      snippet: "Prime location near hospital with existing pharmacy license.",
      source: "99acres.com",
      date: "2023-11-25",
      type: "retail",
      area: "2000",
      location: "Chennai"
    },
    {
      title: "10,000 sqft Warehouse in Noida",
      price: 45000000,
      snippet: "Industrial area with 24ft ceiling height and loading dock.",
      source: "magicbricks.com",
      date: "2023-10-30",
      type: "warehouse",
      area: "10000",
      location: "Noida"
    },
    {
      title: "800 sqft Co-Working Space in Mumbai",
      price: 15000000,
      snippet: "Fully furnished with meeting rooms and high-speed internet.",
      source: "commercialproperty.com",
      date: "2023-12-15",
      type: "office",
      area: "800",
      location: "Mumbai"
    }
  ],
  gold: [
    {
      title: "24K Gold Bar (100g)",
      price: 625000,
      snippet: "Hallmarked with certificate of authenticity from MMTC-PAMP.",
      source: "mmtcpamp.com",
      date: "2023-11-18",
      weight: "100",
      purity: "24",
      type: "bars",
      location: "Mumbai"
    },
    {
      title: "22K Gold Coin (50g)",
      price: 310000,
      snippet: "Lakshmi design from Tanishq with authenticity certificate.",
      source: "tanishq.co.in",
      date: "2023-12-05",
      weight: "50",
      purity: "22",
      type: "coins",
      location: "Delhi"
    },
    {
      title: "24K Gold Necklace Set (60g)",
      price: 375000,
      snippet: "Traditional design with matching earrings. BIS hallmarked.",
      source: "malabargold.com",
      date: "2023-11-25",
      weight: "60",
      purity: "24",
      type: "jewelry",
      location: "Bangalore"
    },
    {
      title: "18K Gold Bracelet (30g)",
      price: 135000,
      snippet: "Contemporary design from CaratLane. Comes with warranty card.",
      source: "caratlane.com",
      date: "2023-12-10",
      weight: "30",
      purity: "18",
      type: "jewelry",
      location: "Hyderabad"
    },
    {
      title: "24K Gold Sovereign Coins (5 coins)",
      price: 45000,
      snippet: "Set of 5 British era gold sovereign coins. Collector's item.",
      source: "coinbazaar.com",
      date: "2023-11-15",
      weight: "7.32",
      purity: "24",
      type: "coins",
      location: "Chennai"
    }
  ]
};

// Helper function to process search requests
const processSearchRequest = (req, res) => {
  const { type: rawType, location, ...queryParams } = req.query;
  // The explore pages send the category first ("type=car") and, for most categories, a sub-type
  // filter under the same name ("type=suv"). Express then hands over an array, which used to make
  // every such search fail with "Invalid category type". First value = category, second = filter.
  const typeList = [].concat(rawType || []);
  const type = typeList[0];
  if (typeList[1]) queryParams.type = typeList[1];

  // Validate required parameters
  if (!type) {
    return res.status(400).json({
      error: 'Type parameter is required',
      validTypes: Object.keys(MOCK_DATA).join(', ')
    });
  }

  // "custom" is a virtual type: the user typed their own search phrase, so we
  // search across every real category instead of a single bucket.
  if (type === 'custom') {
    return processCustomSearch(req, res, location, queryParams);
  }

  if (!MOCK_DATA[type]) {
    return res.status(404).json({
      error: 'Invalid category type',
      validTypes: Object.keys(MOCK_DATA).join(', ')
    });
  }
  
  try {
    // Filter results based on query parameters
    let results = MOCK_DATA[type].filter(item => {
      // Filter by location if specified
      if (location && item.location && 
          !item.location.toLowerCase().includes(location.toLowerCase())) {
        return false;
      }
      
      // Filter by other parameters
      for (const [key, value] of Object.entries(queryParams)) {
        if (value && item[key] && 
            !item[key].toString().toLowerCase().includes(value.toString().toLowerCase())) {
          return false;
        }
      }
      
      return true;
    });
    
    // Nothing matched the filters: offer other listings from the category, but mark them so the page
    // can say they are not matches (previously they were shown as if they matched).
    let closestMatch = false;
    if (results.length === 0) {
      results = MOCK_DATA[type].slice(0, 5);
      closestMatch = true;
    }
    // Format results for frontend
    const formattedResults = results.map(item => ({
      title: item.title,
      url: `https://www.${item.source}`,
      snippet: item.snippet,
      price: typeof item.price === 'number' ? `₹${item.price.toLocaleString('en-IN')}` : item.price,
      date: item.date,
      source: item.source,
      details: item.snippet,
      location: item.location,
      type: type,
      image: item.image || '',
      closestMatch
    }));
    
    res.json(formattedResults);
  } catch (error) {
    console.error('Search error:', error);
    res.status(500).json({
      error: 'Error processing search request',
      details: error.message
    });
  }
};

// Formats a single mock item into the shape the frontend expects.
const formatItem = (item, type) => ({
  title: item.title,
  url: `https://www.${item.source}`,
  snippet: item.snippet,
  price: typeof item.price === 'number' ? `₹${item.price.toLocaleString('en-IN')}` : item.price,
  date: item.date,
  source: item.source,
  details: item.snippet,
  location: item.location,
  type: type,
  image: item.image || ''
});

/**
 * Handles the "Custom (Type your own)" search option.
 * The user's phrase is matched against every mock listing and results are
 * ranked by relevance (title matches beat snippet matches).
 */
const processCustomSearch = (req, res, location, queryParams) => {
  const phrase = String((queryParams.query || queryParams.q || '')).trim().toLowerCase();

  if (!phrase) {
    return res.status(400).json({
      error: 'A search phrase is required for custom searches',
      hint: 'Send ?type=custom&query=<your search>'
    });
  }

  try {
    // Flatten every category into one searchable pool.
    const pool = [];
    Object.keys(MOCK_DATA).forEach((category) => {
      MOCK_DATA[category].forEach((item) => {
        pool.push({ item, category });
      });
    });

    const extraFilters = Object.entries(queryParams).filter(
      ([key]) => key !== 'query' && key !== 'q'
    );

    const scored = [];

    pool.forEach(({ item, category }) => {
      if (location && item.location &&
          !item.location.toLowerCase().includes(String(location).toLowerCase())) {
        return;
      }

      // Apply any additional filters (brand, model, ...) when the item has them.
      const matchesFilters = extraFilters.every(([key, value]) => {
        if (!value) return true;
        if (!item[key]) return false;
        return item[key].toString().toLowerCase().includes(String(value).toLowerCase());
      });
      if (!matchesFilters) return;

      const title = String(item.title || '').toLowerCase();
      const snippet = String(item.snippet || '').toLowerCase();

      let score = 0;
      if (title.includes(phrase)) score += 10;
      if (snippet.includes(phrase)) score += 4;
      if (category.includes(phrase)) score += 3;
      // Reward a tighter match (the phrase occupies more of the title).
      if (title.includes(phrase)) score += phrase.length / Math.max(title.length, 1);

      if (score > 0) scored.push({ item, category, score });
    });

    scored.sort((a, b) => b.score - a.score);

    const results = scored.slice(0, 10).map(({ item, category }) => formatItem(item, category));

    res.json(results);
  } catch (error) {
    console.error('Custom search error:', error);
    res.status(500).json({
      error: 'Error processing search request',
      details: error.message
    });
  }
};

// Search endpoints - both /api/search and /api/mock-search will work
app.get('/api/search', processSearchRequest);
app.get('/api/mock-search', processSearchRequest);

// Basic routes — all pages live in /public so there is a single source of truth.
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'Login.html'));
});

app.get('/WExplore', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'WExplore.html'));
});

app.get('/AExplore', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'AExplore.html'));
});

// Health check endpoint
app.get('/api/health', (req, res) => {
  res.json({ 
    status: 'API is running',
    mockDataCategories: Object.keys(MOCK_DATA),
    endpoints: {
      search: '/api/search',
      mockSearch: '/api/mock-search',
      health: '/api/health'
    }
  });
});

// Handle 404
app.use((req, res) => {
  res.status(404).json({ error: 'Endpoint not found' });
});

// Error handling middleware
app.use((err, req, res, next) => {
  console.error('Server error:', err);
  res.status(500).json({ 
    error: 'Internal server error',
    details: process.env.NODE_ENV === 'development' ? err.stack : undefined
  });
});

// Start server
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
  console.log(`Available mock data categories: ${Object.keys(MOCK_DATA).join(', ')}`);
});