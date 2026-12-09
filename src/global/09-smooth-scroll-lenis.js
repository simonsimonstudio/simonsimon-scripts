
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
