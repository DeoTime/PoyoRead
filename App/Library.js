// What you are reading and what is saved on the iPad: a shelf on the home page, a library
// screen, and the buttons that save chapters. The app does the saving (see Downloads.swift).
globalThis.comixDownloads = ({ ui, onChange }) => {
  const port = globalThis.webkit?.messageHandlers?.comixDownloads;
  let chapters = new Map(), run = { isRunning: false, finished: 0 };
  const leaving = new Map();   // just deleted here, while that can still be undone, and how to undo it
  globalThis.comixDownloadsChanged = ({ chapters: list, ...rest }) => {
    chapters = new Map(list.map((chapter) => [chapter.path, chapter]));
    run = rest;
    onChange();
  };
  const send = (message) => port?.postMessage(JSON.stringify(message));
  const all = () => [...chapters.values()].filter(({ path }) => !leaving.has(path));
  const removeForGood = (paths) => {
    for (const path of paths) { leaving.delete(path); chapters.delete(path); }
    send({ action: 'remove', paths });
    onChange();
  };
  send({ action: 'list' });
  return {
    available: !!port,
    isOffline: () => document.documentElement.hasAttribute('data-offline'),
    all,
    get: (path) => (leaving.has(path) ? undefined : chapters.get(path)),
    refresh: () => send({ action: 'list' }),
    add(paths, more = 0) {
      for (const path of paths) leaving.get(path)?.();
      send({ action: 'add', paths, more });
    },
    remove(path, text) {
      const { more } = chapters.get(path) || {};
      leaving.set(path, ui.undo.offer(more ? `${text}. The ${more} after it won’t be saved either` : text,
        () => removeForGood([path]), () => { leaving.delete(path); onChange(); }));
      onChange();
    },
    removeForGood,
    open: (path) => send({ action: 'open', paths: [path] }),
    retry: () => send({ action: 'retry' }),
    stop: () => send({ action: 'stop' }),
    isRunning: () => run.isRunning,
    // How a batch is going, or why it stopped. Chapters still to be found count as well.
    report() {
      const list = all();
      const left = list.reduce((sum, { status, more }) => sum + more + (status === 'done' ? 0 : 1), 0);
      const stuck = list.reduce((sum, { status, more, problem }) => sum + (problem ? more : 0) + (status === 'failed' ? 1 : 0), 0);
      if (run.isRunning && left > stuck) {
        return `Saving ${run.finished + 1} of ${run.finished + left - stuck}. Keep ComixWrap open until it’s done.`;
      }
      if (!left) return '';
      const problem = list.findLast((chapter) => chapter.problem)?.problem;
      return `${left} ${left === 1 ? 'chapter was' : 'chapters were'} not saved.${problem ? ` ${problem}.` : ''}`;
    },
    label: (chapter) => ({
      waiting: 'Waiting', failed: 'Try again', done: 'Saved',
      saving: chapter?.pages ? `${chapter.saved} / ${chapter.pages}` : 'Starting',
    })[chapter?.status] || 'Save',
  };
};

globalThis.comixLibrary = ({ ui, reading, placeOf, titleInfo, go, downloads }) => {
  const { make, sheet, card, chips, cross, confirm, cardCss } = ui;
  const isHome = () => location.pathname === '/' && !downloads.isOffline();
  const numberOf = (path) => placeOf(path).number;
  const coverOf = (title, info) => (downloads.isOffline() ? `/cover/${title}` : info?.cover);
  const nameOf = (title, info) => info?.title || title.replace(/^[a-z0-9]+-/, '').replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase());
  const isSaved = (path) => downloads.get(path)?.status === 'done';
  const openChapter = (path) => { if (downloads.isOffline() && isSaved(path)) location.href = path; else go(path); };
  const count = (number, one) => `${number} ${one}${number === 1 ? '' : 's'}`;

  // Where to read on: the page you left, or the next chapter once that one is finished.
  const readOn = ([title, entry]) => {
    const { number } = placeOf(entry.path);
    const at = (path, otherwise) => {
      const chapter = numberOf(path), [page, total] = entry.chapters[chapter] || [];
      const isPartRead = page < total;
      return { lines: [`Chapter ${chapter}`, isPartRead ? `Page ${page} of ${total}` : otherwise], done: isPartRead ? page / total : 0, open: () => openChapter(path) };
    };
    const [page, total] = entry.chapters[number] || [];
    if (!(page >= total)) return at(entry.path, '');
    if (entry.next) return at(entry.next, downloads.isOffline() && !isSaved(entry.next) ? 'Up next, not saved' : 'Up next');
    if (downloads.isOffline()) {
      const later = downloads.all().map(({ path }) => path).filter((path) => placeOf(path).title === title && isSaved(path) && numberOf(path) > Number(number));
      if (later.length) return at(later.sort((a, b) => numberOf(a) - numberOf(b))[0], 'Next saved');
      return { lines: [`Chapter ${number}`, 'No later chapter is saved'], done: 1, open: () => openChapter(entry.path) };
    }
    // Its address isn't known yet, for example when it came out later. Controls.js finds it from the finished one.
    if (entry.info?.latest > Number(number)) return { lines: [`After chapter ${number}`, 'Up next'], done: 0, open: () => go(`${entry.path}#cw-next`) };
    return { lines: [`Chapter ${number}`, 'All caught up'], done: 1, open: () => go(`/title/${title}`) };
  };
  const readingCard = (item, onRemove) => {
    const [title, entry] = item, { lines, done, open: readNow } = readOn(item);
    const waiting = Math.floor((entry.info?.latest || 0) - Number(numberOf(entry.path)));
    const el = card({
      title: nameOf(title, entry.info), cover: coverOf(title, entry.info), lines, done,
      badge: waiting > 0 ? `${waiting} more` : '', removes: !!onRemove, onPress: onRemove || readNow,
    });
    if (onRemove) el.setAttribute('aria-label', `Remove ${nameOf(title, entry.info)}`);
    return el;
  };

  // ---- Library screen ----------------------------------------------------------------------
  const screen = sheet('Library');
  const body = make('div');
  let tab = 'reading', editing = false;
  const edit = make('button', { type: 'button', className: 'plain' });
  edit.addEventListener('click', () => { editing = !editing; render(); });
  screen.head.append(edit);
  const tabs = chips('Show', [['reading', 'Reading'], ['saved', 'Downloaded']], (value) => { tab = value; editing = false; render(); });
  screen.body.append(...(downloads.available ? [tabs] : []), body);

  // The next item moves under your finger as one goes, so a double tap would take that one too.
  let removedAt = -1e9;
  const once = (remove) => { if (performance.now() - removedAt > 400) { removedAt = performance.now(); remove(); } };
  const removeTitle = ([title, entry]) => reading.remove(title, `Removed ${nameOf(title, entry.info)}`, () => { render(); drawShelf(); });
  const size = (bytes) => (bytes < 1e9 ? `${Math.max(1, Math.round(bytes / 1e6))} MB` : `${(bytes / 1e9).toFixed(1)} GB`);

  const savedTitle = ([title, chapters]) => {
    const name = chapters.find((chapter) => chapter.name)?.name || nameOf(title, reading.get(title)?.info);
    const bytes = chapters.reduce((sum, chapter) => sum + chapter.bytes, 0);
    const list = chapters.sort((a, b) => numberOf(a.path) - numberOf(b.path)).map(({ path, status, pages, problem }) => {
      const isDone = status === 'done', number = numberOf(path);
      const state = isDone ? count(pages, 'page') : downloads.label(downloads.get(path));
      const text = make('span', { textContent: status === 'failed' && problem ? `${problem}. ${state}` : state });
      const chip = make('button', { type: 'button', className: `chip chapter ${status} ${editing ? 'removes' : ''}` },
        make('strong', { textContent: `Ch. ${number}` }), text);
      if (status === 'saving') live.push(() => setText(text, downloads.label(downloads.get(path))));
      if (editing) {
        chip.append(cross());
        chip.setAttribute('aria-label', `Delete chapter ${number} of ${name}`);
      }
      chip.addEventListener('click', () => {
        if (editing) once(() => downloads.remove(path, `Deleted chapter ${number} of ${name}`));
        else if (isDone) downloads.isOffline() ? location.assign(path) : downloads.open(path);
        else if (status === 'failed') downloads.add([path]);
      });
      return chip;
    });
    const all = make('button', { type: 'button', className: 'plain danger', textContent: 'Delete all', hidden: !editing });
    all.setAttribute('aria-label', `Delete all of ${name}`);
    all.addEventListener('click', () => confirm({
      title: 'Delete all?', text: `${name}: ${count(chapters.length, 'chapter')}, ${size(bytes)}. This can’t be undone. Your reading progress stays.`,
      yes: `Delete ${count(chapters.length, 'chapter')}`, no: 'Keep them',
      // More may have been added since the question came up.
      onYes: () => downloads.removeForGood(downloads.all().map(({ path }) => path).filter((path) => placeOf(path).title === title)),
    }));
    const total = make('span', { className: 'meta', textContent: size(bytes) });
    live.push(() => setText(total, size(downloads.all().filter(({ path }) => placeOf(path).title === title).reduce((sum, chapter) => sum + chapter.bytes, 0))));
    const cover = coverOf(title, reading.get(title)?.info);
    const art = make('div', { className: 'cover' }, ...(cover ? [make('img', { src: cover, alt: '' })] : []));
    return make('section', { className: 'saved' }, art, make('div', {}, make('header', {}, make('h3', { textContent: name }), total, all),
      make('div', { className: 'chips' }, ...list)));
  };

  // While chapters are saved, news comes in several times a second. Buttons that were replaced under a
  // finger would lose the tap, so news that only changes numbers just updates the text.
  const setText = (el, text) => { if (el.textContent !== text) el.textContent = text; };
  let live = [], drawnState = '', pressing = false;
  screen.body.addEventListener('pointerdown', () => { pressing = true; });
  for (const type of ['pointerup', 'pointercancel']) {
    addEventListener(type, () => { if (pressing) setTimeout(() => { pressing = false; render(); }, 100); }, true);
  }
  const render = () => {
    if (!screen.isOpen()) return;
    const inProgress = reading.all(), saved = downloads.all();
    const state = JSON.stringify([tab, editing, tab === 'reading' ? inProgress : [downloads.isRunning(), !!downloads.report(),
      saved.map(({ path, status, problem, name }) => [path, status, problem, name, reading.get(placeOf(path).title)?.info])]]);
    if (state === drawnState && body.firstChild) { for (const update of live) update(); return; }
    if (pressing) return;   // drawn as soon as the finger is up
    drawnState = state;
    live = [];
    edit.textContent = editing ? 'Done' : 'Edit';
    edit.hidden = !(tab === 'reading' ? inProgress : saved).length;
    const empty = (text) => make('p', { className: 'note', textContent: text });
    if (tab === 'reading') {
      body.replaceChildren(!inProgress.length ? empty('Titles you start reading appear here.')
        : make('div', { className: 'grid' }, ...inProgress.map((item) => readingCard(item, editing && (() => once(() => removeTitle(item)))))));
      return;
    }
    const titles = new Map();
    for (const chapter of saved) {
      const { title } = placeOf(chapter.path);
      titles.set(title, [...titles.get(title) || [], chapter]);
    }
    const text = downloads.report(), message = make('p', { textContent: text });
    live.push(() => setText(message, downloads.report()));
    const act = make('button', { type: 'button', className: 'plain', textContent: downloads.isRunning() ? 'Stop' : 'Try again' });
    act.addEventListener('click', () => (downloads.isRunning() ? downloads.stop() : downloads.retry()));
    const drop = make('button', { type: 'button', className: 'plain', textContent: 'Don’t save', hidden: downloads.isRunning() });
    drop.addEventListener('click', downloads.stop);
    body.replaceChildren(...(text ? [make('div', { className: 'report' }, message, drop, act)] : []),
      ...(titles.size ? [...titles].map(savedTitle) : [empty('Nothing saved yet. Use Save while reading, or the save buttons in a title’s chapter list.')]));
  };

  // ---- Shelf on the home page --------------------------------------------------------------
  const shelf = make('div', { id: 'cw-shelf' });
  const row = make('div', { className: 'row' });
  const all = make('button', { type: 'button', className: 'plain', textContent: 'See all' });
  all.addEventListener('click', () => open('reading'));
  shelf.attachShadow({ mode: 'open' }).append(make('style', { textContent: `${cardCss}
    :host { all: initial; display: block; margin: 0 0 28px; }
    :host([hidden]) { display: none; }
    header { display: flex; align-items: center; justify-content: space-between; }
    .row { display: flex; gap: 16px; overflow-x: auto; padding: 4px 0 8px; scrollbar-width: none; -webkit-overflow-scrolling: touch; }
    .row::-webkit-scrollbar { display: none; }
    .row .card { flex: 0 0 148px; }` }),
  make('header', {}, make('h2', { textContent: 'Continue reading' }), all), row);
  let drawn = '';
  const drawShelf = () => {
    const items = reading.all().slice(0, 12);
    const state = JSON.stringify(items);
    if (state === drawn) return;
    drawn = state;
    shelf.hidden = !items.length;
    row.replaceChildren(...items.map((item) => readingCard(item)));
  };
  let checked = false;
  const syncShelf = () => {
    if (!isHome()) return;
    drawShelf();
    const column = document.querySelector('.main-col');
    if (column && column.firstElementChild !== shelf) column.prepend(shelf);
    if (!checked) { checked = true; refresh(); }
  };
  // Looks up names, covers and the newest chapter, a few hours apart at most.
  const refresh = async () => {
    if (downloads.isOffline()) return;
    for (const [title, entry] of reading.all().slice(0, 24)) {
      if (Date.now() - (entry.info?.checked || 0) > 6 * 3600e3) await titleInfo(title, true);
    }
    drawShelf();
    render();
  };

  // ---- Save buttons ------------------------------------------------------------------------
  const saveSheet = sheet('Save for offline', { small: true });
  const askToSave = (path) => {
    const option = (text, onPress, className = '') => {
      const el = make('button', { type: 'button', className: `option ${className}`, textContent: text });
      el.addEventListener('click', () => { onPress(); saveSheet.close(); });
      return el;
    };
    const status = downloads.get(path)?.status;
    if (status === 'failed') return downloads.add([path]);   // the button says Try again
    saveSheet.body.replaceChildren(
      make('p', { className: 'note', textContent: downloads.report() || 'Saving runs while ComixWrap is open.' }),
      ...(status ? [] : [option('This chapter', () => downloads.add([path]))]),
      option(status ? 'Next 5 chapters' : 'This and the next 5', () => downloads.add([path], 5)),
      option(status ? 'Next 20 chapters' : 'This and the next 20', () => downloads.add([path], 20)),
      option('See downloads', () => open('saved')),
      ...(downloads.isRunning() ? [option('Stop saving', downloads.stop, 'danger')] : []),
      ...(status === 'done' ? [option('Delete this chapter from the iPad', () => downloads.remove(path, `Deleted chapter ${numberOf(path)}`), 'danger')] : []));
    saveSheet.open();
  };
  const syncChapterList = () => {
    if (!downloads.available) return;
    const links = [...document.querySelectorAll('.mchap-item a.mchap-row__primary')];
    for (const link of links) {
      const item = link.closest('.mchap-item');
      let save = item.querySelector('.cw-save');
      if (!save) {
        save = make('button', { type: 'button', className: 'cw-save' });
        save.addEventListener('click', () => {
          const path = item.querySelector('a.mchap-row__primary').pathname;
          const status = downloads.get(path)?.status;
          if (status === 'done') downloads.open(path); else if (!status || status === 'failed') downloads.add([path]);
        });
        item.append(save);
      }
      const chapter = downloads.get(link.pathname);
      setText(save, chapter?.status === 'done' ? 'Read offline' : downloads.label(chapter));
      save.setAttribute('aria-label', `${save.textContent}, chapter ${numberOf(link.pathname)}`);
    }
    const toolbar = document.querySelector('.mchap-toolbar');
    if (!toolbar || !links.length) return;
    let everything = toolbar.querySelector('.cw-save');
    if (!everything) {
      everything = make('button', { type: 'button', className: 'cw-save' });
      everything.addEventListener('click', () => (downloads.isRunning() ? downloads.stop()
        : downloads.add([...document.querySelectorAll('.mchap-item a.mchap-row__primary')].map((link) => link.pathname).filter((path) => !isSaved(path)).reverse())));
      toolbar.append(everything);
    }
    const unsaved = links.filter((link) => !isSaved(link.pathname)).length;
    setText(everything, downloads.isRunning() ? 'Stop saving' : unsaved ? `Save these ${unsaved}` : 'All saved');
    if (everything.disabled === (downloads.isRunning() || unsaved > 0)) everything.disabled = !everything.disabled;
  };

  const open = (which) => {
    if (which) { tab = which; tabs.choose(which); }
    editing = false;
    screen.open();
    render();
    refresh();
  };
  return {
    open, askToSave,
    readOn: (item) => readOn(item).open(),
    sync: () => { syncShelf(); syncChapterList(); },
    changed: render,
  };
};
