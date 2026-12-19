/* About.html: page script (moved out of the HTML so the site can forbid inline scripts). */
// Supabase Configuration (Centralized)
const SUPABASE_URL = window.PW_CONFIG.SUPABASE_URL;
const SUPABASE_ANON_KEY = window.PW_CONFIG.SUPABASE_ANON_KEY;
// "var", not "const": supabase-js 2.x declares a global "var supabase" (the library); we replace it with the client.
var supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

/**
 * Fetches user data, updates the navbar, initializes dropdowns/logout, and checks authentication.
 */
async function initializeGlobalNavigation() {
    const profilePicEl = document.getElementById('profilePicture');
    const plusButton = document.querySelector('.plus-button');
    const profileDropdown = document.querySelector('.profile-dropdown');
    const logoutLink = document.getElementById('logoutLink');
    const nameDisplayEl = document.getElementById('First');

    const { data: { user } } = await supabase.auth.getUser();

    // 1. AUTHENTICATION CHECK (About.html does not require redirection, only checks if logged in)
    if (!user) {
        if (profilePicEl) profilePicEl.src = 'PFP.png';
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
}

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

document.addEventListener("DOMContentLoaded", function () {
    initializeGlobalNavigation();

});
