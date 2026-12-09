
/* Entrée de la barre projet au chargement ; sortie lorsque le footer apparaît.
   Transitions CSS et IntersectionObserver : aucune boucle de scroll ajoutée. */
(() => {
  if (window.__sgProjectNav) return;
  window.__sgProjectNav = true;

  function init() {
    const root = document.documentElement;
    const bar = document.querySelector('.project_nav-btn_bar');
    const footer = document.querySelector('footer[data-footer-parallax]') ||
      document.querySelector('footer.footer') || document.querySelector('footer');
    clearTimeout(window.__sgProjectNavBootTimer);
    if (!bar) { root.classList.remove('sg-project-nav-boot'); return; }

    let ready = false;
    let started = false;
    let wait = 0;
    function show(visible) {
      bar.inert = !visible;
      bar.classList.toggle('is-project-nav-hidden', !visible);
      if (visible) bar.removeAttribute('aria-hidden');
      else bar.setAttribute('aria-hidden', 'true');
    }
    function footerVisible() {
      if (!footer) return false;
      const rect = footer.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0 && rect.bottom > 0 &&
        rect.top <= document.documentElement.clientHeight;
    }
    function sync() { if (ready) show(!footerVisible()); }

    show(false);
    root.classList.remove('sg-project-nav-boot');
    if (footer) {
      const observer = new IntersectionObserver(sync, { threshold: 0 });
      observer.observe(footer);
    }

    function start() {
      if (started) return;
      started = true;
      clearTimeout(wait);
      // Laisser le navigateur dessiner l’état caché avant l’entrée.
      requestAnimationFrame(() => requestAnimationFrame(() => {
        ready = true;
        sync();
      }));
    }
    // Les libellés adoptent leur fonte avant l’entrée ; attente bornée.
    wait = setTimeout(start, 1500);
    if (document.fonts) document.fonts.ready.then(start, start);
    else start();

    // Réévaluer le footer après un retour depuis l’historique.
    window.addEventListener('pageshow', () => requestAnimationFrame(sync));
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else init();
})();
