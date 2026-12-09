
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
