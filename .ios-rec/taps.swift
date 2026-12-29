// Real touches with exact timing: clicks into the window of the Simulator app, which turns them into touches.
// Usage: taps where                     prints the window as "x y width height", and whether clicks are allowed
//        taps front                     clicks the title bar, so the window is the active one
//        taps aside <x>                 moves the window there
//        taps play <points wide> <top> <ms>:<x>:<y> ...   touches at these device points, ms after the start; prints the clock time of each.
//                                       top = height of the bar above the phone's screen
import Cocoa

func window() -> CGRect? {
    let list = CGWindowListCopyWindowInfo([.optionOnScreenOnly, .excludeDesktopElements], kCGNullWindowID) as? [[String: Any]] ?? []
    let frames = list.filter { ($0[kCGWindowOwnerName as String] as? String) == "Simulator" && ($0[kCGWindowLayer as String] as? Int) == 0 }
        .compactMap { CGRect(dictionaryRepresentation: $0[kCGWindowBounds as String] as! CFDictionary) }
    return frames.max { $0.width * $0.height < $1.width * $1.height }
}

let args = CommandLine.arguments
guard let win = window() else { print("no window"); exit(2) }
let source = CGEventSource(stateID: .hidSystemState)
func post(_ type: CGEventType, _ point: CGPoint) {
    CGEvent(mouseEventSource: source, mouseType: type, mouseCursorPosition: point, mouseButton: .left)?.post(tap: .cghidEventTap)
}
if args[1] == "where" {
    print("\(win.minX) \(win.minY) \(win.width) \(win.height) allowed=\(CGPreflightPostEventAccess())")
    exit(0)
}
if args[1] == "front" {
    let point = CGPoint(x: win.midX, y: win.minY + 8)
    post(.mouseMoved, point)
    post(.leftMouseDown, point)
    usleep(40_000)
    post(.leftMouseUp, point)
    usleep(300_000)
    exit(0)
}
if args[1] == "aside" {  // drags the window by its title to this x, away from macOS questions that lie in the middle of the screen
    let from = CGPoint(x: win.midX, y: win.minY + 8)
    let way = CGFloat(Double(args[2])!) - win.minX
    post(.mouseMoved, from)
    post(.leftMouseDown, from)
    usleep(150_000)
    for i in 1...20 {
        post(.leftMouseDragged, CGPoint(x: from.x + way * CGFloat(i) / 20, y: from.y))
        usleep(20_000)
    }
    post(.leftMouseUp, CGPoint(x: from.x + way, y: from.y))
    usleep(300_000)
    exit(0)
}
let scale = win.width / Double(args[2])!
let top = Double(args[3])!
let begin = Date().addingTimeInterval(0.05)
func wait(_ ms: Double) {
    let rest = begin.addingTimeInterval(ms / 1000).timeIntervalSinceNow
    if rest > 0 { usleep(useconds_t(rest * 1_000_000)) }
}
for step in args.dropFirst(4) {
    let part = step.split(separator: ":").map { Double($0)! }
    let point = CGPoint(x: win.minX + part[1] * scale, y: win.minY + top + part[2] * scale)
    wait(part[0] - 12)
    post(.mouseMoved, point)
    wait(part[0])
    post(.leftMouseDown, point)
    print(String(format: "%.3f", Date().timeIntervalSince1970))
    wait(part[0] + 55)
    post(.leftMouseUp, point)
}
