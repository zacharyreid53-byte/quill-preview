import Capacitor
import StoreKit

/// Tells the web page which country's App Store this iPhone uses, as a
/// three-letter code such as "USA", or "" when it isn't known.
@objc(StorePlugin)
class StorePlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "StorePlugin"
    let jsName = "Store"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "country", returnType: CAPPluginReturnPromise)
    ]

    @objc func country(_ call: CAPPluginCall) {
        Task {
            let code = await Storefront.current?.countryCode
            call.resolve(["country": code ?? ""])
        }
    }
}

/// Capacitor finds plugins from npm by itself, but not ones written in the app.
class QuillViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(StorePlugin())
    }
}
