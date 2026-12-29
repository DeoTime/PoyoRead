import UIKit
import WebKit

final class WebViewController: UIViewController {
    private let webView: WKWebView
    private let refresh = UIRefreshControl()
    private let notice = UIButton(configuration: .filled())
    private let errorLabel = UILabel()
    private let errorView = UIStackView()

    private var loadedHome = Site.home
    private var requestedURL: URL?
    /// True from the moment the app itself opens a page until that page starts to show.
    private var isOpening = false
    private var urlObservation: NSKeyValueObservation?
    private var noticeTimer: Timer?
    private var noticeURL: URL?
    private var isCheckingForUpdate = false
    private var hasCheckedAtLaunch = false

    init() {
        let configuration = WKWebViewConfiguration()
        configuration.allowsInlineMediaPlayback = true
        configuration.mediaTypesRequiringUserActionForPlayback = .all
        configuration.preferences.isElementFullscreenEnabled = true
        configuration.userContentController.addUserScript(WKUserScript(
            source: PageScript.hideTapHijacker,
            injectionTime: .atDocumentStart,
            forMainFrameOnly: true
        ))
        webView = WKWebView(frame: .zero, configuration: configuration)
        super.init(nibName: nil, bundle: nil)
    }

    required init?(coder: NSCoder) { fatalError("Created in code only") }

    override func viewDidLoad() {
        super.viewDidLoad()
        let background = UIColor(red: 34 / 255, green: 40 / 255, blue: 42 / 255, alpha: 1)
        view.backgroundColor = background

        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.allowsBackForwardNavigationGestures = true
        webView.isOpaque = false
        webView.backgroundColor = background
        webView.scrollView.backgroundColor = background
        webView.scrollView.contentInsetAdjustmentBehavior = .never
        refresh.addAction(UIAction { [weak self] _ in self?.reload() }, for: .valueChanged)
        webView.scrollView.refreshControl = refresh

        setUpErrorView()
        setUpNotice()
        layOut()

        // Also fires when the site changes page without a full load.
        urlObservation = webView.observe(\.url) { webView, _ in
            if let url = webView.url, Site.isHomeSite(url) { Site.lastPage = url }
        }
        NotificationCenter.default.addObserver(
            self, selector: #selector(cameToForeground),
            name: UIApplication.willEnterForegroundNotification, object: nil
        )
        openPage(Site.lastPage ?? Site.home)
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        guard !hasCheckedAtLaunch else { return }
        hasCheckedAtLaunch = true
        checkForUpdate()
    }

    // MARK: Loading

    private func openPage(_ url: URL) {
        errorView.isHidden = true
        loadedHome = Site.home
        requestedURL = url
        isOpening = true
        webView.load(URLRequest(url: url))
    }

    private func reload() {
        if webView.url == nil { openPage(requestedURL ?? Site.home) } else { webView.reload() }
    }

    @objc private func cameToForeground() {
        // Picks up a new site address typed into the iPad's Settings app.
        if Site.home != loadedHome { openPage(Site.home) }
        // Launching always checks. Switching back to the app only does so now and then.
        if Updater.isCheckDue { checkForUpdate() }
    }

    private func showError(_ error: Error) {
        refresh.endRefreshing()
        let error = error as NSError
        // 102 is WebKit reporting a page load that this app stopped on purpose.
        let wasStopped = (error.domain == NSURLErrorDomain && error.code == NSURLErrorCancelled)
            || (error.domain == "WebKitErrorDomain" && error.code == 102)
        guard !wasStopped else { return }
        errorLabel.text = "Couldn't load the page.\n\(error.localizedDescription)\n\n"
            + "If the site has moved, change its address in this app's settings in LiveContainer."
        errorView.isHidden = false
    }

    // MARK: Other sites

    private func handleOutsideLink(_ url: URL) {
        if url.host?.lowercased() == "accounts.google.com" {
            showAlert(
                title: "Google sign-in isn't available here",
                message: "Google blocks sign-in inside wrapper apps. Use your email or username and password instead."
            )
            return
        }
        noticeURL = url
        notice.configuration?.title = "Blocked \(url.host ?? url.scheme ?? "a link")"
        notice.isHidden = false
        noticeTimer?.invalidate()
        noticeTimer = Timer.scheduledTimer(withTimeInterval: 5, repeats: false) { [weak self] _ in
            self?.notice.isHidden = true
        }
    }

    /// The home address forwarded to a different site, so ask before following it.
    private func offerNewHome(_ url: URL) {
        guard let newHome = Site.parse(url.absoluteString), let host = newHome.host else { return }
        // Another message, such as an update offer, is already up. "Try again" brings this question back.
        guard presentedViewController == nil else {
            errorLabel.text = "The site now points to \(host)."
            errorView.isHidden = false
            return
        }
        let alert = UIAlertController(
            title: "The site now points to \(host)",
            message: "Only switch if you trust this address.",
            preferredStyle: .alert
        )
        alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { [weak self] _ in
            self?.errorLabel.text = "The site now points to \(host)."
            self?.errorView.isHidden = false
        })
        alert.addAction(UIAlertAction(title: "Switch", style: .default) { [weak self] _ in
            Site.home = newHome
            self?.openPage(url)
        })
        present(alert, animated: true)
    }

    private func showAlert(title: String, message: String) {
        guard presentedViewController == nil else { return }
        let alert = UIAlertController(title: title, message: message, preferredStyle: .alert)
        alert.addAction(UIAlertAction(title: "OK", style: .default))
        present(alert, animated: true)
    }

    // MARK: Updates

    private func checkForUpdate() {
        guard !isCheckingForUpdate else { return }
        isCheckingForUpdate = true
        Task {
            defer { isCheckingForUpdate = false }
            do {
                if let update = try await Updater.findUpdate() {
                    // Wait for any other message to close, so the offer isn't lost.
                    while presentedViewController != nil || view.window == nil {
                        try await Task.sleep(nanoseconds: 500_000_000)
                    }
                    offer(update)
                } else {
                    Updater.waitBeforeNextCheck(hours: 1)
                }
            } catch {
                // Probably offline. The app checks again the next time it opens.
            }
        }
    }

    private func offer(_ update: Updater.Update) {
        Updater.waitBeforeNextCheck(hours: 1)
        let appFolder = Bundle.main.bundleURL.lastPathComponent
        let alert = UIAlertController(
            title: "Version \(update.version) is available",
            message: Updater.isInLiveContainer
                ? "LiveContainer restarts to install it. Tap OK when it asks to open a web page, "
                    + "then pick \(appFolder) to replace this version. You stay signed in."
                : "Download it from the release page.",
            preferredStyle: .alert
        )
        alert.addAction(UIAlertAction(title: "Later", style: .cancel) { _ in Updater.waitBeforeNextCheck(hours: 24) })
        alert.addAction(UIAlertAction(title: "Update", style: .default) { _ in
            Task {
                if await !UIApplication.shared.open(update.link) { await UIApplication.shared.open(update.page) }
            }
        })
        present(alert, animated: true)
    }

    // MARK: Views

    private func setUpErrorView() {
        errorLabel.numberOfLines = 0
        errorLabel.textAlignment = .center
        errorLabel.textColor = .white
        errorLabel.font = .preferredFont(forTextStyle: .body)
        let retry = UIButton(configuration: .filled(), primaryAction: UIAction(title: "Try again") { [weak self] _ in
            guard let self else { return }
            self.openPage(self.requestedURL ?? Site.home)
        })
        let home = UIButton(configuration: .plain(), primaryAction: UIAction(title: "Go to home page") { [weak self] _ in
            self?.openPage(Site.home)
        })
        [errorLabel, retry, home].forEach(errorView.addArrangedSubview)
        errorView.axis = .vertical
        errorView.alignment = .center
        errorView.spacing = 16
        errorView.isHidden = true
        errorView.backgroundColor = view.backgroundColor
        errorView.isLayoutMarginsRelativeArrangement = true
        errorView.directionalLayoutMargins = .init(top: 24, leading: 24, bottom: 24, trailing: 24)
    }

    private func setUpNotice() {
        notice.configuration?.baseBackgroundColor = .darkGray
        notice.configuration?.baseForegroundColor = .white
        notice.configuration?.subtitle = "Tap to open it in your browser"
        notice.configuration?.titleAlignment = .center
        notice.configuration?.cornerStyle = .large
        notice.isHidden = true
        notice.addAction(UIAction { [weak self] _ in
            guard let self, let url = self.noticeURL else { return }
            self.notice.isHidden = true
            UIApplication.shared.open(url)
        }, for: .touchUpInside)
    }

    private func layOut() {
        for subview in [webView, errorView, notice] {
            subview.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview(subview)
        }
        let safe = view.safeAreaLayoutGuide
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: safe.topAnchor),
            webView.leadingAnchor.constraint(equalTo: view.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.trailingAnchor),
            webView.bottomAnchor.constraint(equalTo: view.bottomAnchor),
            errorView.centerXAnchor.constraint(equalTo: safe.centerXAnchor),
            errorView.centerYAnchor.constraint(equalTo: safe.centerYAnchor),
            errorView.widthAnchor.constraint(lessThanOrEqualToConstant: 480),
            errorView.widthAnchor.constraint(lessThanOrEqualTo: safe.widthAnchor),
            notice.centerXAnchor.constraint(equalTo: safe.centerXAnchor),
            notice.bottomAnchor.constraint(equalTo: safe.bottomAnchor, constant: -16),
            notice.widthAnchor.constraint(lessThanOrEqualTo: safe.widthAnchor, constant: -32)
        ])
    }

    // MARK: Hardware keyboard

    override var keyCommands: [UIKeyCommand]? {
        [
            UIKeyCommand(title: "Reload", action: #selector(keyReload), input: "r", modifierFlags: .command),
            UIKeyCommand(title: "Back", action: #selector(keyBack), input: "[", modifierFlags: .command),
            UIKeyCommand(title: "Forward", action: #selector(keyForward), input: "]", modifierFlags: .command)
        ]
    }

    @objc private func keyReload() { reload() }
    @objc private func keyBack() { webView.goBack() }
    @objc private func keyForward() { webView.goForward() }
}

// MARK: - Page loads

extension WebViewController: WKNavigationDelegate {
    func webView(
        _ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction
    ) async -> WKNavigationActionPolicy {
        guard let url = navigationAction.request.url else { return .cancel }
        if navigationAction.shouldPerformDownload {
            showAlert(title: "Downloads aren't supported", message: "Open the site in Safari to save this file.")
            return .cancel
        }
        // New windows have no target yet. createWebViewWith below decides what happens to them.
        guard let target = navigationAction.targetFrame else { return .allow }

        let isInternal = ["about", "blob", "data"].contains(url.scheme?.lowercased() ?? "")
        guard target.isMainFrame else {
            return isInternal || ["http", "https"].contains(url.scheme?.lowercased() ?? "") ? .allow : .cancel
        }
        if isInternal || Site.opensInApp(url) { return .allow }

        if isOpening {
            isOpening = false
            offerNewHome(url)
        } else {
            handleOutsideLink(url)
        }
        return .cancel
    }

    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        isOpening = false
        errorView.isHidden = true
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        refresh.endRefreshing()
    }

    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        refresh.endRefreshing()
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        showError(error)
    }

    /// iPadOS shuts pages down when memory runs low. Without this the screen would stay blank.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        reload()
    }
}

// MARK: - Pop-ups and page dialogs

extension WebViewController: WKUIDelegate {
    func webView(
        _ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
        for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        guard let url = navigationAction.request.url, let scheme = url.scheme, scheme != "about" else { return nil }
        if !Site.opensInApp(url) {
            handleOutsideLink(url)
        } else if !isCurrentPage(url) {
            webView.load(navigationAction.request)
        }
        return nil
    }

    func webView(
        _ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo
    ) async {
        _ = await ask(message, canCancel: false)
    }

    func webView(
        _ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
        initiatedByFrame frame: WKFrameInfo
    ) async -> Bool {
        await ask(message, canCancel: true)
    }

    /// Pop-up scripts use links like "#" that only point back at the page you are on.
    private func isCurrentPage(_ url: URL) -> Bool {
        func withoutFragment(_ url: URL?) -> String? {
            url?.absoluteString.components(separatedBy: "#").first
        }
        return withoutFragment(url) == withoutFragment(webView.url)
    }

    private func ask(_ message: String, canCancel: Bool) async -> Bool {
        guard presentedViewController == nil else { return false }
        return await withCheckedContinuation { continuation in
            let alert = UIAlertController(title: nil, message: message, preferredStyle: .alert)
            if canCancel {
                alert.addAction(UIAlertAction(title: "Cancel", style: .cancel) { _ in continuation.resume(returning: false) })
            }
            alert.addAction(UIAlertAction(title: "OK", style: .default) { _ in continuation.resume(returning: true) })
            present(alert, animated: true)
        }
    }
}
