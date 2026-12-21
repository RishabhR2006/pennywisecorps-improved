package com.pennywisecorps.app;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.ColorStateList;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.SystemClock;
import android.speech.RecognizerIntent;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.WebView;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;

import androidx.activity.result.ActivityResult;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.ArrayList;

/**
 * The phone app's own extras that the website does not need.
 *
 * App lock      lockStatus()            { available, enabled }: available when the phone has a screen lock
 *               setLock({ enabled })    asks for the fingerprint, face or phone PIN first, then turns the lock on or off
 *               With the lock on, PennyWise asks for it when the app starts and when it comes back after a minute
 *               or more away. The app is also hidden from screenshots and from the recent-apps screen
 *               (FLAG_SECURE). PennyWise never sees the fingerprint or PIN: Android checks them.
 * Shortcuts     takeLaunchAction()      { action: "quick" | "pay" | "spending" | "sms" | "" }, once: which home-screen
 *               shortcut (long-press the app icon) opened the app (res/xml/shortcuts.xml), or "sms" when it was
 *               the "new bank payment" notification (SmsReceiver).
 * Voice         voiceStatus()           { available }: the phone has voice typing (Google's, or another app's)
 *               listen({ lang, prompt }) { text }: opens the phone's voice typing and gives back the words it heard.
 *               PennyWise never records anything itself and needs no microphone permission: the voice typing app
 *               listens (on the phone when it can, PREFER_OFFLINE) and hands back only the words. Rejects with
 *               CANCELLED when the person closes it, NO_VOICE when the phone has none.
 * Widget        setWidget({ title, value, sub, scan, add, lockedSub, staleSub }) the home-screen widget's text
 *               (TodayWidget), worked out by the Overview; clearWidget() at log-out.
 */
@CapacitorPlugin(name = "PennyWiseApp")
public class PennyWiseAppPlugin extends Plugin {

    private static final String PREFS = "pennywise_app";
    private static final String KEY_LOCK = "lock_enabled";
    private static final long AWAY_MS = 60_000L;               // away for a minute or more: ask again
    private static final int AUTH = BiometricManager.Authenticators.BIOMETRIC_WEAK
            | BiometricManager.Authenticators.DEVICE_CREDENTIAL;

    private static volatile boolean lockedNow = false;

    private SharedPreferences prefs;
    private boolean authenticating = false;
    private long stoppedAt = 0L;
    private FrameLayout cover = null;
    private String launchAction = "";

    /** MainActivity asks this so the Back button cannot go to pages behind the lock. */
    static boolean isLocked() {
        return lockedNow;
    }

    @Override
    public void load() {
        prefs = getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        readAction(getActivity().getIntent());
        if (lockEnabled()) {
            secure(true);
            showCover();
            lockedNow = true;
        }
    }

    // ------------------------------------------------------------------ shortcuts

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        readAction(intent);
    }

    private void readAction(Intent intent) {
        if (intent == null || intent.getAction() == null) return;
        String a = intent.getAction();
        String pkg = getContext().getPackageName();
        if (a.equals(pkg + ".QUICK")) launchAction = "quick";
        else if (a.equals(pkg + ".PAY")) launchAction = "pay";
        else if (a.equals(pkg + ".SPENDING")) launchAction = "spending";
        else if (a.equals(pkg + ".SCAN")) launchAction = "scan";        // the widget's Scan & pay
        else if (a.equals(pkg + ".SMS")) launchAction = "sms";          // the "new bank payment" notification
    }

    @PluginMethod
    public void takeLaunchAction(PluginCall call) {
        JSObject out = new JSObject();
        out.put("action", launchAction);
        launchAction = "";
        call.resolve(out);
    }

    // ------------------------------------------------------------------ home-screen widget

    private static String clip(String s, int max) {
        if (s == null) return "";
        s = s.trim();
        return s.length() > max ? s.substring(0, max) : s;
    }

    @PluginMethod
    public void setWidget(PluginCall call) {
        SharedPreferences.Editor e = getContext().getSharedPreferences(TodayWidget.PREFS, Context.MODE_PRIVATE).edit();
        e.putString("title", clip(call.getString("title", ""), 60));
        e.putString("value", clip(call.getString("value", ""), 32));
        e.putString("sub", clip(call.getString("sub", ""), 120));
        String[] optional = { "scan", "add", "lockedSub", "staleSub" };
        for (String k : optional) {
            String s = call.getString(k, null);
            if (s != null && !s.trim().isEmpty()) e.putString(k, clip(s, k.endsWith("Sub") ? 120 : 24));
            else e.remove(k);
        }
        e.putLong("at", System.currentTimeMillis());
        e.apply();
        TodayWidget.refresh(getContext());
        call.resolve();
    }

    @PluginMethod
    public void clearWidget(PluginCall call) {
        getContext().getSharedPreferences(TodayWidget.PREFS, Context.MODE_PRIVATE).edit().clear().apply();
        TodayWidget.refresh(getContext());
        call.resolve();
    }

    // ------------------------------------------------------------------ voice (quick add)

    private Intent voiceIntent(String lang, String prompt) {
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        if (lang != null && lang.matches("[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*")) i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
        if (prompt != null && !prompt.isEmpty()) i.putExtra(RecognizerIntent.EXTRA_PROMPT, prompt.length() > 80 ? prompt.substring(0, 80) : prompt);
        i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
        i.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true);
        return i;
    }

    private boolean hasVoice() {
        try {
            return !getContext().getPackageManager().queryIntentActivities(voiceIntent(null, null), 0).isEmpty();
        } catch (RuntimeException e) {
            return false;
        }
    }

    @PluginMethod
    public void voiceStatus(PluginCall call) {
        JSObject out = new JSObject();
        out.put("available", hasVoice());
        call.resolve(out);
    }

    @PluginMethod
    public void listen(PluginCall call) {
        if (!hasVoice()) {
            call.reject("This phone has no voice typing", "NO_VOICE");
            return;
        }
        String lang = call.getString("lang", "en-IN");
        try {
            startActivityForResult(call, voiceIntent(lang, call.getString("prompt", "")), "listenDone");
        } catch (ActivityNotFoundException | SecurityException e) {
            call.reject("Voice typing could not be opened", "NO_VOICE");
        }
    }

    @ActivityCallback
    private void listenDone(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null) {
            call.reject("Closed", "CANCELLED");
            return;
        }
        ArrayList<String> heard = data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
        String text = heard != null && !heard.isEmpty() && heard.get(0) != null ? heard.get(0).trim() : "";
        if (text.length() > 300) text = text.substring(0, 300);
        JSObject out = new JSObject();
        out.put("text", text);
        call.resolve(out);
    }

    // ------------------------------------------------------------------ app lock

    private boolean lockEnabled() {
        return prefs != null && prefs.getBoolean(KEY_LOCK, false);
    }

    /** The phone has a screen lock (PIN, pattern, password), with or without a fingerprint or face. */
    private boolean canLock() {
        Context c = getContext();
        int r = BiometricManager.from(c).canAuthenticate(AUTH);
        if (r == BiometricManager.BIOMETRIC_SUCCESS) return true;
        KeyguardManager km = (KeyguardManager) c.getSystemService(Context.KEYGUARD_SERVICE);
        return km != null && km.isDeviceSecure();
    }

    @PluginMethod
    public void lockStatus(PluginCall call) {
        JSObject out = new JSObject();
        out.put("available", canLock());
        out.put("enabled", lockEnabled());
        call.resolve(out);
    }

    @PluginMethod
    public void setLock(PluginCall call) {
        final boolean want = Boolean.TRUE.equals(call.getBoolean("enabled", false));
        if (want && !canLock()) {
            call.reject("Set a screen lock (fingerprint, PIN or pattern) in your phone's settings first.", "NO_SCREEN_LOCK");
            return;
        }
        if (want == lockEnabled()) {
            JSObject out = new JSObject();
            out.put("enabled", want);
            call.resolve(out);
            return;
        }
        getBridge().executeOnMainThread(() -> authenticate(
                want ? "Turn on the app lock" : "Turn off the app lock",
                new Done() {
                    @Override
                    public void ok() {
                        prefs.edit().putBoolean(KEY_LOCK, want).apply();
                        secure(want);
                        JSObject out = new JSObject();
                        out.put("enabled", want);
                        call.resolve(out);
                    }

                    @Override
                    public void failed(int code, String message) {
                        call.reject(code == BiometricPrompt.ERROR_USER_CANCELED || code == BiometricPrompt.ERROR_CANCELED
                                || code == BiometricPrompt.ERROR_NEGATIVE_BUTTON ? "Cancelled" : message, String.valueOf(code));
                    }
                }));
    }

    @Override
    protected void handleOnStop() {
        super.handleOnStop();
        if (!lockEnabled() || authenticating) return;
        stoppedAt = SystemClock.elapsedRealtime();
        // Cover the pages before Android takes the picture for the recent-apps screen, and in case the lock is due.
        showCover();
    }

    @Override
    protected void handleOnStart() {
        super.handleOnStart();
        if (!lockEnabled()) {
            hideCover();
            lockedNow = false;
            return;
        }
        if (authenticating) return;
        if (lockedNow) {                                         // just started, or still locked from before
            unlockAsk();
            return;
        }
        if (stoppedAt > 0 && SystemClock.elapsedRealtime() - stoppedAt >= AWAY_MS) {
            lockedNow = true;
            showCover();
            unlockAsk();
        } else {
            hideCover();                                       // back within a minute: no need to ask
        }
    }

    private void unlockAsk() {
        if (authenticating) return;
        if (!canLock()) {
            // The screen lock was removed from the phone, so there is nothing to check against: turn the lock off.
            prefs.edit().putBoolean(KEY_LOCK, false).apply();
            secure(false);
            unlocked();
            Toast.makeText(getContext(), "Your phone has no screen lock now, so the PennyWise lock is off.", Toast.LENGTH_LONG).show();
            return;
        }
        authenticate("Unlock PennyWise", new Done() {
            @Override
            public void ok() {
                unlocked();
            }

            @Override
            public void failed(int code, String message) {
                if (code == BiometricPrompt.ERROR_NO_DEVICE_CREDENTIAL && !canLock()) {
                    prefs.edit().putBoolean(KEY_LOCK, false).apply();
                    secure(false);
                    unlocked();
                }
                // otherwise the cover stays, with its Unlock button
            }
        });
    }

    private void unlocked() {
        lockedNow = false;
        stoppedAt = 0L;
        hideCover();
    }

    private interface Done {
        void ok();

        void failed(int code, String message);
    }

    private void authenticate(String title, Done done) {
        if (!(getActivity() instanceof AppCompatActivity)) {
            done.failed(-1, "Not available");
            return;
        }
        authenticating = true;
        BiometricPrompt prompt = new BiometricPrompt(getActivity(), ContextCompat.getMainExecutor(getContext()),
                new BiometricPrompt.AuthenticationCallback() {
                    @Override
                    public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                        authenticating = false;
                        done.ok();
                    }

                    @Override
                    public void onAuthenticationError(int code, @NonNull CharSequence message) {
                        authenticating = false;
                        done.failed(code, message.toString());
                    }
                    // onAuthenticationFailed (a finger not recognised) keeps the prompt open: nothing to do
                });
        BiometricPrompt.PromptInfo info = new BiometricPrompt.PromptInfo.Builder()
                .setTitle(title)
                .setSubtitle("Use your fingerprint, face or phone PIN")
                .setAllowedAuthenticators(AUTH)
                .setConfirmationRequired(false)
                .build();
        try {
            prompt.authenticate(info);
        } catch (RuntimeException e) {
            authenticating = false;
            done.failed(-1, e.getMessage() != null ? e.getMessage() : "Could not ask for the lock");
        }
    }

    /** Keeps PennyWise out of screenshots and the recent-apps picture while the lock is on. */
    private void secure(boolean on) {
        getBridge().executeOnMainThread(() -> {
            if (on) getActivity().getWindow().setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE);
            else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
        });
        TodayWidget.refresh(getContext());                      // the widget hides its amounts while the lock is on
    }

    private int dp(float v) {
        return Math.round(TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getContext().getResources().getDisplayMetrics()));
    }

    /** A plain screen in the app's colours over the pages, with an Unlock button. */
    private void showCover() {
        getBridge().executeOnMainThread(() -> {
            if (cover != null) return;
            ViewGroup root = getActivity().findViewById(android.R.id.content);
            if (root == null) return;
            Context c = getContext();
            FrameLayout f = new FrameLayout(c);
            f.setBackgroundColor(Color.parseColor("#0B0A0C"));
            f.setClickable(true);
            f.setFocusable(true);

            LinearLayout box = new LinearLayout(c);
            box.setOrientation(LinearLayout.VERTICAL);
            box.setGravity(Gravity.CENTER_HORIZONTAL);

            ImageView icon = new ImageView(c);
            icon.setImageResource(R.mipmap.ic_launcher_round);
            icon.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
            box.addView(icon, new LinearLayout.LayoutParams(dp(72), dp(72)));

            TextView title = new TextView(c);
            title.setText("PennyWise is locked");
            title.setTextColor(Color.parseColor("#F4F1F3"));
            title.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20);
            title.setTypeface(Typeface.DEFAULT_BOLD);
            title.setGravity(Gravity.CENTER);
            LinearLayout.LayoutParams tp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            tp.topMargin = dp(20);
            box.addView(title, tp);

            TextView sub = new TextView(c);
            sub.setText("Use your fingerprint, face or phone PIN to open it.");
            sub.setTextColor(Color.parseColor("#B9B3B8"));
            sub.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
            sub.setGravity(Gravity.CENTER);
            LinearLayout.LayoutParams sp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            sp.topMargin = dp(6);
            box.addView(sub, sp);

            Button unlock = new Button(c);
            unlock.setText("Unlock");
            unlock.setAllCaps(false);
            unlock.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
            unlock.setTypeface(Typeface.DEFAULT_BOLD);
            unlock.setTextColor(Color.parseColor("#0B0A0C"));
            GradientDrawable bg = new GradientDrawable();
            bg.setColor(ColorStateList.valueOf(Color.parseColor("#FF3366")));
            bg.setCornerRadius(dp(12));
            unlock.setBackground(bg);
            unlock.setMinHeight(dp(48));
            unlock.setPadding(dp(32), 0, dp(32), 0);
            unlock.setOnClickListener(v -> unlockAsk());
            LinearLayout.LayoutParams bp = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, dp(48));
            bp.topMargin = dp(28);
            box.addView(unlock, bp);

            f.addView(box, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER));
            root.addView(f, new ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
            cover = f;
            // The pages behind are hidden too, so neither screen readers nor anything else can read them.
            WebView web = getBridge().getWebView();
            if (web != null) {
                web.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
                web.setVisibility(View.INVISIBLE);
            }
        });
    }

    private void hideCover() {
        getBridge().executeOnMainThread(() -> {
            if (cover == null) return;
            ViewGroup parent = (ViewGroup) cover.getParent();
            if (parent != null) parent.removeView(cover);
            cover = null;
            WebView web = getBridge().getWebView();
            if (web != null) {
                web.setVisibility(View.VISIBLE);
                web.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_AUTO);
            }
        });
    }
}
