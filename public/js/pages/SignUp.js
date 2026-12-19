/* SignUp.html: page script (moved out of the HTML so the site can forbid inline scripts). */
const SUPABASE_URL = window.PW_CONFIG.SUPABASE_URL;
const SUPABASE_ANON_KEY = window.PW_CONFIG.SUPABASE_ANON_KEY;
// "var", not "const": supabase-js 2.x declares a global "var supabase" (the library); we replace it with the client.
  var supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// use a domain Supabase accepts
const devEmailFromUsername = (u) => `${u.toLowerCase()}@gmail.com`;

// Respect reduced-motion preference by pausing the decorative background video.
if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const bg = document.getElementById('bg-video');
  if (bg) bg.pause();
}

const signupBtn = document.getElementById("signupBtn");
const loginBtn = document.getElementById("loginBtn");
const signupMessage = document.getElementById("signupMessage");

loginBtn.addEventListener("click", function () {
  window.location.href = 'Login.html';
});

// Live password strength hints
const passwordInput = document.getElementById("password");
const rules = {
  length: document.querySelector('[data-rule="length"]'),
  case: document.querySelector('[data-rule="case"]'),
  number: document.querySelector('[data-rule="number"]'),
};

passwordInput.addEventListener("input", function () {
  const v = passwordInput.value;
  toggleRule(rules.length, v.length >= 8);
  toggleRule(rules.case, /[a-z]/.test(v) && /[A-Z]/.test(v));
  toggleRule(rules.number, /\d/.test(v));
});

function toggleRule(el, met) {
  if (!el) return;
  el.classList.toggle("is-met", met);
  const icon = el.querySelector("i");
  if (icon) {
    icon.classList.toggle("fa-circle", !met);
    icon.classList.toggle("fa-check-circle", met);
  }
}

function showMessage(text, kind) {
  signupMessage.textContent = text;
  signupMessage.style.display = "";
  signupMessage.className = "form-message notice " + (kind === "error" ? "is-danger" : "is-good");
}

document.getElementById("signupForm").addEventListener("submit", async (event) => {
  event.preventDefault();

  const ids = ["first", "last", "username", "password"];
  let valid = true;
  ids.forEach(function (id) {
    if (!PW.validateControl(document.getElementById(id))) valid = false;
  });
  if (!valid) return;

  const pw = document.getElementById("password").value;
  if (pw.length < 8 || !/[a-z]/.test(pw) || !/[A-Z]/.test(pw) || !/\d/.test(pw)) {
    showMessage("Password needs at least 8 characters, upper and lower case letters, and a number.", "error");
    document.getElementById("password").focus();
    return;
  }

  const firstName = document.getElementById("first").value.trim();
  const lastName  = document.getElementById("last").value.trim();
  const username  = document.getElementById("username").value.trim();
  const password  = document.getElementById("password").value;
  const email     = devEmailFromUsername(username);

  let user;

  PW.setLoading(signupBtn, true);
  signupMessage.style.display = "none";

  // --- 1) Create the Auth user ---
  const { data: signUpData, error: signUpError } = await supabase.auth.signUp({
    email, password,
    options: { data: { first_name: firstName, last_name: lastName, username } }
  });

  if (signUpError) {
    PW.setLoading(signupBtn, false);
    const msg = /already registered|already been registered|exists/i.test(signUpError.message)
      ? "That username is already taken. Try another one, or log in."
      : signUpError.message;
    showMessage(msg, "error");
    PW.toastError(msg);
    return;
  }

  // Writes to the database need a logged-in session (Row Level Security), not just a user object:
  // signUp returns a user but no session when the project asks for email confirmation.
  user = signUpData.session ? signUpData.user : null;
  if (!user) {
    // --- 2) Try to log in so the profile can be saved ---
    const { data: loginData, error: loginErr } = await supabase.auth.signInWithPassword({ email, password });
    if (loginErr) {
      PW.setLoading(signupBtn, false);
      const msg = /confirm/i.test(loginErr.message)
        ? "Your account was created, but this site's database still asks for email confirmation. Ask the site owner to turn off \"Confirm email\" in Supabase, then log in."
        : loginErr.message;
      showMessage(msg, "error");
      PW.toastError(msg);
      return;
    }
    user = loginData.session ? loginData.user : null;
  }

  if (!user) {
    PW.setLoading(signupBtn, false);
    showMessage("Failed to establish a session after sign up.", "error");
    PW.toastError("Failed to establish a session after sign up.");
    return;
  }

  // --- 3) UPSERT the profile row (update if exists, insert if new) ---
  const { error: profileErr } = await supabase.from('profiles').upsert({
    id: user.id,
    username,
    first_name: firstName,
    last_name: lastName
  }, { onConflict: 'id' }); // Use upsert with onConflict

  if (profileErr) {
    PW.setLoading(signupBtn, false);
    showMessage("Profile save failed: " + profileErr.message, "error");
    PW.toastError("Profile save failed: " + profileErr.message);
    return;
  }

  PW.setDone(signupBtn, "Account created", 3000);
  showMessage("Account created. Opening your profile...", "success");
  
  // 4) Redirect
  setTimeout(function () { window.location.href = "profile.html"; }, 900);
});
