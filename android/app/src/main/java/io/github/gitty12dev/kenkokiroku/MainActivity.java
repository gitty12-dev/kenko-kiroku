package io.github.gitty12dev.kenkokiroku;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(KenkoHealthPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
