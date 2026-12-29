// Turns pages like paper. The page is cut into thin upright strips, each hinged to the one
// before it, so bending every hinge a little curls the whole sheet. The turn is drawn on top of
// the site's reader, which changes page underneath, out of sight.
globalThis.comixPageFlip = ({ layer, sendKey, onPastEnd }) => {
  const STRIPS = 16;
  const CURL = 75;            // degrees the sheet bends at the middle of a turn
  const TAP_MS = 560;
  const START_DRAG = 8;       // pixels before a touch counts as a drag
  const PAST_END_DRAG = 60;   // pixels to pull after the last page to go on to the next chapter

  const css = `
    .stage { position: fixed; inset: 0; z-index: 2147482000; overflow: hidden; pointer-events: none; }
    .stage[data-waiting] { visibility: hidden; }
    .sheet, .leaf, .strip, .face { position: absolute; }
    .sheet { overflow: hidden; background: #fff; }
    .leaf, .strip { transform-style: preserve-3d; }
    .strip { inset: 0; }
    .face { top: 0; height: 100%; overflow: hidden; backface-visibility: hidden; -webkit-backface-visibility: hidden; }
    .paper { position: absolute; inset: 0; background: #fff; }
    .back { transform: rotateY(180deg); }
    .back .paper { transform: scaleX(-1); background: #f4f1ea; }
    .back img { opacity: .09; }
    .stage img { position: absolute; display: block; max-width: none; }
    .shade { position: absolute; top: 0; height: 100%; }
    .cast { position: absolute; inset: 0; opacity: 0; }
  `;
  layer.append(Object.assign(document.createElement('style'), { textContent: css }));

  const div = (className, ...children) => {
    const el = document.createElement('div');
    el.className = className;
    el.append(...children);
    return el;
  };
  const main = () => document.querySelector('.rpage-main');
  const isPaged = () => !!document.querySelector('.rpage-swiper .swiper-slide-active');
  const isRtl = () => !!document.querySelector('.rpage--rtl');
  const isZoomed = () => !!document.querySelector('.swiper-slide-active.swiper-slide-zoomed');

  // What a slide shows: its page image, and where that sits on screen once the slide is current.
  const read = (slide) => {
    if (!slide) return null;
    const pages = slide.querySelectorAll('.rpage-page');
    if (pages.length > 1) return { spread: true };
    if (!pages.length) return { blank: true };
    const img = slide.querySelector('img.rpage-page__img');
    const box = (img || pages[0]).getBoundingClientRect(), frame = slide.getBoundingClientRect();
    return { img, left: box.left - frame.left, top: box.top - frame.top, width: box.width, height: box.height };
  };
  const neighbour = (forward) => {
    const active = document.querySelector('.swiper-slide-active');
    const slide = forward ? active?.nextElementSibling : active?.previousElementSibling;
    return slide?.classList.contains('swiper-slide') ? slide : null;
  };

  // Turning on from the screen after the last page, which has nothing behind it.
  const isPastEnd = (forward) => forward && isPaged() && !neighbour(true);

  const copyImage = (page, offset) => {
    if (!page.img?.src) return null;
    const img = page.img.cloneNode();
    img.removeAttribute('class');
    img.alt = '';
    img.style.cssText = `width:${page.width}px;height:${page.height}px;left:${-offset}px;top:0;filter:${getComputedStyle(page.img).filter}`;
    return img;
  };
  const place = (el, page) => {
    Object.assign(el.style, { left: `${page.left}px`, top: `${page.top}px`, width: `${page.width}px`, height: `${page.height}px` });
    return el;
  };

  let current = null;   // the turn being drawn
  let touch = null;     // the finger being followed
  let ignoreClicksUntil = 0;

  // t runs from 0 (flat, unturned) to 1 (fully turned over).
  const draw = (turn, t) => {
    turn.t = t;
    const lift = Math.sin(Math.PI * t);
    const bend = CURL * lift ** 0.75;
    const first = Math.max(0, 180 * t - bend / 2);
    const towardsEdge = turn.sign > 0 ? 'left' : 'right';
    const darkness = (degrees) => (0.24 * Math.abs(Math.sin(degrees * Math.PI / 180)) ** 1.5).toFixed(3);
    let angle = 0, before = first;
    turn.strips.forEach((strip, i) => {
      const step = i ? bend / (STRIPS - 1) : first;
      angle += step;
      strip.el.style.transform = `rotate3d(${i ? turn.slant : 0}, 1, 0, ${turn.sign * step}deg)`;
      const near = `rgb(0 0 0 / ${darkness(before)})`, far = `rgb(0 0 0 / ${darkness(angle)})`;
      // Unlike opacity on the whole sheet, fading each face keeps the sheet three-dimensional.
      const fade = t > 0.86 ? (1 - t) / 0.14 : 1;
      for (const face of strip.faces) {
        face.shade.style.background = `linear-gradient(to ${towardsEdge}, ${near} 33%, ${far} 67%)`;
        face.el.style.opacity = fade;
      }
      before = angle;
    });
    turn.cast.style.opacity = lift;
  };

  // Folds slant so that the corner nearest the finger comes up first. The strips are cut along
  // the same slant, or they would come apart. grab is how far down the page it was taken hold of.
  const buildLeaf = (page, rtl, grab) => {
    const leaf = place(div('leaf'), page);
    const { width, height } = page;
    const step = width / STRIPS;
    const slope = (grab - 0.5) * 2 * (2 * step / height);
    const slant = rtl ? slope : -slope;
    // Where fold i crosses the page at height y, measured from the left.
    const fold = (i, y, extra = 0) => {
      const inside = i > 0 && i < STRIPS;
      const distance = Math.min(width, Math.max(0, i * step + (inside ? extra - slope * (y - height / 2) : 0)));
      return rtl ? width - distance : distance;
    };
    const strips = [];
    let parent = leaf;
    for (let i = 0; i < STRIPS; i++) {
      // One pixel of overlap hides the joins.
      const corners = [[fold(i, 0, -1), 0], [fold(i + 1, 0, 1), 0], [fold(i + 1, height, 1), height], [fold(i, height, -1), height]];
      const left = Math.min(...corners.map(([x]) => x)), right = Math.max(...corners.map(([x]) => x));
      const outline = `polygon(${corners.map(([x, y]) => `${x - left}px ${y}px`).join(', ')})`;
      const faces = ['front', 'back'].map((side) => {
        const shade = div('shade');
        const start = Math.min(fold(i, height / 2), fold(i + 1, height / 2)) - step - left;
        Object.assign(shade.style, { left: `${start}px`, width: `${3 * step}px`, transform: `skewX(${Math.atan(slant)}rad)` });
        const paper = div('paper', ...[copyImage(page, left)].filter(Boolean), shade);
        paper.style.clipPath = outline;
        const el = div(`face ${side}`, paper);
        Object.assign(el.style, { left: `${left}px`, width: `${right - left}px` });
        return { el, shade };
      });
      const el = div('strip', ...faces.map((face) => face.el));
      el.style.transformOrigin = `${fold(i, height / 2)}px 50%`;
      parent.append(el);
      parent = el;
      strips.push({ el, faces });
    }
    return { leaf, strips, slant };
  };

  const remove = (turn) => {
    cancelAnimationFrame(turn.frame);
    turn.stage.remove();
    turn.over = true;
    if (current === turn) current = null;
  };

  const begin = (forward, grab = 0.85) => {
    if (current) remove(current);
    if (!isPaged() || isZoomed() || matchMedia('(prefers-reduced-motion: reduce)').matches) return null;
    const here = read(document.querySelector('.swiper-slide-active'));
    const there = read(neighbour(forward));
    if (!here || !there || here.spread || there.spread) return null;
    const moving = forward ? here : there, under = forward ? there : here;
    if (moving.blank) return null;

    const rtl = isRtl();
    const cast = div('cast');
    cast.style.background = `linear-gradient(to ${rtl ? 'right' : 'left'}, transparent, rgb(0 0 0 / .4))`;
    const stage = div('stage');
    stage.style.background = getComputedStyle(document.querySelector('.rpage')).backgroundColor;
    stage.style.perspective = `${1.7 * Math.max(innerWidth, innerHeight)}px`;
    if (!under.blank) stage.append(place(div('sheet', ...[copyImage(under, 0)].filter(Boolean), cast), under));
    const { leaf, strips, slant } = buildLeaf(moving, rtl, Math.min(1, Math.max(0, grab)));
    stage.append(leaf);

    const turn = { stage, strips, slant, cast, forward, width: moving.width, sign: rtl ? 1 : -1, frame: 0, t: 0 };
    current = turn;
    draw(turn, forward ? 0 : 1);
    // Keep showing the real page until the copies are ready to draw, so nothing flashes.
    stage.dataset.waiting = '';
    layer.append(stage);
    const ready = [...stage.querySelectorAll('img')].map((img) => img.decode().catch(() => {}));
    turn.ready = Promise.race([Promise.all(ready), new Promise((done) => setTimeout(done, 150))])
      .then(() => { delete stage.dataset.waiting; });
    return turn;
  };

  const animate = async (turn, to, duration, ease) => {
    await turn.ready;
    const from = turn.t, start = performance.now();
    await new Promise((done) => {
      const tick = (now) => {
        if (turn.over) return done();
        const p = Math.min(1, Math.max(0, (now - start) / duration));
        draw(turn, from + (to - from) * ease(p));
        if (p < 1) turn.frame = requestAnimationFrame(tick); else done();
      };
      turn.frame = requestAnimationFrame(tick);
    });
  };
  const easeInOut = (p) => (p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2);
  const easeOut = (p) => 1 - (1 - p) ** 3;

  // The site slides to the new page behind the stage. Wait for it before uncovering.
  const settled = async (turn) => {
    const limit = performance.now() + 900;
    while (!turn.over && performance.now() < limit) {
      const slide = document.querySelector('.swiper-slide-active');
      if (!slide || Math.abs(slide.getBoundingClientRect().left) < 1.5) return;
      await new Promise((done) => setTimeout(done, 30));
    }
  };
  const finish = async (turn, commit, duration, ease) => {
    if (commit) sendKey(turn.forward !== isRtl() ? 'ArrowRight' : 'ArrowLeft');
    await animate(turn, commit === turn.forward ? 1 : 0, duration, ease);
    if (turn.over) return;
    if (commit) await settled(turn);
    if (!turn.over) remove(turn);
  };

  // direction: 1 for the right side of the screen, -1 for the left.
  const turnPage = (direction) => {
    const forward = isRtl() ? direction < 0 : direction > 0;
    if (isPastEnd(forward)) { if (!current) onPastEnd(); return; }
    const turn = begin(forward);
    if (turn) finish(turn, true, TAP_MS, easeInOut);
    else if (neighbour(forward)) sendKey(direction > 0 ? 'ArrowRight' : 'ArrowLeft');
  };

  // ---- Following a finger ------------------------------------------------------------------
  // The free edge of the page stays under the finger: half way across lifts it upright.
  const progress = (turn, distance) => {
    const turned = Math.acos(1 - Math.min(2, Math.max(0, distance / turn.width))) / Math.PI;
    return turn.forward ? turned : 1 - turned;
  };

  const onDown = (event, canStart) => {
    if (touch) {
      // A second finger means a pinch, which changes the size of the page instead.
      if (!touch.turn) touch = null;
      return;
    }
    if (!event.isPrimary || event.button > 0 || !isPaged() || !canStart) return;
    touch = {
      id: event.pointerId, x: event.clientX, y: event.clientY, lastX: event.clientX, lastTime: event.timeStamp,
      speed: 0, moved: false, turn: null, isOurs: !isZoomed(),   // a zoomed page is dragged around instead
    };
  };
  const onMove = (event) => {
    if (!touch || event.pointerId !== touch.id) return;
    const dx = event.clientX - touch.x, dy = event.clientY - touch.y;
    if (Math.hypot(dx, dy) > START_DRAG) touch.moved = true;
    if (!touch.isOurs) return;
    event.stopImmediatePropagation();   // or the site would slide the page as well
    if (!touch.turn) {
      if (Math.abs(dx) < START_DRAG || Math.abs(dx) < Math.abs(dy)) return;
      if (touch.pastEnd) return;
      touch.way = Math.sign(dx);
      const forward = isRtl() ? dx > 0 : dx < 0;
      if (isPastEnd(forward)) { touch.pastEnd = true; return; }
      touch.turn = begin(forward, touch.y / innerHeight);
      if (!touch.turn) { touch.isOurs = false; return; }
    }
    const elapsed = event.timeStamp - touch.lastTime;
    if (elapsed > 0) touch.speed = (event.clientX - touch.lastX) / elapsed * touch.way;
    touch.lastX = event.clientX;
    touch.lastTime = event.timeStamp;
    draw(touch.turn, progress(touch.turn, dx * touch.way));
  };
  // The site turns the page itself when a tap near an edge is lifted, on top of our turn.
  // Lifting outside its reader avoids that, and still tells its slider the finger is gone.
  const liftOutside = (event) => {
    event.stopImmediatePropagation();
    const { pointerId, pointerType, isPrimary, clientX, clientY } = event;
    document.documentElement.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerId, pointerType, isPrimary, clientX, clientY }));
  };
  const onEnd = (event) => {
    if (!touch || event.pointerId !== touch.id) return;
    const { turn, speed, moved, pastEnd, way, x } = touch;
    touch = null;
    if (moved) ignoreClicksUntil = performance.now() + 400;
    else if (event.type === 'pointerup') liftOutside(event);
    if (pastEnd && event.type === 'pointerup' && (event.clientX - x) * way > PAST_END_DRAG) onPastEnd();
    if (!turn || turn.over) return;
    const done = turn.forward ? turn.t : 1 - turn.t;
    const commit = event.type === 'pointerup' && speed > -0.2 && (done > 0.28 || speed > 0.45);
    finish(turn, commit, 200 + 320 * (commit ? 1 - done : done), easeOut);
  };

  return {
    turnPage, onDown, onMove, onEnd, liftOutside, isZoomed,
    isDragging: () => !!touch?.turn,
    ignoresClick: () => performance.now() < ignoreClicksUntil,
    cancel: () => { touch = null; if (current) remove(current); },
  };
};
