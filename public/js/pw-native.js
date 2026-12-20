/* PennyWise: the bridge to the phone app (Android and iPhone builds made with Capacitor).
   On the website this does nothing: PWNative.isApp is false and the pages use normal links. */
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
    }
  };
})(window);
