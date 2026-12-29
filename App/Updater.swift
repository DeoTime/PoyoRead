import Foundation

/// Looks for a newer version on GitHub. An app can't replace itself, so LiveContainer does the installing.
enum Updater {
    struct Update {
        let version: String
        /// Starts the install in LiveContainer, or is the release page when the app runs on its own.
        let link: URL
        let page: URL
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

    private static let latestRelease = URL(
        string: "https://api.github.com/repos/DeoTime/comix-wrapper/releases/latest"
    )!
    private static let nextCheckKey = "next_update_check"

    /// LiveContainer sets this for every app it runs.
    static let isInLiveContainer = getenv("LC_HOME_PATH") != nil

    static var isCheckDue: Bool {
        guard let date = UserDefaults.standard.object(forKey: nextCheckKey) as? Date else { return true }
        return date <= Date()
    }

    static func waitBeforeNextCheck(hours: Double) {
        UserDefaults.standard.set(Date(timeIntervalSinceNow: hours * 3600), forKey: nextCheckKey)
    }

    /// The newest release, or nil if this version is already up to date.
    static func findUpdate() async throws -> Update? {
        let request = URLRequest(url: latestRelease, cachePolicy: .reloadIgnoringLocalCacheData)
        let (data, response) = try await URLSession.shared.data(for: request)
        guard (response as? HTTPURLResponse)?.statusCode == 200 else { throw URLError(.badServerResponse) }
        let release = try JSONDecoder().decode(Release.self, from: data)

        let version = release.tag_name.hasPrefix("v") ? String(release.tag_name.dropFirst()) : release.tag_name
        let current = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "0"
        guard version.compare(current, options: .numeric) == .orderedDescending else { return nil }

        let manifest = release.assets.first { $0.name == "manifest.plist" }?.browser_download_url
        let installLink = isInLiveContainer ? manifest.flatMap(liveContainerLink) : nil
        return Update(version: version, link: installLink ?? release.html_url, page: release.html_url)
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
