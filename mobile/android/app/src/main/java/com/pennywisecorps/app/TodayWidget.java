package com.pennywisecorps.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;

import java.util.Calendar;

/**
 * The home-screen widget: "Safe to spend today" with what is left this month, and Scan &amp; pay and Add buttons.
 *
 * The widget never signs in or reads anything over the internet. The Overview page works the figures out and hands
 * them over as finished text (PennyWiseAppPlugin.setWidget, in the person's language), which is kept in this app's
 * private storage ("pennywise_widget"). Logging out clears it (clearWidget). With the app lock on, the amounts are
 * hidden, because anyone can see a home screen. Figures from an earlier day ask to open the app instead of being shown
 * as if they were today's ("safe to spend today" changes every day); Android redraws the widget every hour for that.
 */
public class TodayWidget extends AppWidgetProvider {

    static final String PREFS = "pennywise_widget";

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        RemoteViews v = views(context);
        for (int id : ids) manager.updateAppWidget(id, v);
    }

    /** Draws every PennyWise widget on the home screen again (after new figures, log-out or the lock changing). */
    static void refresh(Context context) {
        try {
            AppWidgetManager manager = AppWidgetManager.getInstance(context);
            if (manager == null) return;
            int[] ids = manager.getAppWidgetIds(new ComponentName(context, TodayWidget.class));
            if (ids == null || ids.length == 0) return;
            RemoteViews v = views(context);
            for (int id : ids) manager.updateAppWidget(id, v);
        } catch (RuntimeException e) {
            // no widget support on this phone: nothing to draw
        }
    }

    private static RemoteViews views(Context c) {
        SharedPreferences p = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        boolean locked = c.getSharedPreferences("pennywise_app", Context.MODE_PRIVATE).getBoolean("lock_enabled", false);
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_today);

        String title = p.getString("title", null);
        long at = p.getLong("at", 0L);
        boolean stale = !sameDay(at, System.currentTimeMillis());
        if (title == null || title.isEmpty()) {
            // never opened since installing, or logged out: nothing to show
            v.setTextViewText(R.id.widget_title, c.getString(R.string.widget_title));
            v.setTextViewText(R.id.widget_value, c.getString(R.string.widget_empty_value));
            v.setTextViewText(R.id.widget_sub, c.getString(R.string.widget_empty_sub));
            v.setContentDescription(R.id.widget_value, c.getString(R.string.widget_empty_sub));
        } else if (locked) {
            v.setTextViewText(R.id.widget_title, title);
            v.setTextViewText(R.id.widget_value, "\u2022\u2022\u2022\u2022");
            v.setTextViewText(R.id.widget_sub, p.getString("lockedSub", c.getString(R.string.widget_locked_sub)));
            v.setContentDescription(R.id.widget_value, p.getString("lockedSub", c.getString(R.string.widget_locked_sub)));
        } else if (stale) {
            v.setTextViewText(R.id.widget_title, title);
            v.setTextViewText(R.id.widget_value, c.getString(R.string.widget_empty_value));
            v.setTextViewText(R.id.widget_sub, p.getString("staleSub", c.getString(R.string.widget_stale_sub)));
            v.setContentDescription(R.id.widget_value, p.getString("staleSub", c.getString(R.string.widget_stale_sub)));
        } else {
            String value = p.getString("value", c.getString(R.string.widget_empty_value));
            v.setTextViewText(R.id.widget_title, title);
            v.setTextViewText(R.id.widget_value, value);
            v.setTextViewText(R.id.widget_sub, p.getString("sub", ""));
            v.setContentDescription(R.id.widget_value, title + ": " + value);
        }
        v.setTextViewText(R.id.widget_scan, p.getString("scan", c.getString(R.string.widget_scan)));
        v.setTextViewText(R.id.widget_add, p.getString("add", c.getString(R.string.widget_add)));

        v.setOnClickPendingIntent(R.id.widget_scan, open(c, ".SCAN", 41));
        v.setOnClickPendingIntent(R.id.widget_add, open(c, ".QUICK", 42));
        v.setOnClickPendingIntent(R.id.widget_body, open(c, null, 43));
        return v;
    }

    private static boolean sameDay(long a, long b) {
        if (a <= 0L) return false;
        Calendar x = Calendar.getInstance(), y = Calendar.getInstance();
        x.setTimeInMillis(a);
        y.setTimeInMillis(b);
        return x.get(Calendar.YEAR) == y.get(Calendar.YEAR) && x.get(Calendar.DAY_OF_YEAR) == y.get(Calendar.DAY_OF_YEAR);
    }

    /** Opens the app; with an action, PennyWiseAppPlugin passes it to the page (Scan & pay, quick add). */
    private static PendingIntent open(Context c, String action, int code) {
        Intent i = new Intent(c, MainActivity.class);
        if (action != null) i.setAction(c.getPackageName() + action);
        else {
            i.setAction(Intent.ACTION_MAIN);
            i.addCategory(Intent.CATEGORY_LAUNCHER);
        }
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        return PendingIntent.getActivity(c, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
