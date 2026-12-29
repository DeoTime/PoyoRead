// Runs in a second, hidden web view when a chapter is being saved. It steps through the chapter
// in the site's own reader and reports the address of every page image. Downloads.swift saves them.
// comixSearchFor says what is wanted: { id, pages, next }.
(async () => {
  const send = (message) => webkit.messageHandlers.comixPages.postMessage(JSON.stringify({ id: globalThis.comixSearchFor.id, path, ...message }));
  const path = location.pathname;
  const pause = (ms) => new Promise((done) => setTimeout(done, ms));
  // Counts its own steps, not the clock, which runs on while iPadOS has the app paused.
  const waitFor = async (find, ms, problem) => {
    for (let left = ms; left > 0; left -= 40, await pause(40)) {
      const found = find();
      if (found) return found;
    }
    throw new Error(problem);
  };
  const steps = () => [...document.querySelectorAll('.rpage-progress__seg')];
  const found = new Map();
  const collect = () => {
    for (const page of document.querySelectorAll('.rpage-page[data-page]')) {
      const src = page.querySelector('img.rpage-page__img')?.src;
      if (src) found.set(Number(page.dataset.page), { url: src, shape: page.style.aspectRatio });
    }
  };
  const findPages = async () => {
    const total = steps().length;
    for (let number = 1; number <= total; number++) {
      collect();
      if (found.has(number)) continue;
      steps()[number - 1].click();
      await waitFor(() => { collect(); return found.has(number); }, 10000, `Page ${number} did not load`);
    }
    return Array.from({ length: total }, (_, i) => found.get(i + 1));
  };

  // The site puts the next chapter's address in its page data. If that is missing, its button leads there.
  const findNext = async () => {
    const number = path.match(/chapter-([\d.-]+)$/)?.[1].replace('-', '.');
    const address = await waitFor(() => {
      try {
        const data = JSON.parse(document.getElementById('syncData').textContent);
        return String(data.number) === number && data.next_chapter_url;
      } catch { return null; }
    }, 3000, '').catch(() => null);
    if (address) return { next: new URL(address, location.origin).pathname };
    const button = [...document.querySelectorAll('.rpage-floatctl button, .rpage-floatctl a')]
      .find((el) => /^next chapter$/i.test(el.getAttribute('aria-label') || ''));
    if (button?.disabled) return { isLast: true };
    if (!button || !globalThis.comixSearchFor.next) return {};
    button.click();
    return { next: await waitFor(() => location.pathname !== path && location.pathname, 10000, '').catch(() => null) };
  };

  try {
    await waitFor(() => steps().length, 30000, 'The chapter did not open');
    // One page that won't load should not keep the chapters after this one from being saved.
    let pages, problem;
    if (globalThis.comixSearchFor.pages) try { pages = await findPages(); } catch (error) { problem = error.message; }

    let info = {};
    try { info = Object.values(JSON.parse(document.getElementById('initial-data').textContent).queries).find((item) => item?.poster) || {}; } catch { /* no details */ }
    const cover = info.poster?.medium || info.poster?.large;

    send({ name: info.title, type: info.type, cover: cover && new URL(cover, location.origin).href, pages, problem, ...await findNext() });
  } catch (error) {
    send({ problem: error.message });
  }
})();
