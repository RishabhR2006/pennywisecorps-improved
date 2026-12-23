/* PennyWise in Hindi: the words js/pw-i18n.js uses (loaded only when Hindi is chosen).
   Whole sentences as the pages show them, English first. Sentences with amounts, dates, names or numbers in them
   are patterns: {m} an amount, {n} a whole number, {s} any words (a name or a category, kept as it is).
   Plain everyday Hindi, as the UPI apps use it: words people say anyway (budget, UPI, QR, app, password, PIN,
   PDF) are kept, written in Devanagari where that is usual. PennyWise stays in Latin letters.
   Covered: the menus, search, quick add, log in / sign up / reset, first set-up, budget plan, Overview, Spending,
   monthly review, Pay with UPI, Profile, bills, repeating payments, wishes, goals, split, shared budgets, import, About, streaming, privacy notice, year in review, ideas pages, the download page, reminders and the home-screen widget. Other pages show their own text in English for now. */
(function (w) {
  "use strict";
  var words = {}, patterns = [];
  function W(o) { for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) words[k] = o[k]; }
  function esc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }
  // an amount as PW.money writes it: ₹7,700, -₹500, $1,234.50, AED 1,200, HK$80
  var MONEY = "([-\\u2212]?(?:[A-Z]{3}\\s|[A-Z]{0,2}[^\\s\\w,.]{1,2})?[-\\u2212]?\\d[\\d,]*(?:\\.\\d+)?)";
  function R(tpl) {
    var src = tpl.split(/(\{[a-z]\})/).map(function (p) {
      return p === "{n}" ? "(\\d[\\d,]*)" : p === "{d}" ? "(\\d[\\d,]*(?:\\.\\d+)?)" : p === "{m}" ? MONEY : /^\{[a-z]\}$/.test(p) ? "(.+?)" : esc(p);
    }).join("");
    return new RegExp("^" + src + "$");
  }
  function P(tpl, to) { patterns.push([R(tpl), to]); }

  var MONTHS = { January: "जनवरी", February: "फ़रवरी", March: "मार्च", April: "अप्रैल", May: "मई", June: "जून", July: "जुलाई",
    August: "अगस्त", September: "सितंबर", October: "अक्टूबर", November: "नवंबर", December: "दिसंबर" };
  var SHORT = { Jan: "जन॰", Feb: "फ़र॰", Mar: "मार्च", Apr: "अप्रैल", May: "मई", Jun: "जून", Jul: "जुलाई", Aug: "अग॰", Sep: "सित॰",
    Oct: "अक्टू॰", Nov: "नव॰", Dec: "दिस॰" };
  var DAYS = { Monday: "सोमवार", Tuesday: "मंगलवार", Wednesday: "बुधवार", Thursday: "गुरुवार", Friday: "शुक्रवार", Saturday: "शनिवार",
    Sunday: "रविवार" };
  /* "21 December 2026", "21 Dec", "December 2026", "Thursday": the same in Hindi; anything else as it is */
  function date(s) {
    return String(s).replace(/\b(January|February|March|April|May|June|July|August|September|October|November|December)\b/g,
      function (m) { return MONTHS[m]; })
      .replace(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\b/g, function (m) { return SHORT[m]; })
      .replace(/\b(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\b/g, function (m) { return DAYS[m]; });
  }
  var MONTH_RE = "(?:January|February|March|April|May|June|July|August|September|October|November|December)";
  var SHORT_RE = "(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)";
  var DAY_RE = "(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)";
  patterns.push([new RegExp("^\\d{1,2} " + MONTH_RE + " \\d{4}$"), function (m) { return date(m[0]); }]);
  patterns.push([new RegExp("^" + MONTH_RE + " \\d{4}$"), function (m) { return date(m[0]); }]);
  patterns.push([new RegExp("^\\d{1,2} " + SHORT_RE + "( \\d{4})?$"), function (m) { return date(m[0]); }]);
  patterns.push([new RegExp("^" + DAY_RE + "$"), function (m) { return date(m[0]); }]);
  patterns.push([new RegExp("^(" + MONTH_RE + " \\d{4}) recap$"), function (m) { return date(m[1]) + " का हिसाब"; }]);
  patterns.push([new RegExp("^" + MONTH_RE + "$"), function (m) { return date(m[0]); }]);
  function days(n) { return n === "1" ? "1 दिन" : n + " दिन"; }

  /* ------------------------------------------------------------------ every page: menus, search, messages */
  W({
    "Skip to main content": "मुख्य हिस्से पर जाएँ",
    "Search": "खोजें",
    "Quick add": "झटपट जोड़ें",
    "Menu": "मेन्यू",
    "Primary": "मुख्य मेन्यू",
    "Ctrl K": "Ctrl K",
    "Overview": "सारांश",
    "Spending": "खर्च",
    "Monthly review": "महीने का हिसाब",
    "Save up": "बचत",
    "Wishes": "इच्छाएँ",
    "Long-term goals": "लंबे लक्ष्य",
    "Goals": "लक्ष्य",
    "Pay": "भुगतान",
    "Pay with UPI": "UPI से भुगतान",
    "Bills and recharges": "बिल और रिचार्ज",
    "Streaming plans": "स्ट्रीमिंग प्लान",
    "Repeating payments": "हर महीने के भुगतान",
    "More": "और",
    "Import a statement": "स्टेटमेंट इम्पोर्ट करें",
    "Split a bill": "बिल बाँटें",
    "Shared budgets": "साझा बजट",
    "Dark mode": "डार्क मोड",
    "Light mode": "लाइट मोड",
    "Switch to dark mode": "डार्क मोड पर जाएँ",
    "Switch to light mode": "लाइट मोड पर जाएँ",
    "About PennyWise": "PennyWise के बारे में",
    "Your profile": "आपकी प्रोफ़ाइल",
    "Profile": "प्रोफ़ाइल",
    "Log out": "लॉग आउट",
    "PennyWise overview": "PennyWise सारांश",
    "Privacy": "प्राइवेसी",
    "Privacy notice": "प्राइवेसी नोटिस",
    "privacy notice": "प्राइवेसी नोटिस",
    "Questions or ideas?": "सवाल या सुझाव?",
    "PennyWise ·": "PennyWise ·",
    "Close dialog": "बंद करें",
    "Close": "बंद करें",
    "Cancel": "रद्द करें",
    "Save": "सेव करें",
    "Saved": "सेव हो गया",
    "Saved.": "सेव हो गया।",
    "Add": "जोड़ें",
    "Remove": "हटाएँ",
    "Removed.": "हटा दिया।",
    "Delete": "मिटाएँ",
    "Undo": "वापस लें",
    "Undone": "वापस ले लिया",
    "Done": "हो गया",
    "Skip": "छोड़ें",
    "Hide this": "इसे छिपाएँ",
    "Hide this for now": "अभी के लिए छिपाएँ",
    "Confirm": "पक्का करें",
    "Please confirm": "कृपया पक्का करें",
    "Notifications": "सूचनाएँ",
    "Dismiss notification": "सूचना हटाएँ",
    "Dismiss alert": "चेतावनी हटाएँ",
    "Show password": "पासवर्ड दिखाएँ",
    "Hide password": "पासवर्ड छिपाएँ",
    "Loading...": "लोड हो रहा है...",
    "(optional)": "(ज़रूरी नहीं)",
    "Note": "नोट",
    "Today": "आज",
    "Yesterday": "कल",
    "This month": "यह महीना",
    "Category": "कैटेगरी",
    "Categories": "कैटेगरी",
    "Amount": "रकम",
    "Name": "नाम",
    "Date": "तारीख़",
    "For": "किसलिए",
    "Paid to": "किसे दिया",
    "Budget": "बजट",
    "Spent": "खर्च",
    "Left": "बचा",
    "Used": "इस्तेमाल",
    "Budgeted": "बजट में",
    "Income": "आमदनी",
    "Calendar": "कैलेंडर",
    "Payment": "भुगतान",
    "Bill": "बिल",
    "or": "या",
    "to": "→",
    "first.": "पहले।",
    "Go to": "यहाँ जाएँ",
    "You are here": "आप यहाँ हैं",
    "Year in review": "साल का हिसाब",
    "year": "साल",
    // form checks (pw-ui.js)
    "This field is required.": "यह भरना ज़रूरी है।",
    "Please check the format.": "कृपया लिखने का तरीका जाँचें।",
    "Enter a valid email address.": "सही ईमेल पता लिखें।",
    "Enter a valid number.": "सही संख्या लिखें।",
    "Please choose an image file.": "कृपया कोई फ़ोटो फ़ाइल चुनें।",
    "That image could not be read.": "यह फ़ोटो पढ़ी नहीं जा सकी।",
    "The file could not be read": "फ़ाइल पढ़ी नहीं जा सकी",
    "Cancelled": "रद्द हुआ",
    "Save or send": "सेव करें या भेजें",
    "This app cannot save files on this phone. Open pennywisecorps.pages.dev in your browser to download it.":
      "यह ऐप इस फ़ोन पर फ़ाइल सेव नहीं कर सकता। डाउनलोड करने के लिए ब्राउज़र में pennywisecorps.pages.dev खोलें।",
    "Logging in": "लॉग इन हो रहा है",
    "Logging in...": "लॉग इन हो रहा है...",
    "Creating": "बन रहा है",
    "Creating...": "बन रहा है...",
    "Adding": "जुड़ रहा है",
    "Adding...": "जुड़ रहा है...",
    "Saving": "सेव हो रहा है",
    "Saving...": "सेव हो रहा है...",
    "Removing": "हट रहा है",
    "Removing...": "हट रहा है...",
    "Searching": "खोज रहे हैं",
    "Searching...": "खोज रहे हैं...",
    "Recording": "दर्ज हो रहा है",
    "Recording...": "दर्ज हो रहा है...",
    "Logged in": "लॉग इन हो गया",
    "Created": "बन गया",
    "Added": "जुड़ गया",
    "Removed": "हट गया",
    // hold to delete, sliders, drafts, offline, login ran out (pw-craft.js)
    "Keep holding\u2026": "दबाए रखें\u2026",
    "Keep holding to delete": "मिटाने के लिए दबाए रखें",
    "Press and hold to delete": "मिटाने के लिए दबाकर रखें",
    "Press and hold to delete.": "मिटाने के लिए दबाकर रखें।",
    "Hold to delete": "मिटाने के लिए दबाए रखें",
    "Drag to choose": "खींचकर चुनें",
    "Restored what you were typing last time.": "पिछली बार जो लिख रहे थे, वह वापस ले आए।",
    "You are offline. What you type is kept on this device; saving works again once you are back.":
      "आप ऑफ़लाइन हैं। जो लिखेंगे वह इसी डिवाइस पर रहेगा; ऑनलाइन होते ही सेव हो सकेगा।",
    "Back online. You can save again.": "फिर ऑनलाइन हैं। अब सेव कर सकते हैं।",
    "You are offline, so this was not saved yet. Your entry is kept here; try again when you are back online.":
      "आप ऑफ़लाइन हैं, इसलिए यह अभी सेव नहीं हुआ। आपकी एंट्री यहीं रखी है; ऑनलाइन होने पर फिर कोशिश करें।",
    "Your login ran out. Everything on this page stays as it is; log in and carry on.":
      "आपका लॉग इन ख़त्म हो गया। इस पेज पर सब कुछ वैसा ही रहेगा; लॉग इन करके आगे बढ़ें।",
    "Enter your email (or username) and password.": "अपना ईमेल (या यूज़रनेम) और पासवर्ड लिखें।",
    "Wrong email, username or password.": "ईमेल, यूज़रनेम या पासवर्ड ग़लत है।",
    "Logged in again. Your page is just as you left it.": "फिर से लॉग इन हो गया। आपका पेज वैसा ही है जैसा छोड़ा था।",
    "Could not reach PennyWise. Check your connection and try again.": "PennyWise तक नहीं पहुँच सके। इंटरनेट जाँचकर फिर कोशिश करें।",
    // search (Ctrl K)
    "Search PennyWise": "PennyWise में खोजें",
    "Search pages and actions": "पेज और काम खोजें",
    "Search, e.g. \"bills due this week\"": "खोजें, जैसे \"इस हफ़्ते के बिल\"",
    "Esc": "Esc",
    "Results": "नतीजे",
    "to move": "ऊपर-नीचे जाने के लिए",
    "Enter": "Enter",
    "to open": "खोलने के लिए",
    "Pages": "पेज",
    "Actions": "काम",
    "Budget plan": "बजट प्लान",
    "Import a bank statement": "बैंक स्टेटमेंट इम्पोर्ट करें",
    "Ideas for wishes": "इच्छाओं के लिए आइडिया",
    "Ideas for goals": "लक्ष्यों के लिए आइडिया",
    "Add spending": "खर्च जोड़ें",
    "Pay someone with UPI": "किसी को UPI से पैसे भेजें",
    "Add a bill": "बिल जोड़ें",
    "Plan a wish": "इच्छा की योजना बनाएँ",
    "Add a long-term goal": "लंबा लक्ष्य जोड़ें",
    "Add a repeating payment": "हर महीने का भुगतान जोड़ें",
    "Cash in hand": "हाथ में नकद",
    "Move money between categories": "कैटेगरी के बीच पैसे बदलें",
    "Install the app": "ऐप इंस्टॉल करें",
    "Change the budget plan": "बजट प्लान बदलें",
    "Bills due this week": "इस हफ़्ते के बिल",
    "Add a wish": "इच्छा जोड़ें",
    "Profile and settings": "प्रोफ़ाइल और सेटिंग",
    // log in
    "Log in | PennyWise": "लॉग इन | PennyWise",
    "Welcome back": "फिर से स्वागत है",
    "Log in to see your budget, bills and savings goals.": "अपना बजट, बिल और बचत के लक्ष्य देखने के लिए लॉग इन करें।",
    "Email": "ईमेल",
    "you@example.com": "aap@example.com",
    "Password": "पासवर्ड",
    "Your password": "आपका पासवर्ड",
    "Keep me logged in": "मुझे लॉग इन रखें",
    "Forgot password?": "पासवर्ड भूल गए?",
    "Log in": "लॉग इन",
    "New to PennyWise?": "PennyWise पर नए हैं?",
    "Create an account": "खाता बनाएँ",
    "Each account can only read its own budget data.": "हर खाता सिर्फ़ अपना ही बजट देख सकता है।",
    "Every rupee,": "हर रुपया,",
    "accounted for.": "हिसाब में।",
    "Your budget lives in your own account. Only you can read it.": "आपका बजट आपके अपने खाते में रहता है। उसे सिर्फ़ आप देख सकते हैं।",
    "You are logged out.": "आप लॉग आउट हो गए।",
    "Your login ran out. Log in and you go straight back to the page you were on.":
      "आपका लॉग इन ख़त्म हो गया। लॉग इन करते ही आप उसी पेज पर लौट जाएँगे।",
    "Log in first, then you go straight on to the page you opened.": "पहले लॉग इन करें, फिर आप सीधे खोले गए पेज पर पहुँचेंगे।",
    "Your account and everything in it has been deleted from PennyWise.": "आपका खाता और उसमें सब कुछ PennyWise से मिटा दिया गया है।",
    "That link has expired or was already used. Log in, or ask for a new link.":
      "यह लिंक पुराना हो गया या पहले ही इस्तेमाल हो चुका है। लॉग इन करें, या नया लिंक मँगाएँ।",
    "That link did not work. Log in, or ask for a new link.": "यह लिंक काम नहीं किया। लॉग इन करें, या नया लिंक मँगाएँ।",
    "Wrong email or password.": "ईमेल या पासवर्ड ग़लत है।",
    "Confirm your email first: open the link we sent when you signed up (check spam too).":
      "पहले अपना ईमेल पक्का करें: साइन अप के समय भेजा गया लिंक खोलें (स्पैम में भी देखें)।",
    "Too many tries. Wait a few minutes and try again.": "बहुत बार कोशिश हुई। कुछ मिनट रुककर फिर कोशिश करें।",
    "Could not log in. Try again.": "लॉग इन नहीं हो सका। फिर कोशिश करें।",
    "Logged in. Opening your overview...": "लॉग इन हो गया। आपका सारांश खुल रहा है...",
    "Logged in. Taking you back to where you were...": "लॉग इन हो गया। आपको वहीं ले जा रहे हैं जहाँ आप थे...",
    // sign up
    "Sign up | PennyWise": "साइन अप | PennyWise",
    "Create your account": "अपना खाता बनाएँ",
    "Your name, an email and a password, and you are in. Your salary or pocket money, and your budget, come next.":
      "आपका नाम, एक ईमेल और एक पासवर्ड, बस। आपकी सैलरी या जेब खर्च और बजट उसके बाद।",
    "First name": "पहला नाम",
    "Last name": "उपनाम",
    "Username": "यूज़रनेम",
    "For example: riya.k": "जैसे: riya.k",
    "You log in with it. We only email you to confirm it or to reset your password.":
      "इसी से लॉग इन करेंगे। हम ईमेल सिर्फ़ इसे पक्का करने या पासवर्ड रीसेट करने के लिए भेजते हैं।",
    "8 or more characters": "8 या ज़्यादा अक्षर",
    "Upper and lower case": "बड़े और छोटे अक्षर",
    "A number": "एक अंक",
    "I have read the": "मैंने यह पढ़ लिया है:",
    "Create account": "खाता बनाएँ",
    "Already have an account?": "पहले से खाता है?",
    "Start with your salary or pocket money.": "अपनी सैलरी या पॉकेट मनी से शुरू करें।",
    "We do the maths.": "हिसाब हम लगाएँगे।",
    "Free to use, and only you can see your numbers.": "मुफ़्त है, और आपके आँकड़े सिर्फ़ आप देख सकते हैं।",
    "An account with this email already exists. Log in instead, or use \"Forgot password?\" on the log-in page.":
      "इस ईमेल से खाता पहले से है। लॉग इन करें, या लॉग इन पेज पर \"पासवर्ड भूल गए?\" चुनें।",
    "That username is taken. Pick another one.": "यह यूज़रनेम पहले से लिया हुआ है। कोई और चुनें।",
    "Too many sign-ups from here just now. Try again in a little while.": "अभी यहाँ से बहुत साइन अप हुए हैं। थोड़ी देर में फिर कोशिश करें।",
    "That email address does not look right. Check it and try again.": "यह ईमेल पता सही नहीं लगता। जाँचकर फिर कोशिश करें।",
    "Could not create the account. Try again.": "खाता नहीं बन सका। फिर कोशिश करें।",
    "Password needs at least 8 characters, upper and lower case letters, and a number.":
      "पासवर्ड में कम से कम 8 अक्षर, बड़े और छोटे अक्षर, और एक अंक होना चाहिए।",
    "Check your email": "अपना ईमेल देखें",
    "No email after a few minutes? Check your spam folder.": "कुछ मिनट में ईमेल नहीं आया? स्पैम फ़ोल्डर देखें।",
    "The profile did not save.": "प्रोफ़ाइल सेव नहीं हुई।",
    "Account created": "खाता बन गया",
    "Account created. Opening your profile...": "खाता बन गया। आपकी प्रोफ़ाइल खुल रही है...",
    // reset
    "Reset password | PennyWise": "पासवर्ड रीसेट | PennyWise",
    "Reset your password": "अपना पासवर्ड रीसेट करें",
    "Enter the email of your account. We send you a link to choose a new password.":
      "अपने खाते का ईमेल लिखें। हम नया पासवर्ड चुनने का लिंक भेजेंगे।",
    "Send the link": "लिंक भेजें",
    "Remembered it?": "याद आ गया?",
    "Choose a new password": "नया पासवर्ड चुनें",
    "You are almost back in. Pick a password you do not use anywhere else.": "बस हो गया। ऐसा पासवर्ड चुनें जो कहीं और इस्तेमाल नहीं करते।",
    "New password": "नया पासवर्ड",
    "Type it again": "फिर से लिखें",
    "Save the new password": "नया पासवर्ड सेव करें",
    "Locked out?": "लॉग इन नहीं हो रहा?",
    "Back in a minute.": "एक मिनट में वापस।",
    "We email you a link. It works once, for one hour.": "हम आपको एक लिंक ईमेल करेंगे। वह एक बार, एक घंटे तक चलेगा।",
    "That link has expired or was already used. Links work once, for one hour. Ask for a new one below.":
      "यह लिंक पुराना हो गया या पहले ही इस्तेमाल हो चुका है। लिंक एक बार, एक घंटे तक चलता है। नीचे से नया मँगाएँ।",
    "That link did not work. Ask for a new one below.": "यह लिंक काम नहीं किया। नीचे से नया मँगाएँ।",
    "That link did not work. It may have expired. Ask for a new one below.": "यह लिंक काम नहीं किया। शायद पुराना हो गया। नीचे से नया मँगाएँ।",
    "Enter the email of your account. An account made with only a username cannot get emails:":
      "अपने खाते का ईमेल लिखें। सिर्फ़ यूज़रनेम से बने खाते पर ईमेल नहीं आते:",
    "log in with the username, then add your email on the Profile page.": "यूज़रनेम से लॉग इन करें, फिर प्रोफ़ाइल पेज पर अपना ईमेल जोड़ें।",
    "Too many reset emails were asked for just now. Wait a while and try again.": "अभी बहुत रीसेट ईमेल माँगे गए। थोड़ी देर रुककर फिर कोशिश करें।",
    "Reset emails are not switched on for this site yet. Write to pennywisecorps@gmail.com and we will help.":
      "इस साइट पर रीसेट ईमेल अभी चालू नहीं हैं। pennywisecorps@gmail.com पर लिखें, हम मदद करेंगे।",
    "Mail cannot be delivered to that address. Check it for typos.": "इस पते पर ईमेल नहीं पहुँच सकता। ग़लती जाँचें।",
    "Could not send the link. Try again.": "लिंक नहीं भेज सके। फिर कोशिश करें।",
    "Link sent": "लिंक भेज दिया",
    "Check your spam folder if it does not arrive.": "न आए तो स्पैम फ़ोल्डर देखें।",
    "The two passwords are not the same.": "दोनों पासवर्ड एक जैसे नहीं हैं।",
    "That is your current password. Pick a new one.": "यह आपका अभी का पासवर्ड है। नया चुनें।",
    "The reset link has run out. Ask for a new one.": "रीसेट लिंक की समय-सीमा ख़त्म हो गई। नया मँगाएँ।",
    "Could not save the password. Try again.": "पासवर्ड सेव नहीं हुआ। फिर कोशिश करें।",
    "Password saved": "पासवर्ड सेव हो गया",
    "Your new password is saved. Opening your overview...": "आपका नया पासवर्ड सेव हो गया। आपका सारांश खुल रहा है...",
    "Hi,": "नमस्ते,"
  });
  // whole messages, so the part that changes cannot swallow the sentences after it
  P("Value must be at least {s}.", "यह कम से कम $1 होना चाहिए।");
  P("Value must be {s} or less.", "यह $1 या उससे कम होना चाहिए।");
  P("Almost done. We sent a link to {s}. Open it to confirm your email, then you are logged in. No email after a few minutes? Check your spam folder.",
    "बस हो गया। हमने $1 पर लिंक भेजा है। ईमेल पक्का करने के लिए उसे खोलें, फिर आप लॉग इन हो जाएँगे। कुछ मिनट में ईमेल नहीं आया? स्पैम फ़ोल्डर देखें।");
  P("Your account was made, but the profile did not save: {s}. Log in and fill it in on the Profile page.",
    "आपका खाता बन गया, पर प्रोफ़ाइल सेव नहीं हुई: $1। लॉग इन करके प्रोफ़ाइल पेज पर भर दें।");
  // the reason comes from the sign-in service, in English; its usual reasons are below
  P("Pick a stronger password: {s}", function (m, t) { return "ज़्यादा मज़बूत पासवर्ड चुनें: " + t(m[1]); });
  P("Password should be at least {n} characters.", "पासवर्ड कम से कम $1 अक्षर का होना चाहिए।");
  P("Password should contain at least one character of each: {s}", "पासवर्ड में इनमें से हर तरह का कम से कम एक अक्षर होना चाहिए: $1");
  W({ "Password is known to be weak and easy to guess, please choose a different one.": "यह पासवर्ड कमज़ोर है और आसानी से अंदाज़ा लग सकता है, कोई दूसरा चुनें।" });
  P("Nothing matches \"{s}\". Try \"bills\" or \"wish\".", "\"$1\" से कुछ नहीं मिला। \"bills\" या \"wish\" लिखकर देखें।");
  P("{s} | PennyWise", function (m, t) { var v = t(m[1]); return (v === m[1] ? m[1] : v) + " | PennyWise"; });

  /* ------------------------------------------------------------------ Overview */
  W({
    "Dashboard": "सारांश",
    "Dashboard | PennyWise": "सारांश | PennyWise",
    "Where your money stands this month.": "इस महीने आपके पैसे का हाल।",
    "Plan budget": "बजट बनाएँ",
    "Record spending": "खर्च दर्ज करें",
    "Scan & pay": "स्कैन करके भुगतान",
    "This month in numbers": "इस महीने के आँकड़े",
    "Salary or pocket money, monthly": "सैलरी या पॉकेट मनी, हर महीने",
    "Spent so far": "अब तक खर्च",
    "Left to spend": "खर्च के लिए बचा",
    "Over budget by": "बजट से ज़्यादा",
    "Saved for goals": "लक्ष्यों के लिए बचत",
    "Wishes and long-term goals": "इच्छाएँ और लंबे लक्ष्य",
    "Not set": "नहीं भरा",
    "Add it on your profile": "अपनी प्रोफ़ाइल में जोड़ें",
    "No budget set yet": "अभी कोई बजट नहीं",
    "Heads-up": "ध्यान दें",
    "One category to keep an eye on this month": "इस महीने एक कैटेगरी पर नज़र रखें",
    "Move money": "पैसे बदलें",
    "Hidden until the end of the month, unless it gets worse.": "महीने के आख़िर तक छिपा रहेगा, जब तक हालत और न बिगड़े।",
    "See your year": "अपना साल देखें",
    "Hidden. Your year in review is always on the Monthly review page, under Year.":
      "छिपा दिया। आपके साल का हिसाब हमेशा \u201cमहीने का हिसाब\u201d पेज पर, \u201cसाल\u201d में मिलेगा।",
    "Safe to spend today": "आज इतना खर्च कर सकते हैं",
    "What is left this month, shared over the days left": "इस महीने का बचा पैसा, बचे दिनों में बाँटकर",
    "Plan your budget first, and this shows what you can spend each day.": "पहले अपना बजट बनाएँ, फिर यहाँ दिखेगा कि रोज़ कितना खर्च कर सकते हैं।",
    "Plan your budget": "अपना बजट बनाएँ",
    "Spent each day": "रोज़ का खर्च",
    "Safe each day from today": "आज से रोज़ इतना",
    "You are offline. This fills in once you are back.": "आप ऑफ़लाइन हैं। ऑनलाइन होते ही यह भर जाएगा।",
    "Could not load this right now.": "अभी यह लोड नहीं हो सका।",
    "This week": "यह हफ़्ता",
    "After two full weeks of entries, this compares each week with a usual one.": "दो पूरे हफ़्तों की एंट्री के बाद, यह हर हफ़्ते को आम हफ़्ते से मिलाएगा।",
    "This needs the latest database update.": "इसके लिए नया डेटाबेस अपडेट चाहिए।",
    "Coming up": "आने वाले",
    "Bills and repeating payments, next 10 days": "अगले 10 दिनों के बिल और हर महीने के भुगतान",
    "Nothing due in the next 10 days.": "अगले 10 दिनों में कुछ नहीं देना है।",
    "Add rent, a SIP or a subscription so PennyWise remembers it": "किराया, SIP या सब्सक्रिप्शन जोड़ें ताकि PennyWise याद रखे",
    "That did not work. Try again.": "यह काम नहीं किया। फिर कोशिश करें।",
    "You seem to be offline. Try again when you are back.": "लगता है आप ऑफ़लाइन हैं। ऑनलाइन होने पर फिर कोशिश करें।",
    "Open the file to add the reminders to your calendar. Each one reminds you the day before and on the day.":
      "रिमाइंडर कैलेंडर में जोड़ने के लिए फ़ाइल खोलें। हर रिमाइंडर एक दिन पहले और उसी दिन याद दिलाएगा।",
    "Recent cash": "हाल का नकद",
    "Took out cash": "नकद निकाला",
    "Paid in cash": "नकद दिया",
    "Count my cash": "मेरा नकद गिनें",
    "Carry cash? Tell PennyWise how much you have, and what you pay in cash comes off it.":
      "नकद रखते हैं? PennyWise को बताएँ कितना है, और नकद से किया खर्च उसमें से घटता जाएगा।",
    "Track my cash": "मेरा नकद ट्रैक करें",
    "Counted": "गिना",
    "Cash in": "नकद आया",
    "Below zero: more was paid in cash than was added. Count your cash to set it right.":
      "शून्य से नीचे: जितना नकद जोड़ा, उससे ज़्यादा दिया गया। ठीक करने के लिए अपना नकद गिनें।",
    "No cash right now. Add it when you take some out.": "अभी कोई नकद नहीं। निकालें तो यहाँ जोड़ें।",
    "Taken out or received, less what you paid in cash": "निकाला या मिला, उसमें से नकद में दिया घटाकर",
    "Enter the cash you have now, or 0.": "अभी जितना नकद है वह लिखें, या 0।",
    "Enter how much cash.": "कितना नकद, लिखें।",
    "Enter an amount above zero.": "शून्य से ज़्यादा रकम लिखें।",
    "That is more than PennyWise can keep.": "यह PennyWise की सीमा से ज़्यादा है।",
    "How much cash do you have?": "आपके पास कितना नकद है?",
    "How much?": "कितना?",
    "ATM, HDFC": "ATM, HDFC",
    "From an ATM, or cash someone gave you. It is not spending; what you pay with it is.":
      "ATM से, या किसी ने नकद दिया। यह खर्च नहीं है; इससे जो देंगे वह खर्च है।",
    "Count the cash in your wallet. When you add spending with \u201cPaid in cash\u201d on, it comes off this.":
      "अपने बटुए का नकद गिनें। \u201cनकद दिया\u201d चालू करके खर्च जोड़ेंगे तो वह इसमें से घटेगा।",
    "Count the cash in your wallet. Cash in hand is set to that, so it matches again.":
      "अपने बटुए का नकद गिनें। हाथ में नकद उतना कर दिया जाएगा, ताकि हिसाब फिर मिल जाए।",
    "Cash you have now": "अभी आपके पास नकद",
    "Could not save it": "सेव नहीं हो सका",
    "Could not save it. Check your connection and try again.": "सेव नहीं हो सका। इंटरनेट जाँचकर फिर कोशिश करें।",
    "Hidden. To track cash later, search for \u201cCash in hand\u201d.": "छिपा दिया। बाद में नकद ट्रैक करना हो तो \u201cहाथ में नकद\u201d खोजें।",
    "Remove this?": "इसे हटाएँ?",
    "Could not remove it. Try again.": "हटाया नहीं जा सका। फिर कोशिश करें।",
    "This month so far": "इस महीने अब तक",
    "Spent of budget": "बजट में से खर्च",
    "Steady": "बराबर",
    "You spent less than the month before. Biggest category: none.": "आपने पिछले महीने से कम खर्च किया।",
    "You spent about the same as the month before.": "आपने पिछले महीने जितना ही खर्च किया।",
    "No recap saved for last month. See how this month is going so far.": "पिछले महीने का हिसाब सेव नहीं है। देखें यह महीना अब तक कैसा चल रहा है।",
    "Open the review": "हिसाब खोलें",
    "Where your money goes": "आपका पैसा कहाँ जाता है",
    "Spent, saved, still budgeted and not yet planned": "खर्च, बचत, बजट में बाकी और जिसकी योजना नहीं बनी",
    "Doughnut chart splitting your monthly income into money spent, goal savings, budgeted but not yet spent, and not budgeted":
      "डोनट चार्ट: आपकी महीने की आमदनी, खर्च, लक्ष्यों की बचत, बजट में बाकी और बिना बजट वाले हिस्सों में बँटी",
    "No budget yet": "अभी कोई बजट नहीं",
    "Budget and spending by category": "कैटेगरी के हिसाब से बजट और खर्च",
    "Grey is what you planned, pink is what you have spent": "सलेटी आपकी योजना है, गुलाबी आपका खर्च",
    "Bar chart comparing budgeted versus actual spending per category": "बार चार्ट: हर कैटेगरी में बजट और असली खर्च की तुलना",
    "No spending recorded yet": "अभी कोई खर्च दर्ज नहीं",
    "No budget yet. Split your monthly money into categories and this bar fills as you record spending.":
      "अभी कोई बजट नहीं। अपने महीने के पैसे को कैटेगरी में बाँटें, खर्च दर्ज करते ही यह पट्टी भरेगी।",
    "Goal savings": "लक्ष्यों की बचत",
    "Goal Savings": "लक्ष्यों की बचत",
    "Budgeted, not yet spent": "बजट में, अभी खर्च नहीं",
    "Not budgeted": "बजट से बाहर",
    "monthly income": "महीने की आमदनी",
    "left this month": "इस महीने बचा",
    "Could not load your profile. Some data may be missing.": "आपकी प्रोफ़ाइल लोड नहीं हो सकी। कुछ जानकारी छूट सकती है।",
    "Could not load your budget data.": "आपका बजट लोड नहीं हो सका।",
    "Plan ahead": "आगे की योजना",
    "Save for a wish": "किसी इच्छा के लिए बचाएँ",
    "A phone, a trip, a gift. See what to put aside each month.": "फ़ोन, घूमना, कोई तोहफ़ा। देखें हर महीने कितना अलग रखना है।",
    "Plan a long-term goal": "लंबे लक्ष्य की योजना बनाएँ",
    "A car, a home, a business. Spread it over the years it takes.": "कार, घर, कारोबार। जितने साल लगें, उनमें बाँट दें।",
    "Keep bills on time": "बिल समय पर भरें",
    "Electricity, mobile, rent and more, sorted by due date.": "बिजली, मोबाइल, किराया और भी, देय तारीख़ के हिसाब से।",
    "Tip:": "सुझाव:",
    "Look over your spending once a week. Small leaks are easier to fix before the month ends.":
      "हफ़्ते में एक बार अपना खर्च देखें। छोटी चूक महीना ख़त्म होने से पहले आसानी से सुधरती है।",
    "Set goals you can keep. A smaller monthly saving you hit beats a big one you skip.":
      "ऐसे लक्ष्य रखें जो निभा सकें। छोटी बचत जो हर महीने हो, बड़ी बचत से बेहतर है जो छूट जाए।",
    "Give flexible categories a fixed amount, like an envelope of cash, and stop when it runs out.":
      "घटने-बढ़ने वाली कैटेगरी को तय रकम दें, जैसे नकद का लिफ़ाफ़ा, और ख़त्म होते ही रुक जाएँ।",
    "Move your savings out on payday, before the month has a chance to spend it.":
      "सैलरी आते ही बचत अलग कर दें, इससे पहले कि महीना उसे खर्च कर दे।",
    "Tip: Give flexible categories a fixed amount, like an envelope of cash, and stop when it runs out.":
      "सुझाव: घटने-बढ़ने वाली कैटेगरी को तय रकम दें, जैसे नकद का लिफ़ाफ़ा, और ख़त्म होते ही रुक जाएँ।",
    "Your": "आपका",
    "in review is ready: month by month, where it went, and a picture to share.": "का हिसाब तैयार है: महीना दर महीना, पैसा कहाँ गया, और शेयर करने के लिए एक तस्वीर।"
  });
  P("Over {n} months, about {m} a month", "$1 महीनों में, लगभग $2 महीना");
  P("of {m} budgeted", "$1 के बजट में से");
  P("{n} days left this month", "इस महीने $1 दिन बचे हैं");
  P("{n} day left this month", "इस महीने $1 दिन बचा है");
  P("{m} of {m} spent, {n}% of the way through the month. Your spending is ahead of the month.",
    "$2 में से $1 खर्च, महीना $3% बीत चुका। आपका खर्च महीने से आगे चल रहा है।");
  P("{m} of {m} spent, {n}% of the way through the month. Your spending is behind the month, which is good.",
    "$2 में से $1 खर्च, महीना $3% बीत चुका। आपका खर्च महीने से पीछे है, जो अच्छा है।");
  P("{m} of {m} spent, {n}% of the way through the month. Your spending is in step with the month.",
    "$2 में से $1 खर्च, महीना $3% बीत चुका। आपका खर्च महीने के साथ-साथ चल रहा है।");
  P("You spent less than the month before. Biggest category: {s}.", "आपने पिछले महीने से कम खर्च किया। सबसे बड़ी कैटेगरी: $1।");
  P("You spent more than the month before, mostly on {s}.", function (m) {
    return "आपने पिछले महीने से ज़्यादा खर्च किया, सबसे ज़्यादा " + (m[1] === "several categories" ? "कई कैटेगरी" : m[1]) + " पर।";
  });
  P("{d}% less", "$1% कम");
  P("{d}% more", "$1% ज़्यादा");
  // heads-up (pw-logic.js alertText, dashboard.alerts.js)
  P("{n} categories to keep an eye on this month (the {n} that matter most)", "इस महीने $1 कैटेगरी पर नज़र रखें (सबसे ज़रूरी $2)");
  P("{n} categories to keep an eye on this month", "इस महीने $1 कैटेगरी पर नज़र रखें");
  P("{s} is {m} over its budget", "$1 अपने बजट से $2 ज़्यादा है");
  P("{m} spent of {m}, on the last day of the month.", "$2 में से $1 खर्च, आज महीने का आख़िरी दिन है।");
  P("{m} spent of {m}, with {n} day left.", "$2 में से $1 खर्च, $3 दिन बचा है।");
  P("{m} spent of {m}, with {n} days left.", "$2 में से $1 खर्च, $3 दिन बचे हैं।");
  P("{s} is {n}% used on the last day of the month", "$1 का $2% इस्तेमाल, आज महीने का आख़िरी दिन है");
  P("{s} is {n}% used with {n} day left", "$1 का $2% इस्तेमाल, $3 दिन बचा है");
  P("{s} is {n}% used with {n} days left", "$1 का $2% इस्तेमाल, $3 दिन बचे हैं");
  P("{m} left: about {m} a day to make it last.", "$1 बचा है: महीना चलाने के लिए लगभग $2 रोज़।");
  P("At this pace, {s} runs out around {s}", function (m) { return "इसी रफ़्तार से " + m[1] + " लगभग " + date(m[2]) + " तक ख़त्म हो जाएगा"; });
  P("{m} of {m} used. To make it last: about {m} a day.", "$2 में से $1 इस्तेमाल। महीना चलाने के लिए: लगभग $3 रोज़।");
  P("{n}% of the budget used, {n}% of the month gone", "बजट का $1% इस्तेमाल, महीने का $2% बीता");
  P("Hide {s} for the rest of the month", "$1 को महीने के बाकी दिनों के लिए छिपाएँ");
  // safe to spend today, this week, coming up (dashboard.today.js)
  P("a day for the last day this month, {m} in all.", "रोज़, महीने के आख़िरी दिन के लिए, कुल $1।");
  P("a day for the {n} days left this month, {m} in all.", "रोज़, इस महीने के बचे $1 दिनों के लिए, कुल $2।");
  P("a day for the last day this month, {m} in all. {m} is kept aside for a repeating payment still to come.",
    "रोज़, महीने के आख़िरी दिन के लिए, कुल $1। $2 आने वाले एक मासिक भुगतान के लिए अलग रखा है।");
  P("a day for the last day this month, {m} in all. {m} is kept aside for {n} repeating payments still to come.",
    "रोज़, महीने के आख़िरी दिन के लिए, कुल $1। $2 आने वाले $3 मासिक भुगतानों के लिए अलग रखा है।");
  P("a day for the {n} days left this month, {m} in all. {m} is kept aside for a repeating payment still to come.",
    "रोज़, इस महीने के बचे $1 दिनों के लिए, कुल $2। $3 आने वाले एक मासिक भुगतान के लिए अलग रखा है।");
  P("a day for the {n} days left this month, {m} in all. {m} is kept aside for {n} repeating payments still to come.",
    "रोज़, इस महीने के बचे $1 दिनों के लिए, कुल $2। $3 आने वाले $4 मासिक भुगतानों के लिए अलग रखा है।");
  P("You have spent {m} more than this month's budget.", "आप इस महीने के बजट से $1 ज़्यादा खर्च कर चुके हैं।");
  P("What is left ({m}) is less than the {m} kept aside for a repeating payment still to come. Move money between categories, or spend less until next month.",
    "बचा पैसा ($1) आने वाले एक मासिक भुगतान के लिए अलग रखे $2 से कम है। कैटेगरी के बीच पैसे बदलें, या अगले महीने तक कम खर्च करें।");
  P("What is left ({m}) is less than the {m} kept aside for {n} repeating payments still to come. Move money between categories, or spend less until next month.",
    "बचा पैसा ($1) आने वाले $3 मासिक भुगतानों के लिए अलग रखे $2 से कम है। कैटेगरी के बीच पैसे बदलें, या अगले महीने तक कम खर्च करें।");
  P("What is left ({m}) is the {m} kept aside for a repeating payment still to come. Move money between categories, or spend less until next month.",
    "बचा पैसा ($1) उतना ही है जितना ($2) आने वाले एक मासिक भुगतान के लिए अलग रखा है। कैटेगरी के बीच पैसे बदलें, या अगले महीने तक कम खर्च करें।");
  P("What is left ({m}) is the {m} kept aside for {n} repeating payments still to come. Move money between categories, or spend less until next month.",
    "बचा पैसा ($1) उतना ही है जितना ($2) आने वाले $3 मासिक भुगतानों के लिए अलग रखा है। कैटेगरी के बीच पैसे बदलें, या अगले महीने तक कम खर्च करें।");
  patterns.push([new RegExp("^Since Monday, (.+)$"), function (m) { return "सोमवार, " + date(m[1]) + " से"; }]);
  patterns.push([new RegExp("^About the same as a usual week by (" + DAY_RE + ")\\.$"), function (m) { return date(m[1]) + " तक आम हफ़्ते जितना ही।"; }]);
  patterns.push([new RegExp("^than a usual week by (" + DAY_RE + ") \\((.+)\\)\\.$"), function (m) { return "(" + date(m[1]) + " तक आम हफ़्ते में " + m[2] + ")।"; }]);
  P("{m} higher than usual", "$1 आम से ज़्यादा");
  P("{m} lower than usual", "$1 आम से कम");
  P("{m} more", "$1 ज़्यादा");
  P("{m} less", "$1 कम");
  P("{m} · due today", "$1 · आज देना है");
  P("{m} · due tomorrow", "$1 · कल देना है");
  P("{m} · due on {s}", function (m) { return m[1] + " · " + date(m[2]) + " को देना है"; });
  P("{m} · was due yesterday", "$1 · कल देना था");
  P("{m} · was due {n} days ago", "$1 · $2 दिन पहले देना था");
  P("{m} · added today by itself", "$1 · आज अपने-आप जुड़ेगा");
  P("{m} · added tomorrow by itself", "$1 · कल अपने-आप जुड़ेगा");
  P("{m} · added on {s} by itself", function (m) { return m[1] + " · " + date(m[2]) + " को अपने-आप जुड़ेगा"; });
  P("Skip {s} this month", "$1 इस महीने छोड़ें");
  P("{s}: {m} added to your spending.", "$1: $2 आपके खर्च में जुड़ गया।");
  P("It added to your spending.", "आपके खर्च में जुड़ गया।");
  P("{s} is skipped this month. It comes back next month.", "$1 इस महीने छोड़ दिया। अगले महीने फिर आएगा।");
  // cash in hand (dashboard.cash.js)
  P("Done. Cash in hand is {m}.", "हो गया। हाथ में नकद अब $1 है।");
  P("Already right: {m}.", "पहले से सही है: $1।");
  P("Cash in hand is now {m}.", "हाथ में नकद अब $1 है।");
  P("{m} added to your cash in hand.", "$1 आपके हाथ के नकद में जुड़ गया।");
  P("{m} comes off your cash in hand, and the total changes back.", "$1 आपके हाथ के नकद से हटेगा, और कुल रकम पहले जैसी हो जाएगी।");

  /* ------------------------------------------------------------------ quick add, voice, new month, offline (pw-everyday.js) */
  W({
    "Spent something?": "कुछ खर्च किया?",
    "120 eggs": "120 दूध",
    "Say it": "बोलकर लिखें",
    "Use voice": "आवाज़ से लिखें",
    "Stop listening": "सुनना बंद करें",
    "Type an amount and what it was for": "रकम और किसलिए, लिखें",
    "Add the amount, like 120": "रकम लिखें, जैसे 120",
    "Add the amount, like \u201c120 eggs\u201d.": "रकम लिखें, जैसे \u201c120 दूध\u201d।",
    "Open PennyWise once while online so it knows your categories.": "ऑनलाइन रहते हुए PennyWise एक बार खोलें, ताकि उसे आपकी कैटेगरी पता हों।",
    "You have no spending categories yet. Make your budget plan first.": "अभी खर्च की कोई कैटेगरी नहीं है। पहले अपना बजट प्लान बनाएँ।",
    "Pick a category.": "कोई कैटेगरी चुनें।",
    "That did not save. Try again.": "सेव नहीं हुआ। फिर कोशिश करें।",
    "Check it, then press Save.": "जाँच लें, फिर \u201cसेव करें\u201d दबाएँ।",
    "Add the amount, like 120, then press Save.": "रकम लिखें, जैसे 120, फिर \u201cसेव करें\u201d दबाएँ।",
    "Listening\u2026 say the amount and what it was for": "सुन रहे हैं\u2026 रकम और किसलिए, बोलें",
    "Say the amount and what it was for": "रकम और किसलिए, बोलें",
    "The microphone is blocked for this site. Allow it in the browser\u2019s site settings, or type instead.":
      "इस साइट के लिए माइक बंद है। ब्राउज़र की साइट सेटिंग में चालू करें, या लिखकर जोड़ें।",
    "Voice is turned off in this browser. Type it instead.": "इस ब्राउज़र में आवाज़ बंद है। लिखकर जोड़ें।",
    "Didn\u2019t hear anything. Tap the microphone and say it again, like \u201c120 eggs\u201d.":
      "कुछ सुनाई नहीं दिया। माइक दबाकर फिर बोलें, जैसे \u201c120 दूध\u201d।",
    "No microphone was found. Type it instead.": "कोई माइक नहीं मिला। लिखकर जोड़ें।",
    "Voice needs the internet in this browser. Type it instead, or try again when you are online.":
      "इस ब्राउज़र में आवाज़ के लिए इंटरनेट चाहिए। लिखकर जोड़ें, या ऑनलाइन होने पर फिर कोशिश करें।",
    "Voice does not work for this language here. Type it instead.": "यहाँ इस भाषा में आवाज़ काम नहीं करती। लिखकर जोड़ें।",
    "This phone has no voice typing. Type it instead.": "इस फ़ोन में वॉइस टाइपिंग नहीं है। लिखकर जोड़ें।",
    "Voice typing stopped. Try again, or type it.": "वॉइस टाइपिंग रुक गई। फिर कोशिश करें, या लिखकर जोड़ें।",
    "Voice is not working in this browser. Type it instead.": "इस ब्राउज़र में आवाज़ काम नहीं कर रही। लिखकर जोड़ें।",
    "Voice stopped. Try again, or type it.": "आवाज़ रुक गई। फिर कोशिश करें, या लिखकर जोड़ें।",
    "Didn\u2019t catch that. Tap the microphone and try again, or type it.": "समझ नहीं आया। माइक दबाकर फिर कोशिश करें, या लिखकर जोड़ें।",
    "Your phone\u2019s voice typing turns what you say into words (on the phone when it can, otherwise its maker\u2019s online service). PennyWise only gets the words, and nothing is saved until you press Save.":
      "आपके फ़ोन की वॉइस टाइपिंग आपकी बात को शब्दों में बदलती है (हो सके तो फ़ोन पर ही, वरना फ़ोन बनाने वाली कंपनी की ऑनलाइन सर्विस से)। PennyWise को सिर्फ़ शब्द मिलते हैं, और \u201cसेव करें\u201d दबाने तक कुछ सेव नहीं होता।",
    "Your browser turns what you say into words, usually with an online speech service that gets the sound. PennyWise only gets the words, and nothing is saved until you press Save.":
      "आपका ब्राउज़र आपकी बात को शब्दों में बदलता है, आमतौर पर किसी ऑनलाइन स्पीच सर्विस से, जिसे आवाज़ भेजी जाती है। PennyWise को सिर्फ़ शब्द मिलते हैं, और \u201cसेव करें\u201d दबाने तक कुछ सेव नहीं होता।",
    "A new month has started. Last month is saved in Monthly review.": "नया महीना शुरू हो गया। पिछला महीना \u201cमहीने का हिसाब\u201d में सेव है।",
    "The entry you made offline is now saved.": "ऑफ़लाइन की गई आपकी एंट्री अब सेव हो गई।",
    "Not sent yet": "अभी भेजा नहीं गया",
    "Log out anyway": "फिर भी लॉग आउट करें",
    "Stay logged in": "लॉग इन रहें",
    "Log in to add spending.": "खर्च जोड़ने के लिए लॉग इन करें।",
    "PennyWise is installed. Open it from your home screen or app list.": "PennyWise इंस्टॉल हो गया। होम स्क्रीन या ऐप लिस्ट से खोलें।",
    // reminders on the phone
    "Tap to see your bills.": "अपने बिल देखने के लिए टैप करें।",
    "Anything paid in cash today?": "आज कुछ नकद दिया?",
    "Tap to add it in one line, like \u201c120 eggs\u201d.": "एक लाइन में जोड़ने के लिए टैप करें, जैसे \u201c120 दूध\u201d।",
    "Mid-month check": "महीने के बीच की जाँच",
    "One week left this month": "इस महीने एक हफ़्ता बचा है",
    "Bill due (PennyWise)": "बिल देना है (PennyWise)",
    "PennyWise adds this to your spending by itself.": "PennyWise इसे आपके खर्च में अपने-आप जोड़ देगा।",
    "Open PennyWise to add it to your spending.": "खर्च में जोड़ने के लिए PennyWise खोलें।",
    // the home-screen widget
    "Hidden while the app lock is on. Open PennyWise to see it.": "ऐप लॉक चालू है, इसलिए छिपा है। देखने के लिए PennyWise खोलें।",
    "Open PennyWise to bring this up to date.": "इसे ताज़ा करने के लिए PennyWise खोलें।",
    "Plan your budget in PennyWise to see what you can spend each day.": "रोज़ कितना खर्च कर सकते हैं, यह देखने के लिए PennyWise में बजट बनाएँ।",
    "Sort it": "इसे दर्ज करें",
    "Sort them": "इन्हें दर्ज करें"
  });
  P("Your browser turns what you say into words using {s}\u2019s speech service, which gets the sound. PennyWise only gets the words, and nothing is saved until you press Save.",
    "आपका ब्राउज़र आपकी बात को $1 की स्पीच सर्विस से शब्दों में बदलता है, जिसे आवाज़ भेजी जाती है। PennyWise को सिर्फ़ शब्द मिलते हैं, और \u201cसेव करें\u201d दबाने तक कुछ सेव नहीं होता।");
  P("{m} for {s}, paid in cash, is kept on this device and will be added when you are back online.",
    "$2 के लिए $1, नकद में दिया, इसी डिवाइस पर रखा है और ऑनलाइन होते ही जुड़ जाएगा।");
  P("{m} for {s} is kept on this device and will be added when you are back online.",
    "$2 के लिए $1 इसी डिवाइस पर रखा है और ऑनलाइन होते ही जुड़ जाएगा।");
  P("{m} added to {s}, paid in cash.", "$1 $2 में जुड़ गया, नकद में दिया।");
  P("{m} added to {s}.", "$1 $2 में जुड़ गया।");
  P("{s} is now {m} over its budget for this month.", "$1 अब इस महीने के बजट से $2 ज़्यादा है।");
  P("{s} has used {n}% of its budget. {m} left.", "$1 का $2% बजट इस्तेमाल हो गया। $3 बचा है।");
  P("A new month has started. Last month is saved in Monthly review. {m} left over was added to this month's categories.",
    "नया महीना शुरू हो गया। पिछला महीना \u201cमहीने का हिसाब\u201d में सेव है। बचे हुए $1 इस महीने की कैटेगरी में जोड़ दिए।");
  P("A new month has started. Last month is saved in Monthly review. {m} left over went to \u201c{s}\u201d.",
    "नया महीना शुरू हो गया। पिछला महीना \u201cमहीने का हिसाब\u201d में सेव है। बचे हुए $1 \u201c$2\u201d में गए।");
  P("Added for this month: {s}.", function (m) {
    return "इस महीने के लिए जोड़े गए: " + m[1].replace(/ and (\d+) more$/, " और $1 और") + "।";
  });
  P("{n} entries you made offline are now saved.", "ऑफ़लाइन की गई आपकी $1 एंट्री अब सेव हो गईं।");
  P("Could not add {s}: its category may have been removed. Add it again on Spending.",
    "$1 नहीं जुड़ सका: शायद उसकी कैटेगरी हटा दी गई। \u201cखर्च\u201d पेज पर फिर से जोड़ें।");
  P("1 entry you made offline has not been sent yet. Logging out clears this device, so it would be lost.",
    "ऑफ़लाइन की गई 1 एंट्री अभी भेजी नहीं गई। लॉग आउट करने से यह डिवाइस साफ़ हो जाता है, तो वह खो जाएगी।");
  P("{n} entries you made offline have not been sent yet. Logging out clears this device, so they would be lost.",
    "ऑफ़लाइन की गई $1 एंट्री अभी भेजी नहीं गईं। लॉग आउट करने से यह डिवाइस साफ़ हो जाता है, तो वे खो जाएँगी।");
  // reminders
  P("{s} is due tomorrow", "$1 कल देना है");
  P("{m}. Tap to see your bills.", "$1। अपने बिल देखने के लिए टैप करें।");
  P("{s} is added today", "$1 आज जुड़ेगा");
  P("{s} is due today", "$1 आज देना है");
  P("{m}. PennyWise adds it to your spending.", "$1। PennyWise इसे आपके खर्च में अपने-आप जोड़ देगा।");
  P("{m}. Tap to add it or skip it this month.", "$1। जोड़ने या इस महीने छोड़ने के लिए टैप करें।");
  P("{s}, {s} and {n} more need a look. Tap to see where you are.", "$1, $2 और $3 और कैटेगरी पर ध्यान दें। हाल देखने के लिए टैप करें।");
  P("{s} and {s} need a look. Tap to see where you are.", "$1 और $2 पर ध्यान दें। हाल देखने के लिए टैप करें।");
  P("{s} needs a look. Tap to see where you are.", "$1 पर ध्यान दें। हाल देखने के लिए टैप करें।");
  // the widget
  P("{m} over this month's budget.", "इस महीने के बजट से $1 ज़्यादा।");
  P("{m} left, all kept for repeating payments still to come.", "$1 बचा है, सब आने वाले मासिक भुगतानों के लिए रखा है।");
  P("{m} in all for the last day this month.", "महीने के आख़िरी दिन के लिए कुल $1।");
  P("{m} in all for the {n} days left this month.", "इस महीने के बचे $2 दिनों के लिए कुल $1।");
  // bank SMS note
  P("{n} new payment", "$1 नया भुगतान");
  P("{n} new payments", "$1 नए भुगतान");
  P("in your bank messages ({m}). Say what it was for and PennyWise files it.", "आपके बैंक मैसेज में ($1)। बताइए यह किसलिए था, PennyWise इसे सही जगह दर्ज कर देगा।");
  P("in your bank messages ({m}). Say what they were for and PennyWise files them.", "आपके बैंक मैसेज में ($1)। बताइए ये किसलिए थे, PennyWise इन्हें सही जगह दर्ज कर देगा।");

  /* ------------------------------------------------------------------ Spending (BudgetTrack.html, move money) */
  W({
    "Spending | PennyWise": "खर्च | PennyWise",
    "Track your spending": "अपना खर्च देखें",
    "Record what you spend and see how much each category has left this month.": "जो खर्च करें वह दर्ज करें, और देखें इस महीने हर कैटेगरी में कितना बचा है।",
    "Export PDF": "PDF बनाएँ",
    "Change budget": "बजट बदलें",
    "Monthly income": "महीने की आमदनी",
    "What was it for?": "किसलिए था?",
    "rent, eggs, petrol...": "किराया, दूध, पेट्रोल...",
    "Amount spent": "खर्च की रकम",
    "Pay with UPI and file it here by itself": "UPI से भुगतान करें, यहाँ अपने-आप दर्ज हो जाएगा",
    "Remaining budget": "बचा हुआ बजट",
    "Budget summary": "बजट का सार",
    "Grey is the budget, pink is what you have spent": "सलेटी बजट है, गुलाबी आपका खर्च",
    "Open a category to correct its budget or what you have spent": "बजट या खर्च सुधारने के लिए कैटेगरी खोलें",
    "Edit amounts": "रकम बदलें",
    "Saved when you leave the field.": "बॉक्स से बाहर आते ही सेव हो जाता है।",
    "Fully used": "पूरा इस्तेमाल",
    "Nothing left": "कुछ नहीं बचा",
    "Over budget": "बजट से ज़्यादा",
    "Split your salary or pocket money into categories first. Then record what you spend here.":
      "पहले अपनी सैलरी या पॉकेट मनी को कैटेगरी में बाँटें। फिर यहाँ अपना खर्च दर्ज करें।",
    "Could not load your profile. Please refresh and try again.": "आपकी प्रोफ़ाइल लोड नहीं हो सकी। पेज फिर से खोलकर कोशिश करें।",
    "Not sure where this goes. Pick the category and PennyWise will remember.": "पक्का नहीं कि यह कहाँ जाएगा। कैटेगरी चुनें, PennyWise याद रखेगा।",
    "Enter an amount greater than zero.": "शून्य से ज़्यादा रकम लिखें।",
    "Selected category not found.": "चुनी गई कैटेगरी नहीं मिली।",
    "Budget amount cannot be negative.": "बजट की रकम शून्य से कम नहीं हो सकती।",
    "Budget saved.": "बजट सेव हो गया।",
    "Spent amount cannot be negative.": "खर्च की रकम शून्य से कम नहीं हो सकती।",
    "Spending saved.": "खर्च सेव हो गया।",
    "All changes saved successfully!": "सारे बदलाव सेव हो गए!",
    "Payments this month": "इस महीने के भुगतान",
    "Amounts in Indian rupees. Made with PennyWise, pennywisecorps.pages.dev": "रकम भारतीय रुपये में। PennyWise से बना, pennywisecorps.pages.dev",
    "Add a budget first, then export it.": "पहले बजट जोड़ें, फिर PDF बनाएँ।",
    "Making your PDF...": "आपकी PDF बन रही है...",
    "PDF downloaded.": "PDF डाउनलोड हो गई।",
    "Could not make the PDF. Please try again.": "PDF नहीं बन सकी। फिर कोशिश करें।",
    "PDF saved to your phone's Downloads folder.": "PDF आपके फ़ोन के Downloads फ़ोल्डर में सेव हो गई।",
    "Could not save the PDF. Please try again.": "PDF सेव नहीं हो सकी। फिर कोशिश करें।",
    "Move what is left in one category to another, for this month only. Next month both start again from your plan.":
      "एक कैटेगरी का बचा पैसा दूसरी में डालें, सिर्फ़ इस महीने के लिए। अगले महीने दोनों फिर आपकी योजना से शुरू होंगी।",
    "You need at least two categories to move money between them.": "पैसे बदलने के लिए कम से कम दो कैटेगरी चाहिए।",
    "No category has money left to move this month.": "इस महीने किसी कैटेगरी में बदलने लायक पैसा नहीं बचा।",
    "Pick both categories.": "दोनों कैटेगरी चुनें।",
    "Pick two different categories.": "दो अलग कैटेगरी चुनें।",
    "Moving money needs the latest database update.": "पैसे बदलने के लिए नया डेटाबेस अपडेट चाहिए।"
  });
  P("You chose {s}. PennyWise will remember it.", "आपने $1 चुना। PennyWise इसे याद रखेगा।");
  P("You filed this under {s} before.", "पहले आपने इसे $1 में रखा था।");
  P("You filed payments to this UPI ID under {s} before.", "पहले आपने इस UPI ID के भुगतान $1 में रखे थे।");
  P("Matches your {s} category.", "आपकी $1 कैटेगरी से मेल खाता है।");
  P("Best guess: {s}. Change it if that is wrong.", "अंदाज़ा: $1। ग़लत हो तो बदल दें।");
  P("Looks like {s}.", "$1 लगता है।");
  P("of {m}", "$1 में से");
  P("{m} left", "$1 बचा");
  P("{m} over", "$1 ज़्यादा");
  P("{n}% used", "$1% इस्तेमाल");
  P("{s} budget amount", "$1 की बजट रकम");
  P("{s} amount spent", "$1 में खर्च की रकम");
  P("{s} is over budget", "$1 बजट से ज़्यादा है");
  P("by {m} this month.", "इस महीने $1 से।");
  P("Could not add that spending: {s}", "यह खर्च नहीं जुड़ सका: $1");
  P("Showing the latest {n} payments. Pay with UPI lists them all.", "आख़िरी $1 भुगतान दिख रहे हैं। सारे भुगतान \u201cUPI से भुगतान\u201d पेज पर हैं।");
  P("Could not load your categories: {s}", "आपकी कैटेगरी लोड नहीं हो सकीं: $1");
  P("That is more than {s} has left ({m}).", "यह $1 में बचे पैसे ($2) से ज़्यादा है।");
  P("Moved {m} from {s} to {s} for this month.", "इस महीने के लिए $1, $2 से $3 में बदल दिए।");

  /* ------------------------------------------------------------------ Pay with UPI, Get paid (pay.html) */
  W({
    "Pay with UPI | PennyWise": "UPI से भुगतान | PennyWise",
    "Pay any UPI ID and write what it was for. PennyWise files the amount under the right budget category by itself.":
      "किसी भी UPI ID पर भुगतान करें और लिखें किसलिए था। PennyWise रकम को सही बजट कैटेगरी में अपने-आप दर्ज कर देगा।",
    "New payment": "नया भुगतान",
    "Plan your budget first, so PennyWise has categories to file payments under.": "पहले अपना बजट बनाएँ, ताकि भुगतान दर्ज करने के लिए कैटेगरी हों।",
    "UPI payments are in Indian rupees, and PennyWise is set to": "UPI भुगतान भारतीय रुपये में होते हैं, और PennyWise में चुनी मुद्रा है",
    "another currency": "कोई और मुद्रा",
    ". You can still add payments you made. To pay with UPI, switch to Indian rupees in":
      "। आप किए गए भुगतान फिर भी जोड़ सकते हैं। UPI से भुगतान के लिए, भारतीय रुपया चुनें यहाँ:",
    "What would you like to do?": "आप क्या करना चाहेंगे?",
    "Pay now": "अभी भुगतान करें",
    "Add one I paid": "किया हुआ भुगतान जोड़ें",
    "Get paid": "पैसे पाएँ",
    "Paste the bank SMS or UPI receipt": "बैंक SMS या UPI रसीद पेस्ट करें",
    "PennyWise reads the amount, who was paid and the date from it. Nothing is sent anywhere.":
      "PennyWise इसमें से रकम, किसे दिया और तारीख़ पढ़ लेगा। कुछ भी कहीं नहीं भेजा जाता।",
    "UPI ID": "UPI ID",
    "name@bank": "name@bank",
    "Scan QR": "QR स्कैन करें",
    "Who you are paying": "किसे भुगतान कर रहे हैं",
    "What is it for?": "किसलिए है?",
    "rent, eggs, petrol, Netflix...": "किराया, दूध, पेट्रोल, Netflix...",
    "This note also goes to the person you pay.": "यह नोट जिसे भुगतान कर रहे हैं, उसे भी जाएगा।",
    "Budget category": "बजट कैटेगरी",
    "Choose a category": "कैटेगरी चुनें",
    "+ New category...": "+ नई कैटेगरी...",
    "New category name": "नई कैटेगरी का नाम",
    "Monthly budget": "महीने का बजट",
    "Add category": "कैटेगरी जोड़ें",
    "Paid on": "भुगतान की तारीख़",
    "Show QR code to pay": "भुगतान के लिए QR कोड दिखाएँ",
    "Scan it with any UPI app on your phone. You approve the payment there with your UPI PIN.":
      "अपने फ़ोन के किसी भी UPI ऐप से स्कैन करें। भुगतान वहीं अपने UPI PIN से पक्का करें।",
    "Write what it was for, like rent, eggs or petrol.": "लिखें किसलिए था, जैसे किराया, दूध या पेट्रोल।",
    "Add to my budget": "मेरे बजट में जोड़ें",
    "Add your UPI ID once. PennyWise makes a QR code that anyone can scan with their own UPI app to pay you, with the amount already filled in.":
      "अपनी UPI ID एक बार जोड़ें। PennyWise एक QR कोड बनाएगा जिसे कोई भी अपने UPI ऐप से स्कैन करके आपको भुगतान कर सकता है, रकम पहले से भरी होगी।",
    "Your UPI ID": "आपकी UPI ID",
    "yourname@okaxis": "yourname@okaxis",
    "Your UPI app shows it on your profile or your own QR code.": "आपका UPI ऐप इसे आपकी प्रोफ़ाइल या आपके QR कोड पर दिखाता है।",
    "Name people see when they pay you": "भुगतान करते समय लोगों को दिखने वाला नाम",
    "Saved on this device only for now.": "अभी सिर्फ़ इसी डिवाइस पर सेव है।",
    "Save and make my QR code": "सेव करें और मेरा QR कोड बनाएँ",
    "What it is for": "किसलिए है",
    "dinner, trip share, rent": "खाना, ट्रिप का हिस्सा, किराया",
    "QR code to pay you": "आपको भुगतान का QR कोड",
    "Ask them to scan it with any UPI app: Google Pay, PhonePe, Paytm or BHIM. The money goes straight into your bank account; PennyWise never holds it.":
      "उनसे कहें कि किसी भी UPI ऐप से स्कैन करें: Google Pay, PhonePe, Paytm या BHIM। पैसा सीधे आपके बैंक खाते में जाता है; PennyWise उसे कभी नहीं रखता।",
    "Save QR image": "QR फ़ोटो सेव करें",
    "Copy UPI ID": "UPI ID कॉपी करें",
    "Change UPI ID": "UPI ID बदलें",
    "Step 2": "चरण 2",
    "of 2": "में से 2",
    "Pay in your UPI app": "अपने UPI ऐप में भुगतान करें",
    "QR code with this payment's details": "इस भुगतान की जानकारी वाला QR कोड",
    "Scan with any UPI app: Google Pay, PhonePe, Paytm, BHIM or your bank's app.": "किसी भी UPI ऐप से स्कैन करें: Google Pay, PhonePe, Paytm, BHIM या अपने बैंक का ऐप।",
    "UPI app said \u201cbank limit\u201d, or refused it?": "UPI ऐप ने \u201cbank limit\u201d कहा, या मना कर दिया?",
    "Pay it by hand instead:": "इसके बजाय ख़ुद भुगतान करें:",
    "Did the payment go through?": "क्या भुगतान हो गया?",
    "Yes, it went through": "हाँ, हो गया",
    "No, it did not": "नहीं, नहीं हुआ",
    "Another payment": "एक और भुगतान",
    "This month's payments": "इस महीने के भुगतान",
    "Change a category and PennyWise remembers it next time.": "कैटेगरी बदलें, PennyWise अगली बार याद रखेगा।",
    "Nothing yet this month. Payments you make or add here show up in this list.": "इस महीने अभी कुछ नहीं। यहाँ किए या जोड़े गए भुगतान इस लिस्ट में दिखेंगे।",
    "How it works": "यह कैसे काम करता है",
    "Who and how much.": "किसे और कितना।",
    "Type or scan the UPI ID, the amount and what it is for.": "UPI ID लिखें या स्कैन करें, रकम और किसलिए है।",
    "PennyWise picks the category.": "PennyWise कैटेगरी चुनता है।",
    "\"rent\" goes to Rent, \"eggs\" to groceries or food. Change it if it is wrong; it learns.":
      "\"किराया\" Rent में जाता है, \"दूध\" किराने या खाने में। ग़लत हो तो बदल दें; यह सीखता है।",
    "You pay in your UPI app": "भुगतान आप अपने UPI ऐप में करते हैं",
    "with your UPI PIN, as always.": "अपने UPI PIN से, हमेशा की तरह।",
    "It is filed.": "यह दर्ज हो जाता है।",
    "The amount is added to that category's spending for this month.": "रकम उस कैटेगरी के इस महीने के खर्च में जुड़ जाती है।",
    "PennyWise never sees your bank account or UPI PIN, and cannot move money. Remarks are matched to categories on your device.":
      "PennyWise आपका बैंक खाता या UPI PIN कभी नहीं देखता, और पैसे नहीं भेज सकता। नोट से कैटेगरी आपके डिवाइस पर ही चुनी जाती है।",
    "Scan a UPI QR code": "UPI QR कोड स्कैन करें",
    "Starting the camera...": "कैमरा चालू हो रहा है...",
    "Choose a photo of a QR code": "QR कोड की फ़ोटो चुनें",
    "You seem to be offline. Nothing was saved; try again when you are connected.": "लगता है आप ऑफ़लाइन हैं। कुछ सेव नहीं हुआ; इंटरनेट आने पर फिर कोशिश करें।",
    "Something went wrong. Please try again.": "कुछ गड़बड़ हुई। फिर कोशिश करें।",
    "Could not copy. Select it and copy by hand.": "कॉपी नहीं हुआ। चुनकर ख़ुद कॉपी करें।",
    "PennyWise is not sure where this goes. Pick a category and it will remember.": "PennyWise पक्का नहीं कि यह कहाँ जाएगा। कैटेगरी चुनें, यह याद रखेगा।",
    "Enter the UPI ID you are paying, or scan their QR code.": "जिसे भुगतान कर रहे हैं उसकी UPI ID लिखें, या उनका QR कोड स्कैन करें।",
    "That does not look like a UPI ID. It should look like name@bank.": "यह UPI ID जैसा नहीं लगता। यह name@bank जैसा होना चाहिए।",
    "Enter how much, above zero.": "कितना, लिखें (शून्य से ज़्यादा)।",
    "That amount is too large.": "यह रकम बहुत बड़ी है।",
    "Plan your budget first, so there is a category to add this to.": "पहले अपना बजट बनाएँ, ताकि इसे जोड़ने के लिए कैटेगरी हो।",
    "Choose a budget category.": "बजट कैटेगरी चुनें।",
    "Choose the date you paid.": "भुगतान की तारीख़ चुनें।",
    "That date is still to come.": "यह तारीख़ अभी आई नहीं है।",
    "Only this month's payments can be added. Earlier months are closed.": "सिर्फ़ इस महीने के भुगतान जोड़े जा सकते हैं। पिछले महीने बंद हो चुके हैं।",
    "No UPI app opened. Scan the QR code with another phone, or copy the UPI ID into your UPI app.":
      "कोई UPI ऐप नहीं खुला। दूसरे फ़ोन से QR कोड स्कैन करें, या UPI ID अपने UPI ऐप में कॉपी करें।",
    "Your UPI app says the payment is still being processed. Tap Yes once your bank confirms it.":
      "आपका UPI ऐप कह रहा है कि भुगतान अभी चल रहा है। बैंक के पक्का करने पर \u201cहाँ\u201d दबाएँ।",
    "Your UPI app says the payment failed, so no money was taken. Try again, or pay by hand below.":
      "आपका UPI ऐप कह रहा है कि भुगतान नहीं हुआ, कोई पैसा नहीं कटा। फिर कोशिश करें, या नीचे दिए तरीके से ख़ुद भुगतान करें।",
    "Payment cancelled. Nothing was saved.": "भुगतान रद्द हुआ। कुछ सेव नहीं हुआ।",
    "Finish paying in your UPI app": "अपने UPI ऐप में भुगतान पूरा करें",
    "Hide QR code": "QR कोड छिपाएँ",
    "Show QR code": "QR कोड दिखाएँ",
    "Copy the UPI ID.": "UPI ID कॉपी करें।",
    "Pay UPI ID or number": "Pay UPI ID or number",
    "Type": "लिखें:",
    "and enter": "और रकम डालें:",
    "Could not draw the QR code. Copy the UPI ID instead.": "QR कोड नहीं बन सका। इसके बजाय UPI ID कॉपी करें।",
    "That payment was taken off your budget.": "वह भुगतान आपके बजट से हटा दिया गया।",
    "This looks like money you received, not a payment. Only spending goes in your budget.":
      "यह मिला हुआ पैसा लगता है, भुगतान नहीं। बजट में सिर्फ़ खर्च जाता है।",
    "Could not find an amount in that. Type the details below.": "इसमें कोई रकम नहीं मिली। नीचे जानकारी लिखें।",
    "Check the details below.": "नीचे जानकारी जाँच लें।",
    "Give the category a name.": "कैटेगरी को नाम दें।",
    "Income is not a spending category. Pick another name.": "आमदनी खर्च की कैटेगरी नहीं है। कोई और नाम चुनें।",
    "Your payment list will show here soon. Payments you add still go into your budget.": "आपके भुगतानों की लिस्ट जल्द यहाँ दिखेगी। जोड़े गए भुगतान फिर भी बजट में जाते हैं।",
    "Delete this payment?": "यह भुगतान मिटाएँ?",
    "Payment deleted": "भुगतान मिट गया",
    "This browser cannot use the camera here. Choose a photo or screenshot of the QR code instead.":
      "यह ब्राउज़र यहाँ कैमरा इस्तेमाल नहीं कर सकता। इसके बजाय QR कोड की फ़ोटो या स्क्रीनशॉट चुनें।",
    "Point the camera at a UPI QR code.": "कैमरा UPI QR कोड की तरफ़ रखें।",
    "Camera permission was turned down. Allow the camera for this site, or choose a photo of the QR code.":
      "कैमरे की इजाज़त नहीं मिली। इस साइट के लिए कैमरा चालू करें, या QR कोड की फ़ोटो चुनें।",
    "No camera could be started. Choose a photo or screenshot of the QR code instead.": "कोई कैमरा चालू नहीं हो सका। इसके बजाय QR कोड की फ़ोटो या स्क्रीनशॉट चुनें।",
    "Reading the picture...": "फ़ोटो पढ़ रहे हैं...",
    "No QR code found in that picture. Try a clearer or closer photo.": "इस फ़ोटो में कोई QR कोड नहीं मिला। ज़्यादा साफ़ या पास की फ़ोटो आज़माएँ।",
    "Could not read that picture.": "यह फ़ोटो पढ़ी नहीं जा सकी।",
    "That file is not a picture PennyWise can read.": "यह फ़ाइल ऐसी फ़ोटो नहीं है जिसे PennyWise पढ़ सके।",
    "That QR code is not a UPI payment code. Try another one.": "यह QR कोड UPI भुगतान का कोड नहीं है। कोई और आज़माएँ।",
    "That code asks for a currency other than rupees, which UPI does not support.": "यह कोड रुपये के अलावा कोई और मुद्रा माँगता है, जो UPI में नहीं चलती।",
    "No UPI app opened.": "कोई UPI ऐप नहीं खुला।",
    "Nothing was saved.": "कुछ सेव नहीं हुआ।",
    "Could not load your budget categories. Please refresh the page.": "आपकी बजट कैटेगरी लोड नहीं हो सकीं। पेज फिर से खोलें।",
    "Enter the amount in numbers, like 250.": "रकम अंकों में लिखें, जैसे 250।",
    "UPI takes up to \u20b91,00,000 in one payment.": "UPI में एक भुगतान में \u20b91,00,000 तक जा सकता है।",
    "Any amount": "कोई भी रकम",
    "QR code to pay": "भुगतान का QR कोड",
    "Could not draw the QR code. Copy your UPI ID instead.": "QR कोड नहीं बन सका। इसके बजाय अपनी UPI ID कॉपी करें।",
    "Scan with any UPI app to pay": "भुगतान के लिए किसी भी UPI ऐप से स्कैन करें",
    "Enter your UPI ID.": "अपनी UPI ID लिखें।",
    "That does not look like a UPI ID. It looks like yourname@okaxis.": "यह UPI ID जैसा नहीं लगता। यह yourname@okaxis जैसा होता है।",
    "Enter the name people see when they pay you.": "वह नाम लिखें जो भुगतान करते समय लोगों को दिखे।",
    "Your QR code is ready.": "आपका QR कोड तैयार है।",
    "That UPI ID could not be saved. Check it and try again.": "यह UPI ID सेव नहीं हो सकी। जाँचकर फिर कोशिश करें।",
    "Could not save your UPI ID. Please try again.": "आपकी UPI ID सेव नहीं हो सकी। फिर कोशिश करें।",
    "Copied": "कॉपी हो गया",
    "Could not make the picture.": "फ़ोटो नहीं बन सकी।",
    "That budget category no longer exists": "यह बजट कैटेगरी अब नहीं है"
  });
  P("Pay {m} to {s}", "$2 को $1 भेजें");
  P("Most UPI apps allow up to {m} in one payment.", "ज़्यादातर UPI ऐप एक भुगतान में $1 तक ही भेजने देते हैं।");
  P("On your phone, open your UPI app and choose to pay a UPI ID (in Google Pay it is", "अपने फ़ोन पर UPI ऐप खोलें और UPI ID पर भुगतान चुनें (Google Pay में यह है");
  P("Open your UPI app and choose to pay a UPI ID (in Google Pay it is", "अपना UPI ऐप खोलें और UPI ID पर भुगतान चुनें (Google Pay में यह है");
  P("). Paste the UPI ID and enter", ")। UPI ID पेस्ट करें और रकम डालें:");
  P("Come back here and tap", "फिर यहाँ लौटकर दबाएँ:");
  P(". PennyWise files it under", "। PennyWise इसे इस कैटेगरी में दर्ज करेगा:");
  P("Copy {s}", "$1 कॉपी करें");
  P("{m} added to {s}", "$1 $2 में जुड़ गया");
  P("Paid to {s}.", "$1 को दिया।");
  W({ "this month": "इस महीने" });
  P("{m} of {m}", "$2 में से $1");
  P("{m} spent", "$1 खर्च");
  P("QR code to pay {s}", "$1 को भुगतान का QR कोड");
  P("Found {s}.", function (m) {
    var x = /^(.+?)?(?: ?paid to (.+?))?(?: ?on (\d{1,2} \w{3}))?( \(an earlier month, so it cannot be added\))?$/.exec(m[1]);
    if (!x) return null;
    var bits = [];
    if (x[1]) bits.push(x[1]);
    if (x[2]) bits.push(x[2] + " को दिया");
    if (x[3]) bits.push(date(x[3]) + " को");
    return "मिला: " + bits.join(", ") + (x[4] ? " (पिछला महीना, इसलिए जोड़ा नहीं जा सकता)" : "") + "।";
  });
  P("{s} already exists, so it is selected.", "$1 पहले से है, इसलिए वही चुन ली।");
  P("{s} added to your budget", "$1 आपके बजट में जुड़ गई");
  P("Moved to {s}. \u201c{s}\u201d will go there from now on.", "$1 में बदल दिया। अब से \u201c$2\u201d वहीं जाएगा।");
  P("Moved to {s}.", "$1 में बदल दिया।");
  P("Delete the {m} payment to {s}? It comes off {s}'s spending too. This does not cancel the payment itself.",
    "$2 को किया $1 का भुगतान मिटाएँ? यह $3 के खर्च से भी हटेगा। इससे असली भुगतान रद्द नहीं होता।");
  P("Delete the {m} payment? It comes off {s}'s spending too. This does not cancel the payment itself.",
    "$1 का भुगतान मिटाएँ? यह $2 के खर्च से भी हटेगा। इससे असली भुगतान रद्द नहीं होता।");
  P("Scanned {s}", "स्कैन हुआ: $1");
  P("Now pay {m} to it in your UPI app.", "अब अपने UPI ऐप में इस पर $1 भेजें।");
  P("Copied {s}", "कॉपी हो गया: $1");
  P("Could not copy. Your UPI ID is {s}", "कॉपी नहीं हुआ। आपकी UPI ID है: $1");

  /* ------------------------------------------------------------------ Profile (pf.html) */
  W({
    "Profile | PennyWise": "प्रोफ़ाइल | PennyWise",
    "Account": "खाता",
    "Your photo, salary or pocket money, currency and reminders. That monthly amount is what every budget in PennyWise is planned from.":
      "आपकी फ़ोटो, सैलरी या पॉकेट मनी, मुद्रा और रिमाइंडर। PennyWise का हर बजट इसी महीने की रकम से बनता है।",
    "Back to overview": "सारांश पर वापस",
    "Photo and name": "फ़ोटो और नाम",
    "Change your profile photo": "अपनी प्रोफ़ाइल फ़ोटो बदलें",
    "Tap the photo to change it. JPEG or PNG works.": "बदलने के लिए फ़ोटो पर टैप करें। JPEG या PNG चलेगी।",
    "Monthly salary or pocket money": "महीने की सैलरी या पॉकेट मनी",
    "The money you get each month. Saved as soon as you leave the field.": "हर महीने मिलने वाला पैसा। बॉक्स से बाहर आते ही सेव हो जाता है।",
    "Edit date of birth, job and other details": "जन्मतिथि, काम और बाकी जानकारी बदलें",
    "Money and the month": "पैसा और महीना",
    "These settings need the latest PennyWise database update. Nothing is lost; they start working once it is in place.":
      "इन सेटिंग के लिए PennyWise का नया डेटाबेस अपडेट चाहिए। कुछ नहीं खोएगा; अपडेट आते ही ये चलने लगेंगी।",
    "Currency": "मुद्रा",
    "The money symbol and number style PennyWise shows. Amounts are not converted.": "PennyWise में दिखने वाला मुद्रा चिह्न और अंकों का तरीका। रकम बदली नहीं जाती।",
    "Pay with UPI works in Indian rupees only.": "UPI से भुगतान सिर्फ़ भारतीय रुपये में होता है।",
    "Money left at the end of the month": "महीने के आख़िर में बचा पैसा",
    "What PennyWise does with what you planned and did not spend.": "जो योजना में था पर खर्च नहीं हुआ, PennyWise उसका क्या करे।",
    "Start fresh": "नए सिरे से शुरू",
    "Every category starts the month at its usual amount.": "हर कैटेगरी महीने की शुरुआत अपनी आम रकम से करती है।",
    "Carry it over": "आगे ले जाएँ",
    "What a category did not use is added to it next month, for that month only.": "किसी कैटेगरी का बचा पैसा अगले महीने उसी में जुड़ जाता है, सिर्फ़ उस महीने के लिए।",
    "Save it toward a goal": "किसी लक्ष्य के लिए बचाएँ",
    "What is left in all categories goes to one wish or goal.": "सभी कैटेगरी का बचा पैसा एक इच्छा या लक्ष्य में जाता है।",
    "Which one": "कौन-सा",
    "Choose one": "एक चुनें",
    "The amount saved shows on that wish or goal.": "बचाई रकम उस इच्छा या लक्ष्य पर दिखेगी।",
    "You have no wishes or goals yet. Add one on": "अभी कोई इच्छा या लक्ष्य नहीं है। पहले एक जोड़ें:",
    "You have no wishes or goals yet. Add one on Wishes or Goals first.": "अभी कोई इच्छा या लक्ष्य नहीं है। पहले \u201cइच्छाएँ\u201d या \u201cलक्ष्य\u201d में एक जोड़ें।",
    "nothing was left over.": "कुछ नहीं बचा।",
    "Saved. Each month starts fresh.": "सेव हो गया। हर महीना नए सिरे से शुरू होगा।",
    "Saved. From the end of this month, what a category does not use is carried over.": "सेव हो गया। इस महीने के आख़िर से, कैटेगरी का बचा पैसा आगे जुड़ेगा।",
    "On your phone": "आपके फ़ोन पर",
    "The PennyWise app": "PennyWise ऐप",
    "Put PennyWise on your home screen. It opens like an app, works offline for adding spending, and keeps your place.":
      "PennyWise को अपनी होम स्क्रीन पर रखें। यह ऐप की तरह खुलता है, ऑफ़लाइन भी खर्च जोड़ने देता है, और आपकी जगह याद रखता है।",
    "Install PennyWise": "PennyWise इंस्टॉल करें",
    "Open this page in Safari.": "यह पेज Safari में खोलें।",
    "Tap": "दबाएँ",
    "the Share button": "शेयर बटन",
    "Share at the bottom of the screen.": "स्क्रीन के नीचे \u201cशेयर\u201d।",
    "Choose": "चुनें",
    "Add to Home Screen": "Add to Home Screen",
    ", then": ", फिर",
    "You are using the installed app.": "आप इंस्टॉल किया हुआ ऐप इस्तेमाल कर रहे हैं।",
    "In Chrome or Edge, open the browser menu and choose": "Chrome या Edge में ब्राउज़र मेन्यू खोलें और चुनें",
    "Install app": "Install app",
    "Add to Home screen": "Add to Home screen",
    "You are using the PennyWise phone app.": "आप PennyWise का फ़ोन ऐप इस्तेमाल कर रहे हैं।",
    "Opens from your home screen like any app and works offline for adding spending.": "किसी भी ऐप की तरह होम स्क्रीन से खुलता है और ऑफ़लाइन भी खर्च जोड़ने देता है।",
    "Installing": "इंस्टॉल हो रहा है",
    "Reminders": "रिमाइंडर",
    "Kept on this phone. Nothing is sent to anyone.": "इसी फ़ोन पर रहते हैं। किसी को कुछ नहीं भेजा जाता।",
    "Bills due tomorrow": "कल देने वाले बिल",
    "At 9 in the morning, the day before.": "एक दिन पहले, सुबह 9 बजे।",
    "On their day, at 9 in the morning.": "उसी दिन, सुबह 9 बजे।",
    "On the 15th and a week before the month ends, if a category is running low.": "15 तारीख़ को और महीना ख़त्म होने से एक हफ़्ता पहले, अगर किसी कैटेगरी में पैसा कम हो रहा हो।",
    "Evening cash check": "शाम की नकद जाँच",
    "A nudge to add anything paid in cash.": "नकद में दिया कुछ हो तो जोड़ने की याद।",
    "Time of the evening check": "शाम की जाँच का समय",
    "Lock with fingerprint or PIN": "फ़िंगरप्रिंट या PIN से लॉक",
    "Asks when the app opens or comes back after a minute. Hides it from screenshots and the app switcher.":
      "ऐप खुलने पर या एक मिनट बाद लौटने पर पूछता है। स्क्रीनशॉट और ऐप स्विचर में नहीं दिखता।",
    "Phone reminders come with the PennyWise app. On the website, add your bills and repeating payments to your calendar and it reminds you the day before and on the day.":
      "फ़ोन रिमाइंडर PennyWise ऐप में मिलते हैं। वेबसाइट पर अपने बिल और मासिक भुगतान कैलेंडर में जोड़ें, वह एक दिन पहले और उसी दिन याद दिलाएगा।",
    "Add to my calendar": "मेरे कैलेंडर में जोड़ें",
    "Set a screen lock (fingerprint, PIN or pattern) in your phone's settings first.": "पहले फ़ोन की सेटिंग में स्क्रीन लॉक (फ़िंगरप्रिंट, PIN या पैटर्न) लगाएँ।",
    "Notifications are turned off for PennyWise. Turn them on in your phone's Settings, under Apps, PennyWise, Notifications.":
      "PennyWise के लिए सूचनाएँ बंद हैं। फ़ोन की Settings में Apps, PennyWise, Notifications में जाकर चालू करें।",
    "PennyWise now asks for your fingerprint or PIN when it opens.": "अब PennyWise खुलते समय आपका फ़िंगरप्रिंट या PIN माँगेगा।",
    "The app lock is off.": "ऐप लॉक बंद है।",
    "Nothing changed.": "कुछ नहीं बदला।",
    "No bills with a due date and no repeating payments yet. Add them on Bills or Repeating payments.":
      "अभी कोई तारीख़ वाला बिल या मासिक भुगतान नहीं है। \u201cबिल और रिचार्ज\u201d या \u201cहर महीने के भुगतान\u201d में जोड़ें।",
    "Downloaded": "डाउनलोड हो गया",
    "Could not save the file. Try again.": "फ़ाइल सेव नहीं हुई। फिर कोशिश करें।",
    "Account and privacy": "खाता और प्राइवेसी",
    "Log-in email": "लॉग इन ईमेल",
    "You log in with this address, and password reset links go to it.": "आप इसी पते से लॉग इन करते हैं, और पासवर्ड रीसेट लिंक इसी पर आते हैं।",
    "Your account was made with only a username, so it has no real email yet. Add yours here: then you log in with it and can reset a forgotten password.":
      "आपका खाता सिर्फ़ यूज़रनेम से बना था, इसलिए उसमें अभी असली ईमेल नहीं है। यहाँ अपना जोड़ें: फिर उसी से लॉग इन करेंगे और भूला पासवर्ड रीसेट कर पाएँगे।",
    "Save email": "ईमेल सेव करें",
    "At least 8 characters, with upper and lower case letters and a number.": "कम से कम 8 अक्षर, बड़े और छोटे अक्षरों और एक अंक के साथ।",
    "Change password": "पासवर्ड बदलें",
    "Appearance": "रूप-रंग",
    "Dark, light, or whatever your device uses. Kept on this browser.": "डार्क, लाइट, या जो आपका डिवाइस इस्तेमाल करता है। इसी ब्राउज़र में याद रहता है।",
    "Match my device": "डिवाइस जैसा",
    "Dark": "डार्क",
    "Light": "लाइट",
    "Your data": "आपका डेटा",
    "Only you can see your records.": "आपके रिकॉर्ड सिर्फ़ आप देख सकते हैं।",
    "Download my data": "मेरा डेटा डाउनलोड करें",
    "A file with your profile, budget, spending, payments, repeating payments, reviews, wishes, goals, bills and what you added to shared budgets.":
      "एक फ़ाइल जिसमें आपकी प्रोफ़ाइल, बजट, खर्च, भुगतान, मासिक भुगतान, हिसाब, इच्छाएँ, लक्ष्य, बिल और साझा बजट में जोड़ी चीज़ें हैं।",
    "Delete my account": "मेरा खाता मिटाएँ",
    "Removes your account and every record in it, for good. This cannot be undone. Download your data first if you want to keep a copy.":
      "आपका खाता और उसका हर रिकॉर्ड हमेशा के लिए मिट जाएगा। यह वापस नहीं हो सकता। कॉपी रखनी हो तो पहले अपना डेटा डाउनलोड करें।",
    "I understand that everything is deleted for good.": "मैं समझता/समझती हूँ कि सब कुछ हमेशा के लिए मिट जाएगा।",
    "Hold to delete my account": "मेरा खाता मिटाने के लिए दबाए रखें",
    "That is already your log-in email.": "यह पहले से आपका लॉग इन ईमेल है।",
    "That email already belongs to another PennyWise account.": "यह ईमेल किसी और PennyWise खाते का है।",
    "Too many tries just now. Wait a while and try again.": "अभी बहुत बार कोशिश हुई। थोड़ी देर रुककर फिर कोशिश करें।",
    "Email changes need the site's email service, which is not switched on yet. Write to pennywisecorps@gmail.com.":
      "ईमेल बदलने के लिए साइट की ईमेल सर्विस चाहिए, जो अभी चालू नहीं है। pennywisecorps@gmail.com पर लिखें।",
    "Could not change the email. Try again.": "ईमेल नहीं बदल सका। फिर कोशिश करें।",
    "For your safety, log in again before changing the password. You come straight back here.": "आपकी सुरक्षा के लिए, पासवर्ड बदलने से पहले फिर लॉग इन करें। आप सीधे यहीं लौटेंगे।",
    "Could not change the password. Try again.": "पासवर्ड नहीं बदल सका। फिर कोशिश करें।",
    "Changed": "बदल गया",
    "Password changed. Use the new one next time you log in.": "पासवर्ड बदल गया। अगली बार नए पासवर्ड से लॉग इन करें।",
    "Ready": "तैयार",
    "Account deletion is not set up on the server yet. Write to pennywisecorps@gmail.com and we will delete it for you.":
      "खाता मिटाने की सुविधा सर्वर पर अभी चालू नहीं है। pennywisecorps@gmail.com पर लिखें, हम आपके लिए मिटा देंगे।",
    "Enter an amount of zero or more.": "शून्य या उससे ज़्यादा रकम लिखें।",
    "Could not save it. Try again.": "सेव नहीं हो सका। फिर कोशिश करें।",
    "Monthly amount saved.": "महीने की रकम सेव हो गई।",
    "Could not save your photo. Try again.": "आपकी फ़ोटो सेव नहीं हुई। फिर कोशिश करें।",
    "Photo saved.": "फ़ोटो सेव हो गई।",
    "Choose an image file, such as a JPEG or PNG.": "कोई फ़ोटो फ़ाइल चुनें, जैसे JPEG या PNG।",
    "Please choose an image smaller than 15 MB.": "15 MB से छोटी फ़ोटो चुनें।",
    "Error loading profile data.": "प्रोफ़ाइल लोड करने में गड़बड़ी हुई।",
    // the language choice
    "Language": "भाषा",
    "The words PennyWise shows on this device. Amounts and what you type stay as they are.":
      "इस डिवाइस पर PennyWise किस भाषा में दिखे। रकम और आपका लिखा जैसा है वैसा रहेगा।",
    "Hindi covers the overview, spending, Pay with UPI, quick add, your profile and reminders. Other pages are still in English.":
      "हिन्दी में सारांश, खर्च, UPI से भुगतान, झटपट जोड़ें, प्रोफ़ाइल और रिमाइंडर हैं। बाकी पेज अभी अंग्रेज़ी में हैं।",
    // currency names (the Currency list)
    "Indian Rupee (INR, \u20b9)": "भारतीय रुपया (INR, \u20b9)", "US Dollar (USD, $)": "अमेरिकी डॉलर (USD, $)", "Euro (EUR, \u20ac)": "यूरो (EUR, \u20ac)",
    "British Pound (GBP, \u00a3)": "ब्रिटिश पाउंड (GBP, \u00a3)", "United Arab Emirates Dirham (AED)": "संयुक्त अरब अमीरात दिरहम (AED)",
    "Saudi Riyal (SAR)": "सऊदी रियाल (SAR)", "Qatari Riyal (QAR)": "क़तरी रियाल (QAR)", "Kuwaiti Dinar (KWD)": "कुवैती दीनार (KWD)",
    "Omani Rial (OMR)": "ओमानी रियाल (OMR)", "Bahraini Dinar (BHD)": "बहरीनी दीनार (BHD)", "Singapore Dollar (SGD)": "सिंगापुर डॉलर (SGD)",
    "Malaysian Ringgit (MYR)": "मलेशियाई रिंगिट (MYR)", "Thai Baht (THB)": "थाई बाट (THB)", "Indonesian Rupiah (IDR)": "इंडोनेशियाई रुपिया (IDR)",
    "Philippine Peso (PHP, \u20b1)": "फ़िलीपीनी पेसो (PHP, \u20b1)", "Vietnamese Dong (VND, \u20ab)": "वियतनामी डोंग (VND, \u20ab)",
    "Japanese Yen (JPY, \u00a5)": "जापानी येन (JPY, \u00a5)", "South Korean Won (KRW, \u20a9)": "दक्षिण कोरियाई वॉन (KRW, \u20a9)",
    "Chinese Yuan (CNY, CN\u00a5)": "चीनी युआन (CNY, CN\u00a5)", "Hong Kong Dollar (HKD, HK$)": "हांगकांग डॉलर (HKD, HK$)",
    "New Taiwan Dollar (TWD, NT$)": "नया ताइवान डॉलर (TWD, NT$)", "Australian Dollar (AUD, A$)": "ऑस्ट्रेलियाई डॉलर (AUD, A$)",
    "New Zealand Dollar (NZD, NZ$)": "न्यूज़ीलैंड डॉलर (NZD, NZ$)", "Canadian Dollar (CAD, CA$)": "कनाडाई डॉलर (CAD, CA$)",
    "Mexican Peso (MXN, MX$)": "मैक्सिकन पेसो (MXN, MX$)", "Brazilian Real (BRL, R$)": "ब्राज़ीली रियाल (BRL, R$)",
    "Argentine Peso (ARS)": "अर्जेंटीनी पेसो (ARS)", "Chilean Peso (CLP)": "चिली पेसो (CLP)", "Colombian Peso (COP)": "कोलंबियाई पेसो (COP)",
    "South African Rand (ZAR)": "दक्षिण अफ़्रीकी रैंड (ZAR)", "Nigerian Naira (NGN)": "नाइजीरियाई नाइरा (NGN)", "Kenyan Shilling (KES)": "केन्याई शिलिंग (KES)",
    "Egyptian Pound (EGP)": "मिस्री पाउंड (EGP)", "Turkish Lira (TRY)": "तुर्की लीरा (TRY)", "Swiss Franc (CHF)": "स्विस फ़्रैंक (CHF)",
    "Swedish Krona (SEK)": "स्वीडिश क्रोना (SEK)", "Norwegian Krone (NOK)": "नॉर्वेजियन क्रोन (NOK)", "Danish Krone (DKK)": "डेनिश क्रोन (DKK)",
    "Polish Zloty (PLN)": "पोलिश ज़्लॉटी (PLN)", "Czech Koruna (CZK)": "चेक कोरुना (CZK)", "Hungarian Forint (HUF)": "हंगेरियन फ़ोरिंट (HUF)",
    "Israeli New Shekel (ILS, \u20aa)": "इज़राइली नया शेकेल (ILS, \u20aa)", "Pakistani Rupee (PKR)": "पाकिस्तानी रुपया (PKR)",
    "Bangladeshi Taka (BDT)": "बांग्लादेशी टका (BDT)", "Sri Lankan Rupee (LKR)": "श्रीलंकाई रुपया (LKR)", "Nepalese Rupee (NPR)": "नेपाली रुपया (NPR)"
  });
  P("Shown like {s}. Pay with UPI works in Indian rupees only, so it stays off while {s} is chosen.",
    "ऐसे दिखेगा: $1। UPI से भुगतान सिर्फ़ भारतीय रुपये में होता है, इसलिए $2 चुना रहने तक बंद रहेगा।");
  P("Shown like {s}.", "ऐसे दिखेगा: $1।");
  P("Could not change the currency: {s}", "मुद्रा नहीं बदल सकी: $1");
  P("PennyWise now shows amounts in {s}. Nothing was converted.", function (m, t) { return "PennyWise अब रकम " + t(m[1]) + " में दिखाएगा। कुछ बदला नहीं गया।"; });
  patterns.push([new RegExp("^In (" + MONTH_RE + "|Last month), (.+)$"), function (m) {
    var when = m[1] === "Last month" ? "पिछले महीने" : date(m[1]) + " में";
    var what = m[2] === "nothing was left over." ? "कुछ नहीं बचा।"
      : m[2].replace(/^(.+?) was left over and carried into the next month\.$/, "$1 बचा और अगले महीने में जुड़ गया।")
        .replace(/^(.+?) was left over and saved toward \u201c(.+)\u201d\.$/, "$1 बचा और \u201c$2\u201d के लिए बचाया गया।")
        .replace(/^(.+?) was left over\.$/, "$1 बचा।");
    return when + ", " + what;
  }]);
  P("Could not save that: {s}", "यह सेव नहीं हुआ: $1");
  P("Saved. What is left at the end of the month goes to \u201c{s}\u201d.", "सेव हो गया। महीने के आख़िर में बचा पैसा \u201c$1\u201d में जाएगा।");
  P("Saved. {n} reminder is set for the next few weeks.", "सेव हो गया। अगले कुछ हफ़्तों के लिए $1 रिमाइंडर लगा है।");
  P("Saved. {n} reminders are set for the next few weeks.", "सेव हो गया। अगले कुछ हफ़्तों के लिए $1 रिमाइंडर लगे हैं।");
  P("Saved. The evening check comes at {s}. {n} reminder is set for the next few weeks.", "सेव हो गया। शाम की जाँच $1 बजे आएगी। अगले कुछ हफ़्तों के लिए $2 रिमाइंडर लगा है।");
  P("Saved. The evening check comes at {s}. {n} reminders are set for the next few weeks.", "सेव हो गया। शाम की जाँच $1 बजे आएगी। अगले कुछ हफ़्तों के लिए $2 रिमाइंडर लगे हैं।");
  P("Saved. The evening check comes at {s}.", "सेव हो गया। शाम की जाँच $1 बजे आएगी।");
  P("PennyWise now asks for your fingerprint or PIN when it opens. {n} reminder is set for the next few weeks.",
    "अब PennyWise खुलते समय आपका फ़िंगरप्रिंट या PIN माँगेगा। अगले कुछ हफ़्तों के लिए $1 रिमाइंडर लगा है।");
  P("PennyWise now asks for your fingerprint or PIN when it opens. {n} reminders are set for the next few weeks.",
    "अब PennyWise खुलते समय आपका फ़िंगरप्रिंट या PIN माँगेगा। अगले कुछ हफ़्तों के लिए $1 रिमाइंडर लगे हैं।");
  P("Could not change the lock: {s}", "लॉक नहीं बदल सका: $1");
  P("Open the file to add {n} reminder to your calendar.", "कैलेंडर में $1 रिमाइंडर जोड़ने के लिए फ़ाइल खोलें।");
  P("Open the file to add {n} reminders to your calendar.", "कैलेंडर में $1 रिमाइंडर जोड़ने के लिए फ़ाइल खोलें।");
  P("Waiting for you to confirm {s}: open the link we sent there.", "$1 पक्का होने का इंतज़ार है: वहाँ भेजा गया लिंक खोलें।");
  P("Mail cannot be delivered to {s}", "$1 पर ईमेल नहीं पहुँच सकता");
  P("Saved. From now on you log in with {s}.", "सेव हो गया। अब से आप $1 से लॉग इन करेंगे।");
  P("Almost done: we sent a link to {s}. Your log-in email changes once you open it.", "बस हो गया: हमने $1 पर लिंक भेजा है। उसे खोलते ही आपका लॉग इन ईमेल बदल जाएगा।");
  P("Could not gather your data: {s}. Try again.", "आपका डेटा इकट्ठा नहीं हो सका: $1। फिर कोशिश करें।");
  P("Saved to your phone's Downloads folder as {s}.", "आपके फ़ोन के Downloads फ़ोल्डर में $1 नाम से सेव हो गया।");
  P("Could not delete the account: {s}", "खाता नहीं मिट सका: $1");

  /* ------------------------------------------------------------------ found by the coverage test */
  W({
    "To stop fraud, Google Pay and some other UPI apps refuse a payment to a person\u2019s UPI ID when a website or another app opens it. They may say \u201cYou\u2019ve exceeded the bank limit\u201d, even for \u20b91. It is not your limit, and no money is taken. Payments to shops usually go through.":
      "धोखाधड़ी रोकने के लिए, Google Pay और कुछ दूसरे UPI ऐप किसी व्यक्ति की UPI ID पर भुगतान तब मना कर देते हैं जब उसे कोई वेबसाइट या दूसरा ऐप खोलता है। वे \u201cYou\u2019ve exceeded the bank limit\u201d कह सकते हैं, \u20b91 के लिए भी। यह आपकी सीमा नहीं है, और कोई पैसा नहीं कटता। दुकानों को भुगतान आम तौर पर हो जाता है।"
  });

  W({
    "Pay with a UPI app": "UPI ऐप से भुगतान करें",
    "Show QR code instead": "इसके बजाय QR कोड दिखाएँ",
    "Pay with": "इससे भुगतान करें:",
    "Other UPI app": "दूसरा UPI ऐप"
  });

  /* ------------------------------------------------------------------ Pay with UPI: steps and the payment list */
  W({
    "Categories to keep an eye on this month": "इस महीने किन कैटेगरी पर नज़र रखें",
    "Change details": "जानकारी बदलें",
    "Delete this payment": "यह भुगतान मिटाएँ",
    "Paid in cash": "नकद में दिया",
    "Payment": "भुगतान"
  });
  P("{s} (removed)", "$1 (हटाई गई)");
  // the kinds of spending PennyWise recognises (js/pw-remark-model.js), as "Looks like ..." names them
  var KIND = { "groceries": "किराना", "eating out": "बाहर खाना", "rent": "किराया", "transport": "आना-जाना",
    "fuel and vehicle": "ईंधन और गाड़ी", "travel and trips": "यात्रा", "bills and utilities": "बिल और ज़रूरी सेवाएँ",
    "mobile recharge": "मोबाइल रिचार्ज", "clothes and shoes": "कपड़े और जूते", "shopping": "खरीदारी",
    "health and medicines": "सेहत और दवाइयाँ", "fitness and sports": "फ़िटनेस और खेल", "education": "पढ़ाई",
    "entertainment": "मनोरंजन", "subscriptions": "सब्सक्रिप्शन", "personal care": "निजी देखभाल",
    "gifts and donations": "तोहफ़े और दान", "emi and loans": "EMI और लोन", "savings and investments": "बचत और निवेश",
    "family and friends": "परिवार और दोस्त", "home help and services": "घर के काम और सेवाएँ", "insurance": "बीमा",
    "taxes and government fees": "टैक्स और सरकारी फ़ीस", "other": "अन्य" };
  // first, before the plain "Looks like {s}." above: "Looks like eating out, so Food." (Food is the person's category)
  patterns.unshift([/^Looks like (.+?)(?:, so (.+))?\.$/, function (m) {
    var k = KIND[m[1]] || m[1];
    return m[2] ? k + " लगता है, इसलिए " + m[2] + "।" : k + " लगता है।";
  }]);
  // the line under "Pay ₹60 to ...": "chai@okaxis · for “tea” · goes under" + the category in bold
  P("{s} \u00b7 for \u201c{s}\u201d \u00b7 goes under", "$1 \u00b7 \u201c$2\u201d के लिए \u00b7 कैटेगरी:");
  P("{s} \u00b7 goes under", "$1 \u00b7 कैटेगरी:");
  // a payment in the list: "“tea” · Paid in cash · Today, 8:41 am" (the note as typed)
  function clock(h, mm, ap) {
    var n = Number(h) % 12 + (/p/i.test(ap) ? 12 : 0);
    var part = n < 4 ? "रात" : n < 12 ? "सुबह" : n < 16 ? "दोपहर" : n < 20 ? "शाम" : "रात";
    return part + " " + h + ":" + mm;
  }
  patterns.push([new RegExp("^(\u201c.*\u201d \u00b7 )?(Paid in cash \u00b7 )?(?:Today, (\\d{1,2}):(\\d\\d) ([ap]m)|(Yesterday)|(\\d{1,2} " + SHORT_RE + "))$", "i"), function (m) {
    var when = m[3] ? "आज, " + clock(m[3], m[4], m[5]) : m[6] ? "कल" : date(m[7]);
    return (m[1] || "") + (m[2] ? "नकद में दिया \u00b7 " : "") + when;
  }]);

  /* ------------------------------------------------------------------ found by checking every script and form message */
  W({
    // move money
    "From": "किस कैटेगरी से",
    "To": "किस कैटेगरी में",
    "Move": "बदलें",
    // Spending, Pay with UPI
    "Nearly used": "लगभग ख़त्म",
    "Added this month: left over from last month or moved in": "इस महीने जुड़ा: पिछले महीने का बचा पैसा या दूसरी कैटेगरी से आया",
    "Moved to other categories this month": "इस महीने दूसरी कैटेगरी में भेजा गया",
    "Or:": "या:",
    "Open UPI app again": "UPI ऐप फिर खोलें",
    "Kept": "रख लिया",
    "Working\u2026": "हो रहा है\u2026",
    "A bill is due tomorrow": "एक बिल कल देना है",
    "A bill is due today": "एक बिल आज देना है",
    // log in again (when a login runs out on a page)
    "Log in again": "फिर लॉग इन करें",
    "Log in again to keep going": "आगे बढ़ने के लिए फिर लॉग इन करें",
    "Email or username": "ईमेल या यूज़रनेम",
    "Go to the log-in page": "लॉग इन पेज पर जाएँ",
    // form messages (data-pw-message on the pages)
    "Enter an email.": "ईमेल लिखें।",
    "Enter a new password.": "नया पासवर्ड लिखें।",
    "Type the new password again.": "नया पासवर्ड फिर से लिखें।",
    "Enter your email.": "अपना ईमेल लिखें।",
    "Enter the email you signed up with.": "वह ईमेल लिखें जिससे आपने साइन अप किया था।",
    "Enter your password.": "अपना पासवर्ड लिखें।",
    "Enter your first name.": "अपना पहला नाम लिखें।",
    "Enter your last name.": "अपना उपनाम लिखें।",
    "Choose a username.": "एक यूज़रनेम चुनें।",
    "3 to 30 characters: letters, numbers, dot, dash or underscore.": "3 से 30 अक्षर: अक्षर, अंक, बिंदु (.), डैश (-) या अंडरस्कोर (_)।",
    "Create a password.": "एक पासवर्ड बनाएँ।",
    "Tick the box to say you have read the privacy notice.": "प्राइवेसी नोटिस पढ़ लिया है, यह बताने के लिए बॉक्स पर टिक करें।",
    "Enter 0 or more.": "0 या उससे ज़्यादा लिखें।"
  });

  // download.html: the Android and Windows apps, and the Overview's corner button
  W({
    "Get the app": "ऐप पाएँ",
    "PennyWise home": "PennyWise होम",
    "Phone and computer": "फ़ोन और कंप्यूटर",
    "Get the PennyWise app": "PennyWise ऐप पाएँ",
    "Log in with the same account and your budget is already there, on every device.": "उसी खाते से लॉग इन करें और आपका बजट हर डिवाइस पर पहले से मौजूद मिलेगा।",
    "You are using the PennyWise phone app already.": "आप पहले से PennyWise फ़ोन ऐप इस्तेमाल कर रहे हैं।",
    "Reminders, a home-screen widget, app lock, and payments that open your UPI app.": "रिमाइंडर, होम स्क्रीन विजेट, ऐप लॉक, और भुगतान जो सीधे आपका UPI ऐप खोलता है।",
    "Download for Android": "Android के लिए डाउनलोड करें",
    "Add to home screen": "होम स्क्रीन पर जोड़ें",
    "The Android download is not up yet. Until then, open this page in Chrome on your phone, open the menu, and choose Add to Home screen.":
      "Android डाउनलोड अभी उपलब्ध नहीं है। तब तक यह पेज अपने फ़ोन के Chrome में खोलें, मेन्यू खोलें और Add to Home screen चुनें।",
    "QR code that opens this page on a phone": "यह पेज फ़ोन पर खोलने वाला QR कोड",
    "On a computer? Scan this with your phone's camera to open this page there.": "कंप्यूटर पर हैं? यह पेज फ़ोन पर खोलने के लिए इसे फ़ोन के कैमरे से स्कैन करें।",
    "How to install it": "इंस्टॉल कैसे करें",
    "Open the downloaded file,": "डाउनलोड की हुई फ़ाइल खोलें:",
    "If your phone asks, allow your browser to install apps. It asks because PennyWise is not on Google Play yet.":
      "फ़ोन पूछे तो अपने ब्राउज़र को ऐप इंस्टॉल करने की अनुमति दें। वह इसलिए पूछता है क्योंकि PennyWise अभी Google Play पर नहीं है।",
    "Open PennyWise and log in.": "PennyWise खोलें और लॉग इन करें।",
    "Good to know": "काम की बातें",
    "It does not update by itself. Come back here for new versions and install them over the old one.":
      "यह अपने-आप अपडेट नहीं होता। नए वर्शन के लिए यहाँ आएँ और उसे पुराने के ऊपर इंस्टॉल करें।",
    "This version does not ask to read your text messages. To add a payment from a bank message, share the message to PennyWise.":
      "यह वर्शन आपके SMS पढ़ने की अनुमति नहीं माँगता। बैंक के मैसेज से भुगतान जोड़ने के लिए वह मैसेज PennyWise को शेयर करें।",
    "To check that the file is the one we published, compare its SHA-256:": "फ़ाइल हमारी ही है, यह जाँचने के लिए उसका SHA-256 मिलाएँ:",
    "Its own window and Start menu icon. It installs straight from Edge or Chrome, and always stays up to date.":
      "अपनी अलग विंडो और Start मेन्यू में आइकन। यह सीधे Edge या Chrome से इंस्टॉल होता है और हमेशा अपडेट रहता है।",
    "Install on Windows": "Windows पर इंस्टॉल करें",
    "Open in Edge to install": "इंस्टॉल करने के लिए Edge में खोलें",
    "Windows 10 or 11. Nothing to download first.": "Windows 10 या 11। पहले कुछ डाउनलोड नहीं करना है।",
    "Install it from the browser menu": "ब्राउज़र के मेन्यू से इंस्टॉल करें",
    "Open the menu at the top right of Edge (three dots).": "Edge में ऊपर दाईं ओर का मेन्यू (तीन बिंदु) खोलें।",
    "Open the menu at the top right of Chrome (three dots).": "Chrome में ऊपर दाईं ओर का मेन्यू (तीन बिंदु) खोलें।",
    "Press": "दबाएँ:",
    "Installed it before? Look for PennyWise in the Start menu.": "पहले इंस्टॉल किया था? Start मेन्यू में PennyWise देखें।",
    "iPhone or iPad": "iPhone या iPad",
    "Open this page in Safari, tap Share, then": "यह पेज Safari में खोलें, Share दबाएँ, फिर चुनें:",
    ". PennyWise then opens like an app.": "। फिर PennyWise ऐप की तरह खुलता है।",
    "Trouble installing?": "इंस्टॉल करने में दिक्कत?",
    "Added. Open PennyWise from your home screen.": "जोड़ दिया। होम स्क्रीन से PennyWise खोलें।",
    "Installed. PennyWise is in your Start menu.": "इंस्टॉल हो गया। PennyWise आपके Start मेन्यू में है।",
    "On your computer, open pennywisecorps.pages.dev/download in Edge or Chrome.": "अपने कंप्यूटर पर pennywisecorps.pages.dev/download को Edge या Chrome में खोलें।",
    "You are using the installed app.": "आप इंस्टॉल किया हुआ ऐप इस्तेमाल कर रहे हैं।",
    "Also works on a Mac, Linux or Chromebook, in Edge or Chrome.": "Mac, Linux या Chromebook पर भी Edge या Chrome में चलता है।",
    "Not installed. Press the button again when you want it.": "इंस्टॉल नहीं हुआ। जब चाहें, बटन फिर दबाएँ।",
    "This browser cannot install it. Edge comes with Windows, and Chrome works too.": "यह ब्राउज़र इसे इंस्टॉल नहीं कर सकता। Edge Windows में पहले से होता है, और Chrome भी चलेगा।",
    "This browser cannot install it. Open this page in Edge or Chrome.": "यह ब्राउज़र इसे इंस्टॉल नहीं कर सकता। यह पेज Edge या Chrome में खोलें।",
    "Downloading. Open PennyWise.apk when it finishes.": "डाउनलोड हो रहा है। पूरा होने पर PennyWise.apk खोलें।",
    "Downloading. This file is for an Android phone.": "डाउनलोड हो रहा है। यह फ़ाइल Android फ़ोन के लिए है।"
  });
  P("Version {s} \u00b7 {n} MB \u00b7 Android 7 or newer", "वर्शन $1 \u00b7 $2 MB \u00b7 Android 7 या नया");

  /* profile, budget plan and monthly review, and the wording that came with the fixes of 21 Dec 2026 */
  W({
    "Welcome to PennyWise": "PennyWise में आपका स्वागत है",
    "Complete your profile": "अपनी प्रोफ़ाइल पूरी करें",
    "The money you get each month, a salary or pocket money, is the starting point for every budget. The other details stay on your account.": "हर महीने मिलने वाला पैसा, सैलरी हो या जेब खर्च, हर बजट की शुरुआत है। बाकी जानकारी आपके अकाउंट में ही रहती है।",
    "Profile photo": "प्रोफ़ाइल फ़ोटो",
    "Gender": "लिंग",
    "Male": "पुरुष",
    "Female": "महिला",
    "Another": "अन्य",
    "Date of birth": "जन्म की तारीख",
    "Your take-home pay, or the pocket money you get if you are a student or under 18.": "हाथ में आने वाली सैलरी, या अगर आप छात्र हैं या 18 से कम के हैं तो जेब खर्च।",
    "Occupation": "काम",
    "Organisation, school or college": "संस्था, स्कूल या कॉलेज",
    "Save and continue": "सेव करके आगे बढ़ें",
    "How PennyWise works": "PennyWise कैसे काम करता है",
    "Your details": "आपकी जानकारी",
    "This page": "यह पेज",
    "Your salary or pocket money comes first: every budget is planned from it.": "सबसे पहले आपकी सैलरी या जेब खर्च: हर बजट इसी से बनता है।",
    "Split it into food, travel, bills and the rest. What you do not plan stays free.": "इसे खाने, आने-जाने, बिल वगैरह में बाँटें। जो नहीं बाँटा, वह खाली रहता है।",
    "Record what you spend": "जो खर्च करें, लिखें",
    "Each category shows what is left, and the month's review shows how it went.": "हर कैटेगरी में दिखता है कि कितना बचा है, और महीने के हिसाब में दिखता है कि महीना कैसा रहा।",
    "Only you can see these details.": "यह जानकारी सिर्फ़ आप देख सकते हैं।",
    "Choose a date": "तारीख चुनें",
    "Enter the money you get each month, more than zero.": "हर महीने मिलने वाला पैसा लिखें, शून्य से ज़्यादा।",
    "Like Student or Engineer": "जैसे छात्र या इंजीनियर",
    "Where you work or study": "जहाँ आप काम या पढ़ाई करते हैं",
    "Profile saved.": "प्रोफ़ाइल सेव हो गई।",
    "Check the highlighted fields.": "लाल निशान वाली जगहें देखें।",
    "Split your monthly salary or pocket money into categories. Whatever you do not plan stays free until you give it a job.": "अपनी महीने की सैलरी या जेब खर्च को कैटेगरी में बाँटें। जो नहीं बाँटा, वह तब तक खाली रहेगा जब तक आप उसे काम न दें।",
    "Planned": "बाँटा हुआ",
    "Left to plan": "बाँटना बाकी",
    "Planned over income by": "आमदनी से ज़्यादा बाँटा",
    "Not planned yet": "अभी नहीं बाँटा",
    "Add your monthly salary or pocket money on": "पहले अपनी महीने की सैलरी या जेब खर्च",
    "your profile": "अपनी प्रोफ़ाइल",
    "first, then come back to split it up.": "में जोड़ें, फिर उसे बाँटने यहाँ लौटें।",
    "Add a category": "कैटेगरी जोड़ें",
    "Adding to a category you already have raises its amount.": "जो कैटेगरी पहले से है, उसमें जोड़ने से उसका पैसा बढ़ता है।",
    "We suggest": "हमारा सुझाव:",
    ", 15% of your salary. Goal Savings pays for your": ", यानी सैलरी का 15%। Goal Savings से पूरी होती हैं आपकी",
    "wishes": "इच्छाएँ",
    "and": "और",
    "long-term goals": "लंबे लक्ष्य",
    "Or name your own": "या अपना नाम दें",
    "Leave empty to use the category above.": "ऊपर वाली कैटेगरी लेनी हो तो खाली छोड़ें।",
    "Amount each month": "हर महीने का पैसा",
    "Add to plan": "प्लान में जोड़ें",
    "Your plan": "आपका प्लान",
    "Start tracking": "खर्च लिखना शुरू करें",
    "Your plan in numbers": "आपका प्लान, अंकों में",
    "For example: Gym, Pets, Gifts": "जैसे: जिम, पालतू, तोहफ़े",
    "Chart of your budget allocation by category": "कैटेगरी के हिसाब से बजट का चार्ट",
    "No categories yet. Add your first one to start your plan.": "अभी कोई कैटेगरी नहीं है। प्लान शुरू करने के लिए पहली कैटेगरी जोड़ें।",
    "Please choose a category and enter an amount.": "कैटेगरी चुनें और रकम लिखें।",
    "Add your monthly salary or pocket money on your profile first.": "पहले अपनी प्रोफ़ाइल में महीने की सैलरी या जेब खर्च जोड़ें।",
    "Delete budget": "बजट हटाएँ",
    "Keep": "रहने दें",
    "Previous": "पिछला",
    "Next": "अगला",
    "Month": "महीना",
    "Year": "साल",
    "Show previous month": "पिछला महीना दिखाएँ",
    "Show next month": "अगला महीना दिखाएँ",
    "Review": "हिसाब",
    "The month in numbers": "महीना, अंकों में",
    "No recap saved for this month. Plan a budget and record what you spend on the": "इस महीने का हिसाब सेव नहीं है। बजट बनाएँ और अपना खर्च यहाँ लिखें:",
    "page; the review fills in by itself.": "पेज; हिसाब अपने-आप भर जाएगा।",
    "Kept (income minus spending)": "बचा (आमदनी में से खर्च घटाकर)",
    "Against budget": "बजट के मुकाबले",
    "Green is under budget, red is over": "हरा यानी बजट के अंदर, लाल यानी बजट से ज़्यादा",
    "What stood out in": "सबसे खास बात,",
    "How the month went": "महीना कैसा रहा",
    "For next month": "अगले महीने के लिए",
    "Working out your month...": "आपके महीने का हिसाब लग रहा है...",
    "No record for the month before, so nothing to compare with yet.": "उससे पिछले महीने का रिकॉर्ड नहीं है, इसलिए अभी तुलना नहीं हो सकती।",
    "Expenses the same as the month before": "खर्च पिछले महीने जितना ही",
    "So far the same as all of last month": "अब तक पूरे पिछले महीने जितना ही खर्च",
    "Your biggest problem this month was": "इस महीने की सबसे बड़ी दिक्कत:",
    ", which went": ", जो बजट से",
    "over its budget.": "ऊपर गई।",
    "Your largest expense this month was": "इस महीने का सबसे बड़ा खर्च:",
    "Nothing went over its budget. Your largest expense this month was": "कुछ भी बजट से ऊपर नहीं गया। इस महीने का सबसे बड़ा खर्च:",
    "Nothing went over its budget this month.": "इस महीने कुछ भी बजट से ऊपर नहीं गया।",
    "Over budget.": "बजट से ज़्यादा।",
    "Spent more than you earned.": "आमदनी से ज़्यादा खर्च।",
    "Your expenses were higher than your income this month.": "इस महीने आपका खर्च आमदनी से ज़्यादा रहा।",
    "Under budget.": "बजट के अंदर।",
    "Put the surplus to work.": "बचे पैसे को काम पर लगाएँ।",
    "closer.": "जल्दी पूरी होती हैं।",
    "Set a weekly limit.": "हफ़्ते की एक सीमा रखें।",
    "A fixed amount each week for flexible spending helps you rebuild a buffer.": "ऊपरी खर्च के लिए हर हफ़्ते एक तय रकम रखने से फिर से बचत बनती है।",
    "No recap for this month": "इस महीने का हिसाब नहीं है",
    "None yet": "अभी कोई नहीं",
    "None": "कोई नहीं",
    "Nothing to review yet this month. Set up your budget and record some spending, then come back.": "इस महीने अभी देखने को कुछ नहीं है। बजट बनाएँ, कुछ खर्च लिखें, फिर लौटें।",
    "Start here.": "यहाँ से शुरू करें।",
    "Record what you spend on the": "अपना खर्च यहाँ लिखें:",
    "page.": "पेज।",
    "Check that your profile has your salary or pocket money, and your budget has categories.": "देखें कि प्रोफ़ाइल में सैलरी या जेब खर्च लिखा है, और बजट में कैटेगरी हैं।",
    "You cannot review a future month yet.": "आने वाले महीने का हिसाब अभी नहीं देख सकते।",
    "Nothing in your plan fits this yet. Add this category, or choose another.": "आपके प्लान में इसके लायक कुछ नहीं है। यह कैटेगरी जोड़ें, या दूसरी चुनें।",
    "Choose a category for this.": "इसके लिए कैटेगरी चुनें।",
    "Choose a category.": "कैटेगरी चुनें।",
    "Give the new category a name.": "नई कैटेगरी को नाम दें।",
    "That amount is too large. Check the number.": "यह रकम बहुत बड़ी है। अंक देखें।",
    "That category could not be made. Try again.": "यह कैटेगरी नहीं बन पाई। फिर कोशिश करें।",
    "You are offline, so a new category cannot be made. Choose one you have, or try again later.": "आप ऑफ़लाइन हैं, इसलिए नई कैटेगरी नहीं बन सकती। जो है उसे चुनें, या बाद में कोशिश करें।",
    "Could not add that spending: That amount is too large. Check the number.": "यह खर्च नहीं जुड़ा: रकम बहुत बड़ी है। अंक देखें।",
    "Wrong username or password. If you signed up with an email address, log in with that instead.": "यूज़रनेम या पासवर्ड ग़लत है। अगर आपने ईमेल से साइन अप किया था, तो उसी ईमेल से लॉग इन करें।",
    "Last month is saved. See how it went.": "पिछला महीना सेव है। देखें कैसा रहा।",
    "You spent less than the month before.": "आपने उससे पिछले महीने से कम खर्च किया।",
    "You spent more than the month before.": "आपने उससे पिछले महीने से ज़्यादा खर्च किया।",
    "Choose your city": "अपना शहर चुनें"
  });
  P("That is more than you have left to plan ({m}).", "बाँटने को इतना बाकी नहीं है ($1 ही बाकी है)।");
  P("{m} planned for {s}.", "$2 के लिए $1 रखे।");
  P("Remove \"{s}\" from your budget plan? Anything recorded as spent in it goes too.", "\"$1\" को बजट प्लान से हटाएँ? इसमें लिखा खर्च भी हट जाएगा।");
  P("{s} removed from your plan.", "$1 आपके प्लान से हट गई।");
  P("Plan your budget, {s}", "अपना बजट बनाएँ, $1");
  P("Expenses up {d}% on the month before", "खर्च उससे पिछले महीने से $1% ज़्यादा");
  P("Expenses down {d}% on the month before", "खर्च उससे पिछले महीने से $1% कम");
  P("Already {d}% more than all of last month", "अभी से पूरे पिछले महीने से $1% ज़्यादा");
  P("So far {d}% less than all of last month", "अब तक पूरे पिछले महीने से $1% कम");
  P("Includes {m} put toward your wishes and goals", "इसमें $1 इच्छाओं और लक्ष्यों के लिए रखे हैं");
  P("You spent {m} more than your total budget this month.", "इस महीने आपने कुल बजट से $1 ज़्यादा खर्च किए।");
  P("Total spending stayed {m} below your budget.", "कुल खर्च आपके बजट से $1 कम रहा।");
  P("Bring {s} back into its budget.", "$1 को फिर से बजट में लाएँ।");
  P("It went {m} over this month.", "इस महीने यह $1 ऊपर गई।");
  P("You kept {m}. Moving part of it into Goal Savings brings your", "आपने $1 बचाए। इसमें से कुछ Goal Savings में डालने से आपकी");
  P("{m} added to {s}. Give it a budget under Change budget.", "$1 $2 में जुड़ गए। \"बजट बदलें\" में इसका बजट रखें।");
  P("{m} yesterday", "कल $1");
  patterns.push([new RegExp("^(" + MONTH_RE + " \\d{4}) \\(so far\\)$"), function (m) { return date(m[1]) + " (अब तक)"; }]);
  patterns.push([new RegExp("^No recap was saved for (" + MONTH_RE + " \\d{4})\\. A recap is saved each time you open this page during that month\\.$"),
    function (m) { return date(m[1]) + " का हिसाब सेव नहीं हुआ था। हिसाब तब सेव होता है जब उस महीने में यह पेज खोला जाए।"; }]);

  W({
    "Example budget: a salary, the balance left, and how much of food, rent, fun and bills is used": "बजट का उदाहरण: सैलरी, बची हुई रकम, और खाने, किराये, मौज-मस्ती व बिलों का कितना बजट इस्तेमाल हुआ",
    "Example wish: a new phone saved for over 6 months, with the amount to save each month": "इच्छा का उदाहरण: 6 महीने में नया फ़ोन, हर महीने बचाने की रकम के साथ",
    "Example long-term goal: a car planned over 5 years, with the amount to save each month": "लंबे लक्ष्य का उदाहरण: 5 साल में कार, हर महीने बचाने की रकम के साथ",
    "Example bill list: electricity, water, rent and mobile, with what is due and what was paid": "बिलों की सूची का उदाहरण: बिजली, पानी, किराया और मोबाइल, क्या देय है और क्या चुकाया गया",
    "Example overview: budget used, wish and goal progress, and the balance left": "ओवरव्यू का उदाहरण: इस्तेमाल हुआ बजट, इच्छा और लक्ष्य की प्रगति, और बची हुई रकम",
    "PennyWise on a phone: the overview with Scan & pay, income and spending": "फ़ोन पर PennyWise: ओवरव्यू, जिसमें Scan & pay, आमदनी और खर्च हैं",
    "PennyWise in its own window on a computer: the overview with the menu on the left": "कंप्यूटर पर अपनी विंडो में PennyWise: ओवरव्यू, बाईं ओर मेन्यू के साथ",
    "That is a lot at once. Wait 10 minutes, then try again.": "एक साथ बहुत ज़्यादा हो गया। 10 मिनट रुककर फिर कोशिश करें।"
  });
  P("This list is full ({n} at most). Delete some you no longer need, then try again.", "यह सूची भर गई है (ज़्यादा से ज़्यादा $1)। जो अब नहीं चाहिए उन्हें हटाकर फिर कोशिश करें।");
  W({
    "Every bill in one list, soonest first. Mark one as paid and its amount is added to your spending.": "सारे बिल एक सूची में, जो पहले देना है वह सबसे ऊपर। किसी को चुका हुआ मार्क करें तो उसकी रकम आपके खर्च में जुड़ जाती है।",
    "Bills": "बिल",
    "Total due": "कुल देय",
    "Due within 7 days": "7 दिन में देय",
    "Overdue": "बकाया",
    "Your bills": "आपके बिल",
    "Due soonest": "सबसे पहले देय",
    "Due latest": "सबसे बाद में देय",
    "Lowest amount": "सबसे कम रकम",
    "Highest amount": "सबसे ज़्यादा रकम",
    "Pay links for": "पेमेंट लिंक",
    "Delhi": "दिल्ली",
    "Mumbai": "मुंबई",
    "Bangalore": "बेंगलुरु",
    "Hyderabad": "हैदराबाद",
    "Chennai": "चेन्नई",
    "Kolkata": "कोलकाता",
    "Loading your bills...": "आपके बिल लोड हो रहे हैं...",
    "No bills yet": "अभी कोई बिल नहीं",
    "Add electricity, mobile, rent or any other bill with its due date, and it shows up here.": "बिजली, मोबाइल, किराया या कोई भी बिल उसकी आख़िरी तारीख़ के साथ जोड़ें, वह यहाँ दिखेगा।",
    "Add your first bill": "अपना पहला बिल जोड़ें",
    "Choose a type": "प्रकार चुनें",
    "Electricity": "बिजली",
    "Mobile recharge": "मोबाइल रिचार्ज",
    "Rent": "किराया",
    "Water": "पानी",
    "Internet": "इंटरनेट",
    "Streaming": "स्ट्रीमिंग",
    "Other": "अन्य",
    "Due date": "आख़िरी तारीख़",
    "Payment link": "पेमेंट लिंक",
    "Icon": "आइकन",
    "💰 Money": "💰 पैसा",
    "⚡ Electricity": "⚡ बिजली",
    "📱 Mobile": "📱 मोबाइल",
    "🏠 Rent": "🏠 किराया",
    "💧 Water": "💧 पानी",
    "📶 Internet": "📶 इंटरनेट",
    "🎬 Media": "🎬 मीडिया",
    "💳 Card": "💳 कार्ड",
    "🛒 Shopping": "🛒 शॉपिंग",
    "🍎 Food": "🍎 खाना",
    "🚗 Car": "🚗 गाड़ी",
    "✈️ Travel": "✈️ यात्रा",
    "Notes": "नोट्स",
    "Add bill": "बिल जोड़ें",
    "Your bills in numbers": "आपके बिल आँकड़ों में",
    "Sort bills": "बिल क्रमबद्ध करें",
    "Choose a bill type.": "बिल का प्रकार चुनें।",
    "For example: Home electricity": "जैसे: घर का बिजली बिल",
    "Give this bill a name.": "इस बिल को एक नाम दें।",
    "Pick a due date.": "आख़िरी तारीख़ चुनें।",
    "Rent, SIPs, EMIs and subscriptions that come back every month. PennyWise adds each one to your spending on its day, or asks you first.": "किराया, SIP, EMI और सब्सक्रिप्शन जो हर महीने आते हैं। PennyWise हर एक को उसके दिन आपके खर्च में जोड़ देता है, या पहले आपसे पूछता है।",
    "Repeating payments need the latest PennyWise database update. Nothing is lost; this page starts working once it is in place.": "दोहराए जाने वाले भुगतानों के लिए PennyWise का नया डेटाबेस अपडेट चाहिए। कुछ भी खोया नहीं है; अपडेट होते ही यह पेज चलने लगेगा।",
    "Every month": "हर महीने",
    "Still to come this month": "इस महीने अभी बाकी",
    "Done this month": "इस महीने हो चुके",
    "Found in your spending": "आपके खर्च में मिले",
    "These look like they come back every month. Add them, and PennyWise reminds you and keeps the money aside.": "ये हर महीने आते दिखते हैं। इन्हें जोड़ें, तो PennyWise आपको याद दिलाएगा और पैसे अलग रखेगा।",
    "Your repeating payments": "आपके दोहराए जाने वाले भुगतान",
    "In the order they come up each month": "हर महीने जिस क्रम में आते हैं",
    "Nothing repeating yet": "अभी कुछ दोहराया नहीं जाता",
    "Add rent, a SIP, an EMI or a subscription once. PennyWise remembers it every month, reminds you, and keeps the money aside in \"Safe to spend today\".": "किराया, SIP, EMI या सब्सक्रिप्शन एक बार जोड़ें। PennyWise उसे हर महीने याद रखता है, याद दिलाता है और पैसे \"आज सुरक्षित खर्च\" में अलग रखता है।",
    "Added by itself": "अपने आप जुड़ता है",
    "For things that always go out, like rent or a SIP. On its day, PennyWise adds it to the right category, even if you do not open the app.": "जो हमेशा जाता है, जैसे किराया या SIP। उसके दिन PennyWise उसे सही कैटेगरी में जोड़ देता है, चाहे आप ऐप न खोलें।",
    "Asks you first": "पहले पूछता है",
    "For amounts that change or might not happen. It shows up under \"Coming up\" on your overview; add it, pay it with UPI, or skip it for the month.": "जिन रकमों में बदलाव हो सकता है या जो शायद न हों। यह आपके ओवरव्यू में \"आने वाले\" के नीचे दिखता है; जोड़ें, UPI से चुकाएँ, या इस महीने छोड़ दें।",
    "Add them all to your phone's calendar with one file, or turn on reminders in the PennyWise app. You hear about each one the day before and on the day.": "एक फ़ाइल से सब कुछ अपने फ़ोन के कैलेंडर में जोड़ें, या PennyWise ऐप में रिमाइंडर चालू करें। हर एक की ख़बर एक दिन पहले और उसी दिन मिलती है।",
    "What is it?": "यह क्या है?",
    "Day of the month": "महीने का दिन",
    "The 29th to 31st fall on the last day in shorter months.": "29 से 31 तारीख़ छोटे महीनों में आख़िरी दिन पर आती है।",
    "When the day comes": "जब वह दिन आए",
    "Add it by itself": "अपने आप जोड़ें",
    "It goes into your spending on its day. Good for rent and SIPs.": "यह उसके दिन आपके खर्च में चला जाता है। किराए और SIP के लिए ठीक।",
    "Ask me first": "पहले मुझसे पूछें",
    "It waits under \"Coming up\" until you add, pay or skip it.": "यह \"आने वाले\" में तब तक रुका रहता है जब तक आप जोड़ें, चुकाएँ या छोड़ें नहीं।",
    "UPI ID to pay": "चुकाने के लिए UPI ID",
    "With a UPI ID, \"Pay\" opens your UPI app with the amount filled in.": "UPI ID हो तो \"चुकाएँ\" रकम भरकर आपका UPI ऐप खोल देता है।",
    "Start next month": "अगले महीने से शुरू करें",
    "This month's is already in your spending, or not needed.": "इस महीने का खर्च में पहले से है, या ज़रूरी नहीं।",
    "Add this month's now": "इस महीने का अभी जोड़ें",
    "It goes into your spending today.": "यह आज ही आपके खर्च में जुड़ जाता है।",
    "On. Turn it off to pause it without deleting it.": "चालू। हटाए बिना रोकने के लिए बंद करें।",
    "Repeating payments in numbers": "दोहराए जाने वाले भुगतान आँकड़ों में",
    "Give it a name, like Rent or Netflix.": "इसे एक नाम दें, जैसे किराया या Netflix।",
    "Things you want in the next few months. Give a price and a timeline; PennyWise works out the monthly saving and adds it to Goal Savings.": "अगले कुछ महीनों में जो चीज़ें चाहिए। दाम और समय बताएँ; PennyWise हर महीने की बचत निकालता है और उसे लक्ष्य बचत में जोड़ देता है।",
    "Find ideas": "आइडिया खोजें",
    "Total cost": "कुल लागत",
    "To save each month": "हर महीने बचाना है",
    "What do you wish for?": "आप क्या चाहते हैं?",
    "Months to save": "बचत के महीने",
    "Add wish": "विश जोड़ें",
    "Cancel edit": "बदलाव रद्द करें",
    "Your wishes": "आपकी विशेज़",
    "Loading your wishes...": "आपकी विशेज़ लोड हो रही हैं...",
    "No wishes yet": "अभी कोई विश नहीं",
    "Add something you want, like a phone or a trip, and see what to save each month.": "कुछ भी जोड़ें जो आप चाहते हैं, जैसे फ़ोन या यात्रा, और देखें कि हर महीने कितना बचाना है।",
    "Plan your first wish": "अपनी पहली विश प्लान करें",
    "Your saved wishes and what to save each month": "आपकी सेव की हुई विशेज़ और हर महीने की बचत",
    "Wish": "विश",
    "Cost": "लागत",
    "Months": "महीने",
    "Per month": "हर महीने",
    "Your wishes in numbers": "आपकी विशेज़ आँकड़ों में",
    "For example: a new phone": "जैसे: नया फ़ोन",
    "Enter the item you wish for.": "वह चीज़ लिखें जो आप चाहते हैं।",
    "Enter a total cost greater than zero.": "शून्य से ज़्यादा कुल लागत लिखें।",
    "Enter a timeline of at least 1 month.": "कम से कम 1 महीने का समय लिखें।",
    "Big things that take years: a car, a home, a business. Set the cost and the years; PennyWise works out the monthly saving and adds it to Goal Savings.": "बड़ी चीज़ें जिनमें सालों लगते हैं: गाड़ी, घर, बिज़नेस। लागत और साल तय करें; PennyWise हर महीने की बचत निकालता है और उसे लक्ष्य बचत में जोड़ देता है।",
    "Plan a goal": "लक्ष्य प्लान करें",
    "What are you saving for?": "आप किसके लिए बचत कर रहे हैं?",
    "Years to save": "बचत के साल",
    "Add goal": "लक्ष्य जोड़ें",
    "Your goals": "आपके लक्ष्य",
    "Loading your goals...": "आपके लक्ष्य लोड हो रहे हैं...",
    "No long-term goals yet": "अभी कोई लंबे समय का लक्ष्य नहीं",
    "Add something big, like a car or a deposit on a home, and spread it over the years it takes.": "कुछ बड़ा जोड़ें, जैसे गाड़ी या घर की डाउन पेमेंट, और उसे जितने साल लगें उनमें बाँट दें।",
    "Plan your first goal": "अपना पहला लक्ष्य प्लान करें",
    "Your saved goals and what to save each month": "आपके सेव किए लक्ष्य और हर महीने की बचत",
    "Goal": "लक्ष्य",
    "Years": "साल",
    "Nothing left this month": "इस महीने कुछ बाकी नहीं",
    "None yet this month": "इस महीने अभी कोई नहीं",
    "Your goals in numbers": "आपके लक्ष्य आँकड़ों में",
    "For example: a car": "जैसे: गाड़ी",
    "Enter the goal you are saving for.": "वह लक्ष्य लिखें जिसके लिए आप बचा रहे हैं।",
    "Enter a timeline of at least 1 year.": "कम से कम 1 साल का समय लिखें।"
  });

  P("{n} payments", "$1 भुगतान");
  P("{n} payment", "$1 भुगतान");

  W({
    "Together": "साथ में",
    "Split one bill in seconds, or plan a whole trip where different people pay for different things. PennyWise works out the fewest payments to even it out, and makes a PDF to send.": "एक बिल सेकंडों में बाँटें, या पूरी यात्रा प्लान करें जहाँ अलग-अलग लोग अलग-अलग चीज़ों के पैसे देते हैं। PennyWise हिसाब बराबर करने के लिए सबसे कम भुगतान निकालता है और भेजने के लिए PDF बनाता है।",
    "One bill": "एक बिल",
    "Group plan": "ग्रुप प्लान",
    "One bill, shared equally": "एक बिल, बराबर बाँटा हुआ",
    "Dinner, a cab, a gift. Change anything and the result updates.": "डिनर, कैब, गिफ़्ट। कुछ भी बदलें, नतीजा अपने आप बदल जाता है।",
    "Bill amount": "बिल की रकम",
    "What for": "किसलिए",
    "People splitting": "बाँटने वाले लोग",
    "Tip or service charge": "टिप या सर्विस चार्ज",
    "Round each share up to whole rupees": "हर हिस्सा पूरे रुपये तक बढ़ाएँ",
    "Easier to pay. The few rupees over go to whoever paid the bill.": "चुकाना आसान। ऊपर के कुछ रुपये उसे मिलते हैं जिसने बिल चुकाया।",
    "Add names": "नाम जोड़ें",
    "(optional, for the PDF)": "(वैकल्पिक, PDF के लिए)",
    "If you paid the bill: the PDF gets a QR code for each person to pay you their share with any UPI app.": "अगर बिल आपने चुकाया: PDF में हर व्यक्ति के लिए एक QR कोड होता है, जिससे वे किसी भी UPI ऐप से अपना हिस्सा आपको दे सकें।",
    "Each person pays": "हर व्यक्ति देगा",
    "Enter the bill amount.": "बिल की रकम लिखें।",
    "Download PDF": "PDF डाउनलोड करें",
    "Share": "शेयर करें",
    "Make it a group plan": "इसे ग्रुप प्लान बनाएँ",
    "Your group plans": "आपके ग्रुप प्लान",
    "A trip, a party, a flat's monthly costs. Add who is in it and every spend, then see who owes whom.": "यात्रा, पार्टी, फ़्लैट का महीने का खर्च। कौन-कौन है और हर खर्च जोड़ें, फिर देखें किसे किसको देना है।",
    "New plan": "नया प्लान",
    "No group plans yet": "अभी कोई ग्रुप प्लान नहीं",
    "Start one for your next trip or party. Add the people, then each spend as it happens: who paid, and who it was for.": "अपनी अगली यात्रा या पार्टी के लिए एक शुरू करें। लोगों को जोड़ें, फिर हर खर्च होते ही: किसने दिया और किसके लिए था।",
    "All plans": "सभी प्लान",
    "Saved on this device": "इस डिवाइस पर सेव",
    "Plan name": "प्लान का नाम",
    "People": "लोग",
    "Add a UPI ID for anyone, and the PDF gets a QR code for paying them back.": "किसी का भी UPI ID जोड़ें, तो PDF में उन्हें पैसे लौटाने का QR कोड आ जाता है।",
    "Name of the person to add": "जोड़ने वाले व्यक्ति का नाम",
    "Add a spend": "खर्च जोड़ें",
    "Who paid, and who it was for.": "किसने दिया और किसके लिए था।",
    "What": "क्या",
    "Paid by": "किसने दिया",
    "Split": "बँटवारा",
    "Equally": "बराबर",
    "By shares": "हिस्सों में",
    "Amounts": "रकम से",
    "Percent": "प्रतिशत",
    "Tick who it was for. Everyone ticked pays the same.": "टिक करें कि किसके लिए था। टिक किए सभी बराबर देते हैं।",
    "Add spend": "खर्च जोड़ें",
    "Spends": "खर्चे",
    "Nothing added yet.": "अभी कुछ जोड़ा नहीं गया।",
    "Settle up": "हिसाब बराबर करें",
    "The fewest payments that even it out.": "हिसाब बराबर करने के लिए सबसे कम भुगतान।",
    "Paid back": "लौटाया गया",
    "Who paid what": "किसने क्या दिया",
    "For each person: what they paid, their share, and what they get back or owe": "हर व्यक्ति के लिए: उसने क्या दिया, उसका हिस्सा, और उसे क्या वापस मिलेगा या उसे क्या देना है",
    "Person": "व्यक्ति",
    "Paid": "दिया",
    "Balance": "बाकी",
    "Share summary": "बँटवारे का सारांश",
    "Add my share to my spending": "मेरा हिस्सा मेरे खर्च में जोड़ें",
    "Skip this if you already added these payments to PennyWise one by one.": "अगर आप ये भुगतान पहले ही एक-एक करके PennyWise में जोड़ चुके हैं तो इसे छोड़ दें।",
    "Add it": "जोड़ें",
    "Delete this plan": "यह प्लान हटाएँ",
    "Removes it from this device. Nothing in your budget changes.": "इसे इस डिवाइस से हटाता है। आपके बजट में कुछ नहीं बदलता।",
    "Scan to pay": "पेमेंट के लिए स्कैन करें",
    "Scan with any UPI app: Google Pay, PhonePe, Paytm or BHIM. The amount is filled in.": "किसी भी UPI ऐप से स्कैन करें: Google Pay, PhonePe, Paytm या BHIM। रकम पहले से भरी होती है।",
    "Exact to the paisa": "पाई-पाई सही",
    "Shares always add up to the bill. Split equally, by shares (a couple counts as 2), by exact amounts, or by percent.": "हिस्सों का जोड़ हमेशा बिल के बराबर होता है। बराबर बाँटें, हिस्सों में (एक जोड़ा 2 गिना जाता है), सही रकम से, या प्रतिशत से।",
    "Fewest payments": "सबसे कम भुगतान",
    "Instead of everyone paying everyone, PennyWise lists the few payments that settle it. Tick each one off as it is paid.": "सब एक-दूसरे को देने की जगह, PennyWise वे कुछ भुगतान बताता है जिनसे हिसाब बराबर हो जाए। हर एक चुकते ही उस पर टिक करें।",
    "Stays on this device": "इसी डिवाइस पर रहता है",
    "Plans are kept on this phone or computer, not uploaded, and stay after you log out until you delete them. Your friends do not need PennyWise: send them the PDF. For a budget everyone adds to, use": "प्लान इसी फ़ोन या कंप्यूटर पर रहते हैं, अपलोड नहीं होते, और लॉग आउट के बाद भी तब तक रहते हैं जब तक आप हटा न दें। आपके दोस्तों को PennyWise की ज़रूरत नहीं: उन्हें PDF भेजें। जिस बजट में सब जोड़ते हैं, उसके लिए इस्तेमाल करें",
    "What would you like to split?": "आप क्या बाँटना चाहेंगे?",
    "One person fewer": "एक व्यक्ति कम",
    "One person more": "एक व्यक्ति ज़्यादा",
    "Plan actions": "प्लान के विकल्प",
    "Add a person, like Arjun": "व्यक्ति जोड़ें, जैसे Arjun",
    "One budget for your home, flat or trip. Everyone adds what they spend, and PennyWise shows who paid what and how to even it out.": "आपके घर, फ़्लैट या यात्रा के लिए एक बजट। सब अपना खर्च जोड़ते हैं, और PennyWise दिखाता है किसने क्या दिया और हिसाब कैसे बराबर करें।",
    "New or join": "नया या शामिल हों",
    "Shared budgets need the latest PennyWise database update. Nothing is lost; this page starts working once it is in place.": "साझा बजट के लिए PennyWise का नया डेटाबेस अपडेट चाहिए। कुछ भी खोया नहीं है; अपडेट होते ही यह पेज चलने लगेगा।",
    "Start a shared budget": "साझा बजट शुरू करें",
    "You can invite people with a code once it is made.": "बनने के बाद आप कोड से लोगों को बुला सकते हैं।",
    "Your name, as the others see it": "आपका नाम, जैसा दूसरे देखेंगे",
    "Start it": "शुरू करें",
    "Join with a code": "कोड से शामिल हों",
    "Ask the person who started it for the 8-letter code. Codes work for 7 days.": "जिसने शुरू किया उससे 8 अक्षर का कोड माँगें। कोड 7 दिन चलते हैं।",
    "Invite code": "इनवाइट कोड",
    "Join": "शामिल हों",
    "Spent together": "साथ में खर्च",
    "You paid": "आपने दिया",
    "Shared budget": "साझा बजट",
    "Add what you paid": "जो आपने दिया वह जोड़ें",
    "Everyone in this budget sees it.": "इस बजट में सभी इसे देखते हैं।",
    "What was it?": "यह क्या था?",
    "Also add it to my own budget": "इसे मेरे अपने बजट में भी जोड़ें",
    "My category": "मेरी कैटेगरी",
    "Split equally between everyone": "सबके बीच बराबर बाँटा",
    "To even it out": "हिसाब बराबर करने के लिए",
    "What the household plans to spend each month": "घर हर महीने कितना खर्च करना चाहता है",
    "Each month": "हर महीने",
    "Spending this month": "इस महीने का खर्च",
    "Change my name": "मेरा नाम बदलें",
    "Leave": "छोड़ें",
    "Invite someone": "किसी को बुलाएँ",
    "Make a code and send it to them. They join from this page with \"Join with a code\".": "एक कोड बनाकर उन्हें भेजें। वे इसी पेज पर \"कोड से शामिल हों\" से जुड़ते हैं।",
    "Make an invite code": "इनवाइट कोड बनाएँ",
    "Stop this code": "यह कोड बंद करें",
    "Delete this shared budget": "यह साझा बजट हटाएँ",
    "Removes it and all its spending for everyone. What people added to their own budgets stays there.": "इसे और इसका सारा खर्च सबके लिए हटा देता है। लोगों ने अपने बजट में जो जोड़ा वह वहीं रहता है।",
    "Up to 12 people": "12 लोगों तक",
    "The person who starts it shares an 8-letter code. People in the budget see only its spending and each other's chosen names, never their own PennyWise budgets.": "जो शुरू करता है वह 8 अक्षर का कोड शेयर करता है। बजट के लोग सिर्फ़ उसका खर्च और एक-दूसरे के चुने हुए नाम देखते हैं, किसी का अपना PennyWise बजट कभी नहीं।",
    "Even it out": "हिसाब बराबर करें",
    "Everything is split equally. PennyWise works out the fewest payments that settle it, like \"Bilal pays Asha 1,200\".": "सब कुछ बराबर बँटता है। PennyWise सबसे कम भुगतान निकालता है जिनसे हिसाब बराबर हो, जैसे \"Bilal, Asha को 1,200 देता है\"।",
    "Your own budget too": "आपका अपना बजट भी",
    "Tick \"Also add it to my own budget\" and the same spend goes into one of your categories, so your own numbers stay right.": "\"इसे मेरे अपने बजट में भी जोड़ें\" पर टिक करें, तो वही खर्च आपकी किसी कैटेगरी में भी जुड़ जाता है, ताकि आपके अपने आँकड़े सही रहें।",
    "Your shared budgets": "आपके साझा बजट",
    "Previous month": "पिछला महीना",
    "Next month": "अगला महीना",
    "This shared budget in numbers": "यह साझा बजट आँकड़ों में",
    "Copy the code": "कोड कॉपी करें",
    "Records": "रिकॉर्ड",
    "Add weeks of spending at once from your bank or card statement. PennyWise reads it, sorts each line into a category and skips anything already added.": "अपने बैंक या कार्ड स्टेटमेंट से हफ़्तों का खर्च एक साथ जोड़ें। PennyWise उसे पढ़ता है, हर लाइन को कैटेगरी में रखता है और जो पहले से जुड़ा है उसे छोड़ देता है।",
    "Importing needs the latest PennyWise database update. Nothing is lost; this page starts working once it is in place.": "इम्पोर्ट के लिए PennyWise का नया डेटाबेस अपडेट चाहिए। कुछ भी खोया नहीं है; अपडेट होते ही यह पेज चलने लगेगा।",
    "Choose the file": "फ़ाइल चुनें",
    "Check the lines": "लाइनें जाँचें",
    "Your bank messages": "आपके बैंक मैसेज",
    "Your bank texts you whenever money leaves your account or card. PennyWise reads those texts and lists each payment, including ones made straight from Google Pay or by card, for you to sort into categories.": "आपके खाते या कार्ड से पैसे जाते ही बैंक आपको मैसेज भेजता है। PennyWise वे मैसेज पढ़कर हर भुगतान की सूची बनाता है, Google Pay या कार्ड से सीधे किए गए भी, ताकि आप उन्हें कैटेगरी में रख सकें।",
    "Read on this phone, never uploaded": "इसी फ़ोन पर पढ़ा जाता है, कभी अपलोड नहीं होता",
    "How far back": "कितने पीछे तक",
    "New since you last checked": "पिछली बार से नए",
    "Last 7 days": "पिछले 7 दिन",
    "Last 30 days": "पिछले 30 दिन",
    "Last 3 months": "पिछले 3 महीने",
    "Read bank messages": "बैंक मैसेज पढ़ें",
    "Tell me about new bank payments": "नए बैंक भुगतान की सूचना दें",
    "A notification when your bank texts about money going out. Tap it to file the payment.": "बैंक से पैसे जाने का मैसेज आते ही नोटिफ़िकेशन। भुगतान दर्ज करने के लिए उस पर टैप करें।",
    "Only messages from banks, cards and wallets are looked at, never messages from people. OTPs, reminders, requests and money coming in are left out.": "सिर्फ़ बैंक, कार्ड और वॉलेट के मैसेज देखे जाते हैं, लोगों के मैसेज कभी नहीं। OTP, रिमाइंडर, रिक्वेस्ट और आने वाले पैसे छोड़ दिए जाते हैं।",
    "Stop reading my messages": "मेरे मैसेज पढ़ना बंद करें",
    "Bills due": "देय बिल",
    "Your messages mention these bills. Add them to Bills and recharges to see them on the Overview and get a reminder before each is due.": "आपके मैसेज में ये बिल आए हैं। इन्हें \"बिल और रिचार्ज\" में जोड़ें ताकि ये ओवरव्यू में दिखें और हर एक की आख़िरी तारीख़ से पहले रिमाइंडर मिले।",
    "Add to my bills": "मेरे बिलों में जोड़ें",
    "Your statement": "आपका स्टेटमेंट",
    "Download it from net banking or your bank's app. Excel or CSV works best; PDF works too.": "इसे नेट बैंकिंग या अपने बैंक के ऐप से डाउनलोड करें। Excel या CSV सबसे अच्छा चलता है; PDF भी चलता है।",
    "Read on this device, never uploaded": "इसी डिवाइस पर पढ़ा जाता है, कभी अपलोड नहीं होता",
    "Drop the file here, or tap to choose it": "फ़ाइल यहाँ छोड़ें, या चुनने के लिए टैप करें",
    "SBI, HDFC, ICICI, Axis, Kotak and most other banks and cards. One statement at a time, up to 10 MB.": "SBI, HDFC, ICICI, Axis, Kotak और ज़्यादातर बाकी बैंक और कार्ड। एक बार में एक स्टेटमेंट, 10 MB तक।",
    "CSV": "CSV",
    "Excel": "Excel",
    "PDF": "PDF",
    "This PDF is locked. Banks often use part of your name and date of birth, or your customer ID. The password is used only on this device to open the file.": "यह PDF लॉक है। बैंक अक्सर आपके नाम और जन्मतिथि का हिस्सा, या आपकी कस्टमर ID पासवर्ड रखते हैं। पासवर्ड सिर्फ़ इसी डिवाइस पर फ़ाइल खोलने के लिए इस्तेमाल होता है।",
    "PDF password": "PDF पासवर्ड",
    "Open": "खोलें",
    "Another file": "दूसरी फ़ाइल",
    "Lines found in the statement": "स्टेटमेंट में मिली लाइनें",
    "What it was": "यह क्या था",
    "Import": "इम्पोर्ट करें",
    "Imported": "इम्पोर्ट हो गया",
    "See your spending": "अपना खर्च देखें",
    "Import another": "एक और इम्पोर्ट करें",
    "Read on your device": "आपके डिवाइस पर पढ़ा जाता है",
    "The file is opened in this browser and never sent anywhere. Only the lines you choose are saved, like any other spending.": "फ़ाइल इसी ब्राउज़र में खुलती है और कहीं नहीं भेजी जाती। सिर्फ़ आपकी चुनी हुई लाइनें सेव होती हैं, बाकी खर्च की तरह।",
    "Sorted for you": "आपके लिए छाँटा गया",
    "Each line's note and payee are matched to your categories, the same way as Pay with UPI. Change any you disagree with; PennyWise learns from it.": "हर लाइन का नोट और पाने वाला आपकी कैटेगरी से मिलाया जाता है, UPI से भुगतान की तरह ही। जो पसंद न आए उसे बदलें; PennyWise उससे सीखता है।",
    "Never twice": "कभी दो बार नहीं",
    "Importing the same statement again adds nothing new, and lines that match what you already added are left out. Earlier months go to history only.": "वही स्टेटमेंट दोबारा इम्पोर्ट करने पर कुछ नया नहीं जुड़ता, और जो लाइनें पहले जुड़ चुकी हैं उन्हें छोड़ दिया जाता है। पुराने महीने सिर्फ़ इतिहास में जाते हैं।",
    "Steps": "चरण",
    "Include every line": "हर लाइन शामिल करें",
    "About": "हमारे बारे में",
    "PennyWise helps you plan your salary, record what you spend, and save toward the things you want, all in one place.": "PennyWise आपकी सैलरी प्लान करने, खर्च दर्ज करने और मनचाही चीज़ों के लिए बचत करने में मदद करता है, सब एक जगह।",
    "What you can do": "आप क्या कर सकते हैं",
    "Plan and track your budget": "बजट प्लान करें और ट्रैक करें",
    "Split your salary into categories, record what you spend, and get a warning when a category goes over.": "अपनी सैलरी को कैटेगरी में बाँटें, खर्च दर्ज करें, और कोई कैटेगरी सीमा से ऊपर जाए तो चेतावनी पाएँ।",
    "Save for wishes": "इच्छाओं के लिए बचत",
    "Turn something you want in the next few months into a monthly saving amount.": "अगले कुछ महीनों में जो चाहिए उसे हर महीने की बचत की रकम में बदलें।",
    "Plan long-term goals": "लंबे समय के लक्ष्य प्लान करें",
    "Spread a car, a home or a course over the years it takes, and see the monthly cost.": "गाड़ी, घर या कोर्स को जितने साल लगें उनमें बाँटें, और हर महीने की लागत देखें।",
    "Keep bills in one list": "सारे बिल एक सूची में रखें",
    "Every bill with its due date. Mark one as paid and it counts as spending.": "हर बिल उसकी आख़िरी तारीख़ के साथ। किसी को चुका हुआ मार्क करें तो वह खर्च में गिना जाता है।",
    "See the month at a glance": "महीना एक नज़र में देखें",
    "The overview shows what is safe to spend today, how this week compares, what is coming up, and a recap of each month.": "ओवरव्यू दिखाता है कि आज कितना खर्च करना सुरक्षित है, यह हफ़्ता पिछले से कैसा है, आगे क्या आ रहा है, और हर महीने का सारांश।",
    "Rent, SIPs and subscriptions are added on their day, or PennyWise asks you first. Reminders come the day before.": "किराया, SIP और सब्सक्रिप्शन उनके दिन जुड़ जाते हैं, या PennyWise पहले आपसे पूछता है। रिमाइंडर एक दिन पहले आते हैं।",
    "Add weeks of spending at once from your bank's Excel, CSV or PDF statement. It is read on your device.": "अपने बैंक के Excel, CSV या PDF स्टेटमेंट से हफ़्तों का खर्च एक साथ जोड़ें। यह आपके डिवाइस पर पढ़ा जाता है।",
    "Share a budget": "बजट शेयर करें",
    "One budget for a flat or a trip. Everyone adds what they pay, and PennyWise shows how to even it out.": "फ़्लैट या यात्रा के लिए एक बजट। सब अपना दिया जोड़ते हैं, और PennyWise दिखाता है हिसाब कैसे बराबर करें।",
    "Private by design": "बनावट से ही निजी",
    "Every account can only see its own data. The database enforces this, not just the website.": "हर खाता सिर्फ़ अपना डेटा देख सकता है। यह नियम डेटाबेस लागू करता है, सिर्फ़ वेबसाइट नहीं।",
    "Our mission": "हमारा मिशन",
    "A secure, simple way to budget that helps you avoid overspending and make better decisions with your money.": "बजट बनाने का सुरक्षित, आसान तरीका जो ज़्यादा खर्च से बचाता है और पैसों के बारे में बेहतर फ़ैसले लेने में मदद करता है।",
    "What comes next": "आगे क्या आएगा",
    "The PennyWise app in the Play Store and the App Store, and budget suggestions built from your own spending.": "Play Store और App Store पर PennyWise ऐप, और आपके अपने खर्च से बने बजट सुझाव।",
    "Start with this month's budget": "इस महीने के बजट से शुरू करें",
    "Split your salary first; everything else in PennyWise builds on it.": "पहले अपनी सैलरी बाँटें; PennyWise में बाकी सब कुछ उसी पर बनता है।",
    "Go to overview": "ओवरव्यू पर जाएँ",
    "Compare Indian streaming services and choose the plan you pay for. The total shows what streaming costs you each month.": "भारतीय स्ट्रीमिंग सेवाओं की तुलना करें और वह प्लान चुनें जिसके पैसे आप देते हैं। कुल रकम दिखाती है कि स्ट्रीमिंग पर हर महीने कितना खर्च होता है।",
    "Sort": "क्रमबद्ध करें",
    "Cheapest first": "सबसे सस्ता पहले",
    "Most expensive first": "सबसे महँगा पहले",
    "Name, A to Z": "नाम, A से Z",
    "Name, Z to A": "नाम, Z से A",
    "You pay for streaming": "आप स्ट्रीमिंग पर देते हैं",
    "Choose the plan you pay for on each service below.": "नीचे हर सेवा पर वह प्लान चुनें जिसके पैसे आप देते हैं।",
    "Add as a bill": "बिल के रूप में जोड़ें",
    "Loading streaming services...": "स्ट्रीमिंग सेवाएँ लोड हो रही हैं...",
    "No services to show": "दिखाने के लिए कोई सेवा नहीं",
    "Streaming services could not be loaded right now. Try again in a minute.": "स्ट्रीमिंग सेवाएँ अभी लोड नहीं हो सकीं। एक मिनट बाद फिर कोशिश करें।"
  });

  W({
    "Last changed: 21 December 2026": "आख़िरी बदलाव: 21 दिसंबर 2026",
    "In short: your budget is yours. Only you can see your records, we show no ads, we use no trackers or analytics, and we never sell or share your data. You can download everything or delete your account at any time from your Profile page.": "संक्षेप में: आपका बजट आपका है। आपके रिकॉर्ड सिर्फ़ आप देख सकते हैं, हम कोई विज्ञापन नहीं दिखाते, कोई ट्रैकर या एनालिटिक्स इस्तेमाल नहीं करते, और आपका डेटा कभी बेचते या साझा नहीं करते। आप अपनी प्रोफ़ाइल से कभी भी सब कुछ डाउनलोड कर सकते हैं या अपना खाता हटा सकते हैं।",
    "Who we are": "हम कौन हैं",
    "PennyWise is a budgeting app: a website, a browser extension and a phone app. In this notice, \"we\" means the people who run PennyWise. Questions, requests or complaints about your data: write to": "PennyWise एक बजट ऐप है: एक वेबसाइट, एक ब्राउज़र एक्सटेंशन और एक फ़ोन ऐप। इस नोटिस में \"हम\" का मतलब PennyWise चलाने वाले लोग हैं। अपने डेटा के बारे में सवाल, अनुरोध या शिकायत के लिए लिखें:",
    "What we store when you use PennyWise": "PennyWise इस्तेमाल करने पर हम क्या सेव करते हैं",
    "Your account:": "आपका खाता:",
    "your email address, a username, your first and last name, and your password. The password is never stored as you typed it; only a scrambled form (a hash) that cannot be turned back.": "आपका ईमेल पता, एक यूज़रनेम, आपका पहला और आख़िरी नाम, और आपका पासवर्ड। पासवर्ड कभी वैसा सेव नहीं होता जैसा आपने लिखा; सिर्फ़ उसका एक उलझा हुआ रूप (हैश) सेव होता है जिसे वापस नहीं बदला जा सकता।",
    "Profile details you choose to add:": "प्रोफ़ाइल की वे जानकारियाँ जो आप जोड़ना चुनते हैं:",
    "gender, date of birth, job, organisation, monthly salary or pocket money and a profile photo. If you set up \"Get paid\", also your own UPI ID and the name on it, to put in your QR code. Only you can read them; the QR code is made on your device.": "लिंग, जन्मतिथि, नौकरी, संस्था, मासिक सैलरी या जेब खर्च और प्रोफ़ाइल फ़ोटो। अगर आप \"पैसे पाएँ\" सेट करते हैं, तो आपका अपना UPI ID और उस पर नाम भी, ताकि आपके QR कोड में डाला जा सके। इन्हें सिर्फ़ आप पढ़ सकते हैं; QR कोड आपके डिवाइस पर बनता है।",
    "Your money records:": "आपके पैसों के रिकॉर्ड:",
    "budget categories and amounts, what you spent, monthly summaries, wishes and long-term goals, bills (name, amount, due date, payment link and notes), and repeating payments (name, amount, day of the month, category, and the UPI ID to pay, if you add one).": "बजट कैटेगरी और रकमें, आपका खर्च, मासिक सारांश, विशेज़ और लंबे समय के लक्ष्य, बिल (नाम, रकम, आख़िरी तारीख़, पेमेंट लिंक और नोट्स), और दोहराए जाने वाले भुगतान (नाम, रकम, महीने का दिन, कैटेगरी, और चुकाने का UPI ID, अगर आप जोड़ें)।",
    "Cash in hand, if you use it:": "हाथ में नकदी, अगर आप इसका इस्तेमाल करते हैं:",
    "the cash you took out or received (amount, date and an optional note) and the corrections you make after counting your cash. What you pay in cash is saved as ordinary spending, marked as paid in cash.": "जो नकदी आपने निकाली या पाई (रकम, तारीख़ और वैकल्पिक नोट) और नकदी गिनने के बाद आपके किए सुधार। जो आप नकद में चुकाते हैं वह सामान्य खर्च की तरह सेव होता है, \"नकद में चुकाया\" के निशान के साथ।",
    "Your settings:": "आपकी सेटिंग्स:",
    "the currency PennyWise shows, what happens to money left at the end of the month, and how much of it went to a wish or goal.": "PennyWise जो मुद्रा दिखाता है, महीने के अंत में बचे पैसों का क्या होता है, और उसमें से कितना किसी विश या लक्ष्य में गया।",
    "Shared budgets you are in:": "आप जिन साझा बजट में हैं:",
    "the shared budget's name, the name you use in it, its categories, the spending each person adds there (amount, category, note, date and who added it), and invite codes while they are valid (7 days).": "साझा बजट का नाम, उसमें आपका इस्तेमाल किया नाम, उसकी कैटेगरी, वहाँ हर व्यक्ति का जोड़ा खर्च (रकम, कैटेगरी, नोट, तारीख़ और किसने जोड़ा), और इनवाइट कोड जब तक वे मान्य हैं (7 दिन)।",
    "Payments you record:": "आपके दर्ज किए भुगतान:",
    "for each payment made with Pay with UPI or added by you: the amount, the category, what it was for (your remark), who you paid (name and UPI ID), the date, how it was added, and the UPI reference number and result your UPI app gave back, if any. PennyWise also remembers which category you chose for a remark or a UPI ID, so it can file the next one the same way.": "UPI से भुगतान के ज़रिए किए या आपके जोड़े हर भुगतान के लिए: रकम, कैटेगरी, वह किसलिए था (आपका रिमार्क), आपने किसे चुकाया (नाम और UPI ID), तारीख़, कैसे जोड़ा गया, और आपके UPI ऐप ने जो UPI रेफ़रेंस नंबर और नतीजा लौटाया, अगर कोई हो। PennyWise यह भी याद रखता है कि आपने किसी रिमार्क या UPI ID के लिए कौन-सी कैटेगरी चुनी, ताकि अगला भुगतान उसी तरह दर्ज कर सके।",
    "Your time zone": "आपका टाइम ज़ोन",
    "(for example Asia/Kolkata), so that \"this month\" starts on the 1st where you live.": "(जैसे Asia/Kolkata), ताकि \"इस महीने\" की शुरुआत वहाँ की 1 तारीख़ से हो जहाँ आप रहते हैं।",
    "Technical records needed for signing in:": "साइन इन के लिए ज़रूरी तकनीकी रिकॉर्ड:",
    "the sign-in service keeps when you signed up and last logged in, and the internet address and browser a log-in came from, to protect accounts against attacks.": "साइन-इन सेवा यह रखती है कि आपने कब साइन अप किया और आख़िरी बार कब लॉग इन किया, और लॉग-इन किस इंटरनेट पते और ब्राउज़र से आया, ताकि खातों को हमलों से बचाया जा सके।",
    "What stays only on your device": "जो सिर्फ़ आपके डिवाइस पर रहता है",
    "The category guesser (which reads a remark such as \"eggs\" and picks Groceries) runs on your device, so your remarks are not sent anywhere to be guessed. Scan QR uses your camera only while the scanner is open, and the picture never leaves your device. The picture of your year (Year in review) is drawn on your device too, and shows amounts only if you tick \"Show amounts\". A payment you have started but not yet confirmed is kept on your device for up to 24 hours, so it is not lost if you switch apps.": "कैटेगरी का अंदाज़ा लगाने वाला हिस्सा (जो \"अंडे\" जैसा रिमार्क पढ़कर Groceries चुनता है) आपके डिवाइस पर चलता है, इसलिए आपके रिमार्क अंदाज़े के लिए कहीं नहीं भेजे जाते। QR स्कैन आपका कैमरा सिर्फ़ तब इस्तेमाल करता है जब स्कैनर खुला हो, और तस्वीर कभी आपके डिवाइस से बाहर नहीं जाती। आपके साल की तस्वीर (साल की समीक्षा) भी आपके डिवाइस पर बनती है, और रकमें तभी दिखाती है जब आप \"रकमें दिखाएँ\" पर टिक करें। जो भुगतान आपने शुरू किया पर अभी पक्का नहीं किया, वह 24 घंटे तक आपके डिवाइस पर रहता है, ताकि ऐप बदलने पर खो न जाए।",
    "Saying it instead of typing.": "टाइप करने की जगह बोलकर।",
    "The microphone button in quick add is the one place where something leaves your device to be read: turning speech into words is done by your browser's speech service (Chrome sends the sound to Google, Edge to Microsoft, Safari to Apple), or in the Android app by your phone's voice typing, which works on the phone when it can. PennyWise never records anything and only gets the words, which go into the box for you to check; nothing is saved until you press Save. The first time, the button says this and asks. If you never tap it, nothing is heard.": "क्विक ऐड का माइक्रोफ़ोन बटन अकेली जगह है जहाँ कुछ पढ़ने के लिए आपके डिवाइस से बाहर जाता है: बोली को शब्दों में बदलने का काम आपके ब्राउज़र की स्पीच सेवा करती है (Chrome आवाज़ Google को, Edge Microsoft को, Safari Apple को भेजता है), या Android ऐप में आपके फ़ोन की वॉइस टाइपिंग करती है, जो हो सके तो फ़ोन पर ही चलती है। PennyWise कुछ भी रिकॉर्ड नहीं करता और सिर्फ़ शब्द पाता है, जो आपके जाँचने के लिए बॉक्स में आ जाते हैं; जब तक आप सेव न दबाएँ कुछ सेव नहीं होता। पहली बार बटन यह बताता है और पूछता है। अगर आप इसे कभी नहीं दबाते, तो कुछ भी नहीं सुना जाता।",
    "A bank statement you import is opened and read inside your browser or the app. The file is never uploaded: only the lines you tick are saved, like any spending you add yourself. Spending you add while offline waits on your device until you are back online. The calendar file for your bills and repeating payments is made on your device and saved where you choose.": "जो बैंक स्टेटमेंट आप इम्पोर्ट करते हैं वह आपके ब्राउज़र या ऐप के अंदर ही खुलता और पढ़ा जाता है। फ़ाइल कभी अपलोड नहीं होती: सिर्फ़ वे लाइनें सेव होती हैं जिन पर आप टिक करते हैं, आपके खुद जोड़े खर्च की तरह। ऑफ़लाइन रहते हुए जोड़ा खर्च आपके डिवाइस पर तब तक रुका रहता है जब तक आप फिर ऑनलाइन न हो जाएँ। आपके बिलों और दोहराए जाने वाले भुगतानों की कैलेंडर फ़ाइल आपके डिवाइस पर बनती है और वहीं सेव होती है जहाँ आप चुनें।",
    "Unsent drafts of forms, your recent searches on the Ideas pages, the streaming plans you pick, and your log-in itself are kept in your own browser and never sent to us. If you install the website on your home screen, your browser also keeps a copy of PennyWise's own pages (not your records) so it opens without a connection. The Ideas pages search their sample listings inside your browser, so what you type there does not leave your device. Logging out removes all of it from that browser.": "फ़ॉर्म के बिना भेजे ड्राफ़्ट, आइडिया पेजों पर आपकी हाल की खोजें, आपके चुने स्ट्रीमिंग प्लान, और आपका लॉग-इन खुद आपके अपने ब्राउज़र में रहते हैं और हमें कभी नहीं भेजे जाते। अगर आप वेबसाइट को होम स्क्रीन पर इंस्टॉल करते हैं, तो आपका ब्राउज़र PennyWise के अपने पेजों की एक कॉपी भी रखता है (आपके रिकॉर्ड नहीं), ताकि वह बिना कनेक्शन के खुल सके। आइडिया पेज अपनी नमूना सूचियों में आपके ब्राउज़र के अंदर ही खोजते हैं, इसलिए वहाँ आप जो लिखते हैं वह आपके डिवाइस से बाहर नहीं जाता। लॉग आउट करने पर यह सब उस ब्राउज़र से हट जाता है।",
    "Split a bill works on your device too. The names, amounts and UPI IDs you type there, and the PDF it makes, are not uploaded. Group plans are kept after you log out, so a trip plan is not lost when you are logged out for being idle. They are saved under your account on that browser or phone only: someone else who logs in there cannot open them. They are removed when you delete the plan or your PennyWise account. If you tap \"Add my share to my spending\", that one amount is saved as a payment, like any spending you add.": "बिल बाँटना भी आपके डिवाइस पर ही चलता है। वहाँ आप जो नाम, रकमें और UPI ID लिखते हैं, और जो PDF बनता है, वे अपलोड नहीं होते। ग्रुप प्लान लॉग आउट के बाद भी रहते हैं, ताकि निष्क्रिय रहने पर लॉग आउट होने से यात्रा का प्लान खो न जाए। वे सिर्फ़ उसी ब्राउज़र या फ़ोन पर आपके खाते के नाम से सेव होते हैं: वहाँ कोई और लॉग इन करे तो उन्हें नहीं खोल सकता। प्लान हटाने या आपका PennyWise खाता हटाने पर वे हट जाते हैं। अगर आप \"मेरा हिस्सा मेरे खर्च में जोड़ें\" पर टैप करते हैं, तो वह एक रकम भुगतान की तरह सेव होती है, आपके जोड़े किसी भी खर्च की तरह।",
    "\"Found in your spending\" on Repeating payments looks through the payments you have already saved, inside your browser or the app, for ones that come back every month. Nothing new is collected for it. If you mark one \"Not a repeat\", that browser or phone remembers a short scrambled code for it (not the name or UPI ID), also after you log out, until you delete your account. The same goes for hiding the \"Carry cash?\" note on the Overview. Light or dark look is kept after you log out as well: it is a setting for that device, not about you.": "दोहराए जाने वाले भुगतानों पर \"आपके खर्च में मिले\" आपके ब्राउज़र या ऐप के अंदर ही आपके पहले से सेव भुगतानों में वे खोजता है जो हर महीने आते हैं। इसके लिए कुछ नया इकट्ठा नहीं किया जाता। अगर आप किसी को \"दोहराव नहीं\" मार्क करते हैं, तो वह ब्राउज़र या फ़ोन उसके लिए एक छोटा उलझा हुआ कोड याद रखता है (नाम या UPI ID नहीं), लॉग आउट के बाद भी, जब तक आप अपना खाता न हटा दें। ओवरव्यू पर \"नकदी साथ रखें?\" नोट छिपाने के लिए भी यही बात है। हल्का या गहरा रूप भी लॉग आउट के बाद रहता है: यह उस डिवाइस की सेटिंग है, आपके बारे में नहीं।",
    "Why we keep it": "हम इसे क्यों रखते हैं",
    "Only to run PennyWise for you: to log you in, to show and save your records, and to send the few emails the service needs (confirming your email address and resetting your password). Nothing else. We send no newsletters or marketing.": "सिर्फ़ आपके लिए PennyWise चलाने के लिए: आपको लॉग इन कराने, आपके रिकॉर्ड दिखाने और सेव करने, और सेवा के लिए ज़रूरी कुछ ईमेल भेजने के लिए (आपका ईमेल पता पक्का करना और आपका पासवर्ड रीसेट करना)। और कुछ नहीं। हम कोई न्यूज़लेटर या मार्केटिंग नहीं भेजते।",
    "Who can see it": "इसे कौन देख सकता है",
    "You.": "आप।",
    "The database lets each account read and change only its own records. Another PennyWise user cannot see yours.": "डेटाबेस हर खाते को सिर्फ़ अपने रिकॉर्ड पढ़ने और बदलने देता है। PennyWise का कोई दूसरा यूज़र आपके रिकॉर्ड नहीं देख सकता।",
    "People in a shared budget with you": "आपके साथ साझा बजट में शामिल लोग",
    "see what is in that shared budget: its categories, the spending added there, and each member's chosen name. They see nothing from your own budget. Spending you add to a shared budget stays there for the others if you leave it or delete your account; after an account is deleted it shows as \"Former member\". The person who made a shared budget can delete it, with all its spending, for everyone.": "उस साझा बजट में जो है वह देखते हैं: उसकी कैटेगरी, वहाँ जोड़ा गया खर्च, और हर सदस्य का चुना नाम। वे आपके अपने बजट से कुछ नहीं देखते। साझा बजट में आपका जोड़ा खर्च वहीं रहता है, दूसरों के लिए, अगर आप उसे छोड़ दें या अपना खाता हटा दें; खाता हटने के बाद वह \"पूर्व सदस्य\" के रूप में दिखता है। साझा बजट बनाने वाला व्यक्ति उसे, उसके सारे खर्च के साथ, सबके लिए हटा सकता है।",
    "The services that run PennyWise for us": "वे सेवाएँ जो हमारे लिए PennyWise चलाती हैं",
    ", only as far as needed to do that: Supabase (database and sign-in; your data is stored in Supabase's Singapore region, on Amazon Web Services), Cloudflare (delivers the website's pages), and our email provider (delivers sign-up and password-reset emails). Your data passes through or is stored on their servers, which may be in other countries than yours.": ", सिर्फ़ उतना जितना उस काम के लिए ज़रूरी हो: Supabase (डेटाबेस और साइन-इन; आपका डेटा Supabase के सिंगापुर क्षेत्र में, Amazon Web Services पर रखा जाता है), Cloudflare (वेबसाइट के पेज पहुँचाता है), और हमारा ईमेल प्रदाता (साइन-अप और पासवर्ड-रीसेट ईमेल पहुँचाता है)। आपका डेटा उनके सर्वरों से होकर गुज़रता है या वहाँ रखा जाता है, जो आपके देश से बाहर के देशों में हो सकते हैं।",
    "Us.": "हम।",
    "The people running PennyWise can technically reach the database to keep it working. We do not look at individual records, except to help with a problem you ask us about, or when the law requires it.": "PennyWise चलाने वाले लोग तकनीकी रूप से डेटाबेस तक पहुँच सकते हैं ताकि वह चलता रहे। हम अलग-अलग रिकॉर्ड नहीं देखते, सिवाय तब जब आप किसी समस्या में मदद माँगें, या कानून ऐसा करने को कहे।",
    "We do not sell your data, rent it, use it for advertising, or share it with anyone else.": "हम आपका डेटा न बेचते हैं, न किराए पर देते हैं, न विज्ञापन के लिए इस्तेमाल करते हैं, और न किसी और से साझा करते हैं।",
    "No tracking": "कोई ट्रैकिंग नहीं",
    "PennyWise has no advertising, no analytics, no tracking pixels and no social media buttons. The website loads its fonts, icons and code from its own address, not from other companies. It uses no cookies; the log-in is kept in your browser's local storage.": "PennyWise में कोई विज्ञापन, एनालिटिक्स, ट्रैकिंग पिक्सेल या सोशल मीडिया बटन नहीं हैं। वेबसाइट अपने फ़ॉन्ट, आइकन और कोड अपने ही पते से लोड करती है, दूसरी कंपनियों से नहीं। यह कोई कुकी इस्तेमाल नहीं करती; लॉग-इन आपके ब्राउज़र की लोकल स्टोरेज में रहता है।",
    "The browser extension": "ब्राउज़र एक्सटेंशन",
    "The PennyWise extension shows your month and lets you note spending from the browser toolbar. It talks only to the same PennyWise database, keeps your log-in in the extension's own storage on your device, and asks for no permission to read or change the websites you visit. It does not see your browsing.": "PennyWise एक्सटेंशन आपका महीना दिखाता है और ब्राउज़र टूलबार से खर्च नोट करने देता है। यह सिर्फ़ उसी PennyWise डेटाबेस से बात करता है, आपका लॉग-इन आपके डिवाइस पर एक्सटेंशन की अपनी स्टोरेज में रखता है, और आपकी देखी वेबसाइटों को पढ़ने या बदलने की कोई अनुमति नहीं माँगता। यह आपकी ब्राउज़िंग नहीं देखता।",
    "Payments and UPI": "भुगतान और UPI",
    "PennyWise never moves money and never sees your bank account, card or UPI PIN. Pay with UPI only opens your own UPI app (Google Pay, PhonePe, Paytm, your bank's app...) with the payment filled in, or shows it as a QR code; you approve it there. PennyWise cannot read your UPI or bank history: it knows only the payments you make through it, add yourself, or add from your bank's text messages in the Android app (below).": "PennyWise कभी पैसे नहीं भेजता और आपका बैंक खाता, कार्ड या UPI PIN कभी नहीं देखता। UPI से भुगतान सिर्फ़ आपका अपना UPI ऐप (Google Pay, PhonePe, Paytm, आपके बैंक का ऐप...) भुगतान भरकर खोलता है, या उसे QR कोड के रूप में दिखाता है; मंज़ूरी आप वहीं देते हैं। PennyWise आपका UPI या बैंक इतिहास नहीं पढ़ सकता: वह सिर्फ़ वे भुगतान जानता है जो आप इसके ज़रिए करते हैं, खुद जोड़ते हैं, या Android ऐप में अपने बैंक के टेक्स्ट मैसेज से जोड़ते हैं (नीचे)।",
    "The phone app": "फ़ोन ऐप",
    "The Android and iPhone apps are the same PennyWise, with the same account and the same rules as the website. They ask for the camera only to scan UPI QR codes when you tap Scan QR (and the Android app opens your phone's voice typing only when you tap the microphone in quick add), and once for permission to show reminders (you can say no, and turn reminders on or off later in Profile). They do not read your contacts or anything else on your phone. Reminders are set on your phone from your bills, repeating payments and (for the mid-month check) how much of each category is used, and nothing about them is sent anywhere.": "Android और iPhone ऐप वही PennyWise हैं, वही खाता और वेबसाइट जैसे ही नियम। वे कैमरा सिर्फ़ तब माँगते हैं जब आप QR स्कैन पर टैप करके UPI QR कोड स्कैन करते हैं (और Android ऐप आपके फ़ोन की वॉइस टाइपिंग तभी खोलता है जब आप क्विक ऐड में माइक्रोफ़ोन पर टैप करें), और एक बार रिमाइंडर दिखाने की अनुमति के लिए (आप मना कर सकते हैं, और बाद में प्रोफ़ाइल में रिमाइंडर चालू या बंद कर सकते हैं)। वे आपके कॉन्टैक्ट्स या फ़ोन की कोई और चीज़ नहीं पढ़ते। रिमाइंडर आपके फ़ोन पर आपके बिलों, दोहराए जाने वाले भुगतानों और (महीने के बीच की जाँच के लिए) हर कैटेगरी कितनी इस्तेमाल हुई, इनसे सेट होते हैं, और उनके बारे में कुछ भी कहीं नहीं भेजा जाता।",
    "Home-screen widget (Android app only).": "होम-स्क्रीन विजेट (सिर्फ़ Android ऐप)।",
    "If you add the PennyWise widget to your home screen, it shows what you can spend today, the same figure as on your Overview, with Scan & pay and Add buttons. The app hands the widget that figure as plain text, kept only inside the app on your phone; the widget never goes online by itself. Anyone who can see your home screen can see it, so with the app lock on, the amount is hidden. Logging out blanks the widget, and a figure from an earlier day is not shown as today's.": "अगर आप PennyWise विजेट अपनी होम स्क्रीन पर जोड़ते हैं, तो वह दिखाता है कि आज आप कितना खर्च कर सकते हैं, वही आँकड़ा जो आपके ओवरव्यू पर है, साथ में स्कैन और पे तथा जोड़ें बटन। ऐप वह आँकड़ा विजेट को सादे टेक्स्ट के रूप में देता है, जो सिर्फ़ आपके फ़ोन पर ऐप के अंदर रहता है; विजेट अपने आप कभी ऑनलाइन नहीं जाता। जो भी आपकी होम स्क्रीन देख सकता है वह इसे देख सकता है, इसलिए ऐप लॉक चालू होने पर रकम छिपी रहती है। लॉग आउट करने पर विजेट खाली हो जाता है, और पिछले दिन का आँकड़ा आज का बनकर नहीं दिखता।",
    "Language.": "भाषा।",
    "If you choose Hindi (on your Profile or on the log-in page), that choice is kept in this browser or app on this device only, like light or dark mode, and stays after you log out. The words are translated on your device; nothing you type is sent anywhere to be translated. If you use voice typing in Hindi, the same speech service as for English turns it into words.": "अगर आप हिंदी चुनते हैं (प्रोफ़ाइल पर या लॉग-इन पेज पर), तो वह चुनाव सिर्फ़ इस डिवाइस पर इसी ब्राउज़र या ऐप में रहता है, हल्के या गहरे मोड की तरह, और लॉग आउट के बाद भी रहता है। शब्दों का अनुवाद आपके डिवाइस पर होता है; आप जो लिखते हैं वह अनुवाद के लिए कहीं नहीं भेजा जाता। अगर आप हिंदी में वॉइस टाइपिंग इस्तेमाल करते हैं, तो वही स्पीच सेवा जो अंग्रेज़ी में है उसे शब्दों में बदलती है।",
    "Bank text messages (Android app only).": "बैंक के टेक्स्ट मैसेज (सिर्फ़ Android ऐप)।",
    "The Android app downloaded from our website does not ask for your text messages at all. In a version that can read them, if you tap \"Read bank messages\" on the Import page, Android asks whether PennyWise may view your SMS; it is never asked for before that. PennyWise then reads, on your phone, only messages from senders with a name (banks, cards and wallets, like \"HDFCBK\"), never messages from people's phone numbers, and only ones about an amount. From those it lists the payments (money going out) and leaves out OTPs, reminders, requests and money coming in. The messages are not uploaded or stored by PennyWise: you check the list, and only the payments you add are saved (amount, who was paid, the bank's reference, the time and your category and note), like spending you add yourself. A cash withdrawal goes to your cash in hand instead, if you use it. Bills that a message says are due (like a card or electricity bill) are listed too, and only the ones you tick are added to your bills. If you turn on \"Tell me about new bank payments\", the app looks at each new SMS as it arrives, on your phone, and shows a notification when a bank says money went out (on the lock screen it says only \"New bank payment\"). \"Stop reading my messages\" turns that off and gives SMS access back (on Android 13 and later when you next close the app; on older phones in the settings it opens). You can also turn SMS off for PennyWise in your phone's settings at any time. The iPhone app cannot read text messages. A bank message also reaches PennyWise if you share it to PennyWise yourself.": "हमारी वेबसाइट से डाउनलोड किया गया Android ऐप आपके टेक्स्ट मैसेज बिल्कुल नहीं माँगता। जिस वर्ज़न में वे पढ़े जा सकते हैं, उसमें अगर आप इम्पोर्ट पेज पर \"बैंक मैसेज पढ़ें\" पर टैप करते हैं, तो Android पूछता है कि क्या PennyWise आपके SMS देख सकता है; उससे पहले यह कभी नहीं पूछा जाता। फिर PennyWise आपके फ़ोन पर सिर्फ़ नाम वाले भेजने वालों के मैसेज पढ़ता है (बैंक, कार्ड और वॉलेट, जैसे \"HDFCBK\"), लोगों के फ़ोन नंबरों के मैसेज कभी नहीं, और सिर्फ़ वे जो किसी रकम के बारे में हों। उनमें से वह भुगतानों की सूची बनाता है (जाते हुए पैसे) और OTP, रिमाइंडर, रिक्वेस्ट और आने वाले पैसे छोड़ देता है। मैसेज PennyWise द्वारा अपलोड या स्टोर नहीं किए जाते: आप सूची जाँचते हैं, और सिर्फ़ वे भुगतान सेव होते हैं जो आप जोड़ते हैं (रकम, किसे चुकाया, बैंक का रेफ़रेंस, समय और आपकी कैटेगरी व नोट), आपके खुद जोड़े खर्च की तरह। नकद निकासी, अगर आप इसका इस्तेमाल करते हैं, आपकी हाथ की नकदी में चली जाती है। जिन बिलों के बारे में मैसेज कहता है कि वे देय हैं (जैसे कार्ड या बिजली का बिल) वे भी सूची में आते हैं, और सिर्फ़ जिन पर आप टिक करते हैं वही आपके बिलों में जुड़ते हैं। अगर आप \"नए बैंक भुगतान की सूचना दें\" चालू करते हैं, तो ऐप हर नया SMS आते ही आपके फ़ोन पर देखता है और जब बैंक कहे कि पैसे गए हैं तो नोटिफ़िकेशन दिखाता है (लॉक स्क्रीन पर सिर्फ़ \"नया बैंक भुगतान\" लिखा होता है)। \"मेरे मैसेज पढ़ना बंद करें\" इसे बंद कर देता है और SMS की अनुमति लौटा देता है (Android 13 और बाद में, अगली बार ऐप बंद करने पर; पुराने फ़ोन में सेटिंग्स खुलती हैं)। आप कभी भी अपने फ़ोन की सेटिंग्स में PennyWise के लिए SMS बंद भी कर सकते हैं। iPhone ऐप टेक्स्ट मैसेज नहीं पढ़ सकता। अगर आप कोई बैंक मैसेज खुद PennyWise को शेयर करते हैं, तो वह भी PennyWise तक पहुँचता है।",
    "If you turn on the app lock, Android checks your fingerprint, face or screen lock: PennyWise never sees them, and while the lock is on the app is hidden from screenshots and the recent-apps screen. On Android the app is left out of phone backups, and files you save (your data, the spending PDF) go to your Downloads folder (on Android 9 and older, wherever you choose in the share menu).": "अगर आप ऐप लॉक चालू करते हैं, तो Android आपकी फ़िंगरप्रिंट, चेहरा या स्क्रीन लॉक जाँचता है: PennyWise उन्हें कभी नहीं देखता, और लॉक चालू रहते ऐप स्क्रीनशॉट और हाल के ऐप की स्क्रीन से छिपा रहता है। Android पर ऐप फ़ोन के बैकअप में शामिल नहीं होता, और आपकी सेव की फ़ाइलें (आपका डेटा, खर्च का PDF) आपके Downloads फ़ोल्डर में जाती हैं (Android 9 और उससे पुराने में, शेयर मेन्यू में आप जहाँ चुनें)।",
    "Your choices and rights": "आपके विकल्प और अधिकार",
    "See and download:": "देखें और डाउनलोड करें:",
    "Profile, then \"Download my data\", gives you a file with everything stored about your account.": "प्रोफ़ाइल, फिर \"मेरा डेटा डाउनलोड करें\", आपको एक फ़ाइल देता है जिसमें आपके खाते के बारे में सब कुछ है जो सेव है।",
    "Correct:": "सुधारें:",
    "change any record on its page, and your email or password on the Profile page.": "किसी भी रिकॉर्ड को उसके पेज पर बदलें, और अपना ईमेल या पासवर्ड प्रोफ़ाइल पेज पर।",
    "Delete:": "हटाएँ:",
    "Profile, then \"Delete my account\", removes your account and every record in it at once. It cannot be undone. Copies may stay in our providers' automatic backups for a short time until those expire.": "प्रोफ़ाइल, फिर \"मेरा खाता हटाएँ\", आपका खाता और उसके हर रिकॉर्ड को एक साथ हटा देता है। इसे वापस नहीं किया जा सकता। कॉपियाँ हमारे प्रदाताओं के स्वचालित बैकअप में थोड़े समय तक रह सकती हैं, जब तक वे ख़त्म न हो जाएँ।",
    "Ask us:": "हमसे पूछें:",
    "for anything else, including questions under the data protection law of your country (for example the GDPR in Europe or the Digital Personal Data Protection Act in India), write to": "किसी भी और बात के लिए, अपने देश के डेटा सुरक्षा कानून (जैसे यूरोप में GDPR या भारत में डिजिटल पर्सनल डेटा प्रोटेक्शन एक्ट) के तहत सवालों सहित, लिखें:",
    ". You can also complain to your local data protection authority.": "। आप अपने स्थानीय डेटा सुरक्षा प्राधिकरण से शिकायत भी कर सकते हैं।",
    "How long we keep it": "हम इसे कितने समय रखते हैं",
    "As long as you have an account. When you delete your account, its records are deleted with it.": "जब तक आपका खाता है। जब आप अपना खाता हटाते हैं, उसके रिकॉर्ड भी उसके साथ हट जाते हैं।",
    "Keeping it safe": "इसे सुरक्षित रखना",
    "Everything travels encrypted (HTTPS). Passwords are hashed. The website refuses to run code from other addresses and cannot be shown inside other sites. If you choose not to stay logged in, PennyWise logs you out after 15 minutes without use. No system is perfectly safe, so use a password you do not use anywhere else.": "सब कुछ एन्क्रिप्टेड (HTTPS) जाता है। पासवर्ड हैश किए जाते हैं। वेबसाइट दूसरे पतों से कोड चलाने से मना करती है और दूसरी साइटों के अंदर नहीं दिखाई जा सकती। अगर आप लॉग इन रहना नहीं चुनते, तो PennyWise 15 मिनट बिना इस्तेमाल के बाद आपको लॉग आउट कर देता है। कोई भी सिस्टम पूरी तरह सुरक्षित नहीं होता, इसलिए ऐसा पासवर्ड रखें जो आप कहीं और इस्तेमाल नहीं करते।",
    "Age": "उम्र",
    "PennyWise is meant for adults. If you are under 18, use it only with a parent's or guardian's permission.": "PennyWise वयस्कों के लिए है। अगर आप 18 से कम के हैं, तो इसे सिर्फ़ माता-पिता या अभिभावक की अनुमति से इस्तेमाल करें।",
    "Changes": "बदलाव",
    "If this notice changes, the date at the top changes too. If a change affects how your data is used, we will say so in the app before it applies.": "अगर यह नोटिस बदलता है, तो ऊपर की तारीख़ भी बदलती है। अगर कोई बदलाव आपके डेटा के इस्तेमाल को प्रभावित करता है, तो लागू होने से पहले हम ऐप में बताएँगे।",
    "Your year": "आपका साल",
    "Month by month, where the money went, and what stood out.": "महीने-दर-महीने, पैसा कहाँ गया, और क्या ख़ास रहा।",
    "Earlier": "पहले",
    "Later": "बाद में",
    "Nothing recorded for this year yet.": "इस साल का अभी कुछ दर्ज नहीं है।",
    "Months under budget": "बजट के भीतर रहे महीने",
    "Entries": "प्रविष्टियाँ",
    "Month by month": "महीने-दर-महीने",
    "What you spent each month, from the record kept for it.": "हर महीने आपने क्या खर्च किया, उसके लिए रखे रिकॉर्ड से।",
    "Under budget": "बजट के भीतर",
    "Where it went": "कहाँ गया",
    "From the entries you recorded.": "आपकी दर्ज की प्रविष्टियों से।",
    "What stood out": "क्या ख़ास रहा",
    "Worked out on your device from your entries.": "आपके डिवाइस पर आपकी प्रविष्टियों से निकाला गया।",
    "Share your year": "अपना साल शेयर करें",
    "The picture is made on your device and goes only where you send it.": "तस्वीर आपके डिवाइस पर बनती है और सिर्फ़ वहीं जाती है जहाँ आप भेजें।",
    "Show amounts": "रकमें दिखाएँ",
    "Off: the picture shows months, shares and counts, not how much you spend.": "बंद: तस्वीर में महीने, हिस्से और गिनती दिखती हैं, आपका खर्च कितना है यह नहीं।",
    "Save picture": "तस्वीर सेव करें",
    "The year in numbers": "साल आँकड़ों में",
    "Picture of your year": "आपके साल की तस्वीर",
    "More tools": "और टूल",
    "Apps": "ऐप",
    "Install this site as an app": "इस साइट को ऐप की तरह इंस्टॉल करें",
    "Install": "इंस्टॉल करें",
    "Cast, save and share": "कास्ट, सेव और शेयर",
    "Install page as app": "पेज को ऐप की तरह इंस्टॉल करें",
    "Since Monday": "सोमवार से",
    "Loading your numbers...": "आपके आँकड़े लोड हो रहे हैं...",
    "Tip: Look over your spending once a week. Small leaks are easier to fix before the month ends.": "सुझाव: हफ़्ते में एक बार अपना खर्च देखें। छोटे रिसाव महीना ख़त्म होने से पहले ठीक करना आसान होता है।",
    "UPI app said “bank limit”, or refused it?": "UPI ऐप ने “बैंक लिमिट” कहा, या मना कर दिया?",
    "To stop fraud, Google Pay and some other UPI apps refuse a payment to a person’s UPI ID when a website or another app opens it. They may say “You’ve exceeded the bank limit”, even for ₹1. It is not your limit, and no money is taken. Payments to shops usually go through.": "धोखाधड़ी रोकने के लिए, Google Pay और कुछ और UPI ऐप किसी व्यक्ति के UPI ID पर भुगतान से मना कर देते हैं जब उसे कोई वेबसाइट या दूसरा ऐप खोलता है। वे “आपने बैंक लिमिट पार कर ली है” कह सकते हैं, ₹1 के लिए भी। यह आपकी लिमिट नहीं है, और कोई पैसा नहीं कटता। दुकानों को भुगतान आम तौर पर हो जाते हैं।",
    "Loading your budget...": "आपका बजट लोड हो रहा है...",
    "Find ideas for a goal": "लक्ष्य के लिए आइडिया खोजें",
    "Pick a kind of goal to see example listings and prices. Add one and it lands in your long-term goals with the cost filled in.": "कोई तरह का लक्ष्य चुनें और नमूना सूचियाँ और दाम देखें। एक जोड़ें तो वह लागत भरकर आपके लंबे समय के लक्ष्यों में आ जाता है।",
    "Back to goals": "लक्ष्यों पर वापस",
    "What are you looking for?": "आप क्या खोज रहे हैं?",
    "Land or plot": "ज़मीन या प्लॉट",
    "Apartment": "अपार्टमेंट",
    "Independent house": "इंडिपेंडेंट घर",
    "Business for sale": "बिक्री के लिए बिज़नेस",
    "Commercial property": "कमर्शियल प्रॉपर्टी",
    "Gold": "सोना",
    "Something else": "कुछ और",
    "Describe it": "उसका वर्णन करें",
    "City": "शहर",
    "Recent searches": "हाल की खोजें",
    "Looking for listings...": "सूचियाँ खोजी जा रही हैं...",
    "Results show up here": "नतीजे यहाँ दिखते हैं",
    "Listings are examples bundled with PennyWise for planning. Prices are not live offers.": "सूचियाँ योजना बनाने के लिए PennyWise के साथ आए नमूने हैं। दाम लाइव ऑफ़र नहीं हैं।",
    "Choose an investment type.": "निवेश का प्रकार चुनें।",
    "For example: road bike": "जैसे: रोड बाइक",
    "Type what you are looking for.": "लिखें कि आप क्या खोज रहे हैं।",
    "For example: Bengaluru": "जैसे: बेंगलुरु",
    "Find ideas for a wish": "विश के लिए आइडिया खोजें",
    "Pick a type of item to see example listings and prices. Add one and it lands in your wishes with the price filled in.": "चीज़ का प्रकार चुनें और नमूना सूचियाँ और दाम देखें। एक जोड़ें तो वह दाम भरकर आपकी विशेज़ में आ जाता है।",
    "Back to wishes": "विशेज़ पर वापस",
    "Mobile phone": "मोबाइल फ़ोन",
    "Two-wheeler": "दोपहिया",
    "Clothing and accessories": "कपड़े और एक्सेसरीज़",
    "Electronics": "इलेक्ट्रॉनिक्स",
    "Watch": "घड़ी",
    "Choose what you are looking for.": "चुनें कि आप क्या खोज रहे हैं।"
  });

  /* @@MORE@@ */

  w.PW_I18N_HI = { words: words, patterns: patterns };
})(window);
