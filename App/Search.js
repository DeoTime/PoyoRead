// A search screen that replaces the site's. It loads the site's own results page out of sight,
// reads the results from it and shows them as large covers, updating as you type.
globalThis.comixSearch = ({ ui, store, go }) => {
  const { make, icon, sheet, card, chips } = ui;
  const RECENT = 'comixwrap.recentSearches', SITE_FILTERS = 'list.filters.v2';
  const pause = (ms) => new Promise((done) => setTimeout(done, ms));

  // ---- Asking the site ---------------------------------------------------------------------
  let frame = null, queue = Promise.resolve();

  const readRow = (row) => {
    const text = (name) => row.querySelector(`.lrow__${name}`)?.textContent.trim() || '';
    return {
      path: row.querySelector('a[href^="/title/"]')?.getAttribute('href'),
      title: text('title'), type: text('type'), year: text('year'), status: text('status').replace(/_/g, ' '),
      chapter: text('ch').replace(/^ch\.?/i, ''), rating: text('rating'), cover: row.querySelector('img')?.getAttribute('src'),
    };
  };
  const loadFrame = (address) => new Promise((done) => {
    frame?.remove();
    frame = make('iframe', { src: address, tabIndex: -1 });
    frame.setAttribute('aria-hidden', 'true');
    frame.style.cssText = 'position:fixed;left:0;top:0;width:900px;height:1200px;opacity:0;pointer-events:none;z-index:-1;border:0';
    frame.addEventListener('load', done, { once: true });
    setTimeout(done, LOAD_MS);
    document.documentElement.append(frame);
  });
  // What the hidden page lists right now, or null while it is loading.
  const listed = () => {
    const main = frame.contentDocument?.querySelector('main');
    const rows = [...main?.querySelectorAll('.lrow') || []];
    return rows.length || /no comics match/i.test(main?.textContent || '') ? rows : null;
  };
  const signature = (rows) => rows && rows.map((row) => row.querySelector('a[href^="/title/"]')?.getAttribute('href')).join();
  const giveUp = () => { frame?.remove(); frame = null; throw new Error('The site did not answer'); };
  // Waits for the list that belongs to a new address. The old one stays up until the site starts
  // loading, so rows only count once the list has been empty or has changed.
  const NOTICE_MS = 6000, LOAD_MS = 12000;
  const newRows = async (before) => {
    for (let end = Date.now() + (before === null ? LOAD_MS : NOTICE_MS); Date.now() < end; await pause(20)) {
      const rows = listed();
      if (before !== null && signature(rows) !== before) { before = null; end = Date.now() + LOAD_MS; }
      if (rows && before === null) return rows;
    }
    return null;
  };
  const ask = async (address) => {
    if (navigator.onLine === false) giveUp();
    // Looking something up here should not change the filters on the site's own Browse page.
    const filters = localStorage.getItem(SITE_FILTERS);
    try {
      const page = frame?.isConnected && frame.contentWindow, old = page ? signature(listed()) : null;
      let rows = null;
      if (old !== null) {
        page.history.pushState({}, '', address);
        page.dispatchEvent(new PopStateEvent('popstate', { state: {} }));
        rows = await newRows(old);
      }
      // The first search, or no sign that the site noticed: a freshly opened page can't show an old list.
      if (!rows) {
        await loadFrame(address);
        rows = await newRows(null);
      }
      if (!rows) giveUp();
      return rows.map(readRow).filter((item) => item.path && item.title);
    } finally {
      if (filters === null) localStorage.removeItem(SITE_FILTERS); else localStorage.setItem(SITE_FILTERS, filters);
    }
  };
  // One at a time, and only the newest: older ones still waiting are skipped. Answers are kept for a
  // few minutes, so going back to an earlier search is instant and the site is never asked twice.
  const KEEP_MS = 5 * 60e3, answers = new Map();
  let newest = 0;
  const lookUp = (filters, page) => {
    const mine = ++newest;
    const query = new URLSearchParams();
    if (filters.q) query.set('q', filters.q);
    if (filters.type) query.set('types', filters.type);
    if (filters.status) query.set('statuses', filters.status);
    if (filters.genre) query.set('genres', filters.genre);
    query.set('sort', filters.sort || (filters.q ? 'relevance:desc' : 'follows_total:desc'));
    if (page > 1) query.set('page', page);
    const address = `/browse?${query}`;
    queue = queue.catch(() => {}).then(async () => {
      if (mine !== newest) return null;
      const known = answers.get(address);
      if (known && Date.now() - known.at < KEEP_MS) return known.items;
      const items = await ask(address);
      answers.set(address, { at: Date.now(), items });
      return mine === newest ? items : null;
    });
    return queue;
  };

  // Titles that really contain what was typed come first. The rest keep the site's order.
  const plain = (text) => text.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f'’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const rank = (items, query) => {
    const wanted = plain(query), words = wanted.split(' ');
    const score = ({ title }) => {
      const name = plain(title);
      if (name === wanted) return 0;
      if (name.startsWith(`${wanted} `)) return 1;
      if (` ${name} `.includes(` ${wanted} `)) return 2;
      if (name.includes(wanted)) return 3;
      return words.every((word) => name.includes(word)) ? 4 : 5;
    };
    return items.map((item, i) => [score(item), i, item]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map(([, , item]) => item);
  };
  // When nothing matches: the longest word on its own, or the word without its ending.
  const looser = (query) => {
    const words = query.split(/\s+/);
    if (words.length > 1) return words.sort((a, b) => b.length - a.length)[0];
    return query.length > 4 ? query.slice(0, -2) : null;
  };

  // ---- The screen --------------------------------------------------------------------------
  const filters = { q: '', type: '', status: '', genre: '', sort: '' };
  const screen = sheet('Search', { onClose: () => { newest++; } });
  const input = make('input', { type: 'search', placeholder: 'Title, in any language', autocomplete: 'off', spellcheck: false, enterKeyHint: 'search' });
  input.setAttribute('aria-label', 'Search titles');
  input.setAttribute('autocorrect', 'off');
  input.setAttribute('autocapitalize', 'off');
  const recent = make('div', { className: 'chips' });
  const note = make('p', { className: 'note' });
  note.setAttribute('role', 'status');
  const results = make('div', { className: 'grid' });

  const choose = (name) => (value) => { filters[name] = value; search(); };
  const picker = (label, name, options) => {
    const select = make('select', {}, ...options.map(([value, text]) => make('option', { value, textContent: text })));
    select.setAttribute('aria-label', label);
    select.addEventListener('change', () => choose(name)(select.value));
    return select;
  };
  const GENRES = { 6: 'Action', 7: 'Adventure', 9: 'Comedy', 10: 'Crime', 11: 'Drama', 12: 'Fantasy', 14: 'Historical', 15: 'Horror',
    16: 'Isekai', 17: 'Magical Girls', 18: 'Mecha', 19: 'Medical', 20: 'Mystery', 21: 'Philosophical', 22: 'Psychological', 23: 'Romance',
    24: 'Sci-Fi', 25: 'Slice of Life', 26: 'Sports', 27: 'Superhero', 28: 'Thriller', 29: 'Tragedy', 30: 'Wuxia' };
  screen.body.append(
    make('label', { className: 'search' }, icon('search'), input),
    make('div', { className: 'filters' },
      chips('Type', [['', 'All'], ['manga', 'Manga'], ['manhwa', 'Manhwa'], ['manhua', 'Manhua']], choose('type')),
      picker('Status', 'status', [['', 'Any status'], ['releasing', 'Ongoing'], ['finished', 'Finished'], ['on_hiatus', 'On hiatus']]),
      picker('Genre', 'genre', [['', 'Any genre'], ...Object.entries(GENRES).sort((a, b) => a[1].localeCompare(b[1]))]),
      picker('Sort by', 'sort', [['', 'Best first'], ['follows_total:desc', 'Most followed'], ['score:desc', 'Highest rated'],
        ['views_30d:desc', 'Popular this month'], ['chapter_updated_at:desc', 'Latest update'], ['year:desc', 'Newest']])),
    recent, note, results);

  const remember = () => {
    if (filters.q.length < 2) return;
    const old = store.get(localStorage, RECENT) || [];
    store.set(localStorage, RECENT, [filters.q, ...old.filter((text) => text.toLowerCase() !== filters.q.toLowerCase())].slice(0, 8));
  };
  const showRecent = () => {
    const words = store.get(localStorage, RECENT) || [];
    recent.hidden = !!filters.q || !words.length;
    recent.replaceChildren(...words.map((text) => {
      const chip = make('button', { type: 'button', className: 'chip', textContent: text });
      chip.addEventListener('click', () => { input.value = text; filters.q = text; search(); });
      return chip;
    }));
  };
  const show = (items) => results.append(...items.map((item) => card({
    title: item.title, cover: item.cover,
    lines: [[item.type.toLowerCase().replace(/^./, (c) => c.toUpperCase()), item.year].filter(Boolean).join(' · '),
      [item.chapter && `${item.chapter} chapters`, Number(item.rating) > 0 && `★ ${item.rating}`].filter(Boolean).join(' · ')],
    onPress: () => { remember(); go(item.path); },
  })));

  let page = 1, more = false, loading = false, asked = '', shown = null, seen = new Set();
  const retry = make('button', { type: 'button', className: 'chip', textContent: 'Try again', hidden: true });
  retry.style.marginTop = '16px';
  retry.addEventListener('click', () => search());
  note.after(retry);
  let searches = 0;
  const fresh = (items) => items.filter(({ path }) => !seen.has(path) && seen.add(path));
  async function search() {
    showRecent();
    const mine = ++searches, typed = filters.q, wanted = JSON.stringify(filters);
    retry.hidden = true;
    results.classList.add('stale');
    note.textContent = typed ? 'Searching…' : 'Loading popular titles…';
    loading = true;
    try {
      asked = typed;
      let items = await lookUp(filters, 1);
      if (items && !items.length && looser(typed || '')) {
        asked = looser(typed);
        items = await lookUp({ ...filters, q: asked }, 1);
      }
      if (!items || mine !== searches) return;   // something newer was typed
      page = 1;
      shown = wanted;
      more = items.length >= 20;
      seen = new Set();
      results.replaceChildren();
      show(fresh(typed && !filters.sort ? rank(items, asked) : items));
      note.textContent = !items.length ? `Nothing found${typed ? ` for “${typed}”` : ''}. Try fewer words or filters.`
        : asked !== typed ? `Nothing matches “${typed}” exactly. Showing “${asked}”.` : typed ? '' : 'Popular titles';
      screen.body.scrollTop = 0;
    } catch {
      if (mine !== searches) return;
      // Leaving the last results up would make them look like the answer to this search.
      results.replaceChildren();
      shown = null;
      more = false;
      retry.hidden = false;
      note.textContent = 'The search did not finish. Check your connection.';
    } finally {
      if (mine === searches) {
        loading = false;
        results.classList.remove('stale');
      }
    }
  }
  const loadMore = async () => {
    if (loading || !more) return;
    loading = true;
    const mine = searches;
    try {
      const items = await lookUp({ ...filters, q: asked }, page + 1);
      if (!items || mine !== searches) return;
      page += 1;
      more = items.length >= 20;
      show(fresh(items));
    } catch { if (mine === searches) more = false; } finally { if (mine === searches) loading = false; }
  };
  screen.body.addEventListener('scroll', () => {
    if (screen.body.scrollTop + screen.body.clientHeight * 2 > screen.body.scrollHeight) loadMore();
  }, { passive: true });

  let typing = 0;
  input.addEventListener('input', () => {
    clearTimeout(typing);
    filters.q = input.value.trim();
    // What is on screen no longer answers what is typed.
    searches++;
    retry.hidden = true;
    results.classList.add('stale');
    note.textContent = filters.q.length === 1 ? 'Keep typing, or press Return.' : 'Searching…';
    if (filters.q.length !== 1) typing = setTimeout(search, 350);
  });
  input.addEventListener('keydown', (event) => {
    event.stopPropagation();
    if (event.key !== 'Enter') return;
    clearTimeout(typing);
    input.blur();   // puts the on-screen keyboard away
    remember();
    search();
  });

  return {
    open: () => {
      screen.open();
      input.focus();
      if (shown !== JSON.stringify(filters)) search(); else showRecent();
    },
  };
};
