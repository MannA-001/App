// Integration test for the Mac Chrome text input path on the ephemeral Actions VM.
import AppKit
import CoreGraphics
guard ProcessInfo.processInfo.environment["GITHUB_ACTIONS"] == "true",
      CGPreflightPostEventAccess() else { print("Native events unavailable"); exit(2) }
let args = CommandLine.arguments
if args.count == 1 { print("Native events available"); exit(0) }
guard args.count == 5, NSWorkspace.shared.frontmostApplication?.bundleIdentifier == "com.google.Chrome",
      let x = Double(args[1]), let y = Double(args[2]), let count = Int(args[3]),
      [2,3].contains(count) else { exit(3) }
let pt = CGPoint(x:x,y:y)
guard CGDisplayBounds(CGMainDisplayID()).contains(pt) else {exit(4)}
func mouse(_ type: CGEventType, _ n:Int) {
 let event = CGEvent(mouseEventSource:nil,mouseType:type,mouseCursorPosition:pt,mouseButton:.left)!
 event.setIntegerValueField(.mouseEventClickState, value:Int64(n))
 event.post(tap:.cghidEventTap)
}
func key(_ code: CGKeyCode,_ flags:CGEventFlags) {
 for down in [true,false] {
  let event = CGEvent(keyboardEventSource:nil,virtualKey:code,keyDown:down)!
  event.flags=flags
  event.post(tap:.cghidEventTap)
  usleep(65000)
 }
}
mouse(.mouseMoved,0)
usleep(85000)
for n in 1...count {
 mouse(.leftMouseDown,n); usleep(55000)
 mouse(.leftMouseUp,n); usleep(75000)
}
usleep(850000)
if args[4] == "copy" {key(8,.maskCommand); usleep(1700000)}
key(51,[])
