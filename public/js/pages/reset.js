/* reset.html: forgotten password.
   Step 1 asks Supabase to email a reset link. The link comes back to this page with a one-time login in the
   address (#access_token=...&type=recovery); supabase-js reads it and reports PASSWORD_RECOVERY, and step 2 lets
   the person choose a new password. */
const SUPABASE_URL = window.PW_CONFIG.SUPABASE_URL;
const SUPABASE_ANON_KEY = window.PW_CONFIG.SUPABASE_ANON_KEY;

// Read the address before supabase-js tidies it away.
const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
const cameFromLink = hashParams.get("type") === "recovery" || hashParams.has("access_token");
const linkError = hashParams.get("error_code") || hashParams.get("error");
const linkErrorText = (hashParams.get("error_description") || "").replace(/\+/g, " ");

// "var", not "const": supabase-js 2.x declares a global "var supabase" (the library); we replace it with the client.
var supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

const requestStep = document.getElementById("requestStep");
const newStep = document.getElementById("newStep");
const requestMessage = document.getElementById("requestMessage");
const newMessage = document.getElementById("newMessage");

function show(el, text, kind) {
  el.textContent = text;
  el.style.display = "";
  el.className = "form-message notice " + (kind === "error" ? "is-danger" : kind === "info" ? "is-accent" : "is-good");
}

let inRecovery = false;
function openNewPasswordStep(session) {
  if (inRecovery) return;
  inRecovery = true;
  requestStep.hidden = true;
  newStep.hidden = false;
  // Lets password managers save the new password under the right account.
  if (session && session.user && session.user.email) document.getElementById("accountEmail").value = session.user.email;
  try { history.replaceState(null, "", window.location.pathname); } catch (e) { /* ignore */ }
  setTimeout(function () { document.getElementById("password").focus(); }, 50);
}

supabase.auth.onAuthStateChange(function (event, session) {
  if (event === "PASSWORD_RECOVERY") openNewPasswordStep(session);
  // Some browsers report the link's login as INITIAL_SESSION / SIGNED_IN instead; the address said "recovery".
  else if (cameFromLink && session && (event === "INITIAL_SESSION" || event === "SIGNED_IN")) openNewPasswordStep(session);
});

if (linkError) {
  try { history.replaceState(null, "", window.location.pathname); } catch (e) { /* ignore */ }
  show(requestMessage, /expired|invalid/i.test(linkError + " " + linkErrorText)
    ? "That link has expired or was already used. Links work once, for one hour. Ask for a new one below."
    : "That link did not work. Ask for a new one below.", "error");
} else if (cameFromLink) {
  // The link carried a login but supabase-js did not accept it within a few seconds.
  setTimeout(function () {
    if (!inRecovery) show(requestMessage, "That link did not work. It may have expired. Ask for a new one below.", "error");
  }, 6000);
}

/* ---------------------------------------------------------------- Step 1: send the link */
const requestBtn = document.getElementById("requestBtn");
document.getElementById("requestForm").addEventListener("submit", async function (event) {
  event.preventDefault();
  const input = document.getElementById("email");
  const raw = input.value.trim();
  if (raw && raw.indexOf("@") === -1) {
    show(requestMessage, "Enter the email of your account. An account made with only a username cannot get emails: " +
      "log in with the username, then add your email on the Profile page.", "error");
    return;
  }
  if (!PW.validateControl(input)) return;
  const email = raw.toLowerCase();

  PW.setLoading(requestBtn, true);
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: new URL("reset.html", window.location.href).href
  });
  PW.setLoading(requestBtn, false);

  if (error) {
    const t = error.message || "";
    const msg = /rate limit|too many|security purposes/i.test(t)
      ? "Too many reset emails were asked for just now. Wait a while and try again."
      : /not authorized|not allowed/i.test(t)
        ? "Reset emails are not switched on for this site yet. Write to pennywisecorps@gmail.com and we will help."
        : /is invalid/i.test(t)
          ? "Mail cannot be delivered to that address. Check it for typos."
          : (t || "Could not send the link. Try again.");
    show(requestMessage, msg, "error");
    PW.toastError(msg);
    return;
  }
  // Same answer whether or not the email has an account, so nobody can use this page to find out who uses PennyWise.
  PW.setDone(requestBtn, "Link sent", 4000);
  show(requestMessage, "If " + email + " has a PennyWise account, a reset link is on its way. It works once, for one hour. " +
    "Check your spam folder if it does not arrive.", "success");
});

/* ---------------------------------------------------------------- Step 2: the new password */
const passwordInput = document.getElementById("password");
const rules = {
  length: document.querySelector('[data-rule="length"]'),
  case: document.querySelector('[data-rule="case"]'),
  number: document.querySelector('[data-rule="number"]')
};
function toggleRule(el, met) {
  if (!el) return;
  el.classList.toggle("is-met", met);
  const icon = el.querySelector("i");
  if (icon) { icon.classList.toggle("fa-circle", !met); icon.classList.toggle("fa-check-circle", met); }
}
passwordInput.addEventListener("input", function () {
  const v = passwordInput.value;
  toggleRule(rules.length, v.length >= 8);
  toggleRule(rules.case, /[a-z]/.test(v) && /[A-Z]/.test(v));
  toggleRule(rules.number, /\d/.test(v));
});

const newBtn = document.getElementById("newBtn");
document.getElementById("newForm").addEventListener("submit", async function (event) {
  event.preventDefault();
  const p1 = document.getElementById("password");
  const p2 = document.getElementById("password2");
  if (!PW.validateControl(p1) || !PW.validateControl(p2)) return;
  const pw = p1.value;
  if (pw.length < 8 || !/[a-z]/.test(pw) || !/[A-Z]/.test(pw) || !/\d/.test(pw)) {
    show(newMessage, "Password needs at least 8 characters, upper and lower case letters, and a number.", "error");
    p1.focus();
    return;
  }
  if (pw !== p2.value) {
    show(newMessage, "The two passwords are not the same.", "error");
    p2.focus();
    return;
  }

  PW.setLoading(newBtn, true);
  const { error } = await supabase.auth.updateUser({ password: pw });
  if (error) {
    PW.setLoading(newBtn, false);
    const t = error.message || "";
    const msg = /different from the old/i.test(t)
      ? "That is your current password. Pick a new one."
      : /session|jwt|expired|not logged in|missing/i.test(t)
        ? "The reset link has run out. Ask for a new one."
        : (t || "Could not save the password. Try again.");
    show(newMessage, msg, "error");
    PW.toastError(msg);
    return;
  }
  PW.setDone(newBtn, "Password saved", 3000);
  show(newMessage, "Your new password is saved. Opening your overview...", "success");
  setTimeout(function () { window.location.href = "dashboard.html"; }, 1000);
});
