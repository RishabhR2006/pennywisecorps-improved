package com.pennywisecorps.app;

import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.ContentValues;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.MediaStore;
import android.util.Base64;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.widget.ArrayAdapter;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.activity.result.ActivityResult;
import androidx.appcompat.app.AlertDialog;
import androidx.core.content.FileProvider;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.Locale;

/**
 * PennyWise's link to the person's UPI app (Google Pay, PhonePe, Paytm, BHIM, their bank's app...).
 *
 * pay({ url })       opens a UPI app with the payment filled in (a standard upi://pay link). The person
 *                    approves it there with their UPI PIN; PennyWise never sees the PIN or the bank account.
 *                    When the UPI app closes it says how the payment went, and that answer is passed back
 *                    to the page: SUCCESS, SUBMITTED (the bank is still working on it), FAILURE, or UNKNOWN
 *                    (the app said nothing; the page then asks the person).
 * hasSharedText()    whether a bank SMS or UPI receipt was shared into PennyWise (Share > PennyWise)
 * takeSharedText()   that text, once
 * saveFile({ name, mime, data })   saves a file the page made ("Download my data", the spending PDF), which
 *                    the app's web view cannot download by itself: into Downloads on Android 10 and later,
 *                    otherwise through Android's share sheet (Save to Drive, Files, email...). data is base64.
 * setBars({ color, dark })   colours the strips behind the phone's clock and buttons like the page (light or dark
 *                    theme), with icons that show on it; kept when the phone is turned.
 */
@CapacitorPlugin(name = "PennyWiseUpi")
public class PennyWiseUpiPlugin extends Plugin {

    private static final int MAX_SHARED = 1200;
    private String sharedText = null;

    @Override
    public void load() {
        sharedText = readShared(getActivity().getIntent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        String text = readShared(intent);
        if (text == null) return;
        sharedText = text;
        // Open Pay with UPI, which picks the text up and reads the amount, payee and date from it.
        getBridge().getWebView().post(() -> getBridge().getWebView().loadUrl(getBridge().getLocalUrl() + "/pay.html"));
    }

    private static String readShared(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return null;
        String type = intent.getType();
        if (type == null || !type.startsWith("text/")) return null;
        CharSequence text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        if (text == null) return null;
        String s = text.toString().trim();
        if (s.isEmpty()) return null;
        // Read once: a later restart of the app must not bring the same message back.
        intent.removeExtra(Intent.EXTRA_TEXT);
        return s.length() > MAX_SHARED ? s.substring(0, MAX_SHARED) : s;
    }

    @PluginMethod
    public void hasSharedText(PluginCall call) {
        JSObject out = new JSObject();
        out.put("has", sharedText != null);
        call.resolve(out);
    }

    @PluginMethod
    public void takeSharedText(PluginCall call) {
        JSObject out = new JSObject();
        out.put("text", sharedText == null ? "" : sharedText);
        sharedText = null;
        call.resolve(out);
    }

    private static final int MAX_FILE = 25 * 1024 * 1024;
    private Integer barColor = null;
    private boolean barDark = false;

    @PluginMethod
    public void setBars(PluginCall call) {
        String color = call.getString("color", "");
        if (color == null || !color.matches("#[0-9a-fA-F]{6}")) {
            call.reject("That is not a colour", "BAD_COLOR");
            return;
        }
        barColor = Color.parseColor(color);
        barDark = Boolean.TRUE.equals(call.getBoolean("dark", false));
        getActivity().runOnUiThread(() -> {
            applyBars();
            call.resolve();
        });
    }

    private void applyBars() {
        if (barColor == null) return;
        Window window = getActivity().getWindow();
        window.getDecorView().setBackgroundColor(barColor);
        WindowInsetsControllerCompat bars = WindowCompat.getInsetsController(window, window.getDecorView());
        bars.setAppearanceLightStatusBars(!barDark);
        bars.setAppearanceLightNavigationBars(!barDark);
    }

    @Override
    protected void handleOnConfigurationChanged(Configuration newConfig) {
        super.handleOnConfigurationChanged(newConfig);
        // Capacitor's own bar handling resets the colours when the phone turns or changes theme: put the page's back.
        applyBars();
    }

    @PluginMethod
    public void saveFile(PluginCall call) {
        String name = call.getString("name", "");
        String mime = call.getString("mime", "");
        String data = call.getString("data", "");
        // Only the two kinds of file PennyWise makes, with a plain file name (no folders).
        if (name == null || !name.matches("[A-Za-z0-9][A-Za-z0-9._-]{0,99}")) {
            call.reject("That file name is not allowed", "BAD_NAME");
            return;
        }
        if (!"application/json".equals(mime) && !"application/pdf".equals(mime)) {
            call.reject("That kind of file is not allowed", "BAD_TYPE");
            return;
        }
        byte[] bytes;
        try {
            bytes = Base64.decode(data == null ? "" : data, Base64.DEFAULT);
        } catch (IllegalArgumentException e) {
            call.reject("The file could not be read", "BAD_DATA");
            return;
        }
        if (bytes.length == 0 || bytes.length > MAX_FILE) {
            call.reject("The file is empty or too large", "BAD_DATA");
            return;
        }
        JSObject out = new JSObject();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            // Android 10 and later: straight into the phone's Downloads folder, no permission needed.
            ContentResolver resolver = getContext().getContentResolver();
            ContentValues values = new ContentValues();
            values.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
            values.put(MediaStore.MediaColumns.MIME_TYPE, mime);
            values.put(MediaStore.MediaColumns.IS_PENDING, 1);
            Uri uri = null;
            try {
                uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values);
                if (uri == null) throw new IOException("no place to save");
                try (OutputStream os = resolver.openOutputStream(uri)) {
                    if (os == null) throw new IOException("no place to save");
                    os.write(bytes);
                }
                values.clear();
                values.put(MediaStore.MediaColumns.IS_PENDING, 0);
                resolver.update(uri, values, null, null);
                out.put("saved", true);
                out.put("where", "Downloads");
                call.resolve(out);
            } catch (Exception e) {
                if (uri != null) {
                    try { resolver.delete(uri, null, null); } catch (Exception ignored) { }
                }
                call.reject("The file could not be saved", "SAVE_FAILED");
            }
            return;
        }
        // Android 7 to 9: hand the file to the share sheet (saving into Downloads there needs a storage permission).
        try {
            File dir = new File(getContext().getCacheDir(), "exports");
            if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("no folder");
            File[] old = dir.listFiles();
            if (old != null) for (File f : old) { if (!f.delete()) f.deleteOnExit(); }
            File file = new File(dir, name);
            try (FileOutputStream fos = new FileOutputStream(file)) {
                fos.write(bytes);
            }
            Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
            Intent send = new Intent(Intent.ACTION_SEND);
            send.setType(mime);
            send.putExtra(Intent.EXTRA_STREAM, uri);
            send.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            Intent chooser = Intent.createChooser(send, "Save or send " + name);
            chooser.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            getActivity().runOnUiThread(() -> {
                try {
                    getActivity().startActivity(chooser);
                    out.put("saved", false);
                    out.put("shared", true);
                    call.resolve(out);
                } catch (ActivityNotFoundException e) {
                    call.reject("No app on this phone can take the file", "NO_APP");
                }
            });
        } catch (Exception e) {
            call.reject("The file could not be saved", "SAVE_FAILED");
        }
    }

    @PluginMethod
    public void pay(PluginCall call) {
        String url = call.getString("url");
        // Only standard UPI payment links: this cannot be used to open anything else.
        if (url == null || !url.startsWith("upi://pay?") || url.length() > 2000) {
            call.reject("That is not a UPI payment link", "BAD_LINK");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
        PackageManager pm = getContext().getPackageManager();
        List<ResolveInfo> listed = pm.queryIntentActivities(intent, PackageManager.MATCH_DEFAULT_ONLY);
        if (listed == null || listed.isEmpty()) listed = pm.queryIntentActivities(intent, 0);
        if (listed == null || listed.isEmpty()) {
            call.reject("No UPI app is installed on this phone", "NO_UPI_APP");
            return;
        }
        // One entry per UPI app, by name.
        final List<ResolveInfo> apps = new ArrayList<>();
        Set<String> seen = new HashSet<>();
        for (ResolveInfo r : listed) {
            if (r.activityInfo != null && seen.add(r.activityInfo.packageName)) apps.add(r);
        }
        Collections.sort(apps, (a, b) -> String.valueOf(a.loadLabel(pm)).compareToIgnoreCase(String.valueOf(b.loadLabel(pm))));
        if (apps.size() == 1) {
            openWith(call, intent, apps.get(0));
            return;
        }
        // The person picks their UPI app each time. PennyWise shows its own short list instead of Android's share
        // picker: on some Android 16 builds that picker restarts the phone's system when the chosen link is a
        // upi:// link (seen on the Android 16 emulator, in Android's own share-suggestion code).
        getActivity().runOnUiThread(() -> showUpiPicker(call, intent, apps));
    }

    /** Opens one UPI app with the payment; its answer comes back to payDone. */
    private void openWith(PluginCall call, Intent base, ResolveInfo app) {
        Intent intent = new Intent(base);
        intent.setClassName(app.activityInfo.packageName, app.activityInfo.name);
        try {
            startActivityForResult(call, intent, "payDone");
        } catch (ActivityNotFoundException | SecurityException e) {
            call.reject("No UPI app could be opened", "NO_UPI_APP");
        }
    }

    private void showUpiPicker(PluginCall call, Intent intent, List<ResolveInfo> apps) {
        final PackageManager pm = getContext().getPackageManager();
        final float dp = getContext().getResources().getDisplayMetrics().density;
        ArrayAdapter<ResolveInfo> rows = new ArrayAdapter<ResolveInfo>(getActivity(), 0, apps) {
            @Override
            public View getView(int position, View convertView, ViewGroup parent) {
                ResolveInfo app = getItem(position);
                LinearLayout row = new LinearLayout(parent.getContext());
                row.setOrientation(LinearLayout.HORIZONTAL);
                row.setGravity(Gravity.CENTER_VERTICAL);
                row.setMinimumHeight(Math.round(60 * dp));
                row.setPadding(Math.round(24 * dp), Math.round(8 * dp), Math.round(24 * dp), Math.round(8 * dp));
                ImageView icon = new ImageView(parent.getContext());
                icon.setImageDrawable(app.loadIcon(pm));
                icon.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
                row.addView(icon, new LinearLayout.LayoutParams(Math.round(40 * dp), Math.round(40 * dp)));
                TextView name = new TextView(parent.getContext());
                name.setText(app.loadLabel(pm));
                name.setTextSize(16);
                LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f);
                lp.setMarginStart(Math.round(18 * dp));
                row.addView(name, lp);
                return row;
            }
        };
        final boolean[] picked = { false };
        AlertDialog picker = new AlertDialog.Builder(getActivity())
                .setTitle("Pay with")
                .setAdapter(rows, (dialog, which) -> {
                    picked[0] = true;
                    openWith(call, intent, apps.get(which));
                })
                .setNegativeButton("Cancel", (dialog, which) -> dialog.cancel())
                .setOnCancelListener(dialog -> {
                    if (picked[0]) return;
                    // Closing the list is the same as a UPI app giving no answer: the page asks the person.
                    JSObject out = new JSObject();
                    out.put("status", "UNKNOWN");
                    call.resolve(out);
                })
                .create();
        picker.show();
    }

    @ActivityCallback
    private void payDone(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        String response = null;
        if (data != null) {
            response = data.getStringExtra("response");
            if (response == null) {
                // Some UPI apps send the fields one by one instead of as one "response" text.
                Bundle extras = data.getExtras();
                if (extras != null) {
                    StringBuilder sb = new StringBuilder();
                    for (String key : extras.keySet()) {
                        Object v = extras.get(key);
                        if (v instanceof String) sb.append(key).append('=').append(v).append('&');
                    }
                    if (sb.length() > 0) response = sb.toString();
                }
            }
        }

        JSObject out = new JSObject();
        String status = "UNKNOWN";
        if (response != null) {
            for (String part : response.split("&")) {
                int eq = part.indexOf('=');
                if (eq <= 0) continue;
                String key = part.substring(0, eq).trim().toLowerCase(Locale.ROOT);
                String value = Uri.decode(part.substring(eq + 1)).trim();
                switch (key) {
                    case "status":
                        String s = value.toUpperCase(Locale.ROOT);
                        if (s.equals("SUCCESS") || s.equals("S")) status = "SUCCESS";
                        else if (s.equals("SUBMITTED") || s.equals("PENDING")) status = "SUBMITTED";
                        else if (s.equals("FAILURE") || s.equals("FAILED") || s.equals("F")) status = "FAILURE";
                        break;
                    case "txnid": out.put("txnId", value); break;
                    case "txnref": out.put("txnRef", value); break;
                    case "approvalrefno": out.put("approvalRef", value); break;
                    case "responsecode": out.put("responseCode", value); break;
                    default: break;
                }
            }
        }
        // No answer at all is common (some apps return nothing even after paying): the page asks the person.
        out.put("status", status);
        call.resolve(out);
    }
}
