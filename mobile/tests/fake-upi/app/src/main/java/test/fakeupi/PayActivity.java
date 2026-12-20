package test.fakeupi;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.util.Log;

/** Test stand-in for a UPI app: logs the link it got and answers like a real UPI app. The answer is chosen by tn=. */
public class PayActivity extends Activity {
    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        Uri u = getIntent().getData();
        Log.i("FakeUPI", "got " + u);
        String tn = u == null ? "" : String.valueOf(u.getQueryParameter("tn"));
        Intent r = new Intent();
        if (tn.contains("fail")) r.putExtra("response", "txnId=T2&responseCode=ZD&Status=FAILURE&txnRef=R2");
        else if (tn.contains("split")) { r.putExtra("Status", "SUCCESS"); r.putExtra("txnId", "T3"); r.putExtra("ApprovalRefNo", "A3"); }
        else if (tn.contains("silent")) { setResult(RESULT_CANCELED); finish(); return; }
        else r.putExtra("response", "txnId=T1&responseCode=00&Status=SUCCESS&txnRef=R1&ApprovalRefNo=434598760000");
        setResult(RESULT_OK, r);
        finish();
    }
}
