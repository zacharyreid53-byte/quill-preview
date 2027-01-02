// Draws the Home Screen widget in each size on a Mac, without an iPhone, and
// checks how it picks quotes. Writes widget.png. The iPhone app check runs it:
// swiftc -parse-as-library scripts/draw-widget.swift ios/App/Shared/QuoteLibrary.swift \
//   ios/App/QuillWidget/QuotePicker.swift ios/App/QuillWidget/QuoteView.swift -o draw-widget
import AppKit
import SwiftUI

typealias Line = QuoteLibrary.Line

func check(_ ok: Bool, _ what: String) {
    print(ok ? "ok: \(what)" : "FAILED: \(what)")
    if !ok { exit(1) }
}

func checkPicking() {
    for count in [1, 2, 3, 7, 40] {
        let quotes = (0..<count).map { QuoteLibrary.Quote(id: "q\($0)", lines: [Line(text: "Quote \($0)", by: "")]) }
        let shown = (0..<count * 20).map { QuotePicker.quote(from: quotes, turn: 490_000 * count + $0, seed: "mine")!.id }
        check(count == 1 || zip(shown, shown.dropFirst()).allSatisfy { $0 != $1 }, "\(count) quotes: none twice in a row")
        check(Set(shown.prefix(count)).count == count, "\(count) quotes: each has a turn")
    }
    check(QuotePicker.quote(from: [], turn: 5, seed: "mine") == nil, "no quotes")
    let long = QuoteLibrary.Quote(id: "long", lines: [Line(text: String(repeating: "a", count: 500), by: "")])
    let short = QuoteLibrary.Quote(id: "short", lines: [Line(text: "a", by: "")])
    check(QuotePicker.fitting([long, short], limit: 90).map(\.id) == ["short"], "long quotes are left out")
    check(QuotePicker.fitting([long], limit: 90).count == 1, "unless there's nothing else")
}

@MainActor func tile(_ size: QuoteView.Size, _ lines: [Line], message: String? = nil, font: String = "classic", dark: Bool = false) -> some View {
    let width: CGFloat = size == .small ? 170 : 364
    let height: CGFloat = size == .large ? 382 : 170
    return QuoteView(lines: lines, message: message, size: size, font: font, dark: dark)
        .padding(16)
        .frame(width: width, height: height)
        .background(PaperView(dark: dark))
        .clipShape(RoundedRectangle(cornerRadius: 24, style: .continuous))
}

@main struct DrawWidget {
    @MainActor static func main() throws {
        checkPicking()
        let short = [Line(text: "I’m not lost, I’m exploring loudly.", by: "Grandpa")]
        let full = [Line(text: "If you’re going to be late, at least bring snacks for the rest of us who waited here.", by: "Aunt Josephine")]
        let medium = [Line(text: "I don’t need a recipe. I need everyone to leave the kitchen and come back in an hour with low expectations, an empty stomach and something nice to say about it.", by: "Mom")]
        let talk = [Line(text: "Did you feed the dog?", by: "Dad"), Line(text: "Which one?", by: "Sam")]
        let sheet = HStack(alignment: .top, spacing: 20) {
            VStack(alignment: .leading, spacing: 20) {
                HStack(spacing: 24) { tile(.small, short); tile(.small, full, dark: true) }
                tile(.medium, short)
                tile(.medium, medium, dark: true)
                HStack(spacing: 24) { tile(.small, talk); tile(.small, short, font: "handwritten") }
            }
            VStack(alignment: .leading, spacing: 20) {
                tile(.large, talk + [Line(text: "We have one dog.", by: "Dad")])
                HStack(spacing: 24) {
                    tile(.small, [], message: "That collection isn’t in your Quill any more. Touch and hold to pick another.")
                    tile(.small, full, font: "typewriter", dark: true)
                }
                tile(.medium, talk)
            }
        }
        .padding(24)
        .background(Color(red: 0.55, green: 0.66, blue: 0.75))
        let renderer = ImageRenderer(content: sheet)
        renderer.scale = 2
        let png = NSBitmapImageRep(cgImage: renderer.cgImage!).representation(using: .png, properties: [:])!
        try png.write(to: URL(fileURLWithPath: "widget.png"))
    }
}
