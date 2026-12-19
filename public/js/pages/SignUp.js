/* SignUp.html: page script (moved out of the HTML so the site can forbid inline scripts). */
const SUPABASE_URL = window.PW_CONFIG.SUPABASE_URL;
const SUPABASE_ANON_KEY = window.PW_CONFIG.SUPABASE_ANON_KEY;
// "var", not "const": supabase-js 2.x declares a global "var supabase" (the library); we replace it with the client.
  var supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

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

// The privacy-notice box (PW.validateControl knows a checkbox counts only when ticked).
const agreeBox = document.getElementById("agree");
function checkAgree() { return PW.validateControl(agreeBox); }
agreeBox.addEventListener("change", checkAgree);

// Turns what Supabase says into words a person can act on.
function friendlySignUpError(text) {
  if (/already registered|already been registered|already exists/i.test(text)) {
    return "An account with this email already exists. Log in instead, or use \"Forgot password?\" on the log-in page.";
  }
  // The database refuses a second account with the same username (profiles.username is unique).
  if (/database error saving new user|duplicate key|profiles_username_key/i.test(text)) {
    return "That username is taken. Pick another one.";
  }
  if (/rate limit|too many/i.test(text)) return "Too many sign-ups from here just now. Try again in a little while.";
  if (/password/i.test(text) && /weak|short|characters|pwned|leaked/i.test(text)) {
    return "Pick a stronger password: " + text;
  }
  if (/invalid/i.test(text) && /email/i.test(text)) return "That email address does not look right. Check it and try again.";
  return text || "Could not create the account. Try again.";
}

document.getElementById("signupForm").addEventListener("submit", async (event) => {
  event.preventDefault();

  const ids = ["first", "last", "username", "email", "password"];
  let valid = true;
  ids.forEach(function (id) {
    if (!PW.validateControl(document.getElementById(id))) valid = false;
  });
  if (!checkAgree()) valid = false;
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
  const email     = document.getElementById("email").value.trim().toLowerCase();
  const password  = pw;

  PW.setLoading(signupBtn, true);
  signupMessage.style.display = "none";

  // --- 1) Create the account. The profile row (name, username) is made by the database itself
  //        (trigger handle_new_user in supabase/schema.sql), so it exists even before the email is confirmed.
  //        The confirmation link brings the person back to the log-in page, which logs them straight in.
  const { data, error } = await supabase.auth.signUp({
    email, password,
    options: {
      data: { first_name: firstName, last_name: lastName, username },
      emailRedirectTo: new URL("Login.html", window.location.href).href
    }
  });

  if (error) {
    PW.setLoading(signupBtn, false);
    const msg = friendlySignUpError(error.message || "");
    showMessage(msg, "error");
    PW.toastError(msg);
    return;
  }

  // --- 2a) The project asks for email confirmation: no session yet. Say where the link went.
  //         (For an email that already has an account, Supabase answers the same way on purpose, so nobody can
  //         find out which emails are registered. That person simply gets no new link and can log in.)
  if (!data.session) {
    PW.setDone(signupBtn, "Check your email", 6000);
    showMessage("Almost done. We sent a link to " + email + ". Open it to confirm your email, then you are logged in. " +
                "No email after a few minutes? Check your spam folder.", "success");
    document.getElementById("signupForm").reset();
    return;
  }

  // --- 2b) No confirmation needed: logged in already. Make sure the profile row has the details.
  const user = data.user;
  const { error: profileErr } = await supabase.from('profiles').upsert({
    id: user.id,
    username,
    first_name: firstName,
    last_name: lastName
  }, { onConflict: 'id' });

  if (profileErr) {
    PW.setLoading(signupBtn, false);
    showMessage("Your account was made, but the profile did not save: " + profileErr.message + ". Log in and fill it in on the Profile page.", "error");
    PW.toastError("The profile did not save.");
    return;
  }

  PW.setDone(signupBtn, "Account created", 3000);
  showMessage("Account created. Opening your profile...", "success");
  setTimeout(function () { window.location.href = "profile.html"; }, 900);
});
