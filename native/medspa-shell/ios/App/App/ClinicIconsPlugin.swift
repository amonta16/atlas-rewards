import Capacitor
import UIKit

/// CP-327 · The clinic's icon on the home screen (apps/medspa/lib/clinic-icon.ts).
///
/// iPhone only offers icons that shipped in this build ("npm run icons" adds them; Xcode lists them in
/// Info.plist under CFBundleAlternateIcons). iOS shows its own message after a change and keeps the icon
/// across restarts and updates. The name under the icon cannot change: iOS has no way to do it.
///
///   status()        → { clinics, current, asked, showsName, applies }
///   set({ clinic }) → changes the icon now (null = normal icon)
///   asked({ key })  → remembers that a question was shown, so it is never repeated
@objc(ClinicIconsPlugin)
public class ClinicIconsPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ClinicIconsPlugin"
    public let jsName = "ClinicIcons"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "status", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "set", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "asked", returnType: CAPPluginReturnPromise)
    ]

    private let prefix = "Clinic-"
    private let askedKey = "clinic_icons_asked"

    private var clinics: [String] {
        let icons = Bundle.main.object(forInfoDictionaryKey: "CFBundleIcons") as? [String: Any]
        let alternates = icons?["CFBundleAlternateIcons"] as? [String: Any] ?? [:]
        return alternates.keys.filter { $0.hasPrefix(prefix) }.map { String($0.dropFirst(prefix.count)) }.sorted()
    }

    @objc func status(_ call: CAPPluginCall) {
        DispatchQueue.main.async {
            let app = UIApplication.shared
            let name = app.alternateIconName
            let current = name.flatMap { $0.hasPrefix(self.prefix) ? String($0.dropFirst(self.prefix.count)) : nil }
            let shown: Any = current.map { $0 as Any } ?? NSNull()
            call.resolve([
                "clinics": app.supportsAlternateIcons ? self.clinics : [],
                "current": shown,
                "asked": UserDefaults.standard.stringArray(forKey: self.askedKey) ?? [],
                "showsName": false,
                "applies": "now"
            ])
        }
    }

    @objc func set(_ call: CAPPluginCall) {
        let clinic = call.getString("clinic")
        if let clinic = clinic, !clinics.contains(clinic) {
            call.reject("not in this version")
            return
        }
        let name = clinic.map { prefix + $0 }
        DispatchQueue.main.async {
            let app = UIApplication.shared
            guard app.supportsAlternateIcons else { call.reject("not supported"); return }
            // Already showing: asking again would only repeat Apple's message.
            guard app.alternateIconName != name else { call.resolve(); return }
            app.setAlternateIconName(name) { error in
                if let error = error { call.reject(error.localizedDescription) } else { call.resolve() }
            }
        }
    }

    @objc func asked(_ call: CAPPluginCall) {
        guard let key = call.getString("key") else { call.reject("key missing"); return }
        var all = UserDefaults.standard.stringArray(forKey: askedKey) ?? []
        if !all.contains(key) { all.append(key) }
        UserDefaults.standard.set(all, forKey: askedKey)
        call.resolve()
    }
}
