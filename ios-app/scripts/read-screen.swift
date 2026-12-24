// Prints the text visible in a screenshot, and fails if an expected phrase isn't there.
// swift read-screen.swift light.png "Sign in"
import AppKit
import Vision

let args = CommandLine.arguments
guard args.count == 3, let data = NSImage(contentsOfFile: args[1])?.tiffRepresentation,
      let image = NSBitmapImageRep(data: data)?.cgImage else {
    fatalError("Usage: read-screen.swift <image> <expected text>")
}
let request = VNRecognizeTextRequest()
try VNImageRequestHandler(cgImage: image).perform([request])
for line in request.results ?? [] {
    print(String(format: "%3.0f%% down: ", (1 - line.boundingBox.maxY) * 100) + (line.topCandidates(1).first?.string ?? ""))
}
let text = (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }.joined(separator: " ")
if !text.localizedCaseInsensitiveContains(args[2]) {
    print("Expected to see: \(args[2])")
    exit(1)
}
