import Foundation
import JavaScriptCore

/// Joins two copies of the reading progress, using the same script as the pages (Progress.js).
@MainActor
enum ReadingProgress {
    private static let context: JSContext? = {
        guard let context = JSContext(), let script = PageScript.file("Progress") else { return nil }
        context.evaluateScript(script)
        return context
    }()

    static func join(_ saved: String?, with new: String) -> String {
        guard let saved,
              let joined = context?.objectForKeyedSubscript("comixJoinProgressText")?.call(withArguments: [saved, new]),
              joined.isString, let text = joined.toString() else { return new }
        return text
    }
}
