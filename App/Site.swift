import Foundation

/// Which site the app shows, and which other addresses may open inside it.
enum Site {
    /// Must match the key in Settings.bundle/Root.plist.
    private static let homeKey = "home_address"
    private static let lastPageKey = "last_page"
    private static let progressKey = "reading_progress"
    private static let defaultHome = URL(string: "https://comix.li")!

    /// Reading-progress services the site links to. They sign in and then send you back.
    private static let signInHosts = ["anilist.co", "mangabaka.org", "mangabaka.dev"]

    static var home: URL {
        get { parse(UserDefaults.standard.string(forKey: homeKey)) ?? defaultHome }
        set { UserDefaults.standard.set(newValue.absoluteString, forKey: homeKey) }
    }

    /// The page to reopen at launch, if it is a download or still belongs to the current home address.
    static var lastPage: URL? {
        get {
            guard let url = UserDefaults.standard.url(forKey: lastPageKey), isHomeSite(url) || isSavedCopy(url) else { return nil }
            return url
        }
        set { UserDefaults.standard.set(newValue, forKey: lastPageKey) }
    }

    /// The app's own copy of which page you reached in each chapter, as JSON (see Progress.js).
    static var progress: String? {
        get { UserDefaults.standard.string(forKey: progressKey) }
        set { UserDefaults.standard.set(newValue, forKey: progressKey) }
    }

    static func isHomeSite(_ url: URL) -> Bool {
        guard let homeHost = home.host else { return false }
        return matches(url, host: homeHost)
    }

    /// A page the app shows from its own downloads.
    static func isSavedCopy(_ url: URL) -> Bool { url.scheme?.lowercased() == Downloads.scheme }

    /// Chapters look like /title/name/123-chapter-4, one level below the title's own page.
    static func isChapter(_ url: URL) -> Bool {
        let parts = url.pathComponents
        return parts.count >= 4 && parts[1] == "title"
    }

    static func opensInApp(_ url: URL) -> Bool {
        isHomeSite(url) || signInHosts.contains { matches(url, host: $0) }
    }

    /// Accepts "comix.li", "https://comix.li" or a full page address, and keeps only the site part.
    static func parse(_ text: String?) -> URL? {
        guard var text = text?.trimmingCharacters(in: .whitespacesAndNewlines), !text.isEmpty else { return nil }
        if let scheme = text.range(of: "://") { text = String(text[scheme.upperBound...]) }
        guard let host = URL(string: "https://" + text)?.host, host.contains(".") else { return nil }
        return URL(string: "https://" + host)
    }

    private static func matches(_ url: URL, host: String) -> Bool {
        guard let scheme = url.scheme?.lowercased(), scheme == "https" || scheme == "http",
              let candidate = url.host?.lowercased() else { return false }
        var base = host.lowercased()
        if base.hasPrefix("www.") { base.removeFirst(4) }
        return candidate == base || candidate.hasSuffix("." + base)
    }
}
