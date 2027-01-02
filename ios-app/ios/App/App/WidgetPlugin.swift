import Capacitor
import WidgetKit

/// Lets the page hand quotes to the Home Screen widget, and tells the page
/// when the widget was tapped. ios-app/src/native.js is the other side.
@objc(WidgetPlugin)
class WidgetPlugin: CAPPlugin, CAPBridgedPlugin {
    let identifier = "WidgetPlugin"
    let jsName = "QuillWidget"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "save", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "clear", returnType: CAPPluginReturnPromise)
    ]

    private static weak var current: WidgetPlugin?
    private static var waiting: String?

    override func load() {
        WidgetPlugin.current = self
        WidgetPlugin.sendWaiting()
    }

    @objc func save(_ call: CAPPluginCall) {
        do {
            if try QuoteLibrary.save(call.getString("json") ?? "") { WidgetCenter.shared.reloadAllTimelines() }
            call.resolve()
        } catch {
            call.reject("Couldn't save quotes for the widget", nil, error)
        }
    }

    @objc func clear(_ call: CAPPluginCall) {
        do {
            try QuoteLibrary.clear()
            WidgetCenter.shared.reloadAllTimelines()
            call.resolve()
        } catch {
            call.reject("Couldn't clear the widget", nil, error)
        }
    }

    /// quill://quote/abc becomes "quote/abc". A tap can also be what opens
    /// Quill, before the page is there to hear about it, so it's kept until then.
    static func opened(_ url: URL) {
        guard url.scheme == "quill", let host = url.host else { return }
        waiting = host + url.path
        sendWaiting()
    }

    private static func sendWaiting() {
        guard let current, let page = waiting else { return }
        waiting = nil
        current.notifyListeners("open", data: ["page": page], retainUntilConsumed: true)
    }
}

class MainViewController: CAPBridgeViewController {
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(WidgetPlugin())
    }
}
