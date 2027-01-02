import AppIntents
import SwiftUI
import WidgetKit

// MARK: - The choices under "Edit Widget"

/// Which quotes to show: all of mine, favorites, or one collection.
struct QuoteSource: AppEntity {
    static let mine = QuoteSource(id: "mine", name: "All my quotes")
    static let favorites = QuoteSource(id: "favorites", name: "Favorites")

    var id: String
    var name: String
    var count: Int?

    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Quotes"
    static let defaultQuery = QuoteSourceQuery()

    var displayRepresentation: DisplayRepresentation {
        guard let count else { return DisplayRepresentation(title: "\(name)") }
        return DisplayRepresentation(title: "\(name)", subtitle: count == 1 ? "1 quote" : "\(count) quotes")
    }

    init(id: String, name: String, count: Int? = nil) {
        self.id = id
        self.name = name
        self.count = count
    }

    init(_ collection: QuoteLibrary.Collection) {
        self.init(id: "collection/" + collection.id, name: collection.name, count: collection.quotes.count)
    }

    /// Nil if it's a collection that's gone.
    func quotes(in library: QuoteLibrary) -> [QuoteLibrary.Quote]? {
        switch id {
        case Self.mine.id: return library.quotes.filter(\.mine)
        case Self.favorites.id: return library.quotes.filter(\.fav)
        default: return library.collections.first { "collection/" + $0.id == id }?.quotes
        }
    }
}

struct QuoteSourceQuery: EntityQuery {
    private func all() -> [QuoteSource] {
        [.mine, .favorites] + (QuoteLibrary.load()?.collections ?? []).map { QuoteSource($0) }
    }

    /// A collection that's gone stays chosen. Otherwise the widget would fall
    /// back to showing all quotes, which isn't what the person picked.
    func entities(for identifiers: [String]) async throws -> [QuoteSource] {
        let known = all()
        return identifiers.map { id in
            known.first { $0.id == id } ?? QuoteSource(id: id, name: "Collection not found")
        }
    }

    func suggestedEntities() async throws -> [QuoteSource] { all() }

    func defaultResult() async -> QuoteSource? { .mine }
}

enum Pace: String, AppEnum {
    case hour, threeHours, day

    static let typeDisplayRepresentation: TypeDisplayRepresentation = "How often"
    static let caseDisplayRepresentations: [Pace: DisplayRepresentation] = [
        .hour: "Every hour", .threeHours: "Every 3 hours", .day: "Every day"
    ]

    /// The moments the quote changes, starting with the one that's on now, each
    /// with a number that goes up by one.
    func turns(from now: Date) -> [(date: Date, turn: Int)] {
        let calendar = Calendar.current
        if self == .day {
            let today = calendar.startOfDay(for: now)
            let number = calendar.ordinality(of: .day, in: .era, for: now) ?? 0
            return (0..<7).compactMap { day in
                calendar.date(byAdding: .day, value: day, to: today).map { ($0, number + day) }
            }
        }
        let length = self == .hour ? 3600 : 3 * 3600
        let offset = calendar.timeZone.secondsFromGMT(for: now)
        let first = (Int(now.timeIntervalSince1970) + offset) / length
        return (0..<(self == .hour ? 24 : 16)).map { step in
            (Date(timeIntervalSince1970: TimeInterval((first + step) * length - offset)), first + step)
        }
    }
}

struct QuoteWidgetIntent: WidgetConfigurationIntent {
    static let title: LocalizedStringResource = "Quote"
    static let description = IntentDescription("Choose which quotes to show.")

    @Parameter(title: "Show")
    var source: QuoteSource?

    @Parameter(title: "New quote", default: .hour)
    var pace: Pace

    @Parameter(title: "Hide sensitive quotes", default: true)
    var hideSensitive: Bool
}

// MARK: - What shows when

struct QuoteEntry: TimelineEntry {
    var date: Date
    var lines: [QuoteLibrary.Line] = []
    var message: String?
    /// Where a tap leads. index.html's openFromPush reads the part after quill://
    var link = "quill://open"
    var theme = "auto"
    var font = "classic"

    static let sample = QuoteEntry(date: .now, lines: [.init(text: "I’m not lost, I’m exploring loudly.", by: "Grandpa")])
}

struct QuoteProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> QuoteEntry { .sample }

    func snapshot(for intent: QuoteWidgetIntent, in context: Context) async -> QuoteEntry {
        let entry = entries(for: intent, family: context.family)[0]
        return context.isPreview && entry.message != nil ? .sample : entry
    }

    func timeline(for intent: QuoteWidgetIntent, in context: Context) async -> Timeline<QuoteEntry> {
        let entries = entries(for: intent, family: context.family)
        /* With nothing to show there's nothing to wait for: the app refreshes the widget. */
        return Timeline(entries: entries, policy: entries.count > 1 ? .atEnd : .never)
    }

    private func entries(for intent: QuoteWidgetIntent, family: WidgetFamily) -> [QuoteEntry] {
        guard let library = QuoteLibrary.load() else {
            return [QuoteEntry(date: .now, message: "Open Quill and sign in to see your quotes here.")]
        }
        func only(_ message: String) -> [QuoteEntry] {
            [QuoteEntry(date: .now, message: message, theme: library.theme, font: library.font)]
        }
        let source = intent.source ?? .mine
        guard let all = source.quotes(in: library) else {
            return only("That collection isn’t in your Quill any more. Touch and hold to pick another.")
        }
        let allowed = intent.hideSensitive ? all.filter { !$0.sensitive } : all
        if allowed.isEmpty {
            if !all.isEmpty { return only("The quotes here are all marked sensitive, so they’re hidden.") }
            return only(source.id == QuoteSource.favorites.id
                ? "No favorites yet. Star a quote in Quill and it can show up here."
                : "No quotes here yet.")
        }
        let limit = family == .systemSmall ? 90 : family == .systemMedium ? 170 : 420
        let quotes = QuotePicker.fitting(allowed, limit: limit)
        return intent.pace.turns(from: .now).compactMap { date, turn in
            QuotePicker.quote(from: quotes, turn: turn, seed: source.id + "\(family.rawValue)").map { quote in
                QuoteEntry(date: date, lines: quote.lines,
                           link: source.id.hasPrefix("collection/") ? "quill://" + source.id : "quill://quote/" + quote.id,
                           theme: library.theme, font: library.font)
            }
        }
    }
}

// MARK: - The widget

struct QuoteEntryView: View {
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.widgetFamily) private var family
    var entry: QuoteEntry

    private var dark: Bool { entry.theme == "auto" ? colorScheme == .dark : entry.theme == "dark" }

    var body: some View {
        QuoteView(lines: entry.lines, message: entry.message,
                  size: family == .systemSmall ? .small : family == .systemMedium ? .medium : .large,
                  font: entry.font, dark: dark)
            .containerBackground(for: .widget) { PaperView(dark: dark) }
            .widgetURL(URL(string: entry.link))
    }
}

@main
struct QuillWidget: Widget {
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: "QuoteWidget", intent: QuoteWidgetIntent.self, provider: QuoteProvider()) { entry in
            QuoteEntryView(entry: entry)
        }
        .configurationDisplayName("Quotes")
        .description("Your quotes, your favorites or one collection.")
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge])
    }
}
