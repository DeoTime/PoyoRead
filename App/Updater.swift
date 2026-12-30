import Foundation

/// Looks for a newer version. An app can't replace itself, so LiveContainer or iPadOS does the installing.
enum Updater {
    struct Update {
        let version: String
        /// Starts the install, or is the page to get it from when nothing can be started.
        let link: URL
        let page: URL
        /// What the person has to do, in words.
        let steps: String
    }

    private struct Release: Decodable {
        struct Asset: Decodable {
            let name: String
            let browser_download_url: URL
        }
        let tag_name: String
        let html_url: URL
        let assets: [Asset]
    }

    /// What the signer hands out (see signer/sign.py).
    private struct SignedRelease: Decodable {
        let version: String
        let manifest: URL
        let page: URL
    }

    private static let latestRelease = URL(
        string: "https://api.github.com/repos/DeoTime/comix-wrapper/releases/latest"
    )!
    private static let nextCheckKey = "next_update_check"

    /// LiveContainer sets this for every app it runs.
    private static let isInLiveContainer = getenv("LC_HOME_PATH") != nil

    /// The signer writes this into the copy it signs. Only that copy can be updated by iPadOS, and only with one signed the same way.
    private static let signedFeed = isInLiveContainer ? nil
        : (Bundle.main.object(forInfoDictionaryKey: "SignedFeed") as? String).flatMap { URL(string: $0) }

    static var isCheckDue: Bool {
        guard let date = UserDefaults.standard.object(forKey: nextCheckKey) as? Date else { return true }
        return date <= Date()
    }

    static func waitBeforeNextCheck(hours: Double) {
        UserDefaults.standard.set(Date(timeIntervalSinceNow: hours * 3600), forKey: nextCheckKey)
    }

    /// The newest release, or nil if this version is already up to date.
    static func findUpdate() async throws -> Update? {
        if let signedFeed {
            let release: SignedRelease = try await fetch(signedFeed)
            guard isNewer(release.version) else { return nil }
            return Update(
                version: release.version, link: systemLink(manifest: release.manifest) ?? release.page, page: release.page,
                steps: "Tap Install when iPadOS asks. PoyoRead closes and the new version takes its place. "
                    + "You stay signed in and keep your downloads."
            )
        }
        let release: Release = try await fetch(latestRelease)
        let version = release.tag_name.hasPrefix("v") ? String(release.tag_name.dropFirst()) : release.tag_name
        guard isNewer(version) else { return nil }

        let manifest = release.assets.first { $0.name == "manifest.plist" }?.browser_download_url
        let installLink = isInLiveContainer ? manifest.flatMap(liveContainerLink) : nil
        return Update(
            version: version, link: installLink ?? release.html_url, page: release.html_url,
            steps: isInLiveContainer
                ? "LiveContainer restarts to install it. Tap OK when it asks to open a web page, "
                    + "then pick \(Bundle.main.bundleURL.lastPathComponent) to replace this version. You stay signed in."
                : "Download it from the release page."
        )
    }

    private static func fetch<Answer: Decodable>(_ url: URL) async throws -> Answer {
        let request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData)
        let (data, response) = try await URLSession.shared.data(for: request)
        guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
        return try JSONDecoder().decode(Answer.self, from: data)
    }

    private static func isNewer(_ version: String) -> Bool {
        let current = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "0"
        return version.compare(current, options: .numeric) == .orderedDescending
    }

    /// Has iPadOS ask whether to install the app that a manifest describes.
    private static func systemLink(manifest: URL) -> URL? {
        guard manifest.scheme == "https",
              let address = manifest.absoluteString.addingPercentEncoding(withAllowedCharacters: .alphanumerics) else { return nil }
        return URL(string: "itms-services://?action=download-manifest&url=\(address)")
    }

    /// LiveContainer ignores its own "install" link while an app is running. "open-web-page" restarts it
    /// first, and it treats an itms-services address as an app to install (LiveContainer 3.7 or later).
    private static func liveContainerLink(manifest: URL) -> URL? {
        let install = "itms-services://?action=download-manifest&url=\(manifest.absoluteString)"
        var link = URLComponents()
        link.scheme = "livecontainer"
        link.host = "open-web-page"
        link.queryItems = [URLQueryItem(name: "url", value: Data(install.utf8).base64EncodedString())]
        return link.url
    }
}
