package io.github.gitty12dev.kenkokiroku;

import android.app.Activity;
import android.os.Bundle;
import android.widget.ScrollView;
import android.widget.TextView;

/** Health Connect の許可画面から開かれる、データの使い方の説明 */
public class PrivacyActivity extends Activity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        TextView t = new TextView(this);
        int p = (int) (24 * getResources().getDisplayMetrics().density);
        t.setPadding(p, p, p, p);
        t.setTextSize(16);
        t.setText(getString(R.string.privacy_text));
        ScrollView s = new ScrollView(this);
        s.addView(t);
        setContentView(s);
    }
}
