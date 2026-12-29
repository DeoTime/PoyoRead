// Shows a saved chapter without a connection. The page is put together from the same named parts
// as the site's reader, so the app's bars, page turn and saved progress work on it unchanged.
(async () => {
  const [, kind, title, chapter] = location.pathname.split('/');
  if (kind !== 'title' || !chapter) return;   // the library opens itself on the start page

  const make = (tag, className = '', props = {}, ...children) => {
    const el = Object.assign(document.createElement(tag), { className, ...props });
    el.append(...children);
    return el;
  };
  let data;
  try {
    data = await (await fetch(`/data/${title}/${chapter}`)).json();
  } catch {
    document.body.append(make('p', 'message', { textContent: 'This chapter is no longer saved on this iPad.' }));
    return;
  }
  const numberOf = (path) => path.match(/chapter-([\d.-]+)$/)?.[1].replace('-', '.') || '';
  const number = numberOf(location.pathname), total = data.pages;
  document.title = `${data.name} · Ch.${number}`;
  document.body.append(make('script', '', {
    type: 'application/json', id: 'initial-data',
    textContent: JSON.stringify({ queries: { title: { url: `/title/${title}`, title: data.name, type: data.type } } }),
  }), make('script', '', {
    type: 'application/json', id: 'syncData', textContent: JSON.stringify({ number, next_chapter_url: data.following }),
  }));

  const root = make('div'), main = make('div');
  let direction = 'ttb', current = 1;   // current goes one past the last page, to the end screen
  const isStrip = () => direction === 'ttb';

  const pages = Array.from({ length: total }, (_, i) => {
    const page = make('div', 'rpage-page', {}, make('img', 'rpage-page__img', { alt: `Page ${i + 1}`, decoding: 'async' }));
    page.dataset.page = i + 1;
    if (data.shapes[i]) page.style.aspectRatio = data.shapes[i];
    return page;
  });
  const load = (page) => {
    const img = page?.firstChild;
    if (img && !img.src) img.src = `/image/${title}/${chapter}/${page.dataset.page}`;
  };
  // In a slide the page fills whichever of height or width runs out first.
  const fit = () => {
    for (const page of pages) {
      const [w, h] = (page.style.aspectRatio || '2 / 3').split('/').map(Number);
      const isTall = !h || w / h < innerWidth / innerHeight;
      page.style.height = isStrip() || !isTall ? '' : '100%';
      page.style.width = isStrip() || isTall ? '' : '100%';
    }
  };

  // Going on would leave out a chapter that isn't saved, so say so and leave it to the button.
  const skips = data.next && data.following && data.following !== data.next;
  const nextButton = make('button', 'rpage-chap-ending__nav-btn', {
    type: 'button', disabled: !data.next, textContent: skips ? `Ch. ${numberOf(data.following)} is not saved. Go to Ch. ${numberOf(data.next)}`
      : data.next ? `Next · Ch. ${numberOf(data.next)}` : 'No later chapter is saved',
  });
  nextButton.addEventListener('click', () => location.assign(data.next));
  const ending = make('div', 'rpage-chap-ending', {}, make('div', 'rpage-chap-ending__nav', {}, nextButton));
  const slides = [...pages, ending].map(() => make('div', 'swiper-slide'));

  const segments = pages.map((_, i) => {
    const segment = make('button', 'rpage-progress__seg', { type: 'button' });
    segment.addEventListener('click', () => show(i + 1, true));
    return segment;
  });
  const mark = () => segments.forEach((segment, i) => segment.classList.toggle('is-active', i + 1 === current));

  const show = (page, jump = false) => {
    current = Math.min(total + 1, Math.max(1, page));
    if (isStrip()) {
      if (jump) (pages[current - 1] || ending).scrollIntoView();
    } else {
      const side = direction === 'rtl' ? -1 : 1;
      slides.forEach((slide, i) => {
        slide.classList.toggle('swiper-slide-active', i + 1 === current);
        slide.style.transform = `translateX(${side * (i + 1 - current) * 100}%)`;
      });
      for (let i = current - 3; i < current + 3; i++) load(pages[i]);
    }
    mark();
  };

  const layOut = () => {
    root.className = isStrip() ? 'rpage rpage--long-strip rpage--ttb' : `rpage rpage--single rpage--${direction}`;
    main.className = `rpage-main rpage-main--${isStrip() ? 'long-strip' : 'single'}`;
    if (isStrip()) {
      main.replaceChildren(...pages, make('div', 'rpage-strip-comments', {}, ending));
    } else {
      slides.forEach((slide, i) => slide.replaceChildren(pages[i] || make('div', 'rpage-view rpage-view--comments', {}, ending)));
      main.replaceChildren(make('div', 'rpage-swiper', {}, ...slides));
    }
    fit();
    show(current, true);
  };

  const nearby = new IntersectionObserver((entries) => {
    for (const entry of entries) if (entry.isIntersecting) load(entry.target);
  }, { root: main, rootMargin: '150% 0px' });
  pages.forEach((page) => nearby.observe(page));
  main.addEventListener('scroll', () => {
    if (!isStrip()) return;
    const middle = innerHeight / 2;
    const page = pages.findIndex((el) => el.getBoundingClientRect().bottom > middle) + 1 || total;
    // A short last page may never reach the middle of the screen.
    const atEnd = main.scrollTop + main.clientHeight >= main.scrollHeight - 4;
    current = atEnd ? total : page;
    mark();
  }, { passive: true });
  addEventListener('resize', fit);
  addEventListener('keydown', ({ key }) => {
    if (isStrip() || !/^Arrow(Left|Right)$/.test(key)) return;
    show(current + ((key === 'ArrowRight') === (direction === 'ltr') ? 1 : -1));
  });

  // ---- The buttons the app's bars press ----------------------------------------------------
  let modal = null;
  const closeModal = () => { modal?.remove(); modal = null; };
  const openModal = (heading, className, body) => {
    closeModal();
    const close = make('button', 'rpage-modal__close', { type: 'button', textContent: '✕' });
    close.setAttribute('aria-label', 'Close');
    close.addEventListener('click', closeModal);
    modal = make('div', `rpage-modal ${className}`, {}, make('div', 'rpage-modal__panel', {},
      make('div', 'rpage-modal__head', {}, make('span', '', { textContent: heading }), close), body));
    modal.addEventListener('click', (event) => { if (event.target === modal) closeModal(); });
    root.append(modal);
  };
  const control = (label, onPress, props = {}) => {
    const el = make('button', '', { type: 'button', ...props });
    el.setAttribute('aria-label', label);
    el.addEventListener('click', onPress);
    return el;
  };
  const openSettings = () => openModal('Reading direction', '', make('div', '', {},
    ...[['ttb', 'Top to bottom'], ['ltr', 'Left to right'], ['rtl', 'Right to left']].map(([value, label]) => {
      const el = make('button', 'rpage-dir2__btn', { type: 'button', textContent: label });
      el.style.cssText = 'display:block;width:100%;padding:0 24px;text-align:left';
      el.addEventListener('click', () => { direction = value; layOut(); });
      return el;
    })));
  const openChapters = () => openModal('Saved chapters', 'rpage-modal--chaplist', make('div', 'rpage-chaplist__body', {},
    make('ul', 'rpage-chaplist__list', {}, ...data.chapters.map((path) => {
      const isHere = path === location.pathname;
      const item = make('button', `rpage-chaplist__item ${isHere ? 'is-active' : ''}`, { type: 'button' },
        make('span', 'rpage-chaplist__num', { textContent: `Ch.${numberOf(path)}` }));
      item.addEventListener('click', () => { if (isHere) closeModal(); else location.assign(path); });
      return make('li', '', {}, item);
    }))));
  const goNext = control('Next chapter', () => location.assign(data.next), { disabled: !data.next });
  if (skips) goNext.dataset.skips = 'true';
  const chapterList = control('Chapter list', openChapters, { className: 'rpage-floatctl__chap', textContent: `Ch.${number}` });

  root.append(main,
    make('div', 'rpage-progress', {}, ...segments),
    make('div', 'rpage-floatctl', {},
      control('Manga page', () => location.assign('/')), chapterList,
      control('Previous chapter', () => location.assign(data.previous), { disabled: !data.previous }),
      goNext,
      control('Settings', openSettings)));
  layOut();
  document.body.append(root);
  layOut();
})();
