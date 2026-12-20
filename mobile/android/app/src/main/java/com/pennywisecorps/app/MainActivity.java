package com.pennywisecorps.app;

import android.os.Bundle;
import android.webkit.WebView;

import androidx.activity.OnBackPressedCallback;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // PennyWise's own native part (opening UPI apps, bank SMS shared into the app). Must come before super.onCreate.
        registerPlugin(PennyWiseUpiPlugin.class);
        // The app lock (fingerprint, face or phone PIN) and the home-screen shortcuts.
        registerPlugin(PennyWiseAppPlugin.class);
        // Bank SMS read on the phone (Import page) and the "new bank payment" notification (SmsReceiver).
        registerPlugin(PennyWiseSmsPlugin.class);
        super.onCreate(savedInstanceState);

        // The phone's Back button goes to the previous PennyWise page, and closes the app only on the first page.
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                // While the app is locked, Back leaves the app instead of moving through pages behind the lock.
                if (PennyWiseAppPlugin.isLocked()) {
                    moveTaskToBack(true);
                    return;
                }
                WebView web = getBridge() != null ? getBridge().getWebView() : null;
                if (web != null && web.canGoBack()) {
                    web.goBack();
                } else {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                    setEnabled(true);
                }
            }
        });
    }
}
