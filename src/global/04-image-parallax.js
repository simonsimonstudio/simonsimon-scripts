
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
