import Foundation

/// What the app saves for the Home Screen widget. index.html puts it together
/// (see "Home Screen widget" there), WidgetPlugin saves it, and the widget reads it.
struct QuoteLibrary: Codable {
    struct Line: Codable {
        var text: String
        var by: String
    }

    struct Quote: Codable {
        var id: String
        /// One line, or more when several people spoke.
        var lines: [Line]
        var fav = false
        /// False for quotes a friend sent.
        var mine = false
        var sensitive = false
    }

    struct Collection: Codable {
        var id: String
        var name: String
        var quotes: [Quote]
    }

    /// Quill's own "Light or dark" and font settings.
    var theme: String
    var font: String
    var quotes: [Quote]
    var collections: [Collection]

    /// A folder both the app and the widget can open, on this iPhone only.
    static let appGroup = "group.com.quillquotebook.app"

    private static var file: URL? {
        FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroup)?
            .appendingPathComponent("widget-quotes.json")
    }

    /// Nil when nobody is signed in, or the app hasn't been opened yet.
    static func load() -> QuoteLibrary? {
        guard let file, let data = try? Data(contentsOf: file) else { return nil }
        return try? JSONDecoder().decode(QuoteLibrary.self, from: data)
    }

    /// Returns whether anything changed.
    static func save(_ json: String) throws -> Bool {
        guard let file else { throw CocoaError(.fileNoSuchFile) }
        let data = Data(json.utf8)
        _ = try JSONDecoder().decode(QuoteLibrary.self, from: data)
        if data == (try? Data(contentsOf: file)) { return false }
        try data.write(to: file, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        return true
    }

    static func clear() throws {
        guard let file, FileManager.default.fileExists(atPath: file.path) else { return }
        try FileManager.default.removeItem(at: file)
    }
}
