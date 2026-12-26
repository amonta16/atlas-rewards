import Capacitor

/// The webview, plus the plugins that live in this app rather than in a package.
class MainViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(ClinicIconsPlugin())
    }
}
