// Real touches with exact timing: clicks into the window of the Simulator app, which turns them into touches.
// Usage: taps where                     prints the window as "x y width height"
//        taps play <points wide> <points high> <ms>:<x>:<y> ...   touches at these device points, ms after the start; prints the clock time of each
import Cocoa

func window() -> CGRect? {
    let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
    let frames = list.filter { ($0[kCGWindowOwnerName as String] as? String) == "Simulator" && ($0[kCGWindowLayer as String] as? Int) == 0 }
        .compactMap { CGRect(dictionaryRepresentation: $0[kCGWindowBounds as String] as! CFDictionary) }
    return frames.max { $0.width * $0.height < $1.width * $1.height }
}

let args = CommandLine.arguments
guard let win = window() else { print("no window"); exit(2) }
if args[1] == "where" {
    print("\(win.minX) \(win.minY) \(win.width) \(win.height)")
    exit(0)
}
let wide = Double(args[2])!, high = Double(args[3])!
let scale = win.width / wide
let bar = win.height - high * scale // the title bar; the window has no frame around the screen (ShowChrome off)
let source = CGEventSource(stateID: .hidSystemState)
func post(_ type: CGEventType, _ point: CGPoint) {
    CGEvent(mouseEventSource: source, mouseType: type, mouseCursorPosition: point, mouseButton: .left)?.post(tap: .cghidEventTap)
}
let begin = Date().addingTimeInterval(0.05)
func wait(_ ms: Double) {
    let rest = begin.addingTimeInterval(ms / 1000).timeIntervalSinceNow
    if rest > 0 { usleep(useconds_t(rest * 1_000_000)) }
}
for step in args.dropFirst(4) {
    let part = step.split(separator: ":").map { Double($0)! }
    let point = CGPoint(x: win.minX + part[1] * scale, y: win.minY + bar + part[2] * scale)
    wait(part[0] - 12)
    post(.mouseMoved, point)
    wait(part[0])
    post(.leftMouseDown, point)
    print(String(format: "%.3f", Date().timeIntervalSince1970))
    wait(part[0] + 55)
    post(.leftMouseUp, point)
}
