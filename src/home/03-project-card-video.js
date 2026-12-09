
/* Petits aperçus vidéo des Project cards.
 * Structure, cadrage, dimensions et fondu : Webflow Designer.
 * Source MP4 demandée au premier survol autorisé, une seule lecture à la fois.
 */
(() => {
  'use strict';
  if (window.__sgProjectCardVideoPreview) return;
  window.__sgProjectCardVideoPreview = true;

  function init() {
    const mode = matchMedia('(min-width: 992px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
    const playingClass = 'is-video-playing';
    const states = new Map();
    let active = null;
    let pointer = null;
    let pendingHit = 0;

    function stop(state) {
      if (!state) return;
      state.version++;
      state.video.classList.remove(playingClass);
      state.video.pause();
      if (state.frame !== null) {
        state.video.cancelVideoFrameCallback(state.frame);
        state.frame = null;
      }
      if (active === state) active = null;
    }

    function current(state, version) {
      return active === state && state.version === version && mode.matches && !document.hidden;
    }

    async function start(state) {
      if (!state || !mode.matches || document.hidden || active === state || !state.host.getClientRects().length) return;
      const source = state.video.getAttribute('data-project-video-src')?.trim();
      if (!source) return;
      stop(active);
      active = state;
      const version = ++state.version;
      const video = state.video;
      video.muted = true;
      video.defaultMuted = true;
      video.playsInline = true;
      video.loop = true;

      try {
        if (video.getAttribute('src') !== source) {
          video.src = source;
          video.load();
        }
        // Même source : reprise à la position conservée par pause().
        if (typeof video.requestVideoFrameCallback === 'function') {
          state.frame = video.requestVideoFrameCallback(() => {
            state.frame = null;
            if (current(state, version) && !video.paused) video.classList.add(playingClass);
          });
        }
        await video.play();
        if (!current(state, version)) {
          // Une ancienne promesse ne doit pas interrompre un nouveau survol du même video.
          if (active !== state) video.pause();
          return;
        }
        if (typeof video.requestVideoFrameCallback !== 'function' && video.readyState >= 2) {
          video.classList.add(playingClass);
        }
      } catch {
        if (current(state, version)) stop(state);
      }
    }

    document.querySelectorAll('.projects_card_link-block').forEach(card => {
      const host = card.querySelector('.projects_card_video-wrap');
      const video = host?.querySelector('video[data-project-video-src]');
      if (!video) return;
      const state = { card, host, video, frame: null, version: 0 };
      states.set(card, state);
      video.preload = 'none';
      video.classList.remove(playingClass);
      video.pause();
      card.addEventListener('pointerenter', event => {
        if (event.pointerType !== 'mouse') return;
        pointer = { x: event.clientX, y: event.clientY };
        start(state);
      });
      card.addEventListener('pointerleave', () => stop(state));
      video.addEventListener('error', () => stop(state));
    });
    if (!states.size) return;

    // Les cartes sticky peuvent se recouvrir sous une souris immobile.
    // Un seul hit-test par frame de scroll ; aucune boucle permanente.
    function scheduleHit() {
      if (pendingHit || !pointer || !mode.matches || document.hidden) return;
      pendingHit = requestAnimationFrame(() => {
        pendingHit = 0;
        if (!pointer || !mode.matches || document.hidden) return;
        const target = document.elementFromPoint(pointer.x, pointer.y);
        const state = states.get(target?.closest('.projects_card_link-block'));
        if (state) start(state);
        else stop(active);
      });
    }
    document.addEventListener('pointermove', event => {
      if (event.pointerType === 'mouse') pointer = { x: event.clientX, y: event.clientY };
    }, { passive: true });
    window.addEventListener('scroll', scheduleHit, { passive: true });
    window.addEventListener('resize', scheduleHit, { passive: true });

    function suspend() {
      pointer = null;
      if (pendingHit) cancelAnimationFrame(pendingHit);
      pendingHit = 0;
      stop(active);
    }
    document.documentElement.addEventListener('pointerleave', suspend);
    document.addEventListener('visibilitychange', () => { if (document.hidden) suspend(); });
    window.addEventListener('blur', suspend);
    window.addEventListener('pagehide', suspend);
    mode.addEventListener('change', () => {
      if (mode.matches) { scheduleHit(); return; }
      suspend();
      states.forEach(state => {
        stop(state);
        if (state.video.hasAttribute('src')) {
          state.video.removeAttribute('src');
          state.video.load();
        }
      });
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
