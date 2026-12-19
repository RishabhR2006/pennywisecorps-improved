/* Login.html: page script (moved out of the HTML so the site can forbid inline scripts). */
const SUPABASE_URL = window.PW_CONFIG.SUPABASE_URL;
const SUPABASE_ANON_KEY = window.PW_CONFIG.SUPABASE_ANON_KEY;
// "var", not "const": supabase-js 2.x declares a global "var supabase" (the library); we replace it with the client.
  var supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// MUST match SignUp helper exactly (same domain, same casing rule)
const devEmailFromUsername = (u) => `${u.toLowerCase()}@gmail.com`;

// Respect reduced-motion preference by pausing the decorative background video.
if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const bg = document.getElementById('bg-video');
  if (bg) bg.pause();
}

// Already logged in on this browser? Skip the form.
// "Log out" links in the app point here with ?logout=1: end the session first, then stay on this page.
const loggingOut = new URLSearchParams(window.location.search).has("logout");
(loggingOut ? supabase.auth.signOut().catch(function () {}) : Promise.resolve()).then(function () {
  if (loggingOut) {
    PW.clearPrivateData();   // drafts, streaming picks, recent searches and the login, all gone from this browser
    history.replaceState(null, "", "Login.html");
    showMessage("You are logged out.", "success");
    return { data: null };
  }
  return supabase.auth.getSession();
}).then(({ data }) => {
  if (data && data.session) window.location.replace(PW.returnTarget());
});

if (!loggingOut && new URLSearchParams(window.location.search).get("next")) {
  showReturnNotice("Your login ran out. Log in and you go straight back to the page you were on.");
}
function showReturnNotice(text) {
  const m = document.getElementById("loginMessage");
  m.textContent = text;
  m.className = "form-message notice is-accent";
}

const loginForm = document.getElementById("loginForm");
const loginBtn = document.getElementById("loginBtn");
const signupBtn = document.getElementById("signupBtn");
const loginMessage = document.getElementById("loginMessage");

signupBtn.addEventListener("click", function () {
  window.location.href = 'SignUp.html';
});

document.getElementById("forgotLink").addEventListener("click", function (e) {
  e.preventDefault();
  PW.toastInfo("Password reset is not available yet, because PennyWise accounts do not use real email addresses. Write to pennywisecorps@gmail.com and we will help.", 7000);
});

function showMessage(text, kind) {
  loginMessage.textContent = text;
  loginMessage.style.display = "";
  loginMessage.className = "form-message notice " + (kind === "error" ? "is-danger" : "is-good");
}

loginForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  // Client-side validation before hitting the network.
  if (!PW.validateControl(document.getElementById("username")) ||
      !PW.validateControl(document.getElementById("password"))) {
    return;
  }

  const enteredUsername = document.getElementById("username").value.trim().toLowerCase();
  const enteredPassword = document.getElementById("password").value;

  const email = devEmailFromUsername(enteredUsername);

  PW.setLoading(loginBtn, true);
  loginMessage.style.display = "none";

  // Try sign-in and show the real error if it fails
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password: enteredPassword
  });

  if (error) {
    PW.setLoading(loginBtn, false);
    const msg = /invalid login credentials/i.test(error.message || "")
      ? "Wrong username or password."
      : (error.message || "Could not log in. Try again.");
    showMessage(msg, "error");
    PW.toastError(msg);
    return;
  }

  // "Remember me" unticked: forget this login when the browser is closed (see PW.applyRememberMe).
  try {
    if (document.getElementById("remember").checked) {
      localStorage.removeItem("pw_forget_on_close");
    } else {
      localStorage.setItem("pw_forget_on_close", "1");
      sessionStorage.setItem("pw_session_alive", "1");
    }
  } catch (e) { /* storage blocked: default behaviour (stay logged in) */ }

  const target = PW.returnTarget();
  PW.setDone(loginBtn, "Logged in", 3000);
  showMessage(target === "dashboard.html" ? "Logged in. Opening your overview..." : "Logged in. Taking you back to where you were...", "success");

  setTimeout(() => { window.location.href = target; }, 900);
});
