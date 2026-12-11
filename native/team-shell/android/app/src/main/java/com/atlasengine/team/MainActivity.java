package com.atlasengine.team;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.os.Build;
import android.os.Bundle;
import android.webkit.CookieManager;
import com.getcapacitor.BridgeActivity;

/**
 * Atlas Team (CP-293). Loads med.atlas-engine.app/team; see capacitor.config.ts.
 * Unlike the patient app it takes no App Links: clinic links open the patient app.
 */
public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        createNotificationChannel();
    }

    @Override
    public void onPause() {
        super.onPause();
        // Flush webview cookies to disk when the app is backgrounded, otherwise a
        // quick kill loses the staff sign-in and the picked clinic (atlas_team_clinic).
        CookieManager.getInstance().flush();
    }

    /** Android 8+: pushes need a channel. FCM uses this one (manifest default). */
    private void createNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (nm == null || nm.getNotificationChannel("team_updates") != null) return;
        NotificationChannel ch = new NotificationChannel(
            "team_updates", "Clinic alerts", NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("New bookings, shop orders and content ready to review");
        nm.createNotificationChannel(ch);
    }
}
