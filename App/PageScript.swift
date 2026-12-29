import Foundation

/// Scripts the app adds to the site's pages.
///
/// `hideTapHijacker` runs in every page. The site lays an invisible full-screen link over the page that turns
/// the next tap into a pop-up. This hides that link so taps reach what you meant to press.
enum PageScript {
    /// The page turn, library, search and tablet controls, told which address the Home button opens.
    static func controls(home: URL, progress: String?) -> String? {
        // Controls uses the others, so it comes last.
        let scripts = ["Progress", "UI", "PageFlip", "Library", "Search", "Controls"].compactMap(file)
        guard scripts.count == 6, let address = quoted(home.absoluteString), let saved = quoted(progress ?? "{}") else { return nil }
        return "globalThis.comixHome = \(address);\nglobalThis.comixSavedProgress = \(saved);\n"
            + scripts.joined(separator: "\n")
    }

    private static func quoted(_ text: String) -> String? {
        (try? JSONEncoder().encode(text)).flatMap { String(data: $0, encoding: .utf8) }
    }

    static func file(_ name: String) -> String? {
        guard let url = Bundle.main.url(forResource: name, withExtension: "js") else { return nil }
        return try? String(contentsOf: url, encoding: .utf8)
    }

    static let hideTapHijacker = """
    (() => {
      const sweep = () => {
        for (const link of document.querySelectorAll('a[target="_blank"][style*="fixed"]')) {
          const box = link.getBoundingClientRect();
          const coversPage = box.width >= innerWidth * 0.9 && box.height >= innerHeight * 0.9;
          const isEmpty = !link.textContent.trim() && !link.querySelector('img, svg, video');
          if (coversPage && isEmpty) link.style.setProperty('display', 'none', 'important');
        }
      };
      let queued = false;
      new MutationObserver(() => {
        if (queued) return;
        queued = true;
        setTimeout(() => { queued = false; sweep(); }, 50);
      }).observe(document, { childList: true, subtree: true });
      sweep();
    })();
    """
}
