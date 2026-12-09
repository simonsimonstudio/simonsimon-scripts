/* 00-refresh-helper.js */
/* Regroupe les ScrollTrigger.refresh() demandés par plusieurs scripts
   dans un seul recalcul, à l'image suivante. */
window.__sgRefresh = window.__sgRefresh || (() => {
  let frame = 0;
  return () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      window.ScrollTrigger?.refresh();
    });
  };
})();
;

/* 01-header-logo.js */

/* Home : fermeture du H1 par sa parenthèse, puis logo comme à la fermeture
   du menu. Le haut du cadre de la photo reste le repère de scroll. */
(() => {
  function init() {
    if (window.__sgHeaderLogo) return;
    window.__sgHeaderLogo = true;

    const hero = document.querySelector('[data-header-logo-hero="true"]');
    const source = hero?.querySelector('[data-hero-photo="source"]');
    const frame = source?.closest('.hero_expand-slot') || source;
    const header = document.querySelector('.header');
    if (!hero || !header) return;
    if (!frame) {
      hero.classList.add('is-logo-photo-at-top');
      return;
    }

    const title = header.querySelector('.hero_h1');
    const copy = title?.querySelector('.header_h1-text');
    const closing = title?.querySelector('.header_h1-close');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let pending = 0;
    let closeTimer = 0;
    let previous = null;
    let needsMeasure = true;

    function measureTitle() {
      needsMeasure = false;
      if (!copy || !closing) return;
      // Les mesures restent valables lorsque le texte est masqué ou animé.
      // Le clip et le déplacement de la parenthèse ne changent pas sa largeur.
      const firstText = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT).nextNode();
      let openingWidth = 0;
      if (firstText?.data.startsWith('(')) {
        const range = document.createRange();
        range.setStart(firstText, 0);
        range.setEnd(firstText, 1);
        openingWidth = range.getBoundingClientRect().width;
      }
      const travel = Math.max(0, copy.getBoundingClientRect().width - openingWidth);
      title.style.setProperty('--sg-header-h1-opening', `${openingWidth}px`);
      title.style.setProperty('--sg-header-h1-travel', `${travel}px`);
    }

    function cancelClose() {
      clearTimeout(closeTimer);
      closeTimer = 0;
      if (header.classList.contains('is-header-title-closing')) {
        header.classList.remove('is-header-title-closing');
      }
    }

    function closeDuration() {
      const value = getComputedStyle(header).getPropertyValue('--sg-header-h1-time').trim();
      const duration = Number.parseFloat(value);
      return Number.isFinite(duration) ? Math.max(0, duration * (value.endsWith('ms') ? 1 : 1000)) : 500;
    }

    function update() {
      pending = 0;
      if (needsMeasure) measureTitle();
      const next = frame.getBoundingClientRect().top <= 0;
      if (!next) cancelClose();
      if (next && previous === false && copy && closing && !reduced.matches &&
          !header.classList.contains('is-menu-mounted')) {
        // Si l'utilisateur scrolle pendant le shuffle, restituer d'abord le
        // vrai texte pour que sa parenthèse et son masque puissent se déplacer.
        window.sgTextReveal?.stop(title);
        measureTitle();
        const duration = closeDuration();
        if (duration > 0) {
          header.classList.add('is-header-title-closing');
          closeTimer = setTimeout(cancelClose, duration);
        }
      }
      hero.classList.toggle('is-logo-photo-at-top', next);
      previous = next;
    }

    function schedule() {
      if (!pending) pending = requestAnimationFrame(update);
    }
    function scheduleMeasure() {
      needsMeasure = true;
      schedule();
    }

    const resize = new ResizeObserver(scheduleMeasure);
    new Set([hero, frame, copy, closing].filter(Boolean)).forEach(el => resize.observe(el));
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', scheduleMeasure, { passive: true });
    window.addEventListener('pageshow', () => {
      cancelClose();
      previous = null;
      scheduleMeasure();
    });
    document.fonts?.ready.then(scheduleMeasure);
    reduced.addEventListener('change', () => { cancelClose(); scheduleMeasure(); });
    const menu = new MutationObserver(() => {
      if (header.classList.contains('is-menu-mounted')) cancelClose();
    });
    menu.observe(header, { attributes: true, attributeFilter: ['class'] });
    update();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
;

/* 02-text-reveal.js */

(() => {
  if (window.__sgTextReveal) return;
  window.__sgTextReveal = true;

  // L'attribut marque le texte à animer. Sa valeur choisit le type de révélation.
  const SELECTOR = '[data-text-reveal]';
  const PENDING = 'sg-text-pending';
  const SCROLL_START = 0.90;
  const COPY_EMAIL = {
    duration: 2000,
    fadeOut: 180,
    fadeIn: 260,
    ease: 'cubic-bezier(0.22, 1, 0.36, 1)',
    message: 'E-mail copié',
    error: 'Copie impossible'
  };
  const TIMING = {
    lineDuration: 1200,
    titleStagger: 100,
    bodyStagger: 80,
    lineEase: 'expo.out',
    letterDuration: 300,
    letterStagger: 24,
    letterMaxSpread: 600,
    scrambleDuration: 1500,
    scrambleHoverDuration: 1000,
    scrambleFadeDuration: 500,
    scrambleHoverOpacity: 0.6,
    scrambleStagger: 100,
    scrambleInterval: 50,
    scrambleEase: 'expo.inOut'
  };
  const MAX_LENGTH = 2000;
  const BRACKETS = /^\([^()]+\)$/u;
  const UPPER = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const LOWER = UPPER.toLowerCase();
  const DIGITS = '0123456789';
  const SKIP = 'script,style,svg,textarea,input,select,[contenteditable="true"],[data-text-skip],[aria-hidden="true"]';
  const TEXT_STYLE = [
    'font-family', 'font-size', 'font-weight', 'font-style', 'font-stretch',
    'font-feature-settings', 'font-variation-settings', 'font-kerning', 'font-optical-sizing',
    'font-variant-caps', 'font-variant-numeric', 'font-synthesis', 'letter-spacing',
    'word-spacing', 'text-transform', 'text-shadow', 'text-decoration'
  ];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const states = new Map();
  const running = new Set();
  const scrollTargets = new Set();
  const feedbacks = new Map();
  const copying = new WeakSet();
  let keyboardInput = true;
  const segmenter = typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter('fr', { granularity: 'grapheme' }) : null;
  const graphemes = text => segmenter
    ? Array.from(segmenter.segment(text), part => part.segment)
    : Array.from(text);
  let gsap;
  let entrance;
  let entranceInset;

  function number(el, name, fallback) {
    const raw = el.getAttribute(name);
    const value = raw?.trim() ? Number(raw) : fallback;
    return Number.isFinite(value) ? Math.max(0, Math.min(10000, value)) : fallback;
  }

  function collect(el) {
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        const parent = node.parentElement;
        const owner = parent.closest(SELECTOR);
        // Un mot réservé au survol participe d'abord à la ligne du paragraphe.
        const hoverWord = owner?.dataset.textTrigger?.trim() === 'hover' &&
          owner.parentElement?.closest(SELECTOR) === el;
        return node.data.trim() && (owner === el || hoverWord) && !parent.closest(SKIP)
          ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      }
    });
    const nodes = [];
    let length = 0;
    while (walker.nextNode()) {
      const node = walker.currentNode;
      length += node.length;
      if (length > MAX_LENGTH) return [];
      nodes.push(node);
    }
    return nodes;
  }

  function measure(nodes, el, range, origin, scaleX, scaleY, mode) {
    const pieces = [];
    const scramble = mode === 'scramble';
    const fadeLabels = mode === 'auto';
    const wholeLabel = fadeLabels && (el.dataset.textReveal === 'brackets' || BRACKETS.test(el.textContent.trim()));
    const typography = new Map();

    for (const node of nodes) {
      const parent = node.parentElement;
      let type = typography.get(parent);
      if (!type) {
        const style = getComputedStyle(parent);
        const css = TEXT_STYLE.map(prop => [prop, style.getPropertyValue(prop)]);
        // Le calque d'un libellé suit la couleur du lien pendant le shuffle.
        // Un span interne peut avoir sa propre couleur et doit la conserver.
        if (!scramble || parent !== el) {
          css.push(['color', style.color], ['-webkit-text-fill-color', style.webkitTextFillColor]);
        }
        type = {
          css,
          size: parseFloat(style.fontSize),
          whiteSpace: /^(pre|break-spaces)/.test(style.whiteSpace) ? 'pre' : 'nowrap',
          fade: fadeLabels && (wholeLabel || BRACKETS.test(parent.textContent.trim()))
        };
        typography.set(parent, type);
      }

      function rects(start, end) {
        range.setStart(node, start);
        range.setEnd(node, end);
        return Array.from(range.getClientRects()).filter(rect => rect.width > 0.01 && rect.height > 0);
      }

      let start = 0;
      while (start < node.length) {
        let end = node.length;
        let boxes = rects(start, end);
        if (!boxes.length) break;
        // Cherche la fin de la ligne dans le texte déjà mis en page par le navigateur.
        // Une recherche dichotomique évite de mesurer chaque mot ou lettre.
        if (boxes.length > 1) {
          let low = start + 1;
          let high = end;
          while (low < high) {
            const middle = Math.ceil((low + high) / 2);
            if (rects(start, middle).length <= 1) low = middle;
            else high = middle - 1;
          }
          end = low;
          boxes = rects(start, end);
        }
        function addPiece(text, box) {
          if (!box) return;
          pieces.push({ node, type, text,
            x: (box.left - origin.left) / scaleX,
            y: (box.top - origin.top) / scaleY,
            w: box.width / scaleX,
            h: box.height / scaleY });
        }
        const text = node.data.slice(start, end);
        if (scramble && boxes.length) {
          // Garde le cadre de chaque mot à sa largeur d'origine.
          for (const word of text.matchAll(/\S+/gu)) {
            const offset = start + word.index;
            addPiece(word[0], rects(offset, offset + word[0].length)[0]);
          }
        } else {
          // Un calque en nowrap supprime les espaces ordinaires à ses bords.
          // Mesure donc le texte visible sans ces espaces pour conserver sa
          // vraie position, notamment avant/après un span inline.
          // Les espaces insécables et les modes pre restent intacts.
          let paintStart = start;
          let paintEnd = end;
          if (type.whiteSpace === 'nowrap') {
            paintStart += text.match(/^[\t\n\f\r ]*/u)[0].length;
            paintEnd -= text.match(/[\t\n\f\r ]*$/u)[0].length;
          }
          if (paintStart < paintEnd) {
            const box = paintStart === start && paintEnd === end
              ? boxes[0] : rects(paintStart, paintEnd)[0];
            addPiece(node.data.slice(paintStart, paintEnd), box);
          }
        }
        start = end;
      }
    }
    return pieces;
  }

  function layerAt(parent, className, x, y, width, height) {
    const layer = document.createElement('span');
    layer.className = className;
    Object.assign(layer.style, { left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px` });
    parent.append(layer);
    return layer;
  }

  function drawPiece(parent, piece, x, y) {
    const run = layerAt(parent, 'sg-reveal-run', x, y, piece.w, piece.h);
    for (const [prop, value] of piece.type.css) run.style.setProperty(prop, value);
    run.style.lineHeight = `${piece.h}px`;
    run.style.whiteSpace = piece.type.whiteSpace;
    return run;
  }

  function build(state, nodes, mode) {
    const { el } = state;
    const scramble = mode === 'scramble';
    if (getComputedStyle(el).position === 'static') {
      state.position = [el.style.getPropertyValue('position'), el.style.getPropertyPriority('position')];
      el.style.position = 'relative';
    }
    // Le calque absolu sert de repère. Sa taille connue permet de neutraliser
    // un éventuel scale d'un parent sans modifier la taille du vrai texte.
    const overlay = state.overlay = layerAt(el, 'sg-reveal-overlay', 0, 0, 100, 100);
    overlay.setAttribute('aria-hidden', 'true');
    const origin = overlay.getBoundingClientRect();
    if (!origin.width || !origin.height) return null;
    const pieces = measure(nodes, el, document.createRange(), origin, origin.width / 100, origin.height / 100, mode);
    if (!pieces.length) return null;

    const rows = [];
    const letters = [];
    const painted = new Set();
    for (const piece of pieces) {
      painted.add(piece.node);
      if (piece.type.fade) {
        const run = drawPiece(overlay, piece, piece.x, piece.y);
        for (const glyph of graphemes(piece.text)) {
          if (!glyph.trim()) {
            run.append(glyph);
            continue;
          }
          const span = document.createElement('span');
          span.className = 'sg-reveal-letter';
          span.textContent = glyph;
          run.append(span);
          letters.push(span);
        }
        continue;
      }

      const center = piece.y + piece.h / 2;
      let row = rows.find(item => Math.abs(item.center - center) < Math.min(item.height, piece.h) * 0.45);
      if (!row) {
        row = { center, height: piece.h, left: piece.x, right: piece.x + piece.w,
          top: piece.y, bottom: piece.y + piece.h, pieces: [], pad: 0 };
        rows.push(row);
      }
      row.left = Math.min(row.left, piece.x);
      row.right = Math.max(row.right, piece.x + piece.w);
      row.top = Math.min(row.top, piece.y);
      row.bottom = Math.max(row.bottom, piece.y + piece.h);
      row.pad = Math.max(row.pad, piece.type.size * 0.2);
      row.pieces.push(piece);
    }

    const lines = [];
    const scrambleRows = [];
    rows.sort((a, b) => a.top - b.top);
    for (const row of rows) {
      if (scramble) {
        let length = 0;
        const words = row.pieces.map(piece => {
          const run = drawPiece(overlay, piece, piece.x, piece.y);
          run.style.overflow = 'hidden';
          run.style.overflow = 'clip visible';
          const text = document.createTextNode(piece.text);
          run.append(text);
          const glyphs = graphemes(piece.text);
          const alphabets = glyphs.map(glyph => {
            if (/\p{N}/u.test(glyph)) return DIGITS;
            if (!/\p{L}/u.test(glyph)) return '';
            return glyph === glyph.toLowerCase() ? LOWER : UPPER;
          });
          const offset = length;
          length += glyphs.length + 1;
          return { run, text, glyphs, alphabets, noise: glyphs.slice(), offset, fixed: 0 };
        });
        scrambleRows.push({ words, length: length - 1, frame: -1, fixed: -1 });
        continue;
      }
      const left = row.left - row.pad;
      const mask = layerAt(overlay, 'sg-reveal-mask', left, row.top,
        row.right - row.left + 2 * row.pad, row.bottom - row.top);
      const move = document.createElement('span');
      move.className = 'sg-reveal-line';
      mask.append(move);
      for (const piece of row.pieces) {
        drawPiece(move, piece, piece.x - left, piece.y - row.top).textContent = piece.text;
      }
      lines.push(move);
    }

    overlay.style.width = '0';
    overlay.style.height = '0';
    for (const node of painted) {
      const source = document.createElement('span');
      source.className = 'sg-reveal-source';
      node.replaceWith(source);
      source.append(node);
      state.sources.push(source);
    }
    return { lines, letters, scrambleRows };
  }

  function addScramble(timeline, rows, duration, stagger) {
    const progress = { time: 0 };
    const ease = gsap.parseEase(TIMING.scrambleEase);

    function render() {
      const frame = Math.floor(progress.time / TIMING.scrambleInterval);
      for (const [index, row] of rows.entries()) {
        if (row.fixed === row.length) continue;
        const elapsed = Math.max(0, progress.time - index * stagger);
        const fixed = Math.round(ease(Math.min(1, elapsed / duration)) * row.length);
        const mix = row.frame !== frame && (elapsed > 0 || row.frame < 0);
        if (!mix && fixed === row.fixed) continue;
        row.fixed = fixed;
        if (mix) row.frame = frame;

        for (const word of row.words) {
          const { glyphs, alphabets, noise } = word;
          if (word.fixed === glyphs.length) continue;
          const count = Math.min(glyphs.length, Math.max(0, fixed - word.offset));
          if (!mix && count === word.fixed) continue;
          for (let i = word.fixed; i < count; i++) noise[i] = glyphs[i];
          word.fixed = count;
          if (count === glyphs.length) word.run.style.overflow = 'visible';
          if (mix) {
            for (let i = count; i < noise.length; i++) {
              const alphabet = alphabets[i];
              if (alphabet) noise[i] = alphabet[Math.floor(Math.random() * alphabet.length)];
            }
          }
          const next = noise.join('');
          if (word.text.data !== next) word.text.data = next;
        }
      }
    }

    render();
    const total = duration + (rows.length - 1) * stagger;
    timeline.to(progress, { time: total, duration: total / 1000, ease: 'none', onUpdate: render }, 0);
  }

  function restore(state) {
    running.delete(state);
    state.timeline?.kill();
    state.timeline = null;
    visibility.unobserve(state.el);
    resize.unobserve(state.el);
    state.el.classList.remove(PENDING);
    state.overlay?.remove();
    state.overlay = null;
    for (const source of state.sources) source.replaceWith(...source.childNodes);
    state.sources.length = 0;
    if (state.position) {
      state.el.style.setProperty('position', ...state.position);
      state.position = null;
    }
    const done = state.done;
    state.done = null;
    done?.();
  }

  function play(el, options = {}) {
    if (feedbacks.has(el)) { options.onComplete?.(); return false; }
    if (!gsap || !el.matches?.(SELECTOR)) { options.onComplete?.(); return false; }
    const state = states.get(el) || prepare(el, true);
    if (el.dataset.textTrigger?.trim() === 'hover' && ancestorRunning(el)) {
      options.onComplete?.();
      return false;
    }
    restore(state);
    if (reduce.matches || document.hidden || !el.isConnected || !el.getClientRects().length ||
        (state.menu && !state.menu.classList.contains('is-revealed'))) {
      options.onComplete?.();
      return false;
    }
    // Le choix explicite « lines » prime sur la détection des parenthèses.
    const mode = options.mode === 'lines' || el.dataset.textReveal === 'lines'
      ? 'lines' : el.dataset.textReveal === 'scramble' ? 'scramble' : 'auto';
    const scramble = mode === 'scramble';
    const defaultDuration = scramble
      ? (options.hover ? TIMING.scrambleHoverDuration : TIMING.scrambleDuration)
      : TIMING.lineDuration;
    const baseDuration = number(el, 'data-text-duration', defaultDuration);
    const duration = options.duration ?? (options.hover
      ? number(el, 'data-text-hover-duration', baseDuration)
      : number(el, 'data-text-entry-duration', baseDuration));
    if (!duration) { options.onComplete?.(); return false; }
    state.done = options.onComplete;
    try {
      const nodes = collect(el);
      const parts = nodes.length && build(state, nodes, mode);
      if (!parts) { restore(state); return false; }
      const delay = ((options.delay ?? 0) + number(el, 'data-text-delay', 0)) / 1000;
      const title = el.matches('h1,h2,h3,h4,h5,h6,[role="heading"]');
      const defaultStagger = options.defaultStagger ??
        (scramble ? TIMING.scrambleStagger : title ? TIMING.titleStagger : TIMING.bodyStagger);
      const stagger = options.stagger ?? number(el, 'data-text-stagger', defaultStagger);
      const timeline = state.timeline = gsap.timeline({ paused: true, delay, onComplete: () => restore(state) });
      if (parts.lines.length) {
        gsap.set(parts.lines, { yPercent: 100 });
        timeline.to(parts.lines, { yPercent: 0, ease: TIMING.lineEase,
          duration: duration / 1000, stagger: stagger / 1000 }, 0);
      }
      if (parts.letters.length) {
        const gap = Math.min(TIMING.letterStagger, TIMING.letterMaxSpread / Math.max(1, parts.letters.length - 1));
        timeline.to(parts.letters, { opacity: 1, ease: 'power1.out',
          duration: TIMING.letterDuration / 1000, stagger: gap / 1000 }, 0);
      }
      if (parts.scrambleRows.length) {
        const fadeDuration = Math.min(duration, options.fadeDuration ?? TIMING.scrambleFadeDuration);
        if (fadeDuration > 0) {
          gsap.set(state.overlay, { opacity: options.hover ? TIMING.scrambleHoverOpacity : 0 });
          timeline.to(state.overlay, { opacity: 1, duration: fadeDuration / 1000, ease: 'power1.out' }, 0);
        }
        addScramble(timeline, parts.scrambleRows, duration, stagger);
      }
      state.width = undefined;
      running.add(state);
      visibility.observe(el);
      resize.observe(el);
      timeline.play();
      return true;
    } catch (error) {
      restore(state);
      console.error('[Apparition du texte]', error);
      return false;
    }
  }

  const visibility = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const state = states.get(entry.target);
      if (state && running.has(state) && !entry.isIntersecting) restore(state);
    }
  });
  const resize = new ResizeObserver(entries => {
    for (const { target, contentRect } of entries) {
      const state = states.get(target);
      if (!state || !running.has(state)) continue;
      if (state.width !== undefined && Math.abs(state.width - contentRect.width) > 1) restore(state);
      else state.width = contentRect.width;
    }
  });
  function onEntrance(entries, observer) {
    if (observer !== entrance) return;
    for (const entry of entries) {
      const state = states.get(entry.target);
      if (!state) continue;
      if (!entry.isIntersecting) { state.inside = false; continue; }
      if (!state.inside && (!state.entered || state.repeat)) {
        state.entered = true;
        play(state.el);
      }
      state.inside = true;
      if (!state.repeat && state.entered) {
        scrollTargets.delete(state.el);
        observer.unobserve(state.el);
      }
    }
  }

  function updateEntrance() {
    // Les marges en pourcentage de l'observateur se rapportent à sa largeur.
    const inset = Math.round(document.documentElement.clientHeight * (1 - SCROLL_START));
    if (inset === entranceInset) return;
    entranceInset = inset;
    entrance?.disconnect();
    entrance = new IntersectionObserver(onEntrance, { root: document, rootMargin: `0px 0px -${inset}px 0px` });
    for (const el of scrollTargets) entrance.observe(el);
  }

  function ancestorRunning(el) {
    for (let parent = el.parentElement?.closest(SELECTOR); parent; parent = parent.parentElement?.closest(SELECTOR)) {
      if (running.has(states.get(parent))) return true;
    }
    return false;
  }

  function bindHoverLabel(state, target, label) {
    const { el } = state;
    const original = feedbacks.get(el)?.nodes.map(node => node.textContent).join('') ?? el.textContent;
    let pointer = false;
    let focus = false;
    let alternate = false;
    function update(animate = true) {
      const feedback = feedbacks.get(el);
      if (feedback && !feedback.restoring) return;
      const active = pointer || (focus && keyboardInput);
      if (active === alternate) return;
      alternate = active;
      // Retire le calque précédent avant de mesurer le nouveau libellé.
      restore(state);
      (feedback?.layer || el).textContent = active ? label : original;
      if (animate && !feedback) play(el, { hover: true });
    }
    state.restoreLabel = (animate = true) => { alternate = null; update(animate); };
    target.addEventListener('pointerenter', event => {
      if (event.pointerType === 'touch' || el.closest(`.${PENDING}`) || ancestorRunning(el)) return;
      pointer = true;
      update();
    });
    target.addEventListener('pointerleave', () => { pointer = false; update(); });
    target.addEventListener('focusin', () => { focus = true; update(); });
    target.addEventListener('focusout', event => {
      if (target.contains(event.relatedTarget)) return;
      focus = false;
      update();
    });
  }

  function prepare(el, managed = false) {
    const triggers = new Set((el.dataset.textTrigger || 'scroll').trim().split(/\s+/));
    const atLoad = triggers.has('load');
    const atScroll = triggers.has('scroll');
    const state = { el, menu: el.closest('.menu_panel'), repeat: el.dataset.textRepeat === 'true',
      entered: false, inside: false, sources: [] };
    states.set(el, state);
    // Les anciennes valeurs shuffle restent en mode apparition, sans réactiver les survols historiques.
    if (triggers.has('hover') && el.dataset.textReveal !== 'shuffle') {
      const target = el.closest('[data-text-hover="true"]') || el.closest('button,.button,[role="button"]') || el;
      const label = el.dataset.textReveal === 'scramble' && el.dataset.textHoverText?.trim();
      if (label) bindHoverLabel(state, target, label);
      else target.addEventListener('pointerenter', event => {
          if (event.pointerType === 'touch' || running.has(state) || el.closest(`.${PENDING}`) ||
              ancestorRunning(el)) return;
          play(el, { hover: true });
        });
    }
    if (feedbacks.has(el) || managed || state.menu || triggers.has('manual') ||
        el.parentElement?.closest('[data-text-trigger~="manual"]')) return state;
    if ((!atLoad && !atScroll) || !collect(el).length) return state;

    el.classList.add(PENDING);
    if (atLoad && atScroll) {
      const rect = el.getBoundingClientRect();
      const line = document.documentElement.clientHeight - entranceInset;
      if (rect.bottom > 0 && rect.top <= line && rect.right > 0 && rect.left < innerWidth) {
        state.inside = play(el);
      }
    } else if (atLoad) {
      play(el);
    }
    if (atScroll) {
      scrollTargets.add(el);
      entrance.observe(el);
    }
    return state;
  }

  function stop(el) {
    const state = states.get(el);
    if (state) restore(state);
  }
  function stopAll() { for (const state of [...running]) restore(state); }

  function fadeCopy(feedback, opacity, duration, done) {
    const { layer, animation: previous } = feedback;
    const from = getComputedStyle(layer).opacity;
    if (reduce.matches || !duration || !layer.animate) {
      previous?.cancel();
      feedback.animation = null;
      layer.style.opacity = opacity;
      done();
      return;
    }
    // Anime seulement le calque temporaire, sans modifier l'opacité du lien.
    const animation = layer.animate([{ opacity: from }, { opacity }], {
      duration, easing: COPY_EMAIL.ease, fill: 'forwards'
    });
    feedback.animation = animation;
    previous?.cancel();
    animation.onfinish = () => { if (feedback.animation === animation) done(); };
  }

  function showCopyFeedback(el, message) {
    // Conserve les vrais nœuds : les attributs, spans et liens internes restent intacts.
    stop(el);
    let feedback = feedbacks.get(el);
    if (!feedback) {
      const layer = document.createElement('span');
      layer.className = 'sg-copy-feedback';
      feedback = { nodes: Array.from(el.childNodes), layer };
      layer.append(...feedback.nodes);
      el.replaceChildren(layer);
      feedbacks.set(el, feedback);
    }
    clearTimeout(feedback.timer);
    el.classList.remove(PENDING);
    feedback.restoring = false;
    fadeCopy(feedback, 0, COPY_EMAIL.fadeOut, () => {
      feedback.layer.textContent = message;
      fadeCopy(feedback, 1, COPY_EMAIL.fadeIn, () => {
        // Le délai de lecture commence une fois le message entièrement visible.
        feedback.timer = setTimeout(() => {
          fadeCopy(feedback, 0, COPY_EMAIL.fadeOut, () => {
            feedback.restoring = true;
            feedback.layer.replaceChildren(...feedback.nodes);
            states.get(el)?.restoreLabel?.(false);
            fadeCopy(feedback, 1, COPY_EMAIL.fadeIn, () => {
              feedback.animation?.cancel();
              el.replaceChildren(...feedback.layer.childNodes);
              feedbacks.delete(el);
            });
          });
        }, COPY_EMAIL.duration);
      });
    });
  }

  let copyStatus;
  async function copyEmail(target) {
    const address = target.dataset.copyEmail?.trim();
    if (!address || copying.has(target)) return;
    const label = target.querySelector('[data-copy-email-label]') || target;
    copying.add(target);
    let message;
    try {
      // Appel direct depuis le clic : conserve l'autorisation du geste utilisateur.
      await navigator.clipboard.writeText(address);
      message = COPY_EMAIL.message;
    } catch {
      message = COPY_EMAIL.error;
    } finally {
      copying.delete(target);
    }
    if (!target.isConnected) return;
    showCopyFeedback(label, message);
    if (!copyStatus) {
      copyStatus = document.createElement('span');
      copyStatus.setAttribute('role', 'status');
      copyStatus.setAttribute('aria-live', 'polite');
      copyStatus.setAttribute('aria-atomic', 'true');
      Object.assign(copyStatus.style, { position: 'fixed', width: '1px', height: '1px',
        overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap' });
      document.body.append(copyStatus);
    }
    copyStatus.textContent = message === COPY_EMAIL.message
      ? `Adresse e-mail copiée : ${address}` : 'Copie impossible. Vous pouvez sélectionner et copier l’adresse manuellement.';
  }

  document.addEventListener('pointerdown', () => { keyboardInput = false; }, true);
  document.addEventListener('keydown', event => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    keyboardInput = true;
    const target = event.target.closest?.('[data-copy-email]');
    if (target && target.tagName !== 'BUTTON' && event.key === ' ') {
      event.preventDefault();
      if (!event.repeat) target.click();
    }
  }, true);
  // La capture empêche aussi le gestionnaire d'ancres du menu de fermer le panneau.
  document.addEventListener('click', event => {
    const target = event.target.closest?.('[data-copy-email]');
    if (!target || !target.dataset.copyEmail?.trim() || event.button > 0) return;
    event.preventDefault();
    copyEmail(target);
  }, true);
  function visit(target, action) {
    if (!(target instanceof Element)) return;
    if (target.matches(SELECTOR)) action(target);
    for (const el of target.querySelectorAll(SELECTOR)) action(el);
  }
  const api = {
    play,
    stop,
    pause: el => states.get(el)?.timeline?.pause(),
    isRunning: el => running.has(states.get(el))
  };
  window.sgTextReveal = api;
  document.addEventListener('sg-text-replay', event => {
    visit(event.target, el => play(el, { mode: event.detail?.mode }));
  });
  document.addEventListener('sg-text-reset', event => visit(event.target, stop));
  document.addEventListener('sg-menu-reveal', event => visit(event.target, play));
  document.addEventListener('sg-menu-reset', event => visit(event.target, stop));
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopAll(); });
  window.addEventListener('blur', stopAll);
  let width = innerWidth;
  let entranceResizeTimer;
  window.addEventListener('resize', () => {
    if (scrollTargets.size) {
      clearTimeout(entranceResizeTimer);
      entranceResizeTimer = setTimeout(updateEntrance, 150);
    }
    if (width === innerWidth) return;
    width = innerWidth;
    stopAll();
  }, { passive: true });
  document.fonts?.addEventListener('loadingdone', stopAll);
  reduce.addEventListener('change', () => {
    if (!reduce.matches) return;
    stopAll();
    for (const { el } of states.values()) el.classList.remove(PENDING);
  });

  async function init() {
    for (const target of document.querySelectorAll('a[data-copy-email]')) target.setAttribute('role', 'button');
    try {
      await document.fonts?.ready;
      gsap = window.gsap;
      if (!gsap || reduce.matches) {
        // Le changement de libellé reste disponible sans animation.
        for (const el of document.querySelectorAll('[data-text-reveal="scramble"][data-text-hover-text][data-text-trigger~="hover"]')) {
          prepare(el, true);
        }
        return;
      }
      updateEntrance();
      for (const el of document.querySelectorAll(SELECTOR)) prepare(el);
    } catch (error) {
      for (const { el } of states.values()) el.classList.remove(PENDING);
      console.error('[Apparition du texte]', error);
    } finally {
      document.documentElement.classList.remove('sg-text-boot');
      clearTimeout(window.__sgTextBootTimer);
    }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
;

/* 03-pixel-images.js */

// Dépixellisation uniquement : aucune déformation, aucune parallaxe, aucun Three.js.
// data-image-reveal="load", "scroll" ou "scroll-mobile" (scroll jusqu'à 991 px).
// Le canvas suit les dimensions de l'image. Pour la parallaxe, déplacer leur parent commun.
// 5 novembre 2026 : Services responsive et première grande image desktop.
(() => {
  if (window.__sgPixelImages) return;
  window.__sgPixelImages = true;
  const STEPS = [8, 16, 32, 48, 96, 128], STEP_MS = 100;
  const FADE_MS = 160;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const compact = matchMedia('(max-width: 991px)');
  const states = new Map(), active = new Set();
  const completed = new WeakSet();
  let candidates = [];
  let timer = 0;

  function restore(state, finished = true) {
    state.done = true;
    if (finished && state.automatic) completed.add(state.img);
    state.loading = false;
    active.delete(state);
    geometryObserver.unobserve(state.img);
    clearTimeout(state.timeout);
    state.fade?.cancel();
    state.canvas?.remove();
    state.canvas = null;
    state.img.classList.remove('sg-pixel-waiting');
    if (state.addedPosition) state.host.classList.remove('sg-pixel-host');
    observer.unobserve(state.img);
    state.img.removeEventListener('load', state.onLoad);
    state.img.removeEventListener('error', state.onError);
    if (state.mode === 'load') window.__sgPixelIntro?.finish();
    if (state.mode === 'menu') {
      if (state.originalLoading === null) state.img.removeAttribute('loading');
      else state.img.setAttribute('loading', state.originalLoading);
    }
    states.delete(state.img);
    if (!states.size) panels.disconnect();
    if (!active.size) { clearTimeout(timer); timer = 0; }
    // Signal émis après retrait du canvas et rétablissement de l'image native.
    if (finished) state.img.dispatchEvent(new Event('sg-pixel-complete'));
  }

  function position(value, space) {
    if (value === 'center') return space / 2;
    if (value === 'left' || value === 'top') return 0;
    if (value === 'right' || value === 'bottom') return space;
    if (/^-?[\d.]+%$/.test(value)) return space * parseFloat(value) / 100;
    if (/^-?[\d.]+px$/.test(value) || value === '0') return parseFloat(value);
    throw new Error('Position complexe : conserver l’image native.');
  }

  function fitImage(img, width, height, style) {
    let sx = width / img.naturalWidth, sy = height / img.naturalHeight;
    if (style.objectFit === 'cover') sx = sy = Math.max(sx, sy);
    else if (style.objectFit === 'contain') sx = sy = Math.min(sx, sy);
    else if (style.objectFit === 'none') sx = sy = 1;
    else if (style.objectFit === 'scale-down') sx = sy = Math.min(1, sx, sy);
    const p = style.objectPosition.trim().split(/\s+/);
    if (p.length > 2) throw new Error('Position complexe');
    if (p.length === 1) /^(top|bottom)$/.test(p[0]) ? p.unshift('50%') : p.push('50%');
    if (/^(top|bottom)$/.test(p[0]) || /^(left|right)$/.test(p[1])) p.reverse();
    const w = img.naturalWidth * sx, h = img.naturalHeight * sy;
    return {x:position(p[0], width - w), y:position(p[1], height - h), w, h};
  }

  function syncGeometry(state, box) {
    const {img, host, canvas} = state;
    const style = getComputedStyle(img);
    // Dimensions locales, sans le scale éventuel de la card ; conserver les sous-pixels.
    const width = box ? box.width : parseFloat(style.width) || img.clientWidth;
    const height = box ? box.height : parseFloat(style.height) || img.clientHeight;
    if (!width || !height || style.transform !== 'none' ||
        ['paddingLeft','paddingRight','paddingTop','paddingBottom','borderLeftWidth','borderRightWidth','borderTopWidth','borderBottomWidth']
          .some(key => parseFloat(style[key]) > 0)) throw new Error('Conserver l’image native.');
    let left = img.offsetLeft, top = img.offsetTop, parent = img.offsetParent;
    while (parent && parent !== host) {
      left += parent.offsetLeft + parent.clientLeft;
      top += parent.offsetTop + parent.clientTop;
      parent = parent.offsetParent;
    }
    if (parent !== host) throw new Error('Cadre non positionné.');
    const geometry = [width, height, left, top, style.objectFit, style.objectPosition,
      style.borderRadius, img.naturalWidth, img.naturalHeight].join('|');
    if (geometry === state.geometry) return false;
    Object.assign(state, {width, height, geometry, fit:fitImage(img, width, height, style)});
    Object.assign(canvas.style, {left:`${left}px`, top:`${top}px`, width:`${width}px`,
      height:`${height}px`, borderRadius:style.borderRadius});
    return true;
  }

  // Observer uniquement les images dont l'effet est en cours, pas toute la page au scroll.
  // Le canvas absolu ne participe pas au calcul de la taille de l'image observée.
  const geometryObserver = new ResizeObserver(entries => {
    for (const entry of entries) {
      const state = states.get(entry.target);
      if (!state?.canvas || !active.has(state)) continue;
      try {
        if (syncGeometry(state, entry.contentRect)) draw(state, state.step);
      } catch { restore(state); }
    }
  });

  function draw(state, step) {
    // Petit canvas agrandi par le CSS : pas de lecture de pixels ni de copie réseau.
    const {canvas, ctx, width, height, fit, img} = state;
    canvas.width = Math.max(1, Math.round(STEPS[step] * width / Math.max(width, height)));
    canvas.height = Math.max(1, Math.round(STEPS[step] * height / Math.max(width, height)));
    const sx = canvas.width / width, sy = canvas.height / height;
    ctx.drawImage(img, fit.x * sx, fit.y * sy, fit.w * sx, fit.h * sy);
    state.step = step;
  }

  function schedule() {
    clearTimeout(timer);
    timer = 0;
    if (!active.size) return;
    const next = Math.min(...Array.from(active, s => s.start + (s.step + 1) * s.stepMs));
    timer = setTimeout(tick, Math.max(1, next - performance.now()));
  }

  function tick() {
    timer = 0;
    const now = performance.now();
    for (const state of active) {
      const step = Math.floor((now - state.start) / state.stepMs);
      if (step >= STEPS.length - 1 || !state.img.isConnected || reduced.matches || document.hidden) restore(state);
      else if (step !== state.step) {
        try { draw(state, step); } catch { restore(state); }
      }
    }
    schedule();
  }

  function start(state) {
    if (state.done || state.canvas || !state.inView) return;
    if (state.panel && !state.panel.classList.contains('is-active')) return;
    if (reduced.matches || document.hidden) { restore(state); return; }
    const {img} = state;
    if (!state.loading) {
      state.loading = true;
      // Repli plus court pour les images d'entrée : elles portent le LCP.
      state.timeout = setTimeout(() => restore(state), state.mode === 'load' ? 1500 : 3000);
    }
    if (!img.complete) return;
    if (!img.naturalWidth) { restore(state); return; }
    try {
      const host = img.parentElement.tagName === 'PICTURE' ? img.parentElement.parentElement : img.parentElement;
      state.host = host;
      if (getComputedStyle(host).position === 'static') {
        host.classList.add('sg-pixel-host');
        state.addedPosition = true;
      }
      const canvas = document.createElement('canvas');
      state.canvas = canvas;
      canvas.className = 'sg-pixel-canvas';
      canvas.setAttribute('aria-hidden', 'true');
      state.ctx = canvas.getContext('2d');
      if (!state.ctx) { restore(state); return; }
      syncGeometry(state);
      draw(state, 0);
      const requestedDuration = Number(img.dataset.imageDuration);
      const duration = Number.isFinite(requestedDuration) && requestedDuration > 0
        ? Math.max(100, Math.min(requestedDuration, 3000))
        : STEP_MS * (STEPS.length - 1);
      state.stepMs = duration / (STEPS.length - 1);
      host.append(canvas);
      // Images d'entrée : canvas opaque posé directement sur l'image visible,
      // pour que le navigateur compte l'image dès maintenant (LCP).
      // Autres modes : le fondu et la dépixellisation partent ensemble.
      const underlay = state.mode === 'load';
      if (!underlay) state.fade = canvas.animate?.([{opacity: 0}, {opacity: 1}], {
        duration: Math.min(FADE_MS, duration / 2), easing: 'ease-out', fill: 'both'
      });
      if (!underlay) img.classList.add('sg-pixel-waiting');
      if (state.mode === 'load') window.__sgPixelIntro?.finish();
      clearTimeout(state.timeout);
      state.start = performance.now();
      active.add(state);
      geometryObserver.observe(img);
      schedule();
    } catch { restore(state); }
  }

  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const state = states.get(entry.target);
      if (!state) continue;
      state.inView = entry.isIntersecting;
      if (state.inView) start(state);
      else if (state.canvas || state.loading) restore(state);
    }
  }, {threshold:0, rootMargin:'0px 0px -8% 0px'});

  // Les visuels Services superposés attendent leur première activation visible.
  const panels = new MutationObserver(records => {
    const changed = new Set(records.map(record => record.target));
    for (const state of states.values()) {
      if (!changed.has(state.panel)) continue;
      if (state.panel.classList.contains('is-active')) start(state);
      else if (state.canvas || state.loading) restore(state);
    }
  });

  function stopAll() { for (const state of states.values()) restore(state); window.__sgPixelIntro?.finish(); }
  window.addEventListener('resize', () => { for (const state of active) restore(state); }, {passive:true});
  window.addEventListener('pagehide', stopAll);
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopAll(); });
  reduced.addEventListener('change', () => { if (reduced.matches) stopAll(); });
  document.addEventListener('sg-pixel-expired', () => {
    for (const state of states.values()) if (state.mode === 'load') restore(state);
  });


  // Rejouer le même effet sur une image décorative, notamment Services au survol.
  document.addEventListener('sg-pixel-replay', event => {
    const img = event.target;
    if (!(img instanceof HTMLImageElement)) return;
    if (states.has(img)) restore(states.get(img));
    if (reduced.matches || document.hidden) return;
    const state = {img, mode:'replay', done:false, inView:true};
    state.onLoad = () => start(state);
    state.onError = () => restore(state);
    states.set(img, state);
    img.addEventListener('load', state.onLoad);
    img.addEventListener('error', state.onError);
    img.classList.add('sg-pixel-waiting');
    start(state);
  });
  document.addEventListener('sg-pixel-reset', event => {
    const state = states.get(event.target);
    if (state?.mode === 'replay') restore(state);
  });
  // Une scène peut écourter cet effet si un scroll rapide l'a déjà dépassée.
  // restore rend l'image native et supprime le canvas avant la suite du mouvement.
  document.addEventListener('sg-pixel-finish', event => {
    const state = states.get(event.target);
    if (state) restore(state);
  });

  // Même moteur, rejoué à l'ouverture du menu.
  document.addEventListener('sg-menu-prepare', event => {
    if (reduced.matches || document.hidden) return;
    for (const img of event.target.querySelectorAll('.menu_panel_photo')) {
      if (states.has(img)) restore(states.get(img));
      const state = {img, mode:'menu', menu:event.target, done:false, inView:false,
        loading:true, originalLoading:img.getAttribute('loading')};
      state.onLoad = () => start(state);
      state.onError = () => restore(state);
      states.set(img, state);
      img.classList.add('sg-pixel-waiting');
      img.addEventListener('load', state.onLoad);
      img.addEventListener('error', state.onError);
      state.timeout = setTimeout(() => restore(state), 3000);
      // Téléchargement à la première ouverture seulement, pas au chargement mobile.
      img.loading = 'eager';
    }
  });
  document.addEventListener('sg-menu-reveal', event => {
    for (const state of states.values()) if (state.menu === event.target) {
      state.inView = true;
      start(state);
    }
  });
  document.addEventListener('sg-menu-reset', event => {
    for (const state of states.values()) if (state.menu === event.target) restore(state);
  });

  const eligible = img => img.dataset.imageReveal !== 'scroll-mobile' || compact.matches;
  const panelFor = img => img.closest('[data-service-media]') ||
    (!compact.matches ? img.closest('[data-service-sticky-media]') : null);

  function register(img) {
    if (states.has(img) || completed.has(img) || !eligible(img)) return;
    const mode = img.dataset.imageReveal === 'load' ? 'load' : 'scroll';
    if (mode === 'load' && window.__sgPixelIntro?.pending === false) return;
    const state = {img, mode, automatic:true, done:false, inView:false, panel:panelFor(img)};
    state.onLoad = () => start(state);
    state.onError = () => restore(state);
    states.set(img, state);
    if (state.panel) panels.observe(state.panel, {attributes:true, attributeFilter:['class']});
    img.addEventListener('load', state.onLoad);
    img.addEventListener('error', state.onError);
    if (mode === 'load') {
      const rect = img.getBoundingClientRect();
      state.inView = rect.bottom > 0 && rect.top < innerHeight && rect.width > 0;
      if (state.inView) start(state); else restore(state);
    } else {
      img.classList.add('sg-pixel-waiting');
      observer.observe(img);
    }
  }

  function syncBreakpoint() {
    for (const state of states.values()) {
      if (!state.automatic) continue;
      if (!eligible(state.img) || state.panel !== panelFor(state.img)) {
        // Un visuel encore en attente reste éligible au retour sur ce breakpoint.
        restore(state, !!state.canvas);
      }
    }
    if (!reduced.matches && !document.hidden) candidates.forEach(register);
  }
  compact.addEventListener('change', syncBreakpoint);

  function init() {
    if (reduced.matches || document.hidden) { window.__sgPixelIntro?.finish(); return; }
    candidates = [...document.querySelectorAll(
      'img[data-image-reveal="load"],img[data-image-reveal="scroll"],img[data-image-reveal="scroll-mobile"]'
    )].filter(img => !img.closest('.menu_panel'));
    candidates.forEach(register);
    if (![...states.values()].some(state => state.mode === 'load')) window.__sgPixelIntro?.finish();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, {once:true});
  else init();
})();
;

/* 04-image-parallax.js */

/*
 * PARALLAXE VERTICALE — PROCESS / SERVICES RESPONSIVE / IMAGES AU CHOIX
 * data-image-parallax="true" : tous les écrans ; "mobile" : jusqu'à 991 px.
 * Attribut sur le calque intérieur de chaque cadre, ou sur l'image seule.
 * Hauteur supplémentaire et cadrage définis dans le Designer.
 * Projets plein écran : script dédié projects-fullscreen, sans cet attribut.
 * Hero : autorisé uniquement avec "mobile", sans toucher au transfert desktop.
 * Dépendances déjà présentes : GSAP + ScrollTrigger.
 * Version du 5 novembre 2026 — repère stable pour les items Services.
 */
(() => {
  function init() {
    if (window.__sgImageParallax) return;
    const selector = '[data-image-parallax="true"], [data-image-parallax="mobile"]';
    const layers = [...document.querySelectorAll(selector)].filter(layer =>
      !layer.parentElement?.closest(selector)
    );
    if (!layers.length) return;
    if (!window.gsap || !window.ScrollTrigger) {
      console.warn('[image-parallax] Placer le script après GSAP et ScrollTrigger.');
      return;
    }

    gsap.registerPlugin(ScrollTrigger);
    const media = gsap.matchMedia();
    window.__sgImageParallax = media;

    media.add({
      desktop: '(min-width: 992px)',
      motion: '(prefers-reduced-motion: no-preference)'
    }, context => {
      // Les conditions matchMedia sont alternatives : vérifier motion explicitement.
      if (!context.conditions.motion) return;

      // Mesures à l'initialisation / refresh uniquement, aucune lecture au scroll.
      // Le calque est Absolute ; son parent direct est le cadre Relative / Hidden.
      function bounds(layer) {
        const frame = layer.parentElement;
        if (layer.offsetParent !== frame || !frame?.clientHeight || !layer.offsetHeight) {
          return { from: 0, to: 0 };
        }
        const above = Math.max(0, -layer.offsetTop);
        const below = Math.max(0, layer.offsetTop + layer.offsetHeight - frame.clientHeight);
        return {
          from: -Math.max(0, below - 1) / layer.offsetHeight * 100,
          to: Math.max(0, above - 1) / layer.offsetHeight * 100
        };
      }

      layers.forEach((layer, index) => {
        const mobileOnly = layer.dataset.imageParallax === 'mobile';
        if (mobileOnly && context.conditions.desktop) return;
        // Le Hero desktop reste entièrement piloté par son script de transfert.
        const hero = layer.closest('.section_hero, [data-hero-photo], .sg-hero-photo-flight') ||
          layer.matches('.hero_img, .sg-hero-photo-image');
        if (hero && !mobileOnly) return;
        const frame = layer.parentElement;
        if (!frame || !layer.getClientRects().length || !frame.getClientRects().length) return;
        // Process / Services : le wrapper reste dans le flux, contrairement à l'item qui
        // est déplacé par le chevauchement. Ce repère reste stable au refresh.
        const trigger = layer.closest('.process_item-wrap, .service-sticky_item-wrap') || frame;
        const introMain = hero && layer.closest('.main-wrap');
        function heroPosition(edge, viewportEdge) {
          // Mesurer le Hero à sa position finale, même pendant la remontée de l’intro.
          const translate = getComputedStyle(introMain).translate.split(' ');
          const offset = document.documentElement.classList.contains('sg-home-loading')
            ? parseFloat(translate[1]) || 0 : 0;
          return offset ? `${edge}-=${offset}px ${viewportEdge}` : `${edge} ${viewportEdge}`;
        }
        gsap.fromTo(layer, { yPercent: () => bounds(layer).from }, {
          yPercent: () => bounds(layer).to,
          ease: 'none',
          scrollTrigger: {
            id: `sg-image-parallax-${index}`,
            trigger,
            start: introMain ? () => heroPosition('top', 'bottom') : 'top bottom',
            end: introMain ? () => heroPosition('bottom', 'top') : 'bottom top',
            scrub: true,
            invalidateOnRefresh: true,
            refreshPriority: -2
          }
        });
      });

      // gsap.matchMedia restaure automatiquement les transforms au changement
      // de breakpoint et lorsque la réduction des animations est demandée.
    });
  }

  if (document.readyState === 'complete') init();
  else window.addEventListener('load', init, { once: true });
})();
;

/* 05-cursor.js */

(() => {
  const FOLLOW_TIME = 85;
  // Durées en millisecondes. 0 désactive le shuffle ou son fondu.
  const SHUFFLE_DURATION = 700;
  const SHUFFLE_FADE = 240;
  const SHUFFLE_INTERVAL = 50;
  const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const LOWER_LETTERS = LETTERS.toLowerCase();
  const segmenter = typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter('fr', { granularity: 'grapheme' })
    : null;
  const BUTTON = 'a[href], button, [role="button"], input, select, textarea, summary, [contenteditable="true"]';
  const THEME_ZONE = '[data-cursor-theme="true"]';
  const media = matchMedia('(min-width: 992px) and (any-hover: hover) and (any-pointer: fine) and (prefers-reduced-motion: no-preference)');
  const allowed = () => media.matches && !document.hidden;

  function init() {
    if (document.querySelector('.sg-cursor')) return;
    const cursor = document.createElement('div');
    cursor.className = 'sg-cursor';
    cursor.dataset.variant = 'default';
    cursor.setAttribute('aria-hidden', 'true');
    const shape = document.createElement('div');
    shape.className = 'sg-cursor__shape';
    const label = document.createElement('span');
    label.className = 'sg-cursor__label';
    // Le texte original réserve sa place pendant que le calque visible shuffle.
    const original = document.createElement('span');
    original.className = 'sg-cursor__original';
    const visual = document.createElement('span');
    visual.className = 'sg-cursor__shuffle';
    label.append(original, visual);
    shape.append(label);
    cursor.append(shape);
    document.body.append(cursor);

    let frame = 0, lastTime = 0, active = false, known = false, hitTest = false;
    let x = 0, y = 0, mouseX = 0, mouseY = 0, targetX = 0, targetY = 0;
    let text = '', textWidth = 0, textHeight = 0, offsetX = 16, offsetY = 20;
    let themeZone = null;
    let textOwner = null, shuffle = null, needsMeasure = false;

    function selectTheme(element) {
      // La zone la plus proche gagne. En dehors des zones déclarées, le curseur
      // reprend les couleurs du body (par exemple au-dessus du header clair).
      const zone = element?.closest(THEME_ZONE) || document.body;
      if (zone === themeZone) return;
      themeZone = zone;

      // Une lecture de style à l'entrée dans une zone, aucune mesure de taille
      // et aucune relecture pendant les déplacements à l'intérieur de cette zone.
      const css = getComputedStyle(zone);
      const background = css.getPropertyValue('--_theme-colors---cursor-background').trim();
      const foreground = css.getPropertyValue('--_theme-colors---cursor-text').trim()
        || css.getPropertyValue('--_theme-colors---background').trim();
      for (const [name, value] of [
        ['--_theme-colors---cursor-background', background],
        ['--_theme-colors---cursor-text', foreground],
        // Le libellé utilise le fond et le texte du thème de la zone.
        // Le point et les boutons conservent leurs couleurs cursor-*.
        ['--_theme-colors---background', css.getPropertyValue('--_theme-colors---background').trim()],
        ['--_theme-colors---text', css.getPropertyValue('--_theme-colors---text').trim()]
      ]) {
        if (cursor.style.getPropertyValue(name) === value) continue;
        if (value) cursor.style.setProperty(name, value);
        else cursor.style.removeProperty(name);
      }
    }

    function measureText() {
      const css = getComputedStyle(cursor);
      const number = (name, fallback) => {
        const value = parseFloat(css.getPropertyValue(name));
        return Number.isFinite(value) ? value : fallback;
      };
      offsetX = number('--cursor-offset-x', 16);
      offsetY = number('--cursor-offset-y', 20);

      // Le CSS conserve les sauts de ligne. On mémorise la taille réelle une fois
      // à l'affichage/changement de texte pour éviter les bords du viewport.
      // Aucun calcul de largeur pendant les mouvements de souris.
      const rect = shape.getBoundingClientRect();
      textWidth = rect.width;
      textHeight = rect.height;
      needsMeasure = false;
    }

    function finishShuffle() {
      shuffle = null;
      if (visual.textContent !== text) visual.textContent = text;
      visual.style.opacity = '1';
    }

    function renderShuffle(now) {
      if (!shuffle) return;
      const elapsed = Math.max(0, now - shuffle.start);
      if (elapsed >= SHUFFLE_DURATION) { finishShuffle(); return; }

      const fade = SHUFFLE_FADE > 0 ? Math.min(1, elapsed / SHUFFLE_FADE) : 1;
      visual.style.opacity = String(1 - Math.pow(1 - fade, 3));

      const frame = Math.floor(elapsed / SHUFFLE_INTERVAL);
      if (frame === shuffle.frame) return;
      shuffle.frame = frame;

      // Même courbe de résolution et alphabet que le shuffle des autres textes.
      const p = elapsed / SHUFFLE_DURATION;
      const eased = p < 0.5
        ? Math.pow(2, 20 * p - 10) / 2
        : (2 - Math.pow(2, -20 * p + 10)) / 2;
      const fixed = Math.floor(eased * shuffle.chars.length);
      visual.textContent = shuffle.chars.map((char, index) => {
        // Espaces, retours, ponctuation et parenthèses restent à leur place.
        if (index < fixed || !/[\p{L}\p{N}]/u.test(char)) return char;
        const alphabet = char === char.toLowerCase() ? LOWER_LETTERS : LETTERS;
        return alphabet[Math.floor(Math.random() * alphabet.length)];
      }).join('');
    }

    function setText(value) {
      text = value;
      original.textContent = value;
      visual.textContent = value;
      measureText();

      if (SHUFFLE_DURATION <= 0) { finishShuffle(); return; }
      shuffle = {
        start: performance.now(),
        frame: -1,
        chars: segmenter
          ? Array.from(segmenter.segment(value), part => part.segment)
          : Array.from(value)
      };
      renderShuffle(shuffle.start);
    }

    function destination() {
      if (cursor.dataset.variant !== 'text') {
        targetX = mouseX; targetY = mouseY;
        return;
      }
      targetX = Math.max(8, Math.min(mouseX + offsetX, innerWidth - textWidth - 8));
      targetY = Math.max(8, Math.min(mouseY + offsetY, innerHeight - textHeight - 8));
    }
    function hide() {
      cancelAnimationFrame(frame);
      frame = lastTime = 0;
      active = hitTest = false;
      finishShuffle();
      cursor.classList.remove('is-visible');
    }
    function reset() { known = false; themeZone = textOwner = null; hide(); }
    function select(target) {
      const element = target instanceof Element ? target : null;
      selectTheme(element);
      const owner = element?.closest('[data-cursor-text]');
      const value = (owner?.getAttribute('data-cursor-text') || '')
        .replace(/\\r\\n|\\n|\\r/g, '\n')
        .replace(/\r\n?/g, '\n')
        .replace(/[^\S\n]+/g, ' ')
        .trim();
      let variant = 'text';
      if (!value) {
        const explicit = element?.closest('[data-cursor]')?.getAttribute('data-cursor');
        variant = explicit === 'default' || explicit === 'button'
          ? explicit
          : element?.closest(BUTTON) ? 'button' : 'default';
      }
      const variantChanged = cursor.dataset.variant !== variant;
      if (variantChanged) cursor.dataset.variant = variant;
      // Active les styles du texte avant la mesure, notamment après le point.
      if (value) {
        if (value !== text || variantChanged || owner !== textOwner || !active) setText(value);
        else if (needsMeasure) measureText();
      } else {
        finishShuffle();
      }
      textOwner = owner;
      destination();
      if (!active) {
        x = targetX; y = targetY;
        cursor.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      }
      active = true;
      cursor.classList.add('is-visible');
    }
    function tick(time) {
      frame = 0;
      if (!allowed() || !known) { reset(); return; }
      if (hitTest) {
        hitTest = false;
        select(document.elementFromPoint(mouseX, mouseY));
      }
      if (!active) return;
      renderShuffle(time);
      const dt = lastTime ? Math.min(64, time - lastTime) : 16.667;
      lastTime = time;
      const amount = 1 - Math.exp(-dt / FOLLOW_TIME);
      x += (targetX - x) * amount;
      y += (targetY - y) * amount;
      const settled = Math.abs(targetX - x) < 0.1 && Math.abs(targetY - y) < 0.1;
      if (settled) { x = targetX; y = targetY; }
      cursor.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      if (!settled || shuffle) wake();
      else lastTime = 0;
    }
    function wake() { if (!frame) frame = requestAnimationFrame(tick); }
    function move(event) {
      if (event.pointerType !== 'mouse') { reset(); return; }
      if (!allowed()) { reset(); return; }
      mouseX = event.clientX; mouseY = event.clientY;
      known = true;
      select(event.target);
      if (active) wake();
    }
    function recheck() {
      if (known && allowed()) { hitTest = true; wake(); }
    }
    function fontChange() { needsMeasure = true; recheck(); }

    document.addEventListener('pointermove', move, { passive: true });
    document.addEventListener('pointerover', move, { passive: true });
    document.addEventListener('pointerout', event => { if (!event.relatedTarget) reset(); });
    document.addEventListener('pointercancel', reset);
    document.addEventListener('visibilitychange', reset);
    window.addEventListener('blur', reset);
    window.addEventListener('pagehide', reset);
    window.addEventListener('resize', () => { needsMeasure = true; reset(); }, { passive: true });
    window.addEventListener('scroll', recheck, { passive: true, capture: true });
    media.addEventListener('change', reset);
    document.fonts?.ready.then(fontChange);
    document.fonts?.addEventListener('loadingdone', fontChange);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
;

/* 06-column-lines.js */

/* Une entrée par section ; plusieurs fonds peuvent partager un même départ.
   Transitions CSS sur les traits, sans boucle d'animation JavaScript. */
(() => {
  function init() {
    if (window.__sgColumnLines) return;
    const roots = [...document.querySelectorAll('[data-column-lines="true"]')];
    if (!roots.length) return;
    window.__sgColumnLines = true;

    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const groups = new Map();
    const visible = new Set();
    let scheduled = 0;
    let width = document.documentElement.clientWidth;

    function number(root, section, name, fallback) {
      const raw = root.getAttribute(name) ?? section.getAttribute(name);
      const value = raw === null || raw.trim() === '' ? fallback : Number(raw);
      return Number.isFinite(value) ? value : fallback;
    }
    function set(el, name, value) {
      if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value);
    }
    function prepare(root, section) {
      const cols = [...root.querySelectorAll(':scope > .column-lines_col')]
        .filter(col => getComputedStyle(col).display !== 'none');
      const count = cols.length + 1;
      const total = Math.min(5000, Math.max(200,
        number(root, section, 'data-column-lines-duration', 1400)));
      const stagger = Math.min(total * 0.6 / Math.max(1, count - 1), Math.max(0,
        number(root, section, 'data-column-lines-stagger', 24)));
      set(root, '--sg-column-lines-time', `${total - stagger * (count - 1)}ms`);
      set(root, '--sg-column-lines-stagger', `${stagger}ms`);
      cols.forEach((col, i) => set(col, '--sg-column-order', String(i)));
    }
    for (const root of roots) {
      const section = root.closest('[data-column-lines-section="true"]') || root;
      let group = groups.get(section);
      if (!group) {
        let cover = null;
        const selector = section.getAttribute('data-column-lines-cover');
        if (selector) {
          try { cover = document.querySelector(selector); }
          catch { console.warn('[Colonnes] Sélecteur de recouvrement invalide.', selector); }
        }
        group = { section, cover, roots: [] };
        groups.set(section, group);
      }
      group.roots.push(root);
      prepare(root, section);
    }

    function reveal(group) {
      group.roots.forEach(root => root.classList.add('is-column-lines-visible'));
      observer.unobserve(group.section);
      groups.delete(group.section);
      visible.delete(group.section);
      if (!groups.size) {
        observer.disconnect();
        window.removeEventListener('scroll', schedule);
        window.removeEventListener('resize', resize);
        window.removeEventListener('pageshow', resize);
      }
    }
    function check() {
      scheduled = 0;
      for (const section of [...visible]) {
        const group = groups.get(section);
        if (!group || getComputedStyle(section).visibility === 'hidden') continue;
        const rect = section.getBoundingClientRect();
        let top = Math.max(0, rect.top);
        const bottom = Math.min(document.documentElement.clientHeight, rect.bottom);
        if (group.cover) {
          const cover = group.cover.getBoundingClientRect();
          // L'intro est sous le dernier projet : attendre le premier fond
          // réellement découvert au lieu de lancer l'effet sous la carte.
          if (cover.width && cover.height && cover.right > rect.left && cover.left < rect.right &&
              cover.top < bottom && cover.bottom > top) top = Math.max(top, cover.bottom);
        }
        if (bottom - top >= Math.min(24, rect.height)) reveal(group);
      }
    }
    function schedule() {
      if (groups.size && visible.size && !scheduled) scheduled = requestAnimationFrame(check);
    }
    function resize() {
      const next = document.documentElement.clientWidth;
      if (width !== next) {
        width = next;
        groups.forEach(group => group.roots.forEach(root => prepare(root, group.section)));
      }
      schedule();
    }
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) visible.add(entry.target);
        else visible.delete(entry.target);
      }
      schedule();
    });
    function settle() { [...groups.values()].forEach(reveal); }
    reduced.addEventListener('change', () => { if (reduced.matches) settle(); });
    if (reduced.matches) { settle(); return; }
    groups.forEach(group => observer.observe(group.section));
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', resize, { passive: true });
    window.addEventListener('pageshow', resize);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
;

/* 07-footer-parallax.js */

/* Parallaxe du footer : desktop, tablette et mobile. */
(() => {
  // true : fin sous le header fixe (haut visible de la page).
  // false : fin au bord supérieur physique du viewport.
  const FIN_SOUS_HEADER = true;

  function headerHeight() {
    if (!FIN_SOUS_HEADER) return 0;
    const header = document.querySelector('header');
    return header && getComputedStyle(header).position === 'fixed'
      ? header.getBoundingClientRect().height : 0;
  }

  function init() {
    const footer = document.querySelector('[data-footer-parallax]');
    const content = footer?.querySelector(':scope > .footer_parallax-content');
    const shade = footer?.querySelector(':scope > .footer_parallax-shade');
    if (!content || footer.dataset.sgFooterParallaxReady) return;
    if (!window.gsap || !window.ScrollTrigger) return;
    footer.dataset.sgFooterParallaxReady = 'true';
    gsap.registerPlugin(ScrollTrigger);

    gsap.matchMedia().add(
      '(prefers-reduced-motion: no-preference)',
      () => {
        const reveal = gsap.timeline({
          defaults: { duration: 1, ease: 'none' },
          scrollTrigger: {
            trigger: footer,
            // Mesure le footer après les sections épinglées (Process).
            refreshPriority: -1,
            start: 'top bottom',
            // Recalculé selon la hauteur réelle du header définie dans le Designer.
            // clamp termine aussi l'effet si le footer est plus court que l'écran.
            end: () => `clamp(top ${headerHeight()}px)`,
            scrub: true,
            invalidateOnRefresh: true
          }
        });

        reveal.fromTo(content, {
          y: () => -Math.min(footer.offsetHeight, window.innerHeight) * 0.25
        }, { y: 0 }, 0);

        // Le voile reste au-dessus du contenu, dans le footer extérieur.
        if (shade) reveal.fromTo(shade, { opacity: 0.5 }, { opacity: 0 }, 0);

        let frame = 0;
        let width = content.offsetWidth;
        let height = content.offsetHeight;
        const observer = new ResizeObserver(() => {
          if (width === content.offsetWidth && height === content.offsetHeight) return;
          width = content.offsetWidth;
          height = content.offsetHeight;
          cancelAnimationFrame(frame);
          frame = requestAnimationFrame(() => window.__sgRefresh());
        });
        observer.observe(content);

        return () => {
          observer.disconnect();
          cancelAnimationFrame(frame);
        };
      }
    );
  }

  if (document.readyState === 'complete') init();
  else window.addEventListener('load', init, { once: true });
})();
;

/* 08-cookie-consent.js */

(() => {
  'use strict';

  function init() {
    const ID = 'G-JSGSC0853N';
    const KEY = 'simonsimon-consent-v1';
    const VERSION = '2026-12-03.1';
    const TTL = 180 * 24 * 60 * 60 * 1000;
    const MOTION = { enter: 650, exit: 180, afterIntro: 180 };
    const DISABLE = 'ga-disable-' + ID;
    const SETTINGS = '[data-cookie-settings="true"]';
    const banner = document.querySelector('[data-cookie-banner]');

    // Sans interface, aucun chargement Analytics. Une seule initialisation par page.
    if (window.sgCookieConsent) return;
    window[DISABLE] = true;
    if (!banner) return;

    const current = banner.querySelector('[data-cookie-current]');
    const closeButton = banner.querySelector('[data-cookie-close]');
    const acceptButton = banner.querySelector('[data-cookie-accept]');
    const refuseButton = banner.querySelector('[data-cookie-refuse]');
    if (!acceptButton || !refuseButton) return;
    // Le lien existant du footer fonctionne aussi avant l'ajout manuel de l'attribut.
    document.querySelectorAll('a[aria-label="Paramètres des cookies"]:not([data-cookie-settings])')
      .forEach(link => link.setAttribute('data-cookie-settings', 'true'));
    let choice = null;
    let storageAvailable = true;
    let started = false;
    let reloading = false;
    let expiryTimer = 0;
    let opener = null;
    let welcomePending = false;
    let welcomeTimer = 0;
    let cancelWelcome = null;
    let entrance = null;
    let departure = null;
    let afterDeparture = null;

    const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    function waitForIntro(done) {
      let disposed = false;
      let observer = null;
      let fontsReady = document.fonts?.status !== 'loading';
      const root = document.documentElement;
      function cancel() {
        disposed = true;
        observer?.disconnect();
        window.removeEventListener('load', check);
        document.removeEventListener('visibilitychange', check);
      }
      function check() {
        if (disposed || document.hidden || !fontsReady || document.readyState !== 'complete') return;
        if (root.classList.contains('sg-home-loading')) {
          if (!observer) {
            observer = new MutationObserver(check);
            observer.observe(root, { attributes: true, attributeFilter: ['class'] });
          }
          return;
        }
        cancel();
        done();
      }
      window.addEventListener('load', check);
      document.addEventListener('visibilitychange', check);
      if (!fontsReady) {
        const ready = () => { fontsReady = true; check(); };
        document.fonts.ready.then(ready, ready);
      }
      check();
      return cancel;
    }

    function cancelInitialAppearance() {
      cancelWelcome?.();
      cancelWelcome = null;
      clearTimeout(welcomeTimer);
      welcomeTimer = 0;
      welcomePending = false;
    }

    function requestInitialAppearance() {
      if (welcomePending || !banner.hidden) return;
      welcomePending = true;
      cancelWelcome = waitForIntro(() => {
        const reveal = () => {
          welcomePending = false;
          if (!choice) open();
        };
        if (!reduceMotion() && typeof banner.animate === 'function') {
          welcomeTimer = setTimeout(reveal, MOTION.afterIntro);
        } else reveal();
      });
    }

    function valid(record) {
      return !!record && record.version === VERSION
        && typeof record.analytics === 'boolean'
        && Number.isFinite(record.savedAt) && Number.isFinite(record.expiresAt)
        && record.savedAt <= Date.now() + 60000
        && record.expiresAt - record.savedAt === TTL
        && record.expiresAt > Date.now();
    }

    function readChoice() {
      // Si le navigateur interdit le stockage, le choix ne vaut que pour cette page.
      if (!storageAvailable) return valid(choice) ? choice : null;
      try {
        const raw = localStorage.getItem(KEY);
        if (!raw) return null;
        let record;
        try { record = JSON.parse(raw); } catch { record = null; }
        if (valid(record)) return record;
        localStorage.removeItem(KEY);
      } catch { storageAvailable = false; }
      return null;
    }

    function clearAnalyticsStorage() {
      // Suppression limitée aux cookies Analytics du site, pas aux cookies de sécurité.
      let names = [];
      try {
        names = document.cookie.split(';').map(value => value.split('=')[0].trim())
          .filter(name => /^_ga(?:_|$)/.test(name));
      } catch { /* Certains contextes intégrés interdisent aussi document.cookie. */ }
      const parts = location.hostname.split('.');
      const domains = [''];
      for (let i = 0; i < parts.length - 1; i++) {
        domains.push('; Domain=' + parts.slice(i).join('.'));
      }
      for (const name of names) {
        for (const domain of domains) {
          document.cookie = name + '=; Max-Age=0; Path=/' + domain;
        }
      }
      try { localStorage.removeItem('_gcl_ls'); } catch { /* Stockage indisponible. */ }
    }

    function startAnalytics() {
      if (started || !valid(choice) || !choice.analytics) return;
      started = true;
      window[DISABLE] = false;
      window.dataLayer = window.dataLayer || [];
      window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };

      // Mode de consentement basique : cette file reste locale jusqu'à l'accord.
      window.gtag('consent', 'default', {
        analytics_storage: 'denied', ad_storage: 'denied',
        ad_user_data: 'denied', ad_personalization: 'denied'
      });
      window.gtag('consent', 'update', { analytics_storage: 'granted' });
      window.gtag('js', new Date());
      window.gtag('config', ID, {
        allow_google_signals: false,
        allow_ad_personalization_signals: false,
        cookie_expires: Math.max(1, Math.floor((choice.expiresAt - Date.now()) / 1000)),
        cookie_update: false
      });
      const script = document.createElement('script');
      script.id = 'sg-google-analytics';
      script.async = true;
      script.src = 'https://www.googletagmanager.com/gtag/js?id=' + ID;
      document.head.appendChild(script);
    }

    function updateInterface() {
      if (departure) return;
      if (current) {
        current.hidden = !choice;
        current.textContent = choice
          ? 'Choix actuel : statistiques ' + (choice.analytics ? 'acceptées.' : 'refusées.')
          : '';
      }
      if (closeButton) closeButton.hidden = !choice;
      document.querySelectorAll(SETTINGS).forEach(link => {
        link.setAttribute('aria-controls', banner.id);
        link.setAttribute('aria-expanded', String(!banner.hidden));
        if (link.tagName === 'A') link.setAttribute('role', 'button');
      });
    }

    function open(source) {
      if (reloading) return;
      cancelInitialAppearance();
      if (departure) finishClose();
      const wasHidden = banner.hidden;
      opener = source || null;
      banner.hidden = false;
      banner.inert = false;
      updateInterface();
      if (wasHidden && !reduceMotion() && typeof banner.animate === 'function') {
        entrance?.cancel();
        const animation = entrance = banner.animate([
          { opacity: 0 }, { opacity: 1 }
        ], { duration: MOTION.enter, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'both' });
        animation.finished.then(() => {
          if (entrance !== animation) return;
          entrance = null;
          animation.cancel();
        }, () => {});
      }
      // L'affichage initial ne déplace pas le focus. Le lien du footer, lui, le déplace.
      if (source) banner.focus({ preventScroll: true });
    }

    function finishClose() {
      banner.hidden = true;
      banner.inert = false;
      const animation = departure;
      departure = null;
      animation?.cancel();
      updateInterface();
      if (opener && opener.isConnected) opener.focus({ preventScroll: true });
      opener = null;
      const after = afterDeparture;
      afterDeparture = null;
      after?.();
    }

    function close(after) {
      cancelInitialAppearance();
      if (after) afterDeparture = after;
      if (departure) return;
      const style = typeof getComputedStyle === 'function' ? getComputedStyle(banner) : null;
      const from = { opacity: style?.opacity || '1' };
      entrance?.cancel();
      entrance = null;
      if (banner.hidden || reduceMotion() || typeof banner.animate !== 'function') {
        finishClose();
        return;
      }
      banner.inert = true;
      const animation = departure = banner.animate([
        from, { opacity: 0 }
      ], { duration: MOTION.exit, easing: 'ease-out', fill: 'both' });
      const finish = () => { if (departure === animation) finishClose(); };
      animation.finished.then(finish, finish);
    }

    function synchronize() {
      choice = readChoice();
      if (choice) cancelInitialAppearance();
      window[DISABLE] = !(choice && choice.analytics);
      if (choice && choice.analytics) startAnalytics();
      else {
        clearAnalyticsStorage();
        if (started && !reloading) {
          // Le drapeau bloque les envois. Le rechargement décharge aussi la bibliothèque.
          reloading = true;
          close(() => location.reload());
          return;
        }
      }
      clearTimeout(expiryTimer);
      if (choice) {
        // setTimeout ne peut pas attendre 180 jours en un seul appel.
        expiryTimer = setTimeout(synchronize,
          Math.min(choice.expiresAt - Date.now() + 10, 2147483647));
      } else requestInitialAppearance();
      updateInterface();
    }

    function save(analytics) {
      const now = Date.now();
      choice = { version: VERSION, analytics, savedAt: now, expiresAt: now + TTL };
      try { localStorage.setItem(KEY, JSON.stringify(choice)); }
      catch { storageAvailable = false; }
      close();
      synchronize();
    }

    window.sgCookieConsent = { open: () => open(document.activeElement) };

    // Capture uniquement pour que le lien « # » du footer ne déclenche pas l'ancrage.
    document.addEventListener('click', event => {
      const target = event.target.closest('button, ' + SETTINGS);
      if (!target) return;
      if (target.matches(SETTINGS)) {
        event.preventDefault();
        event.stopPropagation();
        open(target);
      } else if (banner.contains(target)) {
        if (target.hasAttribute('data-cookie-accept')) save(true);
        if (target.hasAttribute('data-cookie-refuse')) save(false);
        if (target.hasAttribute('data-cookie-close')) close();
      }
    }, true);
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !banner.hidden && choice) close();
      const link = event.target.closest(SETTINGS);
      if (event.key === ' ' && link && link.tagName === 'A') {
        event.preventDefault();
        open(link);
      }
    });
    window.addEventListener('storage', event => {
      if (event.key === KEY || event.key === null) synchronize();
    });
    window.addEventListener('pageshow', synchronize);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) synchronize();
    });

    choice = readChoice();
    banner.hidden = true;
    synchronize();
    banner.setAttribute('data-cookie-ready', 'true');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else init();
})();

;

/* 09-smooth-scroll-lenis.js */

(() => {
  if (window.__sgSmoothScroll) return;

  const LENIS_URL = 'https://cdn.jsdelivr.net/npm/lenis@1.3.26/dist/lenis.min.js';
  const desktop = matchMedia('(min-width: 992px)');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const safari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent);
  const ios = /iPad|iPhone|iPod/i.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const SAFARI_LERP = 0.14;
  let disposed = false;
  let ready = false;
  let loading;
  let instance;
  let ticker;
  let detachScroll;
  let ticking = false;
  let mounting = false;
  let warned = false;

  const api = window.__sgSmoothScroll = { destroy };
  function eligible() {
    return !disposed && desktop.matches && !reduced.matches && !ios &&
      (!safari || document.body?.getAttribute('data-scroll-safari') !== 'false');
  }

  function safariLerp() {
    const raw = document.body?.getAttribute('data-scroll-safari-lerp');
    const value = raw?.trim() ? Number(raw) : NaN;
    return Number.isFinite(value) && value > 0 && value <= 1 ? value : SAFARI_LERP;
  }

  function loadLenis() {
    if (window.Lenis) return Promise.resolve(window.Lenis);
    if (loading) return loading;
    loading = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = LENIS_URL;
      script.async = true;
      script.onload = () => {
        script.onload = script.onerror = null;
        if (window.Lenis) resolve(window.Lenis);
        else reject(new Error('Lenis indisponible après le chargement.'));
      };
      script.onerror = () => {
        script.onload = script.onerror = null;
        script.remove();
        reject(new Error('Chargement de Lenis indisponible.'));
      };
      document.body.appendChild(script);
    });
    return loading;
  }

  // GSAP appelle ce même écouteur en secondes ; Lenis attend des millisecondes.
  function tick(time) { instance?.raf(time * 1000); }

  function syncTicker() {
    const run = !!instance && !document.hidden;
    if (run === ticking) return;
    ticking = run;
    // Sur Safari, calculer la position avant le rendu de la timeline GSAP.
    if (run) ticker.add(tick, false, safari);
    else ticker?.remove(tick);
  }

  function unmount() {
    if (!instance) return;
    if (ticking) ticker.remove(tick);
    ticking = false;
    detachScroll?.();
    detachScroll = null;
    instance.destroy();
    instance = null;
    ticker = null;
  }

  async function sync() {
    if (!ready || disposed) return;
    if (!eligible()) { unmount(); return; }
    if (instance || mounting) return;
    const { gsap, ScrollTrigger } = window;
    if (!gsap || !ScrollTrigger) {
      if (!warned) console.warn('[Scroll fluide] Charger GSAP et ScrollTrigger avant ce bloc. Scroll natif conservé.');
      warned = true;
      return;
    }
    mounting = true;
    try {
      const Lenis = await loadLenis();
      if (!eligible()) return;
      gsap.registerPlugin(ScrollTrigger);
      // Le toucher reste natif, y compris sur un ordinateur hybride.
      // Le profil Safari raccourcit la fin de l'inertie ; il ne change pas les FPS.
      const options = { autoRaf: false, syncTouch: false };
      if (safari) options.lerp = safariLerp();
      instance = new Lenis(options);
      detachScroll = instance.on('scroll', ScrollTrigger.update);
      ticker = gsap.ticker;
      // Intégration recommandée par Lenis : même horloge que ScrollTrigger.
      ticker.lagSmoothing(0);
      syncTicker();
      ScrollTrigger.update();
    } catch (error) {
      unmount();
      loading = null;
      if (!disposed) console.warn('[Scroll fluide] Scroll natif conservé.', error);
    } finally {
      mounting = false;
    }
  }

  function init() {
    if (disposed) return;
    ready = true;
    void sync();
  }

  function destroy() {
    if (disposed) return;
    disposed = true;
    unmount();
    desktop.removeEventListener('change', sync);
    reduced.removeEventListener('change', sync);
    document.removeEventListener('visibilitychange', syncTicker);
    document.removeEventListener('DOMContentLoaded', init);
    if (window.__sgSmoothScroll === api) delete window.__sgSmoothScroll;
  }

  desktop.addEventListener('change', sync);
  reduced.addEventListener('change', sync);
  document.addEventListener('visibilitychange', syncTicker);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
;

/* 10-mobile-menu.js */

(() => {
  const ANIMATION = {
    bandDuration: 1,
    bandStagger: 0.055,
    bandEase: 'expo.inOut',
    textGap: -0.30,      // Négatif : les textes commencent avant la fin du dernier bandeau.
    textDuration: 0.32,
    textStagger: 0.065,
    textEase: 'power2.out',
    closeTextDuration: 0.14,
    closeBandDuration: 0.50,
    closeBandStagger: 0.035
  };

  function init() {
    const toggle = document.querySelector('[data-menu-toggle="true"]');
    const panel = document.getElementById(toggle?.getAttribute('aria-controls'));
    const header = toggle?.closest('.header');
    if (!toggle || !panel || !header || header.dataset.sgMenuReady) return;
    header.dataset.sgMenuReady = 'true';
    const mobile = matchMedia('(max-width: 991px)');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const gsap = window.gsap;
    const bands = [...panel.querySelectorAll('.menu_panel_band')];
    const content = [...panel.querySelectorAll('[data-menu-reveal]')]
      .filter(el => !el.parentElement?.closest('[data-menu-reveal]'));
    const photos = [...panel.querySelectorAll('.menu_panel_photo')];
    const textSelector = '[data-text-reveal]';
    // Surcharges facultatives dans Settings → Custom attributes de menu_panel.
    const animation = Object.fromEntries(Object.entries(ANIMATION).map(([key, fallback]) => {
      const name = key.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`);
      const raw = panel.getAttribute(`data-menu-${name}`);
      const value = Number(raw);
      return [key, typeof fallback === 'number' && raw !== null && Number.isFinite(value)
        ? Math.max(key === 'textGap' ? -5 : 0, Math.min(5, value)) : fallback];
    }));
    const label = toggle.getAttribute('aria-label') || 'Menu';
    let opened = false, mounted = false, timeline = null, destination = null;
    let touchY = null, inertElements = [];
    const emit = (name, target = panel, detail) =>
      target.dispatchEvent(new CustomEvent(name, {bubbles:true, detail}));

    panel.inert = true;
    panel.setAttribute('aria-hidden', 'true');
    panel.setAttribute('data-lenis-prevent', '');
    toggle.setAttribute('aria-expanded', 'false');

    // Bloque uniquement les gestes qui feraient défiler la page derrière.
    // Le panneau conserve le scroll natif lorsqu'il déborde, y compris iOS.
    function canScrollPanel(target, delta) {
      if (!opened || !panel.contains(target)) return false;
      const max = panel.scrollHeight - panel.clientHeight;
      if (max <= 1) return false;
      return delta > 0 ? panel.scrollTop < max - 1
        : delta < 0 ? panel.scrollTop > 1 : true;
    }
    function touchStart(event) {
      touchY = event.touches.length === 1 ? event.touches[0].clientY : null;
    }
    function touchMove(event) {
      // Conserve le zoom à deux doigts.
      if (event.touches.length !== 1 || touchY === null) return;
      const y = event.touches[0].clientY;
      const delta = touchY - y;
      touchY = y;
      if (event.cancelable && !canScrollPanel(event.target, delta)) event.preventDefault();
    }
    function wheel(event) {
      if (!event.ctrlKey && event.cancelable && !canScrollPanel(event.target, event.deltaY)) {
        event.preventDefault();
      }
    }
    function lockPage() {
      touchY = null;
      document.addEventListener('touchstart', touchStart, {capture:true, passive:true});
      document.addEventListener('touchmove', touchMove, {capture:true, passive:false});
      document.addEventListener('wheel', wheel, {capture:true, passive:false});
      const body = document.body;
      // Isole le contenu derrière le menu, y compris si le header est dans un wrapper.
      let branch = header;
      while (branch.parentElement) {
        for (const sibling of branch.parentElement.children) {
          if (sibling !== branch && !sibling.inert && !/^(SCRIPT|STYLE|LINK)$/.test(sibling.tagName)) {
            sibling.inert = true;
            inertElements.push(sibling);
          }
        }
        if (branch.parentElement === body) break;
        branch = branch.parentElement;
      }
    }
    function unlockPage() {
      document.removeEventListener('touchstart', touchStart, true);
      document.removeEventListener('touchmove', touchMove, true);
      document.removeEventListener('wheel', wheel, true);
      touchY = null;
      for (const el of inertElements) el.inert = false;
      inertElements = [];
    }
    function goToAnchor(link) {
      let target;
      try { target = document.getElementById(decodeURIComponent(link.hash.slice(1))); } catch { return; }
      if (!target) return;
      // Confie le scroll au moteur d'ancres déjà chargé par Webflow.
      // Un lien temporaire hors du panneau évite de relancer sa fermeture.
      const $ = window.jQuery;
      if ($ && window.Webflow?.require?.('scroll')) {
        const anchor = document.createElement('a');
        anchor.href = link.href;
        anchor.hidden = true;
        anchor.tabIndex = -1;
        anchor.setAttribute('aria-hidden', 'true');
        document.body.append(anchor);
        const event = $.Event('click.wf-scroll');
        try { $(anchor).trigger(event); }
        finally { anchor.remove(); }
        if (event.isDefaultPrevented()) return;
      }
      // Repli si le module Webflow n'est pas disponible.
      // Restaure d'abord la page, puis déplace le focus et le viewport vers la section.
      if (!target.hasAttribute('tabindex')) {
        target.setAttribute('tabindex','-1');
        target.addEventListener('blur', () => target.removeAttribute('tabindex'), {once:true});
      }
      target.focus({preventScroll:true});
      const top = Math.max(0, target.getBoundingClientRect().top + scrollY - header.offsetHeight);
      if (location.hash !== link.hash) history.pushState(null,'',link.hash);
      window.scrollTo({top, behavior:reduced.matches ? 'instant' : 'smooth'});
    }
    function stopAnimation() {
      timeline?.kill();
      timeline = null;
    }
    function resetEffects() {
      emit('sg-menu-reset');
      for (const img of photos) emit('sg-pixel-reset', img);
    }
    function clearAnimationStyles() {
      if (!gsap) return;
      if (bands.length) gsap.set(bands, {clearProps:'transform'});
      if (content.length) gsap.set(content, {clearProps:'opacity,visibility'});
    }
    function replayContent(el) {
      if (!opened || reduced.matches) return;
      const texts = el.matches(textSelector) ? [el] : [...el.querySelectorAll(textSelector)];
      for (const text of texts) {
        const parent = text.parentElement?.closest(textSelector);
        // Le moteur parcourt déjà les descendants d'un texte marqué.
        if (parent && el.contains(parent)) continue;
        const hover = (text.dataset.textTrigger || '').trim().split(/\s+/).includes('hover');
        emit('sg-text-replay', text, hover ? {mode:'lines'} : undefined);
      }
      for (const img of photos) {
        if (el === img || el.contains(img)) emit('sg-pixel-replay', img);
      }
    }
    function showImmediately() {
      stopAnimation();
      resetEffects();
      panel.classList.add('is-revealed');
      clearAnimationStyles();
    }
    function finishClose() {
      stopAnimation();
      header.classList.remove('is-menu-mounted');
      panel.classList.remove('is-revealed');
      resetEffects();
      clearAnimationStyles();
      mounted = false;
      unlockPage();
      const link = destination;
      destination = null;
      if (link) goToAnchor(link);
    }
    function open() {
      if (!mobile.matches || opened) return;
      stopAnimation();
      destination = null;
      const fresh = !mounted;
      if (fresh) {
        lockPage();
        mounted = true;
        header.classList.add('is-menu-mounted');
        panel.scrollTop = 0;
      }
      resetEffects();
      panel.classList.remove('is-revealed');
      panel.inert = false;
      panel.setAttribute('aria-hidden','false');
      opened = true;
      header.classList.add('is-menu-open');
      toggle.setAttribute('aria-expanded','true');
      toggle.setAttribute('aria-label','Fermer le menu');
      toggle.focus({preventScroll:true});

      // Une lecture à l'ouverture. Le nombre de colonnes suit le Designer.
      const visibleBands = bands.filter(el => el.getClientRects().length);
      const visibleContent = content.filter(el => el.getClientRects().length);
      if (!gsap || reduced.matches || !visibleBands.length) {
        showImmediately();
        return;
      }
      if (fresh) gsap.set(bands, {scaleY:0});
      if (content.length) gsap.set(content, {autoAlpha:0});
      const textStart = Math.max(0, animation.bandDuration +
        (visibleBands.length - 1) * animation.bandStagger + animation.textGap);
      timeline = gsap.timeline({onComplete:() => { timeline = null; }});
      timeline.to(visibleBands, {
        scaleY:1, duration:animation.bandDuration,
        stagger:animation.bandStagger, ease:animation.bandEase
      }, 0);
      timeline.call(() => panel.classList.add('is-revealed'), [], textStart);
      visibleContent.forEach((el, index) => {
        timeline.to(el, {
          autoAlpha:1, duration:animation.textDuration, ease:animation.textEase,
          onStart:() => replayContent(el)
        }, textStart + index * animation.textStagger);
      });
    }
    function close(link = null, immediate = false, focus = true) {
      if (!mounted) return;
      stopAnimation();
      destination = link;
      opened = false;
      if (focus) toggle.focus({preventScroll:true});
      panel.inert = true;
      panel.setAttribute('aria-hidden','true');
      header.classList.remove('is-menu-open');
      toggle.setAttribute('aria-expanded','false');
      toggle.setAttribute('aria-label',label);
      if (immediate || !gsap || reduced.matches || !bands.length) {
        finishClose();
        return;
      }
      const visibleBands = bands.filter(el => el.getClientRects().length).reverse();
      timeline = gsap.timeline({onComplete:finishClose});
      if (content.length) timeline.to(content, {
        autoAlpha:0, duration:animation.closeTextDuration, ease:'power1.out'
      }, 0);
      timeline.call(resetEffects, [], animation.closeTextDuration);
      timeline.to(visibleBands, {
        scaleY:0, duration:animation.closeBandDuration,
        stagger:animation.closeBandStagger, ease:animation.bandEase
      }, animation.closeTextDuration);
    }
    // Le focus reste disponible ; seul son contour est masqué après un tap/clic.
    toggle.addEventListener('pointerdown', () => toggle.setAttribute('data-menu-pointer-focus', ''), {passive:true});
    toggle.addEventListener('click', () => opened ? close() : open());
    panel.addEventListener('click', event => {
      const a = event.target.closest('a[href]');
      if (!a || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (a.target && a.target !== '_self' || a.hasAttribute('download')) return;
      const url = new URL(a.href,location.href);
      if (url.origin === location.origin && url.pathname === location.pathname && url.search === location.search && a.getAttribute('href').includes('#')) {
        event.preventDefault();
        event.stopPropagation(); // Évite une seconde navigation par le smooth-scroll Webflow.
        close(url.hash.length > 1 ? url : null);
      } else close();
    });
    document.addEventListener('keydown', event => {
      toggle.removeAttribute('data-menu-pointer-focus');
      if (!mounted) return;
      if (event.key === 'Escape') { event.preventDefault(); close(); }
      // Flèches / PageDown / espace ne doivent pas déplacer l'arrière-plan.
      // L'espace conserve son rôle d'activation sur le bouton Menu.
      const delta = {ArrowDown:1, PageDown:1, End:1, ArrowUp:-1, PageUp:-1, Home:-1,
        ' ':event.shiftKey ? -1 : 1}[event.key];
      const activatesButton = event.key === ' ' && event.target.closest('button,[role="button"]');
      const editsText = event.target.closest('input,textarea,select,[contenteditable="true"]');
      if (delta && !activatesButton && !editsText && !canScrollPanel(event.target, delta)) {
        event.preventDefault();
      }
      if (event.key !== 'Tab') return;
      const items = [...header.querySelectorAll('a[href],button,[tabindex]')]
        .filter(el => el.tabIndex >= 0 && !el.disabled && !el.closest('[inert]') && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden');
      const first = items[0], last = items[items.length - 1];
      if (!first) return;
      if (event.shiftKey && (document.activeElement === first || !items.includes(document.activeElement))) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !items.includes(document.activeElement))) {
        event.preventDefault(); first.focus();
      }
    });
    mobile.addEventListener('change', () => {
      if (!mobile.matches) {
        const needsFocus = header.contains(document.activeElement);
        close(null,true,false);
        if (needsFocus) header.querySelector('.header_logo-link-block')?.focus({preventScroll:true});
      }
    });
    // Pas d'écouteur resize : les barres du navigateur ne relancent rien.
    reduced.addEventListener('change', () => {
      if (!reduced.matches || !mounted) return;
      if (opened) showImmediately(); else finishClose();
    });
    window.addEventListener('pagehide', () => close(null,true,false));
    document.addEventListener('visibilitychange', () => { if (document.hidden) close(null,true,false); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',init,{once:true});
  else init();
})();
;
