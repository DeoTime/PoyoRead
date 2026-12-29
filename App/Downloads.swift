import UIKit
import WebKit

/// One chapter the user chose to keep. This is also what the library screen (Library.js) is told.
struct SavedChapter: Codable {
    enum Status: String, Codable { case waiting, saving, done, failed }

    /// The site's address for the chapter, such as /title/name/123-chapter-4.
    let path: String
    var status = Status.waiting
    var name: String?
    var type: String?
    var pages = 0
    var saved = 0
    var bytes = 0
    /// How many of the chapters after this one to save as well.
    var more = 0
    /// The chapter after this one on the site, saved or not.
    var next: String?
    /// Why it, or the chapters after it, could not be saved.
    var problem: String?

    var isComplete: Bool { pages > 0 && saved == pages }
    /// A complete chapter is opened once more if the ones after it still have to be found.
    var needsWork: Bool { status == .waiting || (status == .done && more > 0 && problem == nil) }
}

/// Saves chapters on the iPad and shows them again without a connection.
///
/// A hidden web view opens each chapter and PageLinks.js reports its page images, which are then saved
/// as files. Saved chapters open at comixwrap://offline/..., answered from those files (see Offline.js).
@MainActor
final class Downloads: NSObject {
    nonisolated static let scheme = "comixwrap"
    static let library = URL(string: "comixwrap://offline/")!

    private(set) var chapters: [SavedChapter] = []
    /// Called with the whole list, as JSON, whenever anything in it changes.
    var onChange: ((String) -> Void)?
    /// The hidden web view has to sit in a visible view, or iPadOS slows it to a crawl.
    weak var host: UIView?

    private let folder: URL
    private let session: URLSession
    private var job: Task<Void, Never>?
    private var worker: WKWebView?
    private var search: CheckedContinuation<FoundPages, Error>?
    private var searchPath = ""
    /// Tells the answers and failures of this search from those of one that was given up.
    private var searchNumber = 0
    private var searchPage: WKNavigation?
    /// How many chapters this run has dealt with, for "Saving 7 of 21".
    private var finished = 0

    override init() {
        let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        folder = support.appendingPathComponent("Downloads", isDirectory: true)
        let configuration = URLSessionConfiguration.default
        configuration.urlCache = nil
        configuration.timeoutIntervalForRequest = 30
        session = URLSession(configuration: configuration)
        super.init()

        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        var keepOutOfBackups = URLResourceValues()
        keepOutOfBackups.isExcludedFromBackup = true
        var target = folder
        try? target.setResourceValues(keepOutOfBackups)

        if let data = try? Data(contentsOf: indexFile),
           let stored = try? JSONDecoder().decode([SavedChapter].self, from: data) {
            chapters = stored
            for index in chapters.indices where chapters[index].isComplete { chapters[index].status = .done }
        }
    }

    private var indexFile: URL { folder.appendingPathComponent("index.json") }

    // MARK: The list

    private struct Report: Encodable {
        let chapters: [SavedChapter]
        let isRunning: Bool
        let finished: Int
    }

    /// What the library screen is told, as JSON.
    var report: String {
        let report = Report(chapters: chapters, isRunning: job != nil, finished: finished)
        return (try? JSONEncoder().encode(report)).flatMap { String(data: $0, encoding: .utf8) }
            ?? #"{"chapters":[],"isRunning":false,"finished":0}"#
    }

    func isSaved(_ path: String) -> Bool {
        chapters.contains { $0.path == path && $0.status == .done }
    }

    func add(_ paths: [String], more: Int = 0) {
        for path in paths { want(path, more: more) }
        changed()
        run()
    }

    /// Chapters already on the list whose next one is known pass the rest straight on, so none is counted twice.
    private func want(_ first: String, more wanted: Int) {
        var path = first
        var more = wanted
        while Self.location(of: path) != nil {
            guard let index = chapters.firstIndex(where: { $0.path == path }) else {
                chapters.append(SavedChapter(path: path, more: more))
                return
            }
            chapters[index].problem = nil
            if chapters[index].status == .failed { chapters[index].status = .waiting }
            guard more > 0, let next = chapters[index].next else {
                chapters[index].more = max(chapters[index].more, more)
                return
            }
            path = next
            more -= 1
        }
    }

    func remove(_ paths: [String]) {
        chapters.removeAll { paths.contains($0.path) }
        for path in paths { deleteFiles(of: path) }
        if paths.contains(searchPath) { endSearch(.failure(CancellationError())) }
        changed()
    }

    /// Drops everything that is not completely saved.
    func stop() {
        for index in chapters.indices {
            chapters[index].more = 0
            chapters[index].problem = nil
        }
        remove(chapters.filter { $0.status != .done }.map(\.path))
    }

    /// Carries on with anything unfinished: after a restart, once the app is back on screen, or on Try again.
    func resume() {
        for index in chapters.indices {
            chapters[index].problem = nil
            if chapters[index].status == .failed { chapters[index].status = .waiting }
        }
        if job == nil {
            for index in chapters.indices where chapters[index].status == .saving { chapters[index].status = .waiting }
        }
        changed()
        run()
    }

    /// iPadOS pauses the app when it leaves the screen. A chapter that was being looked up may be stuck, so open it again.
    func comeBack() {
        if search != nil {
            if let index = chapters.firstIndex(where: { $0.path == searchPath && $0.status == .saving }) {
                chapters[index].status = .waiting
            }
            endSearch(.failure(CancellationError()))
        }
        resume()
    }

    private func changed() {
        try? JSONEncoder().encode(chapters).write(to: indexFile, options: .atomic)
        onChange?(report)
    }

    private func update(_ path: String, _ change: (inout SavedChapter) -> Void) {
        guard let index = chapters.firstIndex(where: { $0.path == path }) else { return }
        change(&chapters[index])
        changed()
    }

    // MARK: Files

    /// The title and chapter parts of an address, if it is one this app would have made.
    /// They become folder names, so anything unusual is refused.
    nonisolated private static func location(of path: String) -> (title: String, chapter: String)? {
        let parts = path.split(separator: "/", omittingEmptySubsequences: false).map(String.init)
        guard parts.count == 4, parts[0].isEmpty, parts[1] == "title",
              isPlainName(parts[2]), isPlainName(parts[3]) else { return nil }
        return (parts[2], parts[3])
    }

    nonisolated private static func isPlainName(_ name: String) -> Bool {
        name.range(of: "^[A-Za-z0-9][A-Za-z0-9._-]*$", options: .regularExpression) != nil
    }

    private func chapterFolder(title: String, chapter: String) -> URL {
        folder.appendingPathComponent(title, isDirectory: true).appendingPathComponent(chapter, isDirectory: true)
    }

    private func deleteFiles(of path: String) {
        guard let (title, chapter) = Self.location(of: path) else { return }
        try? FileManager.default.removeItem(at: chapterFolder(title: title, chapter: chapter))
        if !chapters.contains(where: { $0.path.hasPrefix("/title/\(title)/") }) {
            try? FileManager.default.removeItem(at: folder.appendingPathComponent(title, isDirectory: true))
        }
    }

    // MARK: Saving

    private func run() {
        guard job == nil, chapters.contains(where: \.needsWork) else { return }
        finished = 0
        UIApplication.shared.isIdleTimerDisabled = true   // iPadOS pauses the app when the screen locks
        job = Task {
            while let chapter = chapters.first(where: \.needsWork), await save(chapter) {}
            job = nil
            UIApplication.shared.isIdleTimerDisabled = false
            worker?.removeFromSuperview()
            worker = nil
            changed()
        }
        changed()
    }

    /// Returns false when there is no point in going on to the next chapter yet.
    private func save(_ chapter: SavedChapter) async -> Bool {
        let path = chapter.path
        guard let (title, name) = Self.location(of: path) else {
            remove([path])
            return true
        }
        // A complete chapter is only opened to find the ones after it, and can be read in the meantime.
        let isSaved = chapter.isComplete
        let target = chapterFolder(title: title, chapter: name)
        update(path) { $0.status = isSaved ? .done : .saving }
        var canGoOn = true
        do {
            let found = try await findPages(path, isSaved: isSaved)
            handOn(from: path, to: found)
            if !isSaved {
                if let problem = found.problem { throw SaveProblem(text: problem) }
                try await save(found, of: path, in: target)
            }
        } catch {
            // Deleted while it was being saved. If it is waiting, it was added again or has to be opened again.
            let wasGivenUp = error is CancellationError || !chapters.contains { $0.path == path && $0.status != .waiting }
            if !wasGivenUp {
                update(path) {
                    $0.status = $0.isComplete ? .done : .failed
                    $0.problem = Self.reason(for: error)
                }
                canGoOn = !Self.stopsEverything(error)
            }
        }
        if !isSaved, !chapters.contains(where: { $0.path == path && $0.status == .waiting }) { finished += 1 }
        if !chapters.contains(where: { $0.path == path }) { deleteFiles(of: path) }
        return canGoOn
    }

    /// Passes on how many chapters are still wanted as soon as the next one is known, so that
    /// nothing that goes wrong with this chapter can end the run.
    private func handOn(from path: String, to found: FoundPages) {
        update(path) { $0.next = found.next ?? $0.next }
        guard let more = chapters.first(where: { $0.path == path })?.more, more > 0 else { return }
        if let next = found.next, next != path, Self.location(of: next) != nil {
            update(path) { $0.more = 0 }
            add([next], more: more - 1)
        } else if found.isLast == true {
            update(path) { $0.more = 0 }
        } else {
            update(path) { $0.problem = "The next chapter could not be found" }
        }
    }

    private func save(_ found: FoundPages, of path: String, in target: URL) async throws {
        guard let pages = found.pages, !pages.isEmpty else { throw URLError(.cannotParseResponse) }
        try FileManager.default.createDirectory(at: target, withIntermediateDirectories: true)
        try JSONEncoder().encode(pages.map(\.shape)).write(to: target.appendingPathComponent("shapes.json"))
        if let cover = found.cover {
            let file = target.deletingLastPathComponent().appendingPathComponent("cover")
            _ = try? await Self.download(cover, to: file, with: session)
        }
        update(path) {
            $0.name = found.name
            $0.type = found.type
            $0.pages = pages.count
            $0.saved = 0
            $0.bytes = 0
        }
        try await savePages(pages, of: path, in: target)
        update(path) { $0.status = .done }
    }

    private struct SaveProblem: Error { let text: String }

    private static func reason(for error: Error) -> String {
        if let problem = error as? SaveProblem { return problem.text }
        if isOffline(error) { return "No connection" }
        if isFull(error) { return "The iPad is full" }
        return (error as? URLError)?.code == .timedOut ? "The site did not answer" : "A page could not be saved"
    }

    private static func isOffline(_ error: Error) -> Bool {
        guard let code = (error as? URLError)?.code else { return false }
        return code == .notConnectedToInternet || code == .dataNotAllowed
    }

    private static func isFull(_ error: Error) -> Bool { (error as? CocoaError)?.code == .fileWriteOutOfSpace }

    /// Without a connection or free space every other chapter would fail as well.
    private static func stopsEverything(_ error: Error) -> Bool { isOffline(error) || isFull(error) }

    private func savePages(_ pages: [FoundPages.Page], of path: String, in target: URL) async throws {
        let session = self.session
        try await withThrowingTaskGroup(of: Int.self) { group in
            var upcoming = pages.enumerated().makeIterator()
            for _ in 0..<4 {
                guard let (index, page) = upcoming.next() else { break }
                let file = target.appendingPathComponent(String(index + 1))
                group.addTask { try await Self.download(page.url, to: file, with: session) }
            }
            while let size = try await group.next() {
                guard chapters.contains(where: { $0.path == path && $0.status == .saving }) else { throw CancellationError() }
                update(path) {
                    $0.saved += 1
                    $0.bytes += size
                }
                guard let (index, page) = upcoming.next() else { continue }
                let file = target.appendingPathComponent(String(index + 1))
                group.addTask { try await Self.download(page.url, to: file, with: session) }
            }
        }
    }

    /// Returns the size in bytes. A file that is already there is kept.
    nonisolated private static func download(_ url: URL, to file: URL, with session: URLSession) async throws -> Int {
        if let size = try? FileManager.default.attributesOfItem(atPath: file.path)[.size] as? Int, size > 0 { return size }
        guard url.scheme == "https" else { throw URLError(.unsupportedURL) }
        var attempt = 1
        while true {
            do {
                let (data, response) = try await session.data(from: url)
                guard (response as? HTTPURLResponse)?.statusCode == 200, imageType(of: data) != nil else {
                    throw URLError(.badServerResponse)
                }
                try data.write(to: file, options: .atomic)
                return data.count
            } catch {
                if attempt == 3 || error is CocoaError { throw error }   // trying again won't help a file that can't be written
                attempt += 1
                try await Task.sleep(nanoseconds: 1_500_000_000)
            }
        }
    }

    nonisolated private static func imageType(of data: Data) -> String? {
        let start = [UInt8](data.prefix(12))
        guard start.count == 12 else { return nil }
        if start[0] == 0xFF, start[1] == 0xD8 { return "image/jpeg" }
        if start[0] == 0x89, start[1] == 0x50 { return "image/png" }
        if start[0] == 0x47, start[1] == 0x49 { return "image/gif" }
        if start[8...11].elementsEqual("WEBP".utf8) { return "image/webp" }
        if start[4...7].elementsEqual("ftyp".utf8) { return "image/avif" }
        return nil
    }

    // MARK: Finding a chapter's pages

    private struct FoundPages: Decodable {
        struct Page: Decodable {
            let url: URL
            let shape: String
        }
        let id: Int
        let path: String
        let problem: String?
        let name: String?
        let type: String?
        let cover: URL?
        let next: String?
        let isLast: Bool?
        let pages: [Page]?
    }

    private func findPages(_ path: String, isSaved: Bool) async throws -> FoundPages {
        guard let script = PageScript.file("PageLinks"),
              let address = URL(string: Site.home.absoluteString + path) else { throw URLError(.badURL) }
        let webView = worker ?? makeWorker()
        worker = webView
        let wantsNext = chapters.contains { $0.path == path && $0.more > 0 }
        searchNumber += 1
        let content = webView.configuration.userContentController
        content.removeAllUserScripts()
        content.addUserScript(WKUserScript(
            source: "globalThis.comixSearchFor = { id: \(searchNumber), pages: \(!isSaved), next: \(wantsNext) };\n" + script,
            injectionTime: .atDocumentEnd, forMainFrameOnly: true, in: .defaultClient
        ))
        let timeout = Task { [weak self] in
            try await Task.sleep(nanoseconds: 90_000_000_000)
            self?.endSearch(.failure(URLError(.timedOut)))
        }
        defer {
            timeout.cancel()
            webView.stopLoading()
        }
        searchPath = path
        return try await withCheckedThrowingContinuation { continuation in
            search = continuation
            searchPage = webView.load(URLRequest(url: address))
        }
    }

    private func endSearch(_ result: Result<FoundPages, Error>) {
        let waiting = search
        search = nil
        waiting?.resume(with: result)
    }

    private func makeWorker() -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.mediaTypesRequiringUserActionForPlayback = .all
        configuration.userContentController.add(self, contentWorld: .defaultClient, name: "comixPages")
        let webView = WKWebView(frame: host?.bounds ?? CGRect(x: 0, y: 0, width: 820, height: 1180), configuration: configuration)
        webView.navigationDelegate = self
        webView.isUserInteractionEnabled = false
        webView.accessibilityElementsHidden = true
        host?.insertSubview(webView, at: 0)
        return webView
    }
}

// MARK: - The hidden web view

extension Downloads: WKScriptMessageHandler, WKNavigationDelegate {
    func userContentController(_ content: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let text = message.body as? String,
              let found = try? JSONDecoder().decode(FoundPages.self, from: Data(text.utf8)),
              found.id == searchNumber else { return }
        endSearch(.success(found))
    }

    func webView(
        _ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction
    ) async -> WKNavigationActionPolicy {
        guard let url = navigationAction.request.url, let target = navigationAction.targetFrame else { return .cancel }
        return !target.isMainFrame || Site.isHomeSite(url) ? .allow : .cancel
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        guard navigation === searchPage else { return }
        endSearch(.failure(error))
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        endSearch(.failure(URLError(.unknown)))
    }
}

// MARK: - Showing saved chapters

extension Downloads: WKURLSchemeHandler {
    /// What Offline.js needs to know about the chapter it is showing.
    private struct OfflineChapter: Encodable {
        let name: String
        let type: String?
        let pages: Int
        let shapes: [String]
        let previous: String?
        let next: String?
        /// The next chapter on the site, which may not be saved.
        let following: String?
        let chapters: [String]
    }

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        guard let url = task.request.url, let (data, type) = content(at: url),
              let response = HTTPURLResponse(
                url: url, statusCode: 200, httpVersion: "HTTP/1.1",
                headerFields: ["Content-Type": type, "Cache-Control": "no-store"]
              ) else {
            task.didFailWithError(URLError(.fileDoesNotExist))
            return
        }
        task.didReceive(response)
        task.didReceive(data)
        task.didFinish()
    }

    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}

    private func content(at url: URL) -> (Data, String)? {
        let parts = url.pathComponents.filter { $0 != "/" }
        switch parts.first {
        case nil, "title":
            return bundled("Offline", "html", type: "text/html; charset=utf-8")
        case "Offline.js":
            return bundled("Offline", "js", type: "text/javascript; charset=utf-8")
        case "data" where parts.count == 3:
            return describe("/title/\(parts[1])/\(parts[2])").map { ($0, "application/json") }
        case "image" where parts.count == 4:
            guard let (title, chapter) = Self.location(of: "/title/\(parts[1])/\(parts[2])"), let page = Int(parts[3]) else { return nil }
            return image(at: chapterFolder(title: title, chapter: chapter).appendingPathComponent(String(page)))
        case "cover" where parts.count == 2 && Self.isPlainName(parts[1]):
            return image(at: folder.appendingPathComponent(parts[1], isDirectory: true).appendingPathComponent("cover"))
        default:
            return nil
        }
    }

    private func bundled(_ name: String, _ type: String, type contentType: String) -> (Data, String)? {
        guard let file = Bundle.main.url(forResource: name, withExtension: type),
              let data = try? Data(contentsOf: file) else { return nil }
        return (data, contentType)
    }

    private func image(at file: URL) -> (Data, String)? {
        guard let data = try? Data(contentsOf: file), let type = Self.imageType(of: data) else { return nil }
        return (data, type)
    }

    private func describe(_ path: String) -> Data? {
        guard isSaved(path), let chapter = chapters.first(where: { $0.path == path }),
              let (title, name) = Self.location(of: path) else { return nil }
        let shapesFile = chapterFolder(title: title, chapter: name).appendingPathComponent("shapes.json")
        let shapes = (try? Data(contentsOf: shapesFile)).flatMap { try? JSONDecoder().decode([String].self, from: $0) }
        let siblings = chapters
            .filter { $0.status == .done && $0.path.hasPrefix("/title/\(title)/") }
            .map(\.path)
            .sorted { Self.number(of: $0) < Self.number(of: $1) }
        let position = siblings.firstIndex(of: path) ?? 0
        return try? JSONEncoder().encode(OfflineChapter(
            name: chapter.name ?? title, type: chapter.type, pages: chapter.pages, shapes: shapes ?? [],
            previous: position > 0 ? siblings[position - 1] : nil,
            next: position + 1 < siblings.count ? siblings[position + 1] : nil,
            following: chapter.next,
            chapters: siblings.reversed()
        ))
    }

    /// 12.5 for an address ending in chapter-12-5 or chapter-12.5.
    nonisolated private static func number(of path: String) -> Double {
        guard let marker = path.range(of: "chapter-", options: .backwards) else { return 0 }
        return Double(path[marker.upperBound...].replacingOccurrences(of: "-", with: ".")) ?? 0
    }
}
