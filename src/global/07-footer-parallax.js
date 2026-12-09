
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
