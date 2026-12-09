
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
