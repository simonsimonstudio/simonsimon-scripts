
/* Traits de Projets, Process et Services responsive.
 * Structure, couleurs, épaisseur et largeur initiale à 0 % : Designer.
 * Le script anime uniquement Width. GSAP + ScrollTrigger déjà présents requis.
 */
(() => {
  function init() {
    if (window.__sgLineReveal) return;
    if (!window.gsap || !window.ScrollTrigger) {
      console.warn('[Traits] Charger ce bloc après GSAP et ScrollTrigger.');
      return;
    }

    const DURATION = 0.8;
    const START = 'top 85%';
    const EASE = 'power2.out';
    const selectors = [
      '.section_projects > .line-wrap > .line-active',
      '.section_process .process_list-item_grid > .line-wrap > .line-active',
      '.service-sticky_item > .line-wrap.is-services-item > .line-active'
    ];
    const lines = [...document.querySelectorAll(selectors.join(','))];
    if (!lines.length) return;

    gsap.registerPlugin(ScrollTrigger);
    const played = new WeakSet();
    const media = gsap.matchMedia();
    window.__sgLineReveal = media;

    media.add({
      all: '(min-width: 0px)',
      compact: '(max-width: 991px)',
      reduced: '(prefers-reduced-motion: reduce)'
    }, context => {
      const { compact, reduced } = context.conditions;

      lines.forEach(line => {
        const wrapper = line.parentElement;
        if (wrapper.classList.contains('is-services-item') && !compact) return;
        if (!line.getClientRects().length) return;

        if (reduced || played.has(line)) {
          gsap.set(line, { width: '100%' });
          return;
        }

        const raw = line.getAttribute('data-line-duration');
        const number = raw === null || raw.trim() === '' ? DURATION : Number(raw);
        const duration = Number.isFinite(number) ? Math.max(0, Math.min(5, number)) : DURATION;
        const trigger = line.closest('[data-line-trigger]') || wrapper;

        gsap.fromTo(line, { width: '0%' }, {
          width: '100%',
          duration,
          ease: EASE,
          onComplete: () => played.add(line),
          scrollTrigger: {
            trigger,
            start: line.getAttribute('data-line-start') || START,
            once: true,
            refreshPriority: -2
          }
        });
      });
    });

    // Les polices peuvent modifier les hauteurs au-dessus des séparateurs.
    // ScrollTrigger gère ensuite les redimensionnements et le scroll existants.
    document.fonts?.ready.then(() => window.__sgRefresh());
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else init();
})();
