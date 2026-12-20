package com.pennywisecorps.app;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.provider.Telephony;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.util.Arrays;
import java.util.regex.Pattern;

/**
 * Bank SMS, read on the phone (Android only; iPhones do not let apps read SMS).
 *
 * status()             { available, state: "granted" | "denied" | "prompt" | "prompt-with-rationale", notify }
 *                      available is false without a SIM/SMS on the device, or in a build without the SMS permission.
 * requestAccess()      shows Android's "Allow PennyWise to send and view SMS messages?" question; resolves status()
 * read({ since, limit }) { messages: [{ id, from, body, at }] } newest first, received after `since` (ms). Only
 *                      messages from senders with a name ("JD-HDFCBK-S": banks, cards, wallets) that mention an amount
 *                      are handed to the page; messages from phone numbers (people) are never read out.
 * setNotify({ on })    a notification when a new bank payment SMS arrives (SmsReceiver); resolves status()
 * stop()               notifications off, and SMS access given back: on Android 13+ when PennyWise is next closed
 *                      ({ later: true }); on older phones the app's settings open to turn SMS off ({ settings: true })
 * openSettings()       the app's page in the phone's settings (to allow SMS after "Don't allow")
 *
 * Nothing is sent anywhere from here: the page shows the payments it finds and the person picks what to save.
 */
@CapacitorPlugin(
    name = "PennyWiseSms",
    permissions = {
        @Permission(strings = { Manifest.permission.READ_SMS, Manifest.permission.RECEIVE_SMS }, alias = "sms")
    }
)
public class PennyWiseSmsPlugin extends Plugin {

    static final String PREFS = "pennywise_app";
    static final String KEY_NOTIFY = "sms_notify";
    private static final int MAX = 3000;          // messages handed over in one read
    private static final int SCAN = 30000;        // messages looked at in one read
    private static final int BODY_MAX = 1200;
    // mentions an amount: "Rs.250", "INR 250", "₹250", "debited by 60.0"
    private static final Pattern MONEY = Pattern.compile(
        "\\b(?:rs|inr)\\s*[.:]?\\s*\\d|\u20B9\\s*\\d|\\bdebited\\s+(?:by|for|with|of)?\\s*\\d", Pattern.CASE_INSENSITIVE);

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** This build asks for SMS (a build for a store that refuses it can drop the two lines from the manifest). */
    private boolean declared() {
        try {
            PackageInfo pi = getContext().getPackageManager()
                .getPackageInfo(getContext().getPackageName(), PackageManager.GET_PERMISSIONS);
            return pi.requestedPermissions != null
                && Arrays.asList(pi.requestedPermissions).contains(Manifest.permission.READ_SMS)
                && Arrays.asList(pi.requestedPermissions).contains(Manifest.permission.RECEIVE_SMS);
        } catch (Exception e) {
            return false;
        }
    }

    private boolean phoneHasSms() {
        PackageManager pm = getContext().getPackageManager();
        if (Build.VERSION.SDK_INT >= 33) return pm.hasSystemFeature(PackageManager.FEATURE_TELEPHONY_MESSAGING);
        return pm.hasSystemFeature(PackageManager.FEATURE_TELEPHONY);
    }

    private boolean available() {
        return declared() && phoneHasSms();
    }

    private JSObject status() {
        JSObject o = new JSObject();
        boolean ok = available();
        o.put("available", ok);
        o.put("state", ok ? getPermissionState("sms").toString() : "denied");
        o.put("notify", ok && prefs().getBoolean(KEY_NOTIFY, false));
        return o;
    }

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(status());
    }

    @PluginMethod
    public void requestAccess(PluginCall call) {
        if (!available() || getPermissionState("sms") == PermissionState.GRANTED) {
            call.resolve(status());
            return;
        }
        requestPermissionForAlias("sms", call, "accessAnswered");
    }

    @PermissionCallback
    private void accessAnswered(PluginCall call) {
        call.resolve(status());
    }

    @PluginMethod
    public void read(PluginCall call) {
        if (!available() || getPermissionState("sms") != PermissionState.GRANTED) {
            call.reject("SMS access is off", "NO_ACCESS");
            return;
        }
        Long sinceArg = call.getLong("since", 0L);
        long since = sinceArg == null ? 0L : Math.max(0L, sinceArg);
        Integer limitArg = call.getInt("limit", 1500);
        int limit = Math.max(1, Math.min(MAX, limitArg == null ? 1500 : limitArg));

        JSArray list = new JSArray();
        String[] cols = { Telephony.Sms._ID, Telephony.Sms.ADDRESS, Telephony.Sms.BODY, Telephony.Sms.DATE };
        try (Cursor c = getContext().getContentResolver().query(Telephony.Sms.Inbox.CONTENT_URI, cols,
                Telephony.Sms.DATE + " > ?", new String[] { String.valueOf(since) }, Telephony.Sms.DATE + " DESC")) {
            if (c != null) {
                int iId = c.getColumnIndexOrThrow(Telephony.Sms._ID);
                int iFrom = c.getColumnIndexOrThrow(Telephony.Sms.ADDRESS);
                int iBody = c.getColumnIndexOrThrow(Telephony.Sms.BODY);
                int iDate = c.getColumnIndexOrThrow(Telephony.Sms.DATE);
                int looked = 0;
                while (c.moveToNext() && looked < SCAN && list.length() < limit) {
                    looked++;
                    String from = c.getString(iFrom);
                    String body = c.getString(iBody);
                    if (from == null || body == null) continue;
                    if (BankSms.senderId(from).isEmpty()) continue;      // a person's number: never read out
                    if (!MONEY.matcher(body).find()) continue;
                    JSObject m = new JSObject();
                    m.put("id", c.getLong(iId));
                    m.put("from", from);
                    m.put("body", body.length() > BODY_MAX ? body.substring(0, BODY_MAX) : body);
                    m.put("at", c.getLong(iDate));
                    list.put(m);
                }
            }
        } catch (SecurityException e) {
            call.reject("SMS access is off", "NO_ACCESS");
            return;
        } catch (Exception e) {
            call.reject("Could not read the messages", "READ_FAILED");
            return;
        }
        JSObject out = new JSObject();
        out.put("messages", list);
        call.resolve(out);
    }

    @PluginMethod
    public void setNotify(PluginCall call) {
        Boolean on = call.getBoolean("on", false);
        prefs().edit().putBoolean(KEY_NOTIFY, on != null && on && available()).apply();
        call.resolve(status());
    }

    @PluginMethod
    public void stop(PluginCall call) {
        prefs().edit().putBoolean(KEY_NOTIFY, false).apply();
        JSObject out = new JSObject();
        if (getPermissionState("sms") != PermissionState.GRANTED) {
            out.put("off", true);
        } else if (Build.VERSION.SDK_INT >= 33) {
            getContext().revokeSelfPermissionsOnKill(Arrays.asList(Manifest.permission.READ_SMS, Manifest.permission.RECEIVE_SMS));
            out.put("later", true);
        } else {
            openAppSettings();
            out.put("settings", true);
        }
        call.resolve(out);
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        openAppSettings();
        call.resolve();
    }

    private void openAppSettings() {
        Intent i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
            Uri.fromParts("package", getContext().getPackageName(), null));
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
    }
}
