package com.pennywisecorps.app;

import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Is a bank SMS about money going out? The same rules as public/js/pw-sms.js (classify), used by SmsReceiver to
 * tell the person about a new payment while PennyWise is closed. The page reads the message again in full when
 * the person opens it. tools/tests/unit.js runs both on the same sample messages (tools/tests/bank-sms-samples.json).
 *
 * Plain Java only (no Android classes), so the tests can run it on a computer.
 */
final class BankSms {

    private BankSms() { }

    static final class Result {
        final boolean spend;
        final double amount;
        final String bank;
        final String why;

        Result(boolean spend, double amount, String bank, String why) {
            this.spend = spend;
            this.amount = amount;
            this.bank = bank;
            this.why = why;
        }
    }

    private static final int CI = Pattern.CASE_INSENSITIVE;
    private static final double MAX_AMOUNT = 100000000d;

    private static final Pattern SENDER = Pattern.compile("^(?:[A-Z0-9]{2}-)?([A-Z0-9]{3,12})(?:-[A-Z])?$");
    private static final Pattern RS = Pattern.compile("\\b(?:rs|inr)\\s*[.:]?\\s*(?=\\d)", CI);
    private static final Pattern FAILED = Pattern.compile("\\b(?:failed|failure|declined|unsuccessful|not successful|not been successful|could not be (?:processed|completed)|was not processed|timed out)\\b", CI);
    private static final Pattern REQUEST = Pattern.compile("\\b(?:has|have) requested\\b|\\brequested (?:money|payment|rs)\\b|\\b(?:collect|payment|money) request\\b|\\brequest(?:ing)? (?:for )?rs\\b", CI);
    private static final Pattern LATER = Pattern.compile("\\b(?:will|shall|would|to|may|might|can|could)\\s+(?:soon\\s+)?be\\s+(?:auto[- ]?)?(?:debited|deducted|charged|paid|sent|transferred|withdrawn|processed|presented|reversed|refunded|credited|collected)\\b|\\b(?:if|once)\\s+(?:already\\s+|not\\s+(?:yet\\s+)?)?(?:been\\s+)?paid\\b|\\balready\\s+paid\\b", CI);
    private static final Pattern OUT = Pattern.compile("\\b(?:debited|spent|withdrawn|sent|paid|transferred|purchased|deducted|charged)\\b|\\bdr\\.?(?=\\s+(?:from|to|a/c|ac)\\b)|\\bdebit(?:ed)?\\s+(?:of|for|by|with)\\b", CI);
    private static final Pattern IN = Pattern.compile("\\b(?:credited|received|deposited|refund(?:ed)?|reversed|reversal|cashback)\\b|\\bcr\\.?(?=\\s+(?:to|in|a/c|ac)\\b)", CI);
    private static final Pattern STRONG = Pattern.compile("\\b(?:debited|spent|withdrawn)\\b|\\b(?:sent|paid|transferred)\\s+rs\\b", CI);
    private static final Pattern OTP = Pattern.compile("\\b(?:otp|one[ -]?time[ -]?pass(?:word|code)|verification code|auth(?:entication)? code|secure code)\\b", CI);
    private static final Pattern OTP_CODE = Pattern.compile("\\b(?:otp|code|password|passcode)\\b\\D{0,30}\\b\\d{4,8}\\b|\\b\\d{4,8}\\b\\D{0,30}\\b(?:otp|one[ -]?time|verification code)\\b", CI);
    private static final Pattern REFUND = Pattern.compile("\\b(?:refund(?:ed)?|reversed|reversal|cashback)\\b", CI);
    private static final Pattern DEBITED = Pattern.compile("\\bdebited\\b", CI);
    private static final Pattern ACCT = Pattern.compile("\\b(?:a/?c|acct|account|card|upi|vpa|imps|neft|rtgs|ref(?:no)?|utr|txn|wallet)\\b|[x*]{2,}\\s?\\d{2,6}\\b", CI);
    private static final Pattern AMOUNT = Pattern.compile("\\bRs (\\d[\\d,]*(?:\\.\\d{1,2})?)");
    private static final Pattern BALANCE_BEFORE = Pattern.compile("(?:bal(?:ance)?|limit|avl|avail(?:able)?|outstanding|due|o/s)\\W*(?:[a-z.]{0,10}\\W*){0,2}$", CI);
    private static final Pattern DEBITED_BY = Pattern.compile("\\b(?:debited|dr\\.?)\\s+(?:by|for|with|of)?\\s*(\\d[\\d,]*(?:\\.\\d{1,2})?)\\b", CI);

    private static final String[][] BANKS = {
        {"^(SBICRD|SBICARD|SBIPSG)", "SBI Card"}, {"^HDFC", "HDFC Bank"}, {"^ICICI", "ICICI Bank"},
        {"^(SBI|CBSSBI|ATMSBI|SBMSMS|SBIINB|SBIUPI|SBYONO)", "SBI"}, {"^AXIS", "Axis Bank"}, {"^KOTAK", "Kotak Bank"},
        {"^YESB", "Yes Bank"}, {"^IDFC", "IDFC First Bank"}, {"^INDUS", "IndusInd Bank"}, {"^PNB", "PNB"},
        {"^BOB", "Bank of Baroda"}, {"^(CANBNK|CANARA)", "Canara Bank"}, {"^(UNIONB|UBOI)", "Union Bank"},
        {"^IOB", "Indian Overseas Bank"}, {"^(BOIIND|BOISMS)", "Bank of India"}, {"^CENTBK", "Central Bank"},
        {"^(PAYTMB|PYTMBK|PPBL)", "Paytm Payments Bank"}, {"^PAYTM", "Paytm"}, {"^AIRBNK", "Airtel Payments Bank"},
        {"^FED", "Federal Bank"}, {"^RBL", "RBL Bank"}, {"^AUB", "AU Bank"}, {"^SCB", "Standard Chartered"},
        {"^CITI", "Citi"}, {"^HSBC", "HSBC"}, {"^DBS", "DBS Bank"}, {"^IDBI", "IDBI Bank"}, {"^INDBNK", "Indian Bank"},
        {"^UCO", "UCO Bank"}, {"^AMEX", "Amex"}, {"^ONECRD", "OneCard"}, {"^(PHONPE|PHNPE)", "PhonePe"},
        {"^(AMZPAY|AMAZON)", "Amazon Pay"}, {"^(JUPITR|FIMONY|SLCEIT)", "your bank"}
    };

    /** "JD-HDFCBK-S" -> "HDFCBK"; a phone number (no letters) -> "" (never read). */
    static String senderId(String from) {
        String s = from == null ? "" : from.trim().toUpperCase(java.util.Locale.ROOT);
        if (!s.matches(".*[A-Z].*") || s.indexOf('@') >= 0 || s.length() > 24) return "";
        Matcher m = SENDER.matcher(s);
        if (m.matches()) return m.group(1);
        String t = s.replaceAll("[^A-Z0-9]", "");
        return t.length() > 12 ? t.substring(0, 12) : t;
    }

    static String bankName(String id) {
        for (String[] b : BANKS) if (Pattern.compile(b[0]).matcher(id).find()) return b[1];
        return id;
    }

    static String norm(String body) {
        String s = body == null ? "" : body;
        s = s.replace("\u20B9", " Rs ");
        s = RS.matcher(s).replaceAll("Rs ");
        return s.replaceAll("[\\s\\u00A0]+", " ").trim();
    }

    private static int first(Pattern p, String s) {
        Matcher m = p.matcher(s);
        return m.find() ? m.start() : -1;
    }

    private static double toAmount(String v) {
        try {
            double n = Double.parseDouble(v.replace(",", ""));
            return n > 0 && n <= MAX_AMOUNT ? Math.round(n * 100d) / 100d : 0d;
        } catch (NumberFormatException e) {
            return 0d;
        }
    }

    static double amountOf(String t) {
        Matcher m = AMOUNT.matcher(t);
        while (m.find()) {
            String before = t.substring(Math.max(0, m.start() - 30), m.start());
            if (BALANCE_BEFORE.matcher(before).find()) continue;
            return toAmount(m.group(1));
        }
        Matcher d = DEBITED_BY.matcher(t);
        return d.find() ? toAmount(d.group(1)) : 0d;
    }

    static Result classify(String from, String body) {
        String id = senderId(from);
        if (id.isEmpty()) return new Result(false, 0, "", "person");
        String t = norm(body);
        if (FAILED.matcher(t).find()) return new Result(false, 0, "", "failed");
        if (REQUEST.matcher(t).find()) return new Result(false, 0, "", "request");
        String done = LATER.matcher(t).replaceAll(" ");
        int o = first(OUT, done), i = first(IN, done);
        if (OTP.matcher(done).find() && OTP_CODE.matcher(done).find() && !STRONG.matcher(done).find()) {
            return new Result(false, 0, "", "otp");
        }
        if (o < 0) return new Result(false, 0, "", i >= 0 ? "in" : "other");
        if (i >= 0 && i < o) return new Result(false, 0, "", "in");
        if (REFUND.matcher(done).find() && !DEBITED.matcher(done).find()) return new Result(false, 0, "", "in");
        if (!ACCT.matcher(done).find()) return new Result(false, 0, "", "other");
        double amount = amountOf(t);
        if (amount <= 0) return new Result(false, 0, "", "other");
        return new Result(true, amount, bankName(id), "");
    }
}
