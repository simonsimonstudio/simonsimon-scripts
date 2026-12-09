
/*
 * PROCESS : chevauchement sur tous les écrans.
 * SERVICES : même effet à 991 px et moins ; desktop géré par service-sticky.js.
 * Remplace l'ancien bloc window.__sgProcessOverlap, ne s'ajoute pas à lui.
 * Structure, fonds, dimensions, espaces et voiles : réglés dans le Designer.
 * Version du 5 novembre 2026 — Services responsive + Process existant.
 */
(() => {
  function init() {
    if (window.__sgProcessOverlap || !window.gsap || !window.ScrollTrigger) return;

    const configs = [
      {
        selector: '[data-process-overlap="true"]',
        wrap: '.process_item-wrap',
        item: '.process_list-item',
        shade: '.process_item-shade',
        prefix: 'data-process-overlap',
        id: 'process-overlap',
        distance: 25,
        darkness: 0.4,
        compactOnly: false
      },
      {
        selector: '[data-service-overlap="true"]',
        wrap: '.service-sticky_item-wrap',
        item: '.service-sticky_item',
        shade: '.service-sticky_item-shade',
        prefix: 'data-service-overlap',
        id: 'service-overlap',
        distance: 25,
        darkness: 0.35,
        compactOnly: true
      }
    ];

    const read = (el, name, fallback, min, max) => {
      const raw = el.getAttribute(name);
      const value = raw === null || raw.trim() === '' ? fallback : Number(raw);
      return Math.min(max, Math.max(min, Number.isFinite(value) ? value : fallback));
    };

    const headerHeight = () => {
      const header = document.querySelector('header');
      return header && getComputedStyle(header).position === 'fixed'
        ? header.getBoundingClientRect().height : 0;
    };

    gsap.registerPlugin(ScrollTrigger);
    const media = gsap.matchMedia();
    window.__sgProcessOverlap = media;

    media.add({
      compact: '(max-width: 991px)',
      motion: '(prefers-reduced-motion: no-preference)'
    }, context => {
      if (!context.conditions.motion) return;
      const compact = context.conditions.compact;
      const observed = [];
      const viewportHeight = () => document.documentElement.clientHeight;
      const availableHeight = () => Math.max(1, viewportHeight() - headerHeight());

      configs.forEach(config => {
        if (config.compactOnly && !compact) return;

        document.querySelectorAll(config.selector).forEach((list, listIndex) => {
          if (!list.getClientRects().length) return;

          const entries = [...list.children]
            .filter(el => el.matches(config.wrap))
            .map(wrap => ({
              wrap,
              item: wrap.querySelector(':scope > ' + config.item)
            }));

          // Une structure incomplète garde son affichage naturel.
          if (entries.length < 2 || entries.some(entry => !entry.item)) return;
          observed.push(...entries.map(entry => entry.item));

          // Le dernier item sort normalement vers la section suivante.
          entries.slice(0, -1).forEach(({ wrap, item }, index) => {
            const shade = item.querySelector(':scope > ' + config.shade);
            const timeline = gsap.timeline({
              defaults: { duration: 1, ease: 'none' },
              scrollTrigger: {
                id: `${config.id}-${listIndex}-${index}`,
                trigger: wrap,
                // Sur petit écran, laisser arriver le bas d'un article trop haut
                // avant de le ralentir. Aucune hauteur de carte n'est imposée.
                start: () => `top ${compact
                  ? Math.min(headerHeight(), viewportHeight() - item.offsetHeight)
                  : headerHeight()}px`,
                end: () => `bottom ${headerHeight()}px`,
                scrub: true,
                invalidateOnRefresh: true,
                refreshPriority: -1
              }
            });

            timeline.fromTo(item, { y: 0 }, {
              y: () => {
                const height = compact
                  ? Math.min(item.offsetHeight, availableHeight())
                  : item.offsetHeight;
                return height * read(list, config.prefix + '-distance',
                  config.distance, 0, 60) / 100;
              }
            }, 0);

            if (shade) timeline.fromTo(shade, { opacity: 0 }, {
              opacity: () => read(list, config.prefix + '-shade',
                config.darkness, 0, 1)
            }, 0);
          });
        });
      });

      if (!observed.length) return;

      // Pas de mesure à chaque scroll. Les dimensions sont relues uniquement
      // au rafraîchissement ou si un élément change réellement de taille.
      let disposed = false;
      let timer;
      const sizes = new WeakMap();
      const observer = new ResizeObserver(entries => {
        let changed = false;
        entries.forEach(({ target }) => {
          const size = `${target.offsetWidth}:${target.offsetHeight}`;
          const previous = sizes.get(target);
          if (previous !== undefined && previous !== size) changed = true;
          sizes.set(target, size);
        });
        if (!changed) return;
        clearTimeout(timer);
        timer = setTimeout(() => {
          if (!disposed) window.__sgRefresh();
        }, 150);
      });
      observed.forEach(item => observer.observe(item));
      const frame = requestAnimationFrame(() => {
        if (!disposed) window.__sgRefresh();
      });

      // matchMedia restaure automatiquement les transformations et les opacités.
      return () => {
        disposed = true;
        observer.disconnect();
        clearTimeout(timer);
        cancelAnimationFrame(frame);
      };
    });
  }

  if (document.readyState === 'complete') init();
  else window.addEventListener('load', init, { once: true });
})();
