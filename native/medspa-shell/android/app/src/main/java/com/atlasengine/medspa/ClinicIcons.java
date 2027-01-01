package com.atlasengine.medspa;

import android.content.BroadcastReceiver;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.os.Build;
import android.util.Log;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * CP-327 · The clinic's icon and name on the home screen (apps/medspa/lib/clinic-icon.ts).
 *
 * Each clinic is an activity-alias that shipped in this build ("npm run icons"); choosing one turns its
 * alias on and the others off. Android may close the screen of an app whose alias goes off, so the change
 * waits until the patient leaves the app.
 *
 *   status()        → { clinics, current, asked, showsName, applies }
 *   set({ clinic }) → remembers the choice (null = normal icon)
 *   leave()         → goes to the home screen now, so the new icon is applied
 *   asked({ key })  → remembers that a question was shown, so it is never repeated
 */
@CapacitorPlugin(name = "ClinicIcons")
public class ClinicIcons extends Plugin {

    private static final String PREFS = "clinic_icons";
    private static final String CHOICE = "choice"; // clinic slug, "" = normal icon, absent = never chosen
    private static final String ASKED = "asked";
    private static final String NORMAL = "";

    @Override
    public void load() { repair(getContext()); }

    @PluginMethod
    public void status(PluginCall call) {
        Map<String, ComponentName> icons = icons(getContext());
        JSArray clinics = new JSArray();
        for (String slug : icons.keySet()) if (!NORMAL.equals(slug)) clinics.put(slug);
        JSArray asked = new JSArray();
        for (String key : prefs(getContext()).getStringSet(ASKED, new HashSet<>())) asked.put(key);
        String current = wanted(getContext(), icons);
        JSObject out = new JSObject();
        out.put("clinics", clinics);
        out.put("current", NORMAL.equals(current) ? JSObject.NULL : current);
        out.put("asked", asked);
        out.put("showsName", true);
        out.put("applies", "leave");
        call.resolve(out);
    }

    @PluginMethod
    public void set(PluginCall call) {
        String clinic = call.getString("clinic");
        String slug = clinic == null ? NORMAL : clinic;
        if (!icons(getContext()).containsKey(slug)) { call.reject("not in this version"); return; }
        prefs(getContext()).edit().putString(CHOICE, slug).apply();
        call.resolve();
    }

    @PluginMethod
    public void leave(PluginCall call) {
        call.resolve();
        getActivity().runOnUiThread(() -> getActivity().moveTaskToBack(true));
    }

    @PluginMethod
    public void asked(PluginCall call) {
        String key = call.getString("key");
        if (key == null) { call.reject("key missing"); return; }
        Set<String> all = new HashSet<>(prefs(getContext()).getStringSet(ASKED, new HashSet<>()));
        all.add(key);
        prefs(getContext()).edit().putStringSet(ASKED, all).apply();
        call.resolve();
    }

    @Override
    protected void handleOnStop() {
        super.handleOnStop();
        if (getActivity() != null && getActivity().isChangingConfigurations()) return;
        apply(getContext());
    }

    /** Runs right after an app update, before the patient opens the app. */
    public static class AfterUpdate extends BroadcastReceiver {
        @Override
        public void onReceive(Context context, Intent intent) {
            if (Intent.ACTION_MY_PACKAGE_REPLACED.equals(intent.getAction())) repair(context);
        }
    }

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE); }

    /** Every icon in this build: "" (normal) first, then the clinics by slug. */
    private static Map<String, ComponentName> icons(Context c) {
        Map<String, ComponentName> out = new LinkedHashMap<>();
        out.put(NORMAL, new ComponentName(c.getPackageName(), "com.atlasengine.medspa.MainActivity"));
        try {
            int flags = PackageManager.GET_ACTIVITIES | PackageManager.GET_META_DATA | PackageManager.MATCH_DISABLED_COMPONENTS;
            ActivityInfo[] all = c.getPackageManager().getPackageInfo(c.getPackageName(), flags).activities;
            if (all != null) for (ActivityInfo a : all) {
                String slug = a.targetActivity == null || a.metaData == null ? null : a.metaData.getString("clinic");
                if (slug != null) out.put(slug, new ComponentName(c.getPackageName(), a.name));
            }
        } catch (PackageManager.NameNotFoundException | RuntimeException e) {
            Log.w("ClinicIcons", "could not list icons", e);
        }
        return out;
    }

    private static boolean isOn(Context c, String slug, ComponentName name) {
        int state = c.getPackageManager().getComponentEnabledSetting(name);
        // DEFAULT = what the manifest says: only the normal icon starts on.
        return state == PackageManager.COMPONENT_ENABLED_STATE_ENABLED
            || (state == PackageManager.COMPONENT_ENABLED_STATE_DEFAULT && NORMAL.equals(slug));
    }

    private static List<String> on(Context c, Map<String, ComponentName> icons) {
        List<String> out = new ArrayList<>();
        for (Map.Entry<String, ComponentName> e : icons.entrySet()) if (isOn(c, e.getKey(), e.getValue())) out.add(e.getKey());
        return out;
    }

    /** The patient's choice if this build has it, otherwise whatever is showing. */
    private static String wanted(Context c, Map<String, ComponentName> icons) {
        String choice = prefs(c).getString(CHOICE, null);
        if (choice != null && icons.containsKey(choice)) return choice;
        List<String> on = on(c, icons);
        return on.size() == 1 ? on.get(0) : NORMAL;
    }

    /** Exactly one icon has to be on: none would hide the app, two would show it twice. */
    private static void repair(Context c) {
        if (on(c, icons(c)).size() != 1) apply(c);
    }

    private static void apply(Context c) {
        Map<String, ComponentName> icons = icons(c);
        String want = wanted(c, icons);
        List<String> on = on(c, icons);
        if (on.size() == 1 && on.get(0).equals(want)) return;
        PackageManager pm = c.getPackageManager();
        int yes = PackageManager.COMPONENT_ENABLED_STATE_ENABLED, no = PackageManager.COMPONENT_ENABLED_STATE_DISABLED;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                List<PackageManager.ComponentEnabledSetting> all = new ArrayList<>();
                all.add(new PackageManager.ComponentEnabledSetting(icons.get(want), yes, PackageManager.DONT_KILL_APP));
                for (String slug : on) if (!slug.equals(want))
                    all.add(new PackageManager.ComponentEnabledSetting(icons.get(slug), no, PackageManager.DONT_KILL_APP));
                pm.setComponentEnabledSettings(all);
            } else {
                // New one first: there is never a moment without an icon.
                pm.setComponentEnabledSetting(icons.get(want), yes, PackageManager.DONT_KILL_APP);
                for (String slug : on) if (!slug.equals(want)) pm.setComponentEnabledSetting(icons.get(slug), no, PackageManager.DONT_KILL_APP);
            }
        } catch (RuntimeException e) {
            Log.w("ClinicIcons", "icon change failed", e);
        }
    }
}
