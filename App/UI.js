// Building blocks shared by the bars, the library and the search screen.
globalThis.comixUI = (() => {
  const ICONS = {
    back: 'M15 5l-7 7 7 7', forward: 'M9 5l7 7-7 7', reload: 'M20 11a8 8 0 1 0-2.3 6.3M20 5v6h-6',
    home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z', browse: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
    search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5', book: 'M12 6c-2-2-5-2-8-2v14c3 0 6 0 8 2 2-2 5-2 8-2V4c-3 0-6 0-8 2zM12 6v14',
    list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01',
    flip: 'M12 5v15M12 5c-2-1.5-5-2-8-2v15c3 0 6 .5 8 2 2-1.5 5-2 8-2v-6M12 5c1.5-1.5 4-3 7-3v9c-3 0-5.5 1-7 3',
    settings: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4', stretch: 'M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4',
    smaller: 'M5 12h14', larger: 'M5 12h14M12 5v14', play: 'M7 4l13 8-13 8z', pause: 'M8 5v14M16 5v14',
    library: 'M5 4v16M9 4v16M13 5l5 15M3 20h18', save: 'M12 4v11M7 11l5 5 5-5M5 20h14', close: 'M6 6l12 12M18 6L6 18',
    prev: 'M18 5l-8 7 8 7zM6 5v14', next: 'M6 5l8 7-8 7zM18 5v14',
  };
  const SVG = 'http://www.w3.org/2000/svg';
  const make = (tag, props = {}, ...children) => {
    const el = Object.assign(document.createElement(tag), props);
    el.append(...children);
    return el;
  };
  const icon = (name) => {
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    const path = document.createElementNS(SVG, 'path');
    path.setAttribute('d', ICONS[name]);
    svg.append(path);
    return svg;
  };

  const cardCss = `
    * { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
    [hidden] { display: none !important; }
    h2, h3, p { margin: 0; }
    h2, h3, p, button, input, select, span, strong { font-family: -apple-system, system-ui, sans-serif; }
    h2 { font-size: 22px; font-weight: 700; color: #f2f6f7; }
    button { all: unset; box-sizing: border-box; cursor: pointer; font-family: -apple-system, system-ui, sans-serif; }
    button:focus-visible, select:focus-visible { outline: 2px solid #62e6fa; outline-offset: 2px; }
    .plain { min-height: 48px; padding: 0 12px; display: inline-flex; align-items: center; color: #62e6fa; font-size: 16px; font-weight: 600; }
    .danger { color: #ff9d8f; }
    .card { display: flex; flex-direction: column; gap: 4px; min-width: 0; color: #e6ecee; }
    .card:active .cover { opacity: .7; }
    .cross { display: flex; align-items: center; justify-content: center; width: 28px; height: 28px; border-radius: 50%; background: #ff9d8f; color: #2a0f0a; }
    .cross svg { width: 16px; height: 16px; stroke-width: 2.6; }
    .cover .cross { position: absolute; right: 8px; top: 8px; width: 40px; height: 40px; }
    .cover .cross svg { width: 22px; height: 22px; }
    .cover { position: relative; aspect-ratio: 2 / 3; border-radius: 12px; overflow: hidden; background: #2b3336; margin-bottom: 6px; }
    .cover img { width: 100%; height: 100%; object-fit: cover; display: block; }
    .badge { position: absolute; right: 8px; top: 8px; padding: 5px 9px; border-radius: 999px; background: #62e6fa; color: #10191b; font-size: 12px; font-weight: 700; }
    .track { position: absolute; left: 0; right: 0; bottom: 0; height: 5px; background: rgb(0 0 0 / .6); }
    .track i { display: block; height: 100%; background: #62e6fa; }
    .card strong { font-size: 15px; line-height: 1.3; font-weight: 600; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
    .meta { font-size: 13px; line-height: 1.35; color: #a9b5b9; }
  `;
  // In a list being edited, the whole item removes it and carries a cross.
  const cross = () => make('span', { className: 'cross' }, icon('close'));
  const card = ({ title, cover, lines, badge, done, removes, onPress }) => {
    const box = make('div', { className: 'cover' });
    if (cover) {
      const img = make('img', { src: cover, alt: '', loading: 'lazy' });
      img.addEventListener('error', () => img.remove());
      box.append(img);
    }
    if (removes) box.append(cross());
    else if (badge) box.append(make('span', { className: 'badge', textContent: badge }));
    if (done !== undefined) {
      const bar = make('i');
      bar.style.width = `${Math.round(done * 100)}%`;
      box.append(make('div', { className: 'track' }, bar));
    }
    const el = make('button', { type: 'button', className: 'card' }, box, make('strong', { textContent: title }),
      ...lines.filter(Boolean).map((text) => make('span', { className: 'meta', textContent: text })));
    el.addEventListener('click', onPress);
    return el;
  };

  // A row of choices, one of which is on.
  const chips = (label, options, onChoose) => {
    const buttons = options.map(([value, text]) => {
      const el = make('button', { type: 'button', className: 'chip', textContent: text });
      el.addEventListener('click', () => { choose(value); onChoose(value); });
      return [value, el];
    });
    const choose = (value) => { for (const [v, el] of buttons) el.setAttribute('aria-pressed', String(v === value)); };
    choose(options[0][0]);
    const group = make('div', { className: 'chips' }, ...buttons.map(([, el]) => el));
    group.setAttribute('role', 'group');
    group.setAttribute('aria-label', label);
    return Object.assign(group, { choose });
  };

  const sheetCss = `${cardCss}
    :host { all: initial; }
    .back { position: fixed; inset: 0; z-index: 2147483100; display: flex; align-items: center; justify-content: center; background: rgb(0 0 0 / .6); }
    .sheet { display: flex; flex-direction: column; width: 100%; height: 100%; background: #181d1f; color: #e6ecee; }
    .small .sheet { width: min(92vw, 420px); height: auto; max-height: 88vh; border-radius: 24px; }
    .head { display: flex; align-items: center; gap: 4px; padding: 12px 12px 4px 24px; }
    .head h2 { flex: 1; }
    .close { width: 48px; height: 48px; display: flex; align-items: center; justify-content: center; }
    svg { width: 24px; height: 24px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
    .body { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; -webkit-overflow-scrolling: touch;
      padding: 8px 24px calc(32px + env(safe-area-inset-bottom)); }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(148px, 1fr)); gap: 24px 16px; margin-top: 16px; transition: opacity .15s; }
    .grid.stale { opacity: .45; }
    .note { padding: 16px 0 0; font-size: 16px; line-height: 1.45; color: #a9b5b9; }
    .note:empty { display: none; }
    .chips { display: flex; flex-wrap: wrap; gap: 8px; }
    .chip { min-height: 48px; padding: 0 18px; display: inline-flex; align-items: center; gap: 10px; border-radius: 24px; background: #2b3336; font-size: 16px; }
    .chip[aria-pressed="true"] { background: #62e6fa; color: #10191b; font-weight: 600; }
    .chip:active { opacity: .7; }
    .search { display: flex; align-items: center; gap: 12px; height: 60px; padding: 0 20px; border-radius: 16px; background: #2b3336; }
    .search:focus-within { box-shadow: 0 0 0 2px #62e6fa; }
    .search input { all: unset; flex: 1; min-width: 0; height: 100%; font: 400 20px -apple-system, system-ui, sans-serif; color: #f2f6f7; }
    .search input::placeholder { color: #a9b5b9; }
    .search input::-webkit-search-cancel-button { filter: invert(1); }
    .filters { display: flex; flex-wrap: wrap; gap: 8px; margin: 16px 0; }
    select { appearance: none; -webkit-appearance: none; height: 48px; padding: 0 18px; border: 0; border-radius: 24px; background: #2b3336; color: #e6ecee; font-size: 16px; }
    .saved { display: grid; grid-template-columns: 88px 1fr; gap: 20px; align-items: start; padding: 20px 0; border-bottom: 1px solid #2f383b; }
    .saved header { display: flex; align-items: center; gap: 12px; min-height: 48px; margin-bottom: 8px; }
    .saved h3 { font-size: 18px; }
    .saved .danger { margin-left: auto; }
    .saved .meta, .saved .danger { white-space: nowrap; }
    .report { display: flex; align-items: center; gap: 16px; margin-top: 16px; padding: 8px 8px 8px 20px; border-radius: 16px; background: #2b3336; font-size: 16px; line-height: 1.4; }
    .report p { flex: 1; }
    .report + .saved { margin-top: 8px; }
    .chapter { min-height: 56px; }
    .chapter span:not(.cross) { color: #a9b5b9; font-size: 13px; }
    .chapter.failed span:not(.cross) { color: #ff9d8f; }
    .chapter.removes { padding-right: 14px; }
    .note + .option { margin-top: 16px; }
    .option { display: flex; align-items: center; width: 100%; min-height: 56px; font-size: 18px; border-top: 1px solid #2f383b; }
  `;
  // A full-screen page over the site, or a small dialog.
  const sheet = (title, { small = false, onClose } = {}) => {
    const host = make('div', { className: 'cw-sheet' });
    const close = () => { host.remove(); onClose?.(); };
    const shut = make('button', { type: 'button', className: 'close' }, icon('close'));
    shut.setAttribute('aria-label', 'Close');
    shut.addEventListener('click', close);
    const head = make('div', { className: 'head' }, make('h2', { textContent: title }));
    const body = make('div', { className: 'body' });
    const panel = make('div', { className: 'sheet' }, head, body);
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-modal', 'true');
    panel.setAttribute('aria-label', title);
    const back = make('div', { className: `back ${small ? 'small' : ''}` }, panel);
    back.addEventListener('click', (event) => { if (event.target === back) close(); });
    back.addEventListener('keydown', (event) => { if (event.key === 'Escape') close(); });
    host.attachShadow({ mode: 'open' }).append(make('style', { textContent: sheetCss }), back);
    return {
      head, body, close,
      isOpen: () => host.isConnected,
      open: () => { if (!shut.isConnected) head.append(shut); document.documentElement.append(host); },
    };
  };

  // A question to answer before something that can't be undone.
  const confirm = ({ title, text, yes, no, onYes }) => {
    const box = sheet(title, { small: true });
    const option = (label, onPress, className = '') => {
      const el = make('button', { type: 'button', className: `option ${className}`, textContent: label });
      el.addEventListener('click', () => { box.close(); onPress?.(); });
      return el;
    };
    box.body.append(make('p', { className: 'note', textContent: text }), option(yes, onYes, 'danger'), option(no));
    box.open();
  };

  // Says what was just removed and offers it back. Nothing is really removed until the offer ends.
  // Removing more in the meantime adds to the offer, and Undo brings all of it back.
  const undo = (() => {
    const SECONDS = 7;
    const host = make('div', { className: 'cw-undo' });
    const text = make('span');
    text.setAttribute('role', 'status');
    const button = make('button', { type: 'button', className: 'plain', textContent: 'Undo' });
    host.attachShadow({ mode: 'open' }).append(make('style', { textContent: `${cardCss}
      :host { all: initial; }
      .undo { position: fixed; z-index: 2147483200; left: 50%; bottom: calc(82px + env(safe-area-inset-bottom)); transform: translateX(-50%);
        display: flex; align-items: center; gap: 8px; width: max-content; max-width: min(92vw, 560px); padding: 6px 8px 6px 20px;
        border-radius: 16px; background: #e6ecee; color: #181d1f; font-size: 16px; line-height: 1.35; box-shadow: 0 8px 24px rgb(0 0 0 / .45); }
      .undo .plain { flex: none; color: #0b5563; }
      .undo button:focus-visible { outline-color: #0b5563; }` }), make('div', { className: 'undo' }, text, button));
    let offered = [], timer = 0;
    const show = () => {
      if (!offered.length) { clearTimeout(timer); host.remove(); return; }
      text.textContent = offered.length === 1 ? offered[0].message : `${offered.length} removed`;
      if (!host.isConnected) document.documentElement.append(host);
    };
    const settle = (putBack) => {
      const settled = offered;
      offered = [];
      show();
      for (const { commit, restore } of settled) if (putBack) restore(); else commit();
    };
    button.addEventListener('click', () => settle(true));
    // The app may be closed without another word once it is off screen.
    addEventListener('pagehide', () => settle(false));
    document.addEventListener('visibilitychange', () => { if (document.hidden) settle(false); });
    return {
      // Returns a function that puts just this one back.
      offer(message, commit, restore) {
        const one = { message, commit, restore };
        offered.push(one);
        show();
        clearTimeout(timer);
        timer = setTimeout(() => settle(false), SECONDS * 1000);
        return () => {
          if (!offered.includes(one)) return;
          offered = offered.filter((other) => other !== one);
          show();
          restore();
        };
      },
    };
  })();

  return { ICONS, make, icon, card, cardCss, chips, cross, sheet, confirm, undo };
})();
