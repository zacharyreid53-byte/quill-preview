import XCTest
final class Probe: XCTestCase {
    let home = XCUIApplication(bundleIdentifier: "com.apple.springboard")
    var step = 0
    func snap(_ name: String) {
        step += 1
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = String(format: "%02d-%@", step, name); shot.lifetime = .keepAlways; add(shot)
        print("==== \(step) \(name)\n\(home.debugDescription.prefix(9000))")
    }
    func tap(_ labels: [String], in app: XCUIApplication, wait: TimeInterval = 8) -> Bool {
        for label in labels {
            let all = app.descendants(matching: .any).matching(NSPredicate(format: "label ==[c] %@ OR label BEGINSWITH[c] %@", label, label + ","))
            if all.firstMatch.waitForExistence(timeout: wait) {
                for i in 0..<all.count { let e = all.element(boundBy: i); if e.exists && e.isHittable { e.tap(); return true } }
            }
        }
        print("==== could not tap \(labels)"); return false
    }
    func testWidget() {
        continueAfterFailure = true
        XCUIDevice.shared.press(.home); sleep(2); XCUIDevice.shared.press(.home); sleep(2)
        snap("home")
        home.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.72)).press(forDuration: 3); sleep(2)
        snap("jiggle")
        XCTAssert(tap(["Edit"], in: home)); sleep(1); snap("edit-menu")
        XCTAssert(tap(["Add Widget"], in: home)); sleep(3); snap("gallery")
        let search = home.searchFields.firstMatch
        if search.waitForExistence(timeout: 8) { search.tap(); search.typeText("Quill"); sleep(3) }
        snap("search")
        let found = tap(["Quill"], in: home); XCTAssert(found); sleep(3); snap("preview")
        home.swipeLeft(); sleep(1); snap("preview-medium")
        let add = home.buttons.matching(NSPredicate(format: "label CONTAINS[c] 'Add Widget'")).firstMatch
        XCTAssert(add.waitForExistence(timeout: 8)); if add.exists { add.tap() }; sleep(3); snap("added")
        _ = tap(["Done"], in: home); sleep(3); snap("done")
        let widget = home.descendants(matching: .any).matching(NSPredicate(format: "label ==[c] 'Quill' AND (identifier CONTAINS[c] 'widget' OR value CONTAINS[c] 'widget' OR elementType == 1)")).firstMatch
        let spot = widget.exists ? widget.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)) : home.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.2))
        spot.press(forDuration: 1.5); sleep(2); snap("widget-menu")
        XCTAssert(tap(["Edit Widget"], in: home)); sleep(3); snap("edit-widget")
        XCTAssert(tap(["Show", "All my quotes", "Choose"], in: home)); sleep(3); snap("sources")
        XCTAssert(tap(["Family"], in: home)); sleep(2); snap("picked")
        XCUIDevice.shared.press(.home); sleep(5); snap("collection-showing")
        spot.tap(); sleep(8)
        let quill = XCUIApplication(bundleIdentifier: "com.quillquotebook.app")
        XCTAssertEqual(quill.state, .runningForeground); snap("opened")
    }
}
