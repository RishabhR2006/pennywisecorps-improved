package com.pennywisecorps.app;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.provider.Telephony;
import android.telephony.SmsMessage;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

import java.text.NumberFormat;
import java.util.Locale;

/**
 * A new SMS arrived. If the person turned on "Tell me about new bank payments" (Import page) and it is a bank
 * message about money going out (BankSms), PennyWise shows a notification; tapping it opens the list of new
 * payments to sort into categories. Nothing is saved and nothing is sent anywhere from here. On the lock screen
 * the notification only says "New bank payment" (no amount).
 */
public class SmsReceiver extends BroadcastReceiver {

    static final String CHANNEL = "bank_payments";

    @Override
    public void onReceive(Context ctx, Intent intent) {
        if (intent == null || !Telephony.Sms.Intents.SMS_RECEIVED_ACTION.equals(intent.getAction())) return;
        if (!ctx.getSharedPreferences(PennyWiseSmsPlugin.PREFS, Context.MODE_PRIVATE)
                .getBoolean(PennyWiseSmsPlugin.KEY_NOTIFY, false)) return;

        SmsMessage[] parts;
        try {
            parts = Telephony.Sms.Intents.getMessagesFromIntent(intent);
        } catch (Exception e) {
            return;
        }
        if (parts == null || parts.length == 0 || parts[0] == null) return;
        String from = parts[0].getDisplayOriginatingAddress();
        StringBuilder body = new StringBuilder();
        for (SmsMessage m : parts) {
            if (m != null && m.getDisplayMessageBody() != null) body.append(m.getDisplayMessageBody());
        }
        BankSms.Result r = BankSms.classify(from, body.toString());
        if (!r.spend) return;
        show(ctx, r, (from + "|" + body).hashCode());
    }

    @SuppressLint("MissingPermission")    // checked just below
    private static void show(Context ctx, BankSms.Result r, int key) {
        NotificationManagerCompat nm = NotificationManagerCompat.from(ctx);
        if (!nm.areNotificationsEnabled()) return;
        if (Build.VERSION.SDK_INT >= 33 && ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) return;

        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel(CHANNEL, "New bank payments", NotificationManager.IMPORTANCE_DEFAULT);
            ch.setDescription("When your bank texts about money going out, PennyWise offers to put it in a category");
            ch.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
            NotificationManager sys = ctx.getSystemService(NotificationManager.class);
            if (sys != null) sys.createNotificationChannel(ch);
        }

        Intent open = new Intent(ctx, MainActivity.class)
            .setAction(ctx.getPackageName() + ".SMS")
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent tap = PendingIntent.getActivity(ctx, 7, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);

        String amount = NumberFormat.getCurrencyInstance(new Locale("en", "IN")).format(r.amount);
        String title = amount + " paid" + (r.bank.isEmpty() || r.bank.equals("your bank") ? "" : " \u00b7 " + r.bank);
        String text = "Tap to put it in a category.";

        Notification hidden = new NotificationCompat.Builder(ctx, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_pennywise)
            .setContentTitle("New bank payment")
            .setContentText("Open PennyWise to see it.")
            .build();
        Notification n = new NotificationCompat.Builder(ctx, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_pennywise)
            .setColor(0xFFFF3366)
            .setContentTitle(title)
            .setContentText(text)
            .setContentIntent(tap)
            .setAutoCancel(true)
            .setOnlyAlertOnce(true)
            .setCategory(NotificationCompat.CATEGORY_STATUS)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPublicVersion(hidden)
            .build();
        nm.notify(3000 + Math.floorMod(key, 100000), n);
    }
}
