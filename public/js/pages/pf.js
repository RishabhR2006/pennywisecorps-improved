/* pf.html: page script (moved out of the HTML so the site can forbid inline scripts). */
    // Supabase Configuration
    const SUPABASE_URL = window.PW_CONFIG.SUPABASE_URL;
    const SUPABASE_ANON_KEY = window.PW_CONFIG.SUPABASE_ANON_KEY;
    // "var", not "const": supabase-js 2.x declares a global "var supabase" (the library); we replace it with the client.
var supabase = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

    let userId = null;

    // --- Supabase Data Loading ---
    async function loadProfileData() {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) {
            PW.toLogin();
            return;
        }
        userId = user.id;

        // Fetch name, salary, and PFP from the 'profiles' table
        const { data: profile, error } = await supabase
            .from('profiles')
            .select('first_name, salary, avatar_base64')
            .eq('id', userId)
            .maybeSingle();

        if (error && error.code !== 'PGRST116') {
            console.error("Error loading profile:", error.message);
            PW.toastError('Error loading profile data.');
            return;
        }

        const profilePicture = document.getElementById('profile-picture');
        const nameDisplay = document.getElementById('name-display');
        const salaryInput = document.getElementById('salary');

        // Set Name
        nameDisplay.textContent = profile?.first_name || 'User';

        // Set Salary
        salaryInput.value = profile?.salary ?? '';

        // Display profile picture
        if (profile?.avatar_base64 && profile.avatar_base64 !== 'PFP.png') {
            profilePicture.src = profile.avatar_base64;
        } else {
            profilePicture.src = 'PFP.png'; // Fallback to default
        }
        const navPic = document.getElementById('profilePicture');
        if (navPic) navPic.src = profilePicture.src;
    }

    // --- Supabase Data Saving (Salary) ---
    async function saveSalary(newSalary) {
        if (!userId) {
            PW.toastError("User not authenticated.");
            return;
        }

        const value = parseFloat(newSalary);
        if (!isFinite(value) || value < 0) {
            PW.toastError('Enter an amount of zero or more.');
            return;
        }

        const { error } = await supabase
            .from('profiles')
            .upsert({ id: userId, salary: value }, { onConflict: 'id' });

        if (error) {
            console.error("Error saving salary:", error.message);
            PW.toastError('Could not save it. Try again.');
        } else {
            PW.toastSuccess('Monthly amount saved.');
        }
    }

    // --- Supabase Data Saving (Profile Picture) ---
    async function saveProfilePicture(base64Image) {
        if (!userId) {
            PW.toastError("User not authenticated.");
            return;
        }

        const { error } = await supabase
            .from('profiles')
            .upsert({ id: userId, avatar_base64: base64Image }, { onConflict: 'id' });

        if (error) {
            console.error("Error saving PFP:", error.message);
            PW.toastError('Could not save your photo. Try again.');
        } else {
            PW.toastSuccess('Photo saved.');
        }
    }

    // --- Event Listeners ---
    document.addEventListener('DOMContentLoaded', function() {
        const profilePicture = document.getElementById('profile-picture');
        const profileUpload = document.getElementById('profile-upload');
        const salaryInput = document.getElementById('salary');
        const continueBtn = document.getElementById('continue-btn');
        const pictureContainer = document.getElementById('profile-picture-container');

        // Handle profile picture upload
        profileUpload.addEventListener('change', function(e) {
            const file = e.target.files[0];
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

            PW.resizeImageFile(file).then(async function (small) {
                profilePicture.src = small;
                const navPic = document.getElementById('profilePicture');
                if (navPic) navPic.src = small;
                await saveProfilePicture(small);
            }).catch(function (err) {
                PW.toastError(err.message);
                e.target.value = '';
            });
        });

        // Save salary when changed
        salaryInput.addEventListener('change', function() {
            if (!PW.validateControl(this)) return;
            saveSalary(this.value);
        });

        // Continue button
        continueBtn.addEventListener('click', function() {
            window.location.href = 'dashboard.html';
        });

        // Click / keyboard activation for the profile picture upload
        pictureContainer.addEventListener('click', function() {
            profileUpload.click();
        });

        // Load initial data
        loadProfileData();
    });
