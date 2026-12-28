/// Runs in every page. The site lays an invisible full-screen link over the page that turns
/// the next tap into a pop-up. This hides that link so taps reach what you meant to press.
enum PageScript {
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
