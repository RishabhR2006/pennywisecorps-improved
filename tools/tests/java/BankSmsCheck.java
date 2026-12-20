package com.pennywisecorps.app;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.Base64;

/** Runs the app's BankSms rules on messages from a file (one per line: base64 sender TAB base64 text) and prints
 *  "spend TAB amount TAB why" per line, for tools/tests/unit.js to compare with public/js/pw-sms.js. */
public class BankSmsCheck {
    public static void main(String[] args) throws Exception {
        Base64.Decoder d = Base64.getDecoder();
        StringBuilder out = new StringBuilder();
        for (String line : Files.readAllLines(Paths.get(args[0]), StandardCharsets.UTF_8)) {
            if (line.isEmpty()) continue;
            String[] p = line.split("\t", -1);
            BankSms.Result r = BankSms.classify(new String(d.decode(p[0]), StandardCharsets.UTF_8), new String(d.decode(p[1]), StandardCharsets.UTF_8));
            out.append(r.spend).append('\t').append(r.amount).append('\t').append(r.why).append('\t').append(r.bank).append('\n');
        }
        System.out.print(out);
    }
}
