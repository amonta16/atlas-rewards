package com.atlasengine.medspa;

import android.content.ActivityNotFoundException;
import android.content.BroadcastReceiver;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Bundle;
import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.phone.SmsRetriever;
import com.google.android.gms.common.api.CommonStatusCodes;
import com.google.android.gms.common.api.Status;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * CP-319 · The texted sign-in code, one tap (apps/medspa/lib/sms-code.ts).
 *
 * Android keyboards don't offer a texted code inside a webview the way iPhones do. Google's
 * SMS User Consent API does it instead: when the text arrives a system card shows it and asks
 * "Allow?"; only after that tap does the app see that one message. No SMS permission.
 *
 *   listen() → { code } once allowed; rejects on "Deny", after 5 minutes, or when replaced
 *   paste()  → { text } from the clipboard ("Paste code"), which the webview can't read itself
 */
@CapacitorPlugin(name = "SmsCode")
public class SmsCodePlugin extends Plugin {

    private static final Pattern CODE = Pattern.compile("(?<!\\d)(\\d{6})(?!\\d)");
    private PluginCall waiting;
    private BroadcastReceiver receiver;

    @PluginMethod
    public void listen(final PluginCall call) {
        stop("replaced");
        waiting = call;
        receiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                if (!SmsRetriever.SMS_RETRIEVED_ACTION.equals(intent.getAction())) return;
                Bundle extras = intent.getExtras();
                Status status = extras == null ? null : (Status) extras.get(SmsRetriever.EXTRA_STATUS);
                if (status == null || waiting != call) return;
                if (status.getStatusCode() != CommonStatusCodes.SUCCESS) { stop("timeout"); return; }
                Intent consent = extras.getParcelable(SmsRetriever.EXTRA_CONSENT_INTENT);
                unregister();
                try {
                    startActivityForResult(call, consent, "onConsent");
                } catch (ActivityNotFoundException | NullPointerException e) {
                    stop("unavailable");
                }
            }
        };
        // SEND_PERMISSION: only Google Play services may deliver this broadcast.
        ContextCompat.registerReceiver(getContext(), receiver, new IntentFilter(SmsRetriever.SMS_RETRIEVED_ACTION),
            SmsRetriever.SEND_PERMISSION, null, ContextCompat.RECEIVER_EXPORTED);
        SmsRetriever.getClient(getContext()).startSmsUserConsent(null)
            .addOnFailureListener(e -> { if (waiting == call) stop("unavailable"); });
    }

    @ActivityCallback
    private void onConsent(PluginCall call, ActivityResult result) {
        if (call == null) return;
        waiting = null;
        Intent data = result.getData();
        String message = data == null ? null : data.getStringExtra(SmsRetriever.EXTRA_SMS_MESSAGE);
        Matcher m = message == null ? null : CODE.matcher(message);
        if (m == null || !m.find()) { call.reject("denied"); return; }
        JSObject out = new JSObject();
        out.put("code", m.group(1));
        call.resolve(out);
    }

    @PluginMethod
    public void paste(PluginCall call) {
        ClipboardManager cb = (ClipboardManager) getContext().getSystemService(Context.CLIPBOARD_SERVICE);
        ClipData clip = cb == null ? null : cb.getPrimaryClip();
        CharSequence text = clip == null || clip.getItemCount() == 0 ? "" : clip.getItemAt(0).coerceToText(getContext());
        JSObject out = new JSObject();
        out.put("text", text == null ? "" : text.toString());
        call.resolve(out);
    }

    private void stop(String why) {
        unregister();
        PluginCall c = waiting;
        waiting = null;
        if (c != null) c.reject(why);
    }

    private void unregister() {
        if (receiver == null) return;
        try { getContext().unregisterReceiver(receiver); } catch (IllegalArgumentException ignored) { /* already gone */ }
        receiver = null;
    }

    @Override
    protected void handleOnDestroy() { unregister(); }
}
