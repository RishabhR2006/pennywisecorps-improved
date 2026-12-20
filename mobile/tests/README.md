# Testing the Android app's own code

`device-test.js` drives the real PennyWise Android app on an Android emulator (or a phone plugged in with USB
debugging) and checks the parts that only exist in the app (43 checks):

* first open goes to Log in, with no "your login ran out" message;
* the strips behind the phone's clock and buttons take the page's light or dark colour, also after turning the phone;
* saving files into Downloads, and refusing folders, other file types and empty files;
* Pay with UPI: Android's picker of UPI apps, the payment link the UPI app receives, and the answer coming back
  (SUCCESS with the bank reference, FAILURE, fields sent one by one, no answer, picker closed);
* sharing a bank message into PennyWise (Share > PennyWise), read once;
* the home-screen shortcuts (long-press the icon) and where "Add spending" leads when logged out;
* reminders: never asked for by themselves, set only with permission, shown on the phone in their own channel,
  removed when turned off;
* the app lock: refused without a screen lock, PIN asked to turn it on and off, no PIN within a minute, PIN after a
  minute away, the pages hidden behind the cover, Back leaves the app, screenshots blocked while on;
* the back button.

`fake-upi/` is a tiny stand-in "UPI app" that answers like a real one, so the payment round trip can be tested
without money. The remark of the payment picks the answer: `fail`, `split`, `silent`, anything else is SUCCESS.

## Run it

Needs the Android SDK (with the emulator and a system image) and Java 21, as in `../README.md`.

```
cd mobile
npm run sync
android\gradlew -p android assembleDebug
android\gradlew -p tests\fake-upi assembleDebug
emulator -avd <your test phone> -no-window          (or plug in a test phone)
adb install -r android\app\build\outputs\apk\debug\app-debug.apk
adb install -r tests\fake-upi\app\build\outputs\apk\one\debug\app-one-debug.apk
adb install -r tests\fake-upi\app\build\outputs\apk\two\debug\app-two-debug.apk
node tests\device-test.js tests\out
```

Bank SMS: `node tests\\sms-device-test.js tests\\out` (22 checks) needs an emulator with a "Google APIs" image (not
"Google Play"), because it adds test messages to the phone's SMS inbox as root. It checks the SMS permission
question, which messages the app reads (banks with an amount only, never people), the "new bank payment"
notification for a live SMS (and none for a person's SMS or an OTP), what tapping it opens, switching it off, and
"Stop reading my messages". Its test messages are removed at the end.

It needs a debug build (Android lets tools look inside the pages of debug builds only). It wipes the PennyWise
app's data on that phone at the start, sets a throwaway screen-lock PIN for the lock checks and removes it at the
end, and leaves a few screenshots in the folder given. Use a test phone or emulator, not your own phone.
