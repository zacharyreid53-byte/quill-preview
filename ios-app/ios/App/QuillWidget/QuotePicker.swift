import Foundation

/// Chooses which quote shows when. The same moment always gives the same
/// quote, so the widget doesn't change every time Quill is opened.
enum QuotePicker {
    /// What a size has room for. Longer quotes are left out, unless that leaves none.
    static func fitting(_ quotes: [QuoteLibrary.Quote], limit: Int) -> [QuoteLibrary.Quote] {
        let short = quotes.filter { quote in
            quote.lines.reduce(0) { $0 + $1.text.count } + (quote.lines.count - 1) * 30 <= limit
        }
        return short.isEmpty ? quotes : short
    }

    /// Every quote gets a turn before any repeats, and never twice in a row.
    static func quote(from quotes: [QuoteLibrary.Quote], turn: Int, seed: String) -> QuoteLibrary.Quote? {
        let count = quotes.count
        guard count > 2 else { return count == 0 ? nil : quotes[turn % count] }
        let round = turn / count
        var order = shuffled(quotes, seed: "\(seed)|\(round)")
        if order[0].id == shuffled(quotes, seed: "\(seed)|\(round - 1)")[count - 1].id { order.swapAt(0, 1) }
        return order[turn % count]
    }

    private static func shuffled(_ quotes: [QuoteLibrary.Quote], seed: String) -> [QuoteLibrary.Quote] {
        quotes.map { (hash("\(seed)|\($0.id)"), $0) }
            .sorted { ($0.0, $0.1.id) < ($1.0, $1.1.id) }
            .map { $0.1 }
    }

    /// Swift's own hashes differ each time the widget runs.
    private static func hash(_ text: String) -> UInt64 {
        var value: UInt64 = 0xcbf2_9ce4_8422_2325
        for byte in text.utf8 { value = (value ^ UInt64(byte)) &* 0x100_0000_01b3 }
        value = (value ^ (value >> 33)) &* 0xff51_afd7_ed55_8ccd
        return value ^ (value >> 33)
    }
}
