/* 01-project-back-button.js */

/* Bouton Projets : retour à la position quittée uniquement depuis Home.
   Sinon, accès au début de la section Projets. Aucun changement de libellé.
   À installer dans le Head des pages projet. */
(() => {
  if (window.__sgProjectBackLabel) return;
  window.__sgProjectBackLabel = true;

  // Sur Home, le bloc séparé active également cette restauration avant le départ.
  try { window.history.scrollRestoration = 'auto'; } catch {}

  function init() {
    let fromHome = false;
    try {
      const source = new URL(document.referrer);
      fromHome = source.origin === window.location.origin && source.pathname === '/';
    } catch {}

    const canGoBack = fromHome && window.history.length > 1;
    document.querySelectorAll('a[data-project-back="true"]').forEach(link => {
      // Destination normale et repli pour les ouvertures dans un nouvel onglet.
      link.setAttribute('href', '/#projets');
      if (canGoBack) {
        link.addEventListener('click', event => {
          if (event.defaultPrevented || event.button !== 0 || event.metaKey ||
              event.ctrlKey || event.shiftKey || event.altKey ||
              (link.target && link.target !== '_self') || link.hasAttribute('download')) return;
          event.preventDefault();
          window.history.back();
        });
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
;

/* 02-project-nav.js */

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
;
