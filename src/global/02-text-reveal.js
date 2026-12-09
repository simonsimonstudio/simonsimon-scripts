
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
