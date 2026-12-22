/* profile.html: page script (moved out of the HTML so the site can forbid inline scripts). */
const SUPABASE_URL = window.PW_CONFIG.SUPABASE_URL;
const SUPABASE_ANON_KEY = window.PW_CONFIG.SUPABASE_ANON_KEY;
// "var", not "const": supabase-js 2.x declares a global "var supabase" (the library); we replace it with the client.
  var supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// === Init: check if user logged in, then load profile ===
async function init() {
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    PW.toLogin();
    return;
  }

  // Load profile from DB
  const { data: profile, error } = await supabase
    .from('profiles')
    .select('first_name, username, gender, dob, occupation, organization, salary, avatar_base64')
    .eq('id', user.id)
    .maybeSingle();

  if (error && error.code !== 'PGRST116') { // PGRST116 means no rows found (new user)
    console.error("Error loading profile:", error.message);
  }

  if (profile) {
    // Prefill fields if data exists
    if (profile.gender) {
      const genderEl = document.querySelector('input[name="gender"][value="' + CSS.escape(profile.gender) + '"]');
      if (genderEl) genderEl.checked = true;
    }
    if (profile.dob) document.getElementById("dob").value = profile.dob;
    if (profile.occupation) document.getElementById("occupation").value = profile.occupation;
    if (profile.organization) document.getElementById("organization").value = profile.organization;
    if (profile.salary) document.getElementById("salary").value = profile.salary;

    // Update PFP only if a valid base64 string exists (not the default 'PFP.png')
    if (profile.avatar_base64 && profile.avatar_base64 !== 'PFP.png') {
      document.getElementById("profile-picture").src = profile.avatar_base64;
    }

    // Set greeting from DB data
    if (profile.first_name) {
      document.getElementById("greeting").textContent = 'Hi, ' + profile.first_name;
    } else if (profile.username) {
      document.getElementById("greeting").textContent = 'Hi, ' + profile.username;
    }
  } else {
      // Fallback for a new user who just signed up but has no full profile data yet
      document.getElementById("greeting").textContent = 'Welcome to PennyWise';
  }
}

// === Avatar upload ===
const profileUpload = document.getElementById('profile-upload');
const profilePicture = document.getElementById('profile-picture');

document.getElementById('profile-picture-container')
  .addEventListener('click', () => profileUpload.click());

profileUpload.addEventListener('change', async (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;

  if (!file.type.match('image.*')) {
    PW.toastWarning('Choose an image file, such as a JPEG or PNG.');
    e.target.value = '';
    return;
  }
  if (file.size > 15 * 1024 * 1024) {
    PW.toastWarning('Please choose an image smaller than 15 MB.');
    e.target.value = '';
    return;
  }

  let base64;
  try {
    base64 = await PW.resizeImageFile(file);
  } catch (err) {
    PW.toastError(err.message);
    e.target.value = '';
    return;
  }
  profilePicture.src = base64;

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;

  const { error } = await supabase
    .from('profiles')
    .upsert({ id: user.id, avatar_base64: base64 }, { onConflict: 'id' });

  if (error) {
    PW.toastError("Error saving avatar: " + error.message);
  } else {
    PW.toastSuccess('Photo saved.');
  }
});

// === Continue button (save profile) ===
document.getElementById('profileForm').addEventListener('submit', async (e) => {
  e.preventDefault();

  const btn = document.getElementById('continue-btn');

  const gender       = document.querySelector('input[name="gender"]:checked')?.value;
  const dob          = document.getElementById('dob').value;
  const occupation   = document.getElementById('occupation').value.trim();
  const organization = document.getElementById('organization').value.trim();
  const salaryRaw    = document.getElementById('salary').value;
  const salary       = Number(salaryRaw);

  const controls = [
    document.getElementById('salary')
  ];
  const valid = controls.map(PW.validateControl).every(Boolean);

  if (!valid || !salary || salary <= 0) {
    PW.toastWarning('Check the highlighted fields.');
    return;
  }

  // Check if the source is the default image, if so, save the default string.
  // Otherwise, save the base64 data.
  const currentSrc   = document.getElementById('profile-picture').src;
  const avatarBase64 = currentSrc.includes('PFP.png') ? 'PFP.png' : currentSrc;

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    PW.toLogin();
    return;
  }

  PW.setLoading(btn, true);

  // Note: We use upsert here to ensure we don't accidentally overwrite first_name/last_name from signup
  const { error } = await supabase.from('profiles').upsert({
    id: user.id,
    gender: gender || null, dob: dob || null, occupation: occupation || null, organization: organization || null, salary,
    avatar_base64: avatarBase64
  }, { onConflict: 'id' }); // onConflict: 'id' ensures it updates the existing row

  PW.setLoading(btn, false);

  if (error) {
    PW.toastError("Error saving profile: " + error.message);
    return;
  }

  PW.toastSuccess('Profile saved.');
  setTimeout(function () { window.location.href = "dashboard.html"; }, 600);
});

// Turn the DOB field into a date picker. If the picker library failed to load (it comes from a CDN),
// fall back to the browser's own date input so the form can still be completed.
if (window.flatpickr) {
  flatpickr("#dob", {
    dateFormat: "Y-m-d",   // matches the placeholder YYYY-MM-DD
    maxDate: "today",      // no future DOBs
    disableMobile: true,   // force Flatpickr on mobile (not native picker)
    allowInput: false,     // keep it picker-only; the input is readonly
    locale: document.documentElement.lang === 'hi' ? {
      weekdays: { shorthand: ['रवि', 'सोम', 'मंगल', 'बुध', 'गुरु', 'शुक्र', 'शनि'], longhand: ['रविवार', 'सोमवार', 'मंगलवार', 'बुधवार', 'गुरुवार', 'शुक्रवार', 'शनिवार'] },
      months: { shorthand: ['जन॰', 'फ़र॰', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अग॰', 'सित॰', 'अक्टू॰', 'नव॰', 'दिस॰'],
                longhand: ['जनवरी', 'फ़रवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'] }
    } : 'default',
    onReady: function (sel, str, fp) {
      // a list of years beside the month: nobody should tap back month by month to the year they were born
      const typed = fp.currentYearElement, years = document.createElement('select'), now = new Date().getFullYear();
      years.className = 'flatpickr-monthDropdown-months dob-years';
      years.setAttribute('aria-label', 'Year');
      for (let y = now; y >= now - 100; y--) years.add(new Option(String(y), String(y)));
      years.addEventListener('change', function () { fp.changeYear(Number(years.value)); });
      typed.parentNode.hidden = true;
      typed.parentNode.insertAdjacentElement('afterend', years);
      fp._years = years;
      if (!sel.length) fp.jumpToDate(new Date(now - 20, 0, 1));
      years.value = String(fp.currentYear);
    },
    onOpen: function (sel, str, fp) { fp._years.value = String(fp.currentYear); },
    onMonthChange: function (sel, str, fp) { if (fp._years) fp._years.value = String(fp.currentYear); },
    onYearChange: function (sel, str, fp) { if (fp._years) fp._years.value = String(fp.currentYear); }
  });
} else {
  const dobInput = document.getElementById('dob');
  dobInput.removeAttribute('readonly');
  dobInput.type = 'date';
  dobInput.max = (function (d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); })(new Date()); // today's date where the person is, not in UTC
}

document.addEventListener('DOMContentLoaded', init);
