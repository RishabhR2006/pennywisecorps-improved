# PennyWise phone app (Android and iPhone)

The app is the PennyWise website (`../public`) packed into an Android app and an iPhone app with
[Capacitor](https://capacitorjs.com) 8. It uses the same pages, the same Supabase account and the same strict
security rules as the site, so a change to the website reaches the app the next time the app is rebuilt.

What the app adds to the website:

| | Android app | iPhone app | Website |
|---|---|---|---|
| Pay with UPI opens a UPI app with the payment filled in | Yes: PennyWise lists the person's UPI apps to pick from | Yes: Google Pay, PhonePe, Paytm or "other UPI app" | Phones: yes (same as iPhone); computers: a QR code to scan |
| Learns by itself whether the payment went through | Yes, from the UPI app's answer (when the UPI app gives one; otherwise it asks) | No (iPhone apps do not get an answer back), so it asks | No, so it asks |
| Save "Download my data" and the spending PDF | Into Downloads (Android 9 and older: share menu) | Share sheet (Save to Files, AirDrop, mail) | Normal download |
| Share a bank SMS or UPI receipt to PennyWise to add it | Yes (Share > PennyWise) | No (paste it in "Add one I paid") | Paste it in "Add one I paid" |
| Read the bank's payment SMS and list them to sort into categories | Yes (Import page, after the person taps "Read bank messages"; optional notification for each new one) | No (iPhones do not let apps read SMS) | No |
| Scan a UPI QR code | Yes | Yes | Yes |
| Reminders (bill due, repeating payment, evening check) | Phone notifications, set on the phone | Phone notifications (not yet built or run on an iPhone) | A calendar file (.ics) |
| App lock (fingerprint, face or phone PIN) | Yes, after a minute away; hidden from screenshots while on | Not yet | No |
| Home-screen shortcuts (long-press the icon) | Add spending, Pay with UPI, Spending | No | No |

PennyWise never sees a bank account, card or UPI PIN and cannot move money: the person's own UPI app does the
payment. The app asks for the camera (to scan UPI QR codes, after the person taps Scan QR), once for permission to
show reminders (the person can say no), and on Android for SMS only when the person taps "Read bank messages" on
the Import page. It does not read contacts or anything else, and it is excluded from phone backups (the log-in
session stays on the phone).

### Bank SMS (Android)

* `PennyWiseSmsPlugin.java` reads the SMS inbox on the phone and hands the page only messages from senders with a
  name (banks, cards, wallets: "JD-HDFCBK-S"), never from phone numbers, and only ones that mention an amount.
* `../public/js/pw-sms.js` decides which are money going out (UPI, card, ATM, e-mandate) and reads the amount, who
  was paid, the note when the bank includes one (most do not), the UPI reference and the time. OTPs, reminders
  ("will be debited"), requests, failed payments and money coming in are left out. The Import page lists them:
  a sure category is filled in (a note in the message, or a payee like "Swiggy"); otherwise the person types what it
  was for or picks a category. Payments already in PennyWise (same message, same UPI reference, or the same amount
  within 45 minutes of one added in PennyWise) are not added twice.
* `SmsReceiver.java` + `BankSms.java`: with "Tell me about new bank payments" on, each new bank SMS about money
  going out shows a notification ("₹120.00 paid · HDFC Bank"; "New bank payment" on the lock screen). Tapping it
  opens the list. `BankSms.java` has the same rules as `pw-sms.js`; `tools/tests/unit.js` checks they agree on
  every message in `tools/tests/bank-sms-samples.json` (needs a Java kit; skipped with a note otherwise).
* READ_SMS and RECEIVE_SMS are restricted on Google Play: see the Play Console step below. A build without the two
  `<uses-permission>` lines for SMS in `AndroidManifest.xml` hides the feature by itself.

## Folders

| Path | What it is |
|---|---|
| `scripts/build-www.js` | Copies `../public` into `www/` and writes the site's security policy into every page |
| `capacitor.config.json` | App name (PennyWise) and ID (`com.pennywisecorps.app`) |
| `android/` | The Android Studio project. PennyWise's own Android code is in `android/app/src/main/java/com/pennywisecorps/app/` |
| `ios/` | The Xcode project (needs a Mac to build) |
| `www/` | Made by the build script; not kept in git |

## Rebuild after changing the website

```
cd mobile
npm install            # first time only
npm run sync           # copies the website into both apps
```

## Build the Android app on this laptop

Needs Java 21 (Temurin) and the Android SDK (platform 36, build tools 35/36). On the laptop it was built on they
are in `%USERPROFILE%\.jdks\jdk-21.0.13.1+2` and `%LOCALAPPDATA%\Android\Sdk` (the default Java stays as it was).

```
cd mobile\android
set JAVA_HOME=%USERPROFILE%\.jdks\jdk-21.0.13.1+2
set ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk
gradlew assembleDebug
```

The test app is then at `android\app\build\outputs\apk\debug\app-debug.apk`. Copy it to an Android phone and open
it to install (the phone asks to allow installs from that source). Android 7 or later. A debug app is for trying
out only (Android lets developer tools look inside a debug app's pages); the Play Store needs the signed release
build below, where that is switched off.

## The app people download from the website

`public/download.html` offers `public/app/PennyWise.apk`. It is the build type `web`: a release build that does not ask
for SMS access (`app/src/web/AndroidManifest.xml`), because Google Play Protect can block a downloaded app that does.
To publish a new version, raise `versionCode` and `versionName` in `android/app/build.gradle`, then:

```
npm run build
npx cap copy android
cd android
gradlew assembleWeb
cd ..\..
powershell -ExecutionPolicy Bypass -File mobile\scripts\sign-download.ps1
```

The script signs with the owner's key, which lives in a `signing` folder next to the project (never in it). The first run
makes the key and asks for a password. Keep a backup of both: Android only updates an app signed with the same key.
Then commit `public/app` and push. The file must stay under 25 MB (Cloudflare Pages' limit for one file).

## What has been tested

* Android: the app's own code (Pay with UPI and the UPI app's answer, sharing a bank message in, saving files, the
  screen strips, the back button, home-screen shortcuts, reminders, the app lock) on an Android 16 emulator with a
  stand-in UPI app: `tests/README.md`, 43 checks.
* Pay with UPI shows PennyWise's own "Pay with" list of the phone's UPI apps (it opens the app directly when there
  is only one). Android's own share picker is not used for this: on the Android 16 emulator it restarted the
  phone's system when a upi:// link was picked (a fault in Android's share-suggestion code, not in PennyWise).
* Reminders use normal (not exact) alarms, so the app never sends people to the "Alarms & reminders" setting; a
  reminder can arrive a few minutes late.
  Not yet on a real phone with real UPI apps: try one small payment (for example 1 rupee to yourself) first.
* iPhone: the project is set up (icon, launch screen, camera wording, UPI app names, Save to Files) but has not
  been built or run, because that needs a Mac. Check it on an iPhone before publishing.

## Publish on Google Play

1. Make a Google Play developer account (one-time fee of 25 US dollars) at https://play.google.com/console.
2. Make the signing key (once; keep the file and both passwords somewhere safe, losing them means you cannot update
   the app). In Android Studio: Build > Generate Signed App Bundle > Android App Bundle > Create new.
   Or on the command line: `keytool -genkeypair -v -keystore pennywise-upload.jks -keyalg RSA -keysize 2048 -validity 10000 -alias upload`
3. Build the release bundle: Android Studio > Build > Generate Signed App Bundle, pick the key, choose "release".
   The file is `android/app/release/app-release.aab`.
4. In Play Console: create the app (name PennyWise, free), upload the `.aab`, and fill in:
   * Privacy policy: https://pennywisecorps.pages.dev/privacy
   * Data safety: collects email address and financial info (budgets, spending, payments the person records),
     stored in the person's account, encrypted in transit, not shared or sold, the person can delete their account
     (Profile > Delete my account).
   * App access: give a test account (email and password) for the reviewer.
   * Financial features declaration: personal budgeting / expense tracking; the app does not offer loans, accounts or
     payments itself (payments are made in the person's UPI app).
   * Camera permission: used only to scan UPI QR codes.
   * SMS permissions (App content > Sensitive app permissions > SMS and Call Log): declare READ_SMS and RECEIVE_SMS
     under the exception for **SMS-based money management** (apps that track and manage budget). Describe the use:
     reads bank and card transaction SMS on the device to list the person's spending for budgeting; nothing is
     uploaded; only after the person taps "Read bank messages". Google may ask for a short video of the feature and
     reviews it by hand; if it says no, remove the two SMS permission lines and the `SmsReceiver` entry from
     `AndroidManifest.xml` and publish without it (the Import page then shows only statements).
   * Data safety, with SMS: add "SMS or MMS" under messages, processed on the device only, not collected or shared
     (only the payments the person chooses are saved, as financial info).
   * Content rating questionnaire, target audience (18+ is simplest), store listing text and screenshots.
5. New personal developer accounts must first run a closed test (at least 12 testers for 14 days) before the app
   can go to production. Play Console shows the current rule when you start.

## Publish on the App Store (iPhone)

An iPhone app can only be built on a Mac with Xcode, and publishing needs the Apple Developer Program
(99 US dollars a year).

1. On the Mac: install Node.js 22 or later and Xcode, copy this repository, then `cd mobile && npm install && npm run sync`.
2. Open `ios/App/App.xcodeproj` in Xcode. Under Signing & Capabilities pick your team; keep the bundle ID
   `com.pennywisecorps.app` (or change it in Xcode and in `capacitor.config.json`).
3. Product > Archive, then Distribute App > App Store Connect.
4. In App Store Connect: privacy policy https://pennywisecorps.pages.dev/privacy, App Privacy answers as for Google
   Play above, a reviewer test account, and screenshots.

The icon and launch screen are already PennyWise's (made from `public/img/favicon.svg`).
