/* Login.html: page script (moved out of the HTML so the site can forbid inline scripts). */
const SUPABASE_URL = window.PW_CONFIG.SUPABASE_URL;
const SUPABASE_ANON_KEY = window.PW_CONFIG.SUPABASE_ANON_KEY;
// "var", not "const": supabase-js 2.x declares a global "var supabase" (the library); we replace it with the client.
  var supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Accounts made before December 2026 signed in with a username, which was stored as "<username>@gmail.com".
// A name without "@" still finds such an account, so its owner can log in and add a real email on the Profile page.
// Everything else is a real email address.
const legacyEmail = (u) => `${u.toLowerCase()}@gmail.com`;
const emailFromInput = (v) => (v.includes("@") ? v : legacyEmail(v));

// Already logged in on this browser? Skip the form.
// "Log out" links in the app point here with ?logout=1: end the session first, then stay on this page.
const loggingOut = new URLSearchParams(window.location.search).has("logout");
(loggingOut ? supabase.auth.signOut().catch(function () {}) : Promise.resolve()).then(function () {
  if (loggingOut) {
    PW.clearPrivateData();   // drafts, streaming picks, recent searches and the login, all gone from this browser
    try { localStorage.removeItem("pennywise_had_login"); } catch (e) { /* ignore */ }
    history.replaceState(null, "", "Login.html");
    showMessage("You are logged out.", "success");
    return { data: null };
  }
  return supabase.auth.getSession();
}).then(({ data }) => {
  if (data && data.session) window.location.replace(PW.returnTarget());
});

if (!loggingOut && new URLSearchParams(window.location.search).get("next")) {
  // "Ran out" only where someone has logged in on this device before; a first visit just asks to log in.
  let hadLogin = false;
  try { hadLogin = localStorage.getItem("pennywise_had_login") === "1"; } catch (e) { hadLogin = false; }
  showReturnNotice(hadLogin
    ? "Your login ran out. Log in and you go straight back to the page you were on."
    : "Log in first, then you go straight on to the page you opened.");
}

// Arrivals from elsewhere: a deleted account, or a link from one of our emails that did not work.
(function () {
  const q = new URLSearchParams(window.location.search);
  const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  if (q.has("deleted")) {
    history.replaceState(null, "", "Login.html");
    showReturnNotice("Your account and everything in it has been deleted from PennyWise.");
  } else if (hash.get("error") || hash.get("error_code")) {
    history.replaceState(null, "", "Login.html");
    showReturnNotice(/expired/i.test(hash.get("error_code") + " " + hash.get("error_description"))
      ? "That link has expired or was already used. Log in, or ask for a new link."
      : "That link did not work. Log in, or ask for a new link.");
  }
})();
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

  const entered = document.getElementById("username").value.trim().toLowerCase();
  const enteredPassword = document.getElementById("password").value;

  const email = emailFromInput(entered);

  PW.setLoading(loginBtn, true);
  loginMessage.style.display = "none";

  // Try sign-in and show the real error if it fails
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password: enteredPassword
  });

  if (error) {
    PW.setLoading(loginBtn, false);
    const text = error.message || "";
    const msg = /invalid login credentials/i.test(text)
      ? (entered.indexOf("@") < 0 ? "Wrong username or password. If you signed up with an email address, log in with that instead." : "Wrong email or password.")
      : /email not confirmed/i.test(text)
        ? "Confirm your email first: open the link we sent when you signed up (check spam too)."
        : /rate limit|too many/i.test(text)
          ? "Too many tries. Wait a few minutes and try again."
          : (text || "Could not log in. Try again.");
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

  // Remembered so a later expired login can be told apart from a first visit (not personal: just "yes").
  try { localStorage.setItem("pennywise_had_login", "1"); } catch (e) { /* storage blocked */ }

  const target = PW.returnTarget();
  PW.setDone(loginBtn, "Logged in", 3000);
  showMessage(target === "dashboard.html" ? "Logged in. Opening your overview..." : "Logged in. Taking you back to where you were...", "success");

  setTimeout(() => { window.location.href = target; }, 900);
});
