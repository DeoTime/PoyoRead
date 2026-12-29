// Touch controls for the site, sized for a tablet.
//  - Browsing: a bar along the bottom (back, home, search, continue reading...).
//  - Reading:  swipe or tap the sides to turn the page (see PageFlip.js), or scroll.
//              Tap the middle to show or hide the bars.
// The reader bars press the site's own buttons, so its settings and progress keep working.
// If the site renames a button, only the matching control here disappears.
(() => {
  if (window.top !== window || document.getElementById('cw-controls')) return;

  const home = globalThis.comixHome || location.origin;
  const PROGRESS = 'comixwrap.progress', HINT = 'comixwrap.hintSeen';
  const MODE = 'comixwrap.readingMode', PAGE_SIZE = 'comixwrap.pageSize';
  const FIND_NEXT = '#cw-next';   // on a finished chapter's address: go on to the one after it
  const SIDE_ZONE = 0.24;     // share of the width at each side that turns the page
  const SMALLEST_PAGE = 0.5, SIZE_STEP = 0.1;   // 1 is a page that fits the screen
  const SCROLL_STEP = 0.85;   // share of the screen one tap scrolls in long-strip mode
  const TALLEST_PAGE = 2.6;   // height / width; taller images are webtoon strips, not pages

  const ui = globalThis.comixUI, join = globalThis.comixJoinProgress;
  const { ICONS, make, icon } = ui;

  // ---- Reading the site's page -------------------------------------------------------------
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const reader = () => $('.rpage');
  const siteButton = (pattern) => $$('.rpage-floatctl button, .rpage-floatctl a, .rpage-bottombar button')
    .find((el) => pattern.test(el.getAttribute('aria-label') || ''));
  const site = {
    title: () => siteButton(/^manga page$/i),
    chapters: () => $('.rpage-floatctl__chap') || siteButton(/^chapter list$/i),
    prev: () => siteButton(/^previous chapter$/i),
    next: () => siteButton(/^next chapter$/i),
    settings: () => siteButton(/^settings$/i),
    auto: () => siteButton(/auto-/i),
    stretch: () => $('.rpage-bottombar__settings'),
    smaller: () => siteButton(/^(shrink image|zoom out)$/i),
    larger: () => siteButton(/^(enlarge image|zoom in)$/i),
  };
  const isPlaying = () => !!site.auto() && !/^start/i.test(site.auto().getAttribute('aria-label'));
  const segments = () => $$('.rpage-progress__seg');
  const currentPage = (all = segments()) => all.findIndex((el) => el.classList.contains('is-active')) + 1;
  const isStrip = () => !!$('.rpage-main--long-strip');
  const panelOpen = () => !switching && !!$('.rpage-modal');
  const store = {
    get(area, key) { try { return JSON.parse(area.getItem(key)); } catch { return null; } },
    set(area, key, value) { try { area.setItem(key, JSON.stringify(value)); } catch { /* storage full or off */ } },
  };

  // ---- Remembering where you were ----------------------------------------------------------
  // The site's pages and the saved chapters can't see each other's storage, so the app keeps a copy
  // for both and hands it to every page. Progress.js describes the record and joins the copies.
  let progress = (() => {
    const saved = store.get(localStorage, PROGRESS) || {};
    try { return join(saved, JSON.parse(globalThis.comixSavedProgress || '{}')); } catch { return saved; }
  })();
  globalThis.comixProgressChanged = (saved) => {
    progress = join(progress, saved);
    store.set(localStorage, PROGRESS, progress);
    library?.changed();
    syncSoon();
  };
  const placeOf = (path) => {
    const [, , title, chapter = ''] = path.split('/');
    return { title, number: (chapter.match(/chapter-([\d.-]+)$/)?.[1] || chapter).replace('-', '.') };
  };
  // The site names the next chapter in its page data, and Offline.js does the same.
  const nextPath = () => {
    try {
      const data = JSON.parse($('#syncData').textContent);
      const isHere = String(data.number) === placeOf(location.pathname).number;
      return isHere && data.next_chapter_url ? new URL(data.next_chapter_url, location.href).pathname : undefined;
    } catch { return undefined; }
  };
  // Copies are compared by time, so it must never go back, even if the iPad's clock does.
  const laterThan = (known) => Math.max(Date.now(), (known?.at || 0) + 1);
  let lastPlace = '';   // what this page saved last, so that only reading on puts a removed title back
  const saveProgress = (page, total) => {
    const { title, number } = placeOf(location.pathname);
    const known = progress[title], isSame = known?.path === location.pathname;
    const old = known?.chapters[number], next = nextPath() || (isSame ? known.next : undefined);
    const place = [location.pathname, page, total, nextPath()].join();
    if (place === lastPlace) return;
    lastPlace = place;
    if (isSame && old?.[0] === page && old[1] === total && known.next === next) return;
    const finished = page >= total || !!old?.[2];
    progress[title] = {
      ...known, at: laterThan(known), path: location.pathname, next, chapters: { ...known?.chapters, [number]: [page, total, finished] },
      info: infos[title] || known?.info,
    };
    keepProgress();
  };
  const keepProgress = () => {
    store.set(localStorage, PROGRESS, progress);
    globalThis.webkit?.messageHandlers?.comixProgress?.postMessage(JSON.stringify(progress));
  };
  const leaving = new Set();   // titles just taken off the list, while that can still be undone
  const reading = {
    all: () => Object.entries(progress).filter(([title, entry]) => entry.path && !leaving.has(title)).sort((a, b) => b[1].at - a[1].at),
    get: (title) => progress[title],
    remove(title, text, onChange) {
      const before = progress[title].at;
      leaving.add(title);
      ui.undo.offer(text, () => {
        leaving.delete(title);
        // Reading on in the meantime puts it back on the list.
        if (progress[title]?.at === before) {
          const at = laterThan(progress[title]);
          progress[title] = { at, removedAt: at, chapters: {}, info: progress[title].info };
          keepProgress();
        }
        onChange();
      }, () => { leaving.delete(title); onChange(); });
      onChange();
    },
  };

  // Name, type, cover and newest chapter of a title, from the data the site puts in its pages.
  const infos = {};
  const readInfo = (json, title) => {
    try {
      const found = Object.values(JSON.parse(json).queries).find((item) => item?.url === `/title/${title}`);
      return found && {
        title: found.title, type: found.type, cover: found.poster?.medium || found.poster?.large, latest: found.latestChapter, checked: Date.now(),
      };
    } catch { return null; }
  };
  const titleInfo = async (title, again = false) => {
    if (!again && (infos[title] || progress[title]?.info)) return infos[title] || progress[title].info;
    let info = again ? null : readInfo($('#initial-data')?.textContent, title);
    if (!info) {
      try {
        const html = await (await fetch(`/title/${title}`)).text();
        info = readInfo(new DOMParser().parseFromString(html, 'text/html').querySelector('#initial-data')?.textContent, title);
      } catch { /* offline */ }
    }
    if (!info) return null;
    // A saved copy knows less than the site, so keep what was already known.
    if (downloads.isOffline()) info = { ...info, checked: 0, ...progress[title]?.info };
    infos[title] = info;
    if (progress[title]?.path) { progress[title].info = info; keepProgress(); }
    return info;
  };

  // ---- Building the bars -------------------------------------------------------------------
  const button = (name, label, onPress, className = '') => {
    const el = make('button', { type: 'button', className }, icon(name), make('span', { textContent: label }));
    el.setAttribute('aria-label', label);
    el.addEventListener('click', onPress);
    return el;
  };
  const setButton = (el, name, label) => {
    if (el.getAttribute('aria-label') === label) return;
    el.setAttribute('aria-label', label);
    el.lastChild.textContent = label;
    $('path', el).setAttribute('d', ICONS[name]);
  };

  const css = `
    :host { all: initial; }
    * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
    .bar { position: fixed; left: 0; right: 0; z-index: 2147483000; display: flex; align-items: center;
      justify-content: center; gap: 4px; background: #181d1f; color: #e6ecee; user-select: none; -webkit-user-select: none;
      font: 500 12px/1.2 -apple-system, system-ui, sans-serif; touch-action: manipulation; }
    .bar[hidden], button[hidden], .pages[hidden], .toast[hidden] { display: none; }
    .top { top: 0; border-bottom: 1px solid #2f383b; padding: 4px 12px; }
    .bottom { bottom: 0; border-top: 1px solid #2f383b; padding: 4px 12px calc(4px + env(safe-area-inset-bottom)); }
    .reading { transition: transform .2s ease-out, visibility .2s; }
    .top.away { transform: translateY(-100%); visibility: hidden; }
    .bottom.away { transform: translateY(100%); visibility: hidden; }
    button { all: unset; box-sizing: border-box; display: flex; flex-direction: column; align-items: center; justify-content: center;
      gap: 4px; min-width: 64px; height: 56px; padding: 0 8px; border-radius: 12px; cursor: pointer; white-space: nowrap; }
    button:active { background: #2f383b; }
    @media (max-width: 560px) { .spare { display: none; } .browsing button { min-width: 0; flex: 1; padding: 0 2px; } }
    button:focus-visible { outline: 2px solid #62e6fa; outline-offset: -2px; }
    button:disabled { opacity: .35; pointer-events: none; }
    button.on { color: #62e6fa; }
    svg { width: 24px; height: 24px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
    .browsing button { flex: 1 1 0; max-width: 112px; min-width: 0; }
    .chapter { flex-direction: row; gap: 8px; font-size: 16px; font-weight: 600; padding: 0 16px; }
    .space { flex: 1; }
    .pages { flex: 1; display: flex; align-items: center; gap: 12px; min-width: 0; padding: 0 8px; }
    .count { font-size: 15px; font-variant-numeric: tabular-nums; min-width: 76px; text-align: center; }
    input { flex: 1; min-width: 0; height: 56px; margin: 0; background: none; -webkit-appearance: none; appearance: none; }
    input::-webkit-slider-runnable-track { height: 6px; border-radius: 3px; background: #435055; }
    input::-webkit-slider-thumb { -webkit-appearance: none; width: 30px; height: 30px; margin-top: -12px; border-radius: 50%; background: #62e6fa; }
    .toast { position: fixed; z-index: 2147483001; left: 50%; top: 50%; transform: translate(-50%, -50%); max-width: min(440px, 86vw);
      padding: 20px 24px; border-radius: 16px; background: #181d1f; color: #e6ecee; text-align: center; pointer-events: none;
      font: 500 17px/1.45 -apple-system, system-ui, sans-serif; box-shadow: 0 8px 32px rgb(0 0 0 / .5); }
    @media (max-width: 719px) {
      .size { display: none; }
      .bar { gap: 0; padding-left: 4px; padding-right: 4px; }
      button { min-width: 48px; padding: 0 4px; font-size: 11px; }
      .chapter { font-size: 14px; }
      .count { min-width: 60px; font-size: 13px; }
    }
    @media (prefers-reduced-motion: reduce) { .reading { transition: none; } }
  `;

  // Changes to the site's own page.
  const pageCss = `
    /* Ads, share buttons, install prompt, comments and reviews. */
    .home-banner, a[rel~="sponsored"], a[href*="utm_source=comix"], .share-block, .pwa-banner-group,
    .panel:has(ul.comments), .mdisc, .rvx, .mpage__reviews-chip, .rpage-cmpanel { display: none !important; }

    /* End of a chapter: only the site's own next button, which already names the next chapter. */
    .rpage-chap-ending > :not(.rpage-chap-ending__nav), .rpage-chap-ending__nav-btn:not(:last-child),
    :is(.rpage-strip-comments, .rpage-view--comments) > :not(.rpage-chap-ending) { display: none !important; }
    .rpage-chap-ending { width: 100% !important; max-width: 640px !important; margin: 0 auto !important; padding: 72px 24px 120px !important; }
    .rpage-chap-ending__nav { display: block !important; margin: 0 !important; }
    .rpage-chap-ending__nav-btn { display: flex !important; align-items: center; justify-content: center; gap: 12px;
      width: 100% !important; height: 104px !important; border: 0 !important; border-radius: 20px !important;
      background: #62e6fa !important; color: #10191b !important; font-size: 26px !important; font-weight: 700 !important; }
    .rpage-chap-ending__nav-btn * { color: inherit !important; font: inherit !important; }
    .rpage-chap-ending__nav-btn:active { background: #3fcbe0 !important; }
    .rpage-chap-ending__nav-btn:disabled { pointer-events: none !important; background: #2f383b !important; color: #b9c4c7 !important; opacity: 1 !important; }
    .rpage-chap-ending__nav-btn:disabled > * { display: none !important; }
    .rpage-chap-ending__nav-btn:disabled::after { content: "You're all caught up"; }
    html[data-offline] .rpage-chap-ending__nav-btn::after { content: none; }
    .rpage-view--comments { display: flex !important; align-items: center; justify-content: center; }

    /* Room for the browsing bar, no mouse controls while reading, and larger panels. */
    html.cw-browsing body { padding-bottom: calc(66px + env(safe-area-inset-bottom)) !important; }
    html.cw-reading :is(.rpage-floatctl, .rpage-hoverzone, .rpage-bottombar) { opacity: 0 !important; pointer-events: none !important; }
    html.cw-reading .rpage-floatctl *, html.cw-reading .rpage-bottombar * { pointer-events: none !important; }
    html.cw-reading .rpage-progress { display: none !important; }
    html.cw-reading .rpage-swiper { touch-action: none !important; }

    /* Pages smaller than the screen. Saved chapters have no zoom container around the page. */
    html.cw-small .rpage-swiper .rpage-zoom-container, html.cw-small[data-offline] .rpage-swiper .rpage-page { transform: scale(var(--cw-size)); }

    /* Chapter catalogue. */
    .rpage-modal--chaplist :has(> .rpage-chaplist__body) { display: flex !important; flex-direction: column; width: min(94vw, 780px) !important;
      max-width: none !important; height: min(88vh, 1100px) !important; max-height: none !important; border-radius: 24px !important; }
    html[data-offline] .rpage-modal--chaplist :has(> .rpage-chaplist__body) { height: auto !important; padding-bottom: 8px; }
    .rpage-modal--chaplist .rpage-modal__head { font-size: 22px !important; padding: 16px 16px 8px 24px !important; }
    .rpage-chaplist__toolbar { padding: 8px 24px !important; gap: 12px !important; }
    .rpage-chaplist__toolbar :is(input, button) { min-height: 48px !important; font-size: 16px !important; }
    .rpage-chaplist__lock { margin: 0 !important; padding: 0 24px !important; }
    .rpage-chaplist__body { flex: 1 1 auto !important; min-height: 0 !important; max-height: none !important; height: auto !important;
      overflow-y: auto !important; padding: 8px 24px 16px !important; -webkit-overflow-scrolling: touch; }
    .rpage-chaplist__list { display: grid !important; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 10px !important; }
    .rpage-chaplist__sort, .rpage-chaplist__search { height: auto !important; min-height: 48px !important; }
    .rpage-chaplist__sort { align-items: center; }
    .rpage-chaplist__item { position: relative; width: 100% !important; height: 100% !important; min-height: 76px !important; margin: 0 !important; padding: 12px 104px 12px 16px !important;
      border: 0 !important; border-radius: 14px !important; background: #2b3336 !important; text-align: left; }
    .rpage-chaplist__item:active { background: #38434a !important; }
    .rpage-chaplist__item.is-active { background: #214a53 !important; box-shadow: inset 0 0 0 2px #62e6fa !important; }
    .rpage-chaplist__line1 { font-size: 17px !important; line-height: 1.35 !important; flex-wrap: wrap !important; }
    .rpage-chaplist__line1 * { white-space: normal !important; }
    .rpage-chaplist__line2 { font-size: 13px !important; margin-top: 4px; }
    .rpage-chaplist__foot :is(button, a) { min-width: 48px !important; min-height: 48px !important; font-size: 16px !important; }
    [data-cw-progress]::after { content: attr(data-cw-progress); padding: 5px 10px; border-radius: 999px; background: #435055; color: #e6ecee;
      font: 600 12px/1.2 -apple-system, system-ui, sans-serif; white-space: nowrap; }
    [data-cw-progress="Read"]::after { background: #62e6fa; color: #10191b; }
    .rpage-chaplist__item[data-cw-progress]::after { position: absolute; right: 14px; top: 50%; transform: translateY(-50%); }
    .rpage-chaplist__item[data-cw-progress="Read"] > * { opacity: .6; }
    .mchap-row__primary[data-cw-progress]::after { margin-left: 12px; }

    .mchap-item, .mchap-toolbar { position: relative; }
    .cw-save { min-width: 96px; min-height: 44px; padding: 0 14px; margin-left: 8px; border: 0; border-radius: 12px; background: #2b3336; color: #62e6fa;
      font: 600 14px -apple-system, system-ui, sans-serif; white-space: nowrap; cursor: pointer; flex: none; }
    .cw-save:disabled { color: #a9b5b9; cursor: default; }

    html.cw-switching .rpage-modal { visibility: hidden !important; }
    html.cw-reading :is(.rpage-modal__close, .rpage-numinput__btn) { min-width: 48px !important; min-height: 48px !important; }
    html.cw-reading :is(.rpage-dir2__btn, .rpage-opt, .rpage-chaplist__lock) { min-height: 52px !important; }
  `;

  let timer = 0;
  const syncSoon = () => { if (!timer) timer = setTimeout(() => { timer = 0; sync(); }, 120); };
  const go = (path) => { location.href = home + path; };
  const press = (name) => () => { site[name]()?.click(); syncSoon(); };

  // The site moves 5% per press in long-strip mode, which takes too many taps, so press twice.
  // It ignores a second press that arrives before the first has been drawn.
  const resize = (name) => () => {
    if (changesPageSize(name)) return setPageSize(pageSize + (name === 'larger' ? SIZE_STEP : -SIZE_STEP));
    press(name)();
    if (isStrip()) setTimeout(press(name), 60);
  };

  // Browsing bar
  const continueButton = button('book', 'Continue', () => {
    const [last] = reading.all();
    if (last) library.readOn(last);
  });
  const downloads = globalThis.comixDownloads({ ui, onChange: () => { library?.changed(); syncSoon(); } });
  const library = globalThis.comixLibrary({ ui, reading, placeOf, titleInfo, go, downloads });
  const search = globalThis.comixSearch({ ui, store, go });
  const browsing = make('nav', { className: 'bar bottom browsing' },
    button('back', 'Back', () => history.back()),
    button('forward', 'Forward', () => history.forward(), 'spare'),
    button('home', 'Home', () => go('/')),
    button('browse', 'Browse', () => go('/browse')),
    button('search', 'Search', () => (downloads.isOffline() ? go('/browse') : search.open())),
    button('library', 'Library', () => library.open()),
    continueButton,
    button('reload', 'Reload', () => location.reload(), 'spare'));

  // Reading bars
  const chapterLabel = make('span');
  const chapterButton = make('button', { type: 'button', className: 'chapter' }, icon('list'), chapterLabel);
  chapterButton.addEventListener('click', press('chapters'));
  const controls = {
    title: button('back', 'Title', press('title')),
    stretch: button('stretch', 'Stretch', press('stretch'), 'size'),
    smaller: button('smaller', 'Smaller', resize('smaller'), 'size'),
    larger: button('larger', 'Larger', resize('larger'), 'size'),
    settings: button('settings', 'Settings', press('settings')),
    prev: button('prev', 'Previous', press('prev')),
    next: button('next', 'Next', press('next')),
    auto: button('play', 'Auto', () => {
      const starting = /^start/i.test(site.auto()?.getAttribute('aria-label') || '');
      press('auto')();
      if (starting) showBars(false);
    }),
  };
  const flipButton = button('flip', 'Page flip', () => setMode(isStrip() ? 'flip' : 'scroll', true));
  const saveButton = button('save', 'Save', () => library.askToSave(location.pathname));
  const slider = make('input', { type: 'range', min: 1, step: 1 });
  slider.setAttribute('aria-label', 'Page');
  const count = make('span', { className: 'count' });
  const pages = make('div', { className: 'pages' }, slider, count);
  const top = make('div', { className: 'bar top reading' }, controls.title, chapterButton, make('span', { className: 'space' }),
    flipButton, controls.stretch, controls.smaller, controls.larger, saveButton, controls.settings);
  const bottom = make('div', { className: 'bar bottom reading' }, controls.prev, pages, controls.auto, controls.next);
  const toast = make('div', { className: 'toast', hidden: true });
  toast.setAttribute('role', 'status');

  const host = make('div', { id: 'cw-controls' });
  host.attachShadow({ mode: 'open' }).append(make('style', { textContent: css }), browsing, top, bottom, toast);

  const goPastEnd = () => {
    const next = site.next();
    // A second tap in a hurry should not skip a whole chapter. Nor should going on skip one that
    // isn't saved (see Offline.js): that takes the button, which says so.
    if (!next || next.disabled || next.dataset.skips || starting || Date.now() - leftAt < 1500) return;
    leftAt = Date.now();
    press('next')();
  };
  const flip = globalThis.comixPageFlip({
    layer: host.shadowRoot,
    sendKey: (key) => {
      for (const type of ['keydown', 'keyup']) {
        document.body.dispatchEvent(new KeyboardEvent(type, { key, code: key, bubbles: true, cancelable: true }));
      }
    },
    onPastEnd: goPastEnd,
  });

  // ---- Pages smaller than the screen -------------------------------------------------------
  // The site can shrink a long strip, but when turning pages it stops once the page fits the
  // screen. From there the app takes over, and hands back to the site's zoom above that size.
  let pageSize = Math.min(1, Math.max(SMALLEST_PAGE, Number(store.get(localStorage, PAGE_SIZE)) || 1));
  const changesPageSize = (name) => !isStrip() && !flip.isZoomed() && (name === 'smaller' || pageSize < 1);
  const showPageSize = () => {
    const root = document.documentElement;
    root.style.setProperty('--cw-size', pageSize);
    root.classList.toggle('cw-small', pageSize < 1);
  };
  const setPageSize = (size, isFinal = true) => {
    const rounded = Math.round(size * 100) / 100;
    pageSize = rounded > 0.97 ? 1 : Math.max(SMALLEST_PAGE, rounded);
    showPageSize();
    if (isFinal) store.set(localStorage, PAGE_SIZE, pageSize);
    syncSoon();
  };

  // Pinching in shrinks the page, and pinching out brings it back to the size of the screen.
  // Pinching out from there is the site's zoom.
  const pinch = (() => {
    const START = 10;   // pixels the fingers move before it is clear which way they are going
    const fingers = new Map();
    let from = null;
    const distance = () => {
      const [a, b] = [...fingers.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    const move = (event) => {
      if (!fingers.has(event.pointerId)) return;
      fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (!from || from.isSites) return;
      const change = fingers.size > 1 ? distance() - from.distance : 0;
      if (!from.isOurs && Math.abs(change) >= START) {
        if (change > 0 && from.size === 1) { from.isSites = true; return; }
        from.isOurs = true;
      }
      event.stopImmediatePropagation();   // or the site would zoom or slide the page as well
      if (from.isOurs && fingers.size > 1) setPageSize(from.size * distance() / from.distance, false);
    };
    return {
      onDown(event, isOnPage) {
        if (event.pointerType !== 'touch') return;
        if (event.isPrimary) { fingers.clear(); from = null; }
        if (!isOnPage) return;
        fingers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        if (fingers.size !== 2 || from || flip.isDragging() || flip.isZoomed() || !$('.swiper-slide-active .rpage-page')) return;
        from = { distance: Math.max(1, distance()), size: pageSize };
      },
      onMove: move,
      onEnd(event) {
        if (!fingers.delete(event.pointerId) || !from) return;
        if (!from.isSites && event.type === 'pointerup') flip.liftOutside(event);
        if (from.isOurs) setPageSize(pageSize);
        if (!fingers.size) from = null;
      },
    };
  })();

  // ---- Flipping or scrolling ---------------------------------------------------------------
  // The site calls this the reading direction and keeps it in its settings panel.
  let switching = false;
  const pause = (ms) => new Promise((done) => setTimeout(done, ms));
  const waitFor = async (find, ms = 1500) => {
    for (const end = Date.now() + ms; Date.now() < end; await pause(20)) {
      const found = find();
      if (found) return found;
    }
    return null;
  };
  const chooseDirection = async (name) => {
    if (switching || !site.settings()) return;
    switching = true;
    document.documentElement.classList.add('cw-switching');
    try {
      site.settings().click();
      const option = await waitFor(() => $$('.rpage-dir2__btn').find((el) => name.test(el.textContent)));
      option?.click();
      await pause(60);
      $('.rpage-modal__close')?.click();
      await waitFor(() => !$('.rpage-modal'));
    } finally {
      switching = false;
      document.documentElement.classList.remove('cw-switching');
      syncSoon();
    }
  };

  // Manga is bound on the right. Manhwa, manhua and western comics are bound on the left.
  // Korean and Chinese webtoons are one long strip cut into pieces, so they scroll unless told
  // otherwise. The choice is remembered separately for webtoons and for everything else.
  const titleType = async () => (await titleInfo(placeOf(location.pathname).title))?.type || 'manga';
  const kindOf = (type) => (/^man(hwa|hua)$/.test(type) ? 'webtoon' : 'pages');
  const setMode = async (mode, isChoice = false) => {
    const type = await titleType();
    if (isChoice) store.set(localStorage, MODE, { ...store.get(localStorage, MODE), [kindOf(type)]: mode });
    if (mode === 'scroll') return chooseDirection(/top to bottom/i);
    return chooseDirection(type === 'manga' ? /right to left/i : /left to right/i);
  };
  const wantedMode = async () => {
    const kind = kindOf(await titleType());
    return store.get(localStorage, MODE)?.[kind] || (kind === 'webtoon' ? 'scroll' : 'flip');
  };
  const looksLikePages = async () => {
    const shapes = () => $$('.rpage-page').slice(0, 12)
      .map((el) => el.style.aspectRatio.split('/').map(Number)).filter(([w, h]) => w && h).map(([w, h]) => h / w).sort((a, b) => a - b);
    const found = await waitFor(() => (shapes().length >= 3 ? shapes() : null)) || shapes();
    return !found.length || found[Math.floor(found.length / 2)] <= TALLEST_PAGE;
  };
  // Until this is done the page on screen is not yet the one you were on, so nothing is saved.
  // If going back to that page failed, saving starts again once you turn a page (unmoved is where it opened).
  let starting = false, leftAt = 0, unmoved = 0;
  const startChapter = async () => {
    const path = location.pathname;
    const isCurrent = () => location.pathname === path && !!reader();
    const loaded = () => !isCurrent() || segments().length;
    starting = true;
    unmoved = 0;
    try {
      if (!await waitFor(loaded, 8000)) {
        showBars(true);   // slow or broken, so offer the way out while waiting on
        await waitFor(loaded, Infinity);
      }
      if (!isCurrent()) return;
      if (location.hash === FIND_NEXT) {
        history.replaceState(history.state, '', path);
        const next = await waitFor(() => site.next(), 3000);
        if (next && !next.disabled && isCurrent()) {
          next.click();
          if (await waitFor(() => location.pathname !== path, 8000)) return;
        }
      }
      const wanted = await wantedMode();
      if (!isCurrent()) return;
      if (wanted === 'scroll' && !isStrip()) await setMode('scroll');
      if (wanted === 'flip' && isStrip() && await looksLikePages() && isCurrent()) await setMode('flip');
      const { title, number } = placeOf(path);
      const page = progress[title]?.chapters[number]?.[0], total = segments().length;
      // The chapter you were in reopens where you left it, even at its end. Other finished ones start again.
      if (page > 1 && (page < total || (page === total && progress[title].path === path)) && isCurrent()) {
        segments()[page - 1]?.click();
        if (!await waitFor(() => currentPage() === page, 2500)) unmoved = currentPage();
      }
    } finally {
      if (location.pathname === path) starting = false;
      syncSoon();
    }
  };

  // Shows what has been read in the catalogue and in the title page's chapter list.
  const markChapters = () => {
    const chapters = progress[placeOf(location.pathname).title]?.chapters || {};
    const mark = (el, number) => {
      const [page, total, finished] = chapters[number] || [];
      const label = !page ? null : finished ? 'Read' : `${page} / ${total}`;
      if (label === el.getAttribute('data-cw-progress')) return;
      if (label) el.setAttribute('data-cw-progress', label); else el.removeAttribute('data-cw-progress');
    };
    for (const el of $$('.rpage-chaplist__item')) mark(el, $('.rpage-chaplist__num', el)?.textContent.replace(/^Ch\.?\s*/i, '').trim());
    for (const el of $$('a.mchap-row__primary')) mark(el, placeOf(el.pathname).number);
  };

  // ---- Keeping the bars up to date ---------------------------------------------------------
  let barsShown = true, dragging = false, chapterPath = null, wasPanelOpen = false, openedLibrary = false;

  const showBars = (shown) => { barsShown = shown; sync(); };

  const sync = () => {
    if (!document.body || document.readyState === 'loading') return;
    if (!host.isConnected) document.documentElement.append(host);
    const isReading = !!reader();
    const root = document.documentElement;
    root.classList.toggle('cw-reading', isReading);
    root.classList.toggle('cw-browsing', !isReading);
    browsing.hidden = isReading;
    top.hidden = bottom.hidden = !isReading;
    if (!isReading) {
      chapterPath = null;
      continueButton.disabled = !reading.all().length;
      markChapters();
      library.sync();
      // Without a connection the only page to start from is the library.
      if (downloads.isOffline() && !openedLibrary && location.pathname === '/') { openedLibrary = true; library.open('saved'); }
      return;
    }

    if (chapterPath !== location.pathname) {
      chapterPath = location.pathname;
      lastPlace = '';
      // The art comes first. Only the very first chapter opens with the bars, along with the hint.
      barsShown = !store.get(localStorage, HINT);
      flip.cancel();
      startChapter().then(showHintOnce);
    }
    // Comments can still be opened by a keyboard shortcut or a remembered setting.
    $('.rpage-cmpanel.is-open .rpage-cmpanel__close')?.click();
    const covered = panelOpen();
    if (covered) { flip.cancel(); markChapters(); }
    // Leaving a panel goes straight back to the page, not to a screen full of bars.
    if (wasPanelOpen && !covered) barsShown = false;
    wasPanelOpen = covered;
    for (const bar of [top, bottom]) bar.classList.toggle('away', covered || !barsShown);

    for (const [name, el] of Object.entries(controls)) {
      const target = site[name]();
      el.hidden = !target;
      el.disabled = !!target?.disabled;
    }
    // Turning pages, the app can shrink them itself, also in saved chapters.
    showPageSize();
    if (!isStrip()) {
      controls.smaller.hidden = controls.larger.hidden = false;
      controls.smaller.disabled = changesPageSize('smaller') ? pageSize <= SMALLEST_PAGE : !!site.smaller()?.disabled;
      controls.larger.disabled = !changesPageSize('larger') && (site.larger()?.disabled ?? true);
    }
    const chapters = site.chapters();
    chapterButton.hidden = !chapters;
    const label = (chapters?.innerText || '').replace(/\s+/g, ' ').trim() || 'Chapters';
    if (chapterLabel.textContent !== label) chapterLabel.textContent = label;
    chapterButton.setAttribute('aria-label', `Chapter list, ${label}`);

    saveButton.hidden = !downloads.available || downloads.isOffline();
    const saved = downloads.get(location.pathname);
    setButton(saveButton, 'save', downloads.label(saved));
    saveButton.classList.toggle('on', saved?.status === 'done');
    flipButton.hidden = !site.settings();
    flipButton.classList.toggle('on', !isStrip());
    flipButton.setAttribute('aria-pressed', String(!isStrip()));
    controls.stretch.classList.toggle('on', site.stretch()?.getAttribute('aria-pressed') === 'true');
    const playing = isPlaying();
    setButton(controls.auto, playing ? 'pause' : 'play', playing ? 'Pause' : 'Auto');
    controls.auto.classList.toggle('on', playing);

    const all = segments();
    pages.hidden = all.length < 2;
    if (!all.length) return;
    const page = currentPage(all);
    if (!page) return;
    if (page !== unmoved) unmoved = 0;
    if (!starting && !unmoved) saveProgress(page, all.length);
    slider.max = all.length;
    slider.dir = reader().classList.contains('rpage--rtl') ? 'rtl' : 'ltr';
    if (!dragging) {
      slider.value = page;
      count.textContent = `${page} / ${all.length}`;
    }
  };


  slider.addEventListener('input', () => {
    dragging = true;
    count.textContent = `${slider.value} / ${slider.max}`;
  });
  slider.addEventListener('change', () => {
    dragging = false;
    segments()[slider.value - 1]?.click();
    syncSoon();
  });

  const showHintOnce = () => {
    if (store.get(localStorage, HINT)) return;
    store.set(localStorage, HINT, true);
    toast.textContent = isStrip()
      ? 'Scroll to read, or tap the sides to move. Tap the middle to show or hide the controls.'
      : 'Swipe to turn the page, or tap the sides. Tap the middle to show or hide the controls.';
    toast.hidden = false;
    setTimeout(() => { toast.hidden = true; }, 5000);
  };

  // ---- Tapping the page --------------------------------------------------------------------
  const turn = (direction) => {
    const main = $('.rpage-main');
    if (isStrip()) {
      if (direction > 0 && main.scrollTop + main.clientHeight >= main.scrollHeight - 4) return goPastEnd();
      const behavior = matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
      main.scrollBy({ top: direction * main.clientHeight * SCROLL_STEP, behavior });
    } else {
      flip.turnPage(direction);
    }
  };
  const isPageTap = (event) => event.target instanceof Element && !!event.target.closest('.rpage-main')
    && !event.target.closest('a, button, input, select, textarea, label, [role="button"]') && !panelOpen();
  // A swipe may also start on the large next button, which should then not count as pressed.
  const isNextButton = (event) => event.target instanceof Element && !!event.target.closest('.rpage-chap-ending__nav-btn');

  addEventListener('click', (event) => {
    const isPage = isPageTap(event);
    if (!isPage && !(isNextButton(event) && flip.ignoresClick())) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    if (flip.ignoresClick()) return;
    const x = event.clientX / innerWidth;
    if (x < SIDE_ZONE) turn(-1);
    else if (x > 1 - SIDE_ZONE) turn(1);
    else return showBars(!barsShown);
    showBars(false);
  }, true);
  addEventListener('dblclick', (event) => { if (isPageTap(event)) event.stopImmediatePropagation(); }, true);

  addEventListener('pointerdown', (event) => {
    pinch.onDown(event, isPageTap(event));
    flip.onDown(event, isPageTap(event) || isNextButton(event));
  }, true);
  addEventListener('pointermove', (event) => {
    pinch.onMove(event);
    flip.onMove(event);
    if (flip.isDragging() && barsShown) showBars(false);
  }, true);
  for (const type of ['pointerup', 'pointercancel']) addEventListener(type, (event) => { pinch.onEnd(event); flip.onEnd(event); }, true);
  addEventListener('touchmove', (event) => {
    if (!flip.isDragging()) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, { capture: true, passive: false });

  // Arrow keys on a real keyboard turn the page too.
  addEventListener('keydown', (event) => {
    const direction = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!direction || !event.isTrusted || !reader() || isStrip() || panelOpen()) return;
    if (event.target instanceof Element && event.target.closest('input, textarea, select')) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    turn(direction);
  }, true);

  // The site's own search box opens the app's search instead.
  addEventListener('focusin', (event) => {
    if (!(event.target instanceof Element) || !event.target.matches('input[placeholder^="Search titles"]')) return;
    event.target.blur();
    search.open();
  }, true);

  // Reading on by scrolling puts the bars away, however slowly it is done. Auto scrolling doesn't,
  // because the bars are then up to reach Pause.
  let scrolledFrom = 0;
  addEventListener('scroll', (event) => {
    const el = event.target;
    if (!(el instanceof Element) || !el.classList.contains('rpage-main')) return;
    if (!barsShown || el.scrollTop < scrolledFrom || isPlaying()) scrolledFrom = el.scrollTop;
    else if (el.scrollTop - scrolledFrom > 24 && !dragging) barsShown = false;
    syncSoon();
  }, { capture: true, passive: true });

  new MutationObserver(syncSoon).observe(document, {
    childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'aria-label', 'aria-pressed', 'disabled'],
  });
  addEventListener('popstate', syncSoon);
  addEventListener('pageshow', (event) => { if (event.persisted) downloads.refresh(); syncSoon(); });

  // Added before the page draws, so ads never flash up. iPadOS before 16.4 needs a style element.
  try {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(pageCss);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  } catch {
    const addStyle = () => document.documentElement.append(make('style', { textContent: pageCss }));
    if (document.documentElement) addStyle(); else addEventListener('DOMContentLoaded', addStyle, { once: true });
  }
  addEventListener('DOMContentLoaded', syncSoon);
  sync();
})();
