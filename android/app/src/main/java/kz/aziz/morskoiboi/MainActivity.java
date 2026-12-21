package kz.aziz.morskoiboi;

import android.content.Context;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Bundle;
import android.view.WindowManager;
import androidx.activity.OnBackPressedCallback;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.CapConfig;

public class MainActivity extends BridgeActivity {
    private WifiManager.MulticastLock lock;

    @Override
    public void onCreate(Bundle state) {
        // Игра и сеть живут на сервере внутри приложения, поэтому страница открывается с него
        int port = SeaServer.start(getApplicationContext());
        config = new CapConfig.Builder(this)
            .setServerUrl("http://localhost:" + port + "/?app=android")
            .setBackgroundColor("#040e14")
            .create();
        super.onCreate(state);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams p = getWindow().getAttributes();
            p.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(p);
        }
        bridge.getWebView().getSettings().setMediaPlaybackRequiresUserGesture(false);
        bridge.getWebView().getSettings().setTextZoom(100);
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                bridge.getWebView().evaluateJavascript("window.__back?window.__back():false", v -> {
                    if (!"true".equals(v)) moveTaskToBack(true);
                });
            }
        });
    }

    @Override
    public void onResume() {
        super.onResume();
        // без этого Android выбрасывает широковещательные запросы «у кого есть игра?»
        WifiManager w = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE);
        if (lock == null && w != null) {
            lock = w.createMulticastLock("sea");
            lock.setReferenceCounted(false);
        }
        if (lock != null) lock.acquire();
    }

    @Override
    public void onPause() {
        if (lock != null) lock.release();
        super.onPause();
    }

    @Override
    public void onWindowFocusChanged(boolean on) {
        super.onWindowFocusChanged(on);
        if (!on) return;
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowInsetsControllerCompat c = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        c.hide(WindowInsetsCompat.Type.systemBars());
    }
}
