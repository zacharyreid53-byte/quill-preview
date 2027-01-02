import SwiftUI

/// How the widget looks. Kept free of anything that only works inside a
/// widget, so scripts/draw-widget.swift can draw it on a Mac.
struct QuoteView: View {
    enum Size { case small, medium, large }

    var lines: [QuoteLibrary.Line]
    /// Shown instead of a quote, such as "Open Quill and sign in".
    var message: String?
    var size: Size
    var font = "classic"
    var dark: Bool

    private var ink: Color { dark ? Color(hex: 0xF1EADB) : Color(hex: 0x26221C) }
    private var softInk: Color { dark ? Color(hex: 0xC2B8A4) : Color(hex: 0x59523F) }

    private var textSize: CGFloat {
        let count = lines.reduce(0) { $0 + $1.text.count }
        switch size {
        case .small: return count < 40 ? 19 : 16
        case .medium: return count < 70 ? 22 : 18
        case .large: return count < 120 ? 28 : 21
        }
    }

    var body: some View {
        VStack(alignment: .leading, spacing: 6) {
            if let message {
                Text(message)
                    .font(.system(size: size == .small ? 14 : 16))
                    .foregroundStyle(softInk)
                    .minimumScaleFactor(0.7)
                    .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
            } else {
                Spacer(minLength: 0)
                ForEach(Array(lines.enumerated()), id: \.offset) { _, line in
                    Text("“\(line.text)”")
                        .font(quoteFont(textSize))
                        .foregroundStyle(ink)
                        .minimumScaleFactor(0.6)
                        .layoutPriority(1)
                    if !line.by.isEmpty {
                        Text(line.by)
                            .font(nameFont(size == .large ? 15 : 13))
                            .foregroundStyle(softInk)
                            .lineLimit(1)
                            .truncationMode(.tail)
                            .padding(.bottom, lines.count > 1 ? 2 : 0)
                    }
                }
                Spacer(minLength: 0)
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
    }

    /// Quill's font setting, with the closest font the iPhone already has.
    private func quoteFont(_ size: CGFloat) -> Font {
        switch font {
        case "simple", "legible": return .system(size: size)
        case "book": return .custom("Georgia", fixedSize: size)
        case "rounded": return .system(size: size, design: .rounded)
        case "typewriter": return .custom("Courier New", fixedSize: size)
        case "handwritten": return .custom("Bradley Hand", fixedSize: size)
        default: return .custom("Iowan Old Style", fixedSize: size)
        }
    }

    private func nameFont(_ size: CGFloat) -> Font {
        ["classic", "simple", "legible"].contains(font)
            ? .system(size: size, weight: .semibold) : quoteFont(size).weight(.semibold)
    }
}

/// Quill's paper, with its blue and gold glows in the corners.
struct PaperView: View {
    var dark: Bool

    var body: some View {
        ZStack {
            dark ? Color(hex: 0x1F1C16) : Color(hex: 0xFDF9F0)
            RadialGradient(colors: [Color(hex: dark ? 0xD9A741 : 0xE8A93C).opacity(dark ? 0.17 : 0.3), .clear],
                           center: .topTrailing, startRadius: 0, endRadius: 190)
            RadialGradient(colors: [Color(hex: dark ? 0x8FA9F2 : 0x2C55D9).opacity(dark ? 0.2 : 0.16), .clear],
                           center: .bottomLeading, startRadius: 0, endRadius: 190)
        }
    }
}

private extension Color {
    init(hex: UInt32) {
        self.init(.sRGB, red: Double(hex >> 16 & 0xFF) / 255, green: Double(hex >> 8 & 0xFF) / 255, blue: Double(hex & 0xFF) / 255)
    }
}
