import UIKit
import WebKit

/// Looks titles up on Google in a second, hidden web view. GoogleResults.js reads the results page.
@MainActor
final class WebSearch: NSObject {
    /// The hidden web view has to sit inside a window, or its page runs slowly.
    weak var host: UIView?

    private var webView: WKWebView?
    private var number = 0
    private var waiting: CheckedContinuation<String, Never>?
    /// Set when Google wants something from the visitor. Asking again straight away would only make it worse.
    private var pausedUntil = Date.distantPast

    private static let failed = #"{"problem":"failed"}"#
    private static let blocked = #"{"problem":"blocked"}"#

    /// The titles Google finds on the site, as the JSON that Search.js reads. A newer search ends an older one.
    func find(_ text: String) async -> String {
        finish(Self.failed)
        guard pausedUntil < Date() else { return Self.blocked }
        var address = URLComponents(string: "https://www.google.com/search")
        let site = Self.site
        address?.queryItems = [URLQueryItem(name: "q", value: "site:\(site) \(text)"), URLQueryItem(name: "hl", value: "en")]
        // A plus sign would otherwise be read as a space.
        let query = address?.percentEncodedQuery?.replacingOccurrences(of: "+", with: "%2B")
        address?.percentEncodedQuery = query
        guard let url = address?.url, let script = PageScript.file("GoogleResults") else { return Self.failed }

        number += 1
        let webView = self.webView ?? makeWebView()
        self.webView = webView
        webView.stopLoading()
        let content = webView.configuration.userContentController
        content.removeAllUserScripts()
        content.addUserScript(WKUserScript(
            source: "globalThis.comixGoogle = { site: \"\(site)\", id: \(number) };\n" + script,
            injectionTime: .atDocumentEnd, forMainFrameOnly: true, in: .defaultClient
        ))
        let current = number
        let timeout = Task { [weak self] in
            try await Task.sleep(nanoseconds: 15_000_000_000)
            if self?.number == current { self?.finish(Self.failed) }
        }
        defer { timeout.cancel() }
        return await withCheckedContinuation { continuation in
            waiting = continuation
            webView.load(URLRequest(url: url, timeoutInterval: 10))
        }
    }

    private static var site: String {
        let name = Site.home.host?.lowercased() ?? "comix.li"
        return name.hasPrefix("www.") ? String(name.dropFirst(4)) : name
    }

    private func finish(_ answer: String) {
        let current = waiting
        waiting = nil
        current?.resume(returning: answer)
    }

    private func makeWebView() -> WKWebView {
        let configuration = WKWebViewConfiguration()
        configuration.mediaTypesRequiringUserActionForPlayback = .all
        configuration.userContentController.add(self, contentWorld: .defaultClient, name: "comixGoogle")
        let webView = WKWebView(frame: host?.bounds ?? CGRect(x: 0, y: 0, width: 820, height: 1180), configuration: configuration)
        webView.navigationDelegate = self
        webView.isUserInteractionEnabled = false
        webView.accessibilityElementsHidden = true
        host?.insertSubview(webView, at: 0)
        return webView
    }
}

extension WebSearch: WKScriptMessageHandler, WKNavigationDelegate {
    private struct Answer: Decodable {
        let id: Int
        let problem: String?
    }

    func userContentController(_ content: WKUserContentController, didReceive message: WKScriptMessage) {
        guard message.frameInfo.isMainFrame, let text = message.body as? String,
              let answer = try? JSONDecoder().decode(Answer.self, from: Data(text.utf8)),
              // A page that is being replaced may still report.
              answer.id == number else { return }
        if answer.problem == "blocked" { pausedUntil = Date().addingTimeInterval(15 * 60) }
        finish(text)
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        // Stopping one search to start the next also ends up here.
        if (error as? URLError)?.code != .cancelled { finish(Self.failed) }
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        if (error as? URLError)?.code != .cancelled { finish(Self.failed) }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        finish(Self.failed)
    }
}
