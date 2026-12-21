/* PennyWise: the bridge to the phone app (Android and iPhone builds made with Capacitor).
   On the website this does nothing: PWNative.isApp is false and the pages use normal links.
   In the app it also gives the pages reminders (the official Capacitor local-notifications plugin, shown on the
   phone at their time, nothing sent anywhere), and on Android the app lock and home-screen shortcuts
   (PennyWiseAppPlugin.java), voice typing for quick add (the same plugin), the home-screen widget (TodayWidget.java)
   and bank SMS read on the phone (PennyWiseSmsPlugin.java, rules in pw-sms.js). */
(function (w) {
  "use strict";
  var cap = w.Capacitor;
  var isApp = !!(cap && typeof cap.isNativePlatform === "function" && cap.isNativePlatform());
  var platform = isApp && typeof cap.getPlatform === "function" ? cap.getPlatform() : "web";

  // The Android app has a small native part (PennyWiseUpi) that opens the UPI app and reads its answer.
  var upi = null;
  if (isApp && platform === "android") {
    try {
      upi = typeof cap.registerPlugin === "function" ? cap.registerPlugin("PennyWiseUpi") : (cap.Plugins && cap.Plugins.PennyWiseUpi) || null;
    } catch (e) { upi = null; }
  }

  function plugin(name) {
    try { return typeof cap.registerPlugin === "function" ? cap.registerPlugin(name) : (cap.Plugins && cap.Plugins[name]) || null; }
    catch (e) { return null; }
  }
  var ln = isApp ? plugin("LocalNotifications") : null;
  var app = isApp && platform === "android" ? plugin("PennyWiseApp") : null;
  var smsP = isApp && platform === "android" ? plugin("PennyWiseSms") : null;
  // Text that is not on the page (reminders, the home-screen widget) in the chosen language (js/pw-i18n.js)
  function tr(s) { return w.PWI18N && s ? w.PWI18N.t(s) : s; }

  /* Reminders. Each one: { title, body, at: Date, extra: { go } }. IDs 1000 and up are PennyWise's. */
  var channelReady = null;
  function channel() {
    if (!channelReady) {
      channelReady = platform !== "android" ? Promise.resolve() :
        ln.createChannel({ id: "reminders", name: "Reminders", description: "Bills due, repeating payments, the mid-month check and the evening cash check",
                           importance: 3, visibility: 0, vibration: true }).catch(function () { /* older app: the default channel */ });
    }
    return channelReady;
  }
  function pendingIds() {
    return ln.getPending().then(function (p) {
      return ((p && p.notifications) || []).filter(function (n) { return Number(n.id) >= 1000; }).map(function (n) { return { id: Number(n.id) }; });
    }, function () { return []; });
  }
  var notifications = !ln ? null : {
    /* "granted" | "denied" | "prompt" | "prompt-with-rationale"; with ask, shows the phone's question if it may */
    permission: function (ask) {
      return ln.checkPermissions().then(function (p) {
        var state = p && p.display;
        if (state === "granted" || state === "denied" || !ask) return state;
        return ln.requestPermissions().then(function (q) { return q && q.display; });
      });
    },
    /* Replaces every PennyWise reminder with this list; resolves how many were set (0 without permission). */
    replaceAll: function (list) {
      return channel().then(pendingIds).then(function (ids) {
        return ids.length ? ln.cancel({ notifications: ids }) : null;
      }).then(function () {
        if (!list || !list.length) return 0;
        return ln.checkPermissions().then(function (p) {
          if (!p || p.display !== "granted") return 0;      // never asks from here: only when the person turns reminders on
          return ln.schedule({ notifications: list.map(function (n, i) {
            return { id: 1000 + i, title: String(tr(n.title)).slice(0, 120), body: String(tr(n.body || "")).slice(0, 240),
                     schedule: { at: n.at, allowWhileIdle: true }, extra: n.extra || {}, channelId: "reminders",
                     // a reminder can come a few minutes late; without this Android 12+ would open the
                     // "Alarms & reminders" settings screen every time reminders are refreshed
                     isExactNotification: false,
                     smallIcon: "ic_stat_pennywise", iconColor: "#FF3366", autoCancel: true };
          }) }).then(function () { return list.length; });
        });
      });
    },
    cancelAll: function () {
      return pendingIds().then(function (ids) { return ids.length ? ln.cancel({ notifications: ids }) : null; }).then(function () { return 0; }, function () { return 0; });
    }
  };

  w.PWNative = {
    isApp: isApp,
    platform: platform,
    /* true when the app can open a UPI app and hear back whether the payment went through */
    canPayForResult: !!upi,
    /* Opens the person's UPI app with the payment filled in. Resolves
       { status: "SUCCESS" | "SUBMITTED" | "FAILURE" | "CANCELLED" | "UNKNOWN", txnId, txnRef, approvalRef, responseCode } */
    pay: function (link) {
      if (!upi) return Promise.reject(new Error("Not available"));
      return upi.pay({ url: link });
    },
    /* Text someone shared into the app (a bank SMS or UPI receipt), once. */
    takeSharedText: function () {
      if (!upi || typeof upi.takeSharedText !== "function") return Promise.resolve("");
      return upi.takeSharedText().then(function (r) { return (r && r.text) || ""; }, function () { return ""; });
    },
    onSharedText: function (fn) {
      if (!upi || typeof upi.addListener !== "function") return;
      try { upi.addListener("sharedText", function (e) { if (e && e.text) fn(e.text); }); } catch (e) { /* older app */ }
    },
    notifications: notifications,
    /* fn(extra) when a PennyWise reminder is tapped (also the one that opened the app) */
    onNotificationTap: function (fn) {
      if (!ln) return;
      try {
        var r = ln.addListener("localNotificationActionPerformed", function (e) { fn((e && e.notification && e.notification.extra) || {}); });
        if (r && typeof r.catch === "function") r.catch(function () { /* older app */ });
      } catch (e) { /* older app */ }
    },
    /* "quick" | "pay" | "spending" | "scan" | "sms" | "": which shortcut, widget button or notification opened the app, once */
    takeLaunchAction: function () {
      if (!app) return Promise.resolve("");
      return app.takeLaunchAction().then(function (r) { return (r && r.action) || ""; }, function () { return ""; });
    },
    /* Bank SMS (Android app). null elsewhere. status() resolves { available, state, notify }; an older app without
       the SMS part resolves { available: false }. */
    sms: !smsP ? null : {
      status: function () {
        return smsP.status().then(function (r) { return r || { available: false }; }, function () { return { available: false }; });
      },
      ask: function () { return smsP.requestAccess(); },
      /* messages received after "since" (ms), newest first: [{ id, from, body, at }] (banks only, never people) */
      read: function (since, limit) {
        return smsP.read({ since: Math.max(0, Math.floor(Number(since) || 0)), limit: limit || 1500 })
          .then(function (r) { return (r && r.messages) || []; });
      },
      setNotify: function (on) { return smsP.setNotify({ on: !!on }); },
      stop: function () { return smsP.stop(); },
      openSettings: function () { return smsP.openSettings(); }
    },
    /* Voice typing for quick add (Android app): the phone's own voice typing listens and gives back the words.
       available() resolves true or false (false on an older app); listen() resolves the text, or rejects with
       code "CANCELLED" (closed) or "NO_VOICE". */
    voice: !app ? null : {
      available: function () {
        return app.voiceStatus().then(function (r) { return !!(r && r.available); }, function () { return false; });
      },
      listen: function (o) {
        return app.listen({ lang: (o && o.lang) || "en-IN", prompt: tr((o && o.prompt) || "") }).then(function (r) { return (r && r.text) || ""; });
      }
    },
    /* The home-screen widget (Android): set({ title, value, sub, scan, add, lockedSub, staleSub }) as finished text;
       clear() at log-out. An older app without the widget ignores both. */
    widget: !app ? null : {
      set: function (o) {
        var x = {};
        Object.keys(o || {}).forEach(function (k) { x[k] = tr(o[k]); });
        try { return Promise.resolve(app.setWidget(x)).catch(function () { /* older app */ }); } catch (e) { return Promise.resolve(); }
      },
      clear: function () {
        try { return Promise.resolve(app.clearWidget()).catch(function () { /* older app */ }); } catch (e) { return Promise.resolve(); }
      }
    },
    /* The app lock (Android): resolves { available, enabled } */
    lockAvailable: app ? function () { return app.lockStatus(); } : null,
    /* Turns the lock on or off after the person proves it is them; resolves { enabled } */
    setLock: function (enabled) {
      if (!app) return Promise.reject(new Error("Not available"));
      return app.setLock({ enabled: !!enabled });
    }
  };
})(window);
