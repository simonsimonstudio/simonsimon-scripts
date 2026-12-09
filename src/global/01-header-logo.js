
/* Home : fermeture du H1 par sa parenthèse, puis logo comme à la fermeture
   du menu. Le haut du cadre de la photo reste le repère de scroll. */
(() => {
  function init() {
    if (window.__sgHeaderLogo) return;
    window.__sgHeaderLogo = true;

    const hero = document.querySelector('[data-header-logo-hero="true"]');
    const source = hero?.querySelector('[data-hero-photo="source"]');
    const frame = source?.closest('.hero_expand-slot') || source;
    const header = document.querySelector('.header');
    if (!hero || !header) return;
    if (!frame) {
      hero.classList.add('is-logo-photo-at-top');
      return;
    }

    const title = header.querySelector('.hero_h1');
    const copy = title?.querySelector('.header_h1-text');
    const closing = title?.querySelector('.header_h1-close');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    let pending = 0;
    let closeTimer = 0;
    let previous = null;
    let needsMeasure = true;

    function measureTitle() {
      needsMeasure = false;
      if (!copy || !closing) return;
      // Les mesures restent valables lorsque le texte est masqué ou animé.
      // Le clip et le déplacement de la parenthèse ne changent pas sa largeur.
      const firstText = document.createTreeWalker(copy, NodeFilter.SHOW_TEXT).nextNode();
      let openingWidth = 0;
      if (firstText?.data.startsWith('(')) {
        const range = document.createRange();
        range.setStart(firstText, 0);
        range.setEnd(firstText, 1);
        openingWidth = range.getBoundingClientRect().width;
      }
      const travel = Math.max(0, copy.getBoundingClientRect().width - openingWidth);
      title.style.setProperty('--sg-header-h1-opening', `${openingWidth}px`);
      title.style.setProperty('--sg-header-h1-travel', `${travel}px`);
    }

    function cancelClose() {
      clearTimeout(closeTimer);
      closeTimer = 0;
      if (header.classList.contains('is-header-title-closing')) {
        header.classList.remove('is-header-title-closing');
      }
    }

    function closeDuration() {
      const value = getComputedStyle(header).getPropertyValue('--sg-header-h1-time').trim();
      const duration = Number.parseFloat(value);
      return Number.isFinite(duration) ? Math.max(0, duration * (value.endsWith('ms') ? 1 : 1000)) : 500;
    }

    function update() {
      pending = 0;
      if (needsMeasure) measureTitle();
      const next = frame.getBoundingClientRect().top <= 0;
      if (!next) cancelClose();
      if (next && previous === false && copy && closing && !reduced.matches &&
          !header.classList.contains('is-menu-mounted')) {
        // Si l'utilisateur scrolle pendant le shuffle, restituer d'abord le
        // vrai texte pour que sa parenthèse et son masque puissent se déplacer.
        window.sgTextReveal?.stop(title);
        measureTitle();
        const duration = closeDuration();
        if (duration > 0) {
          header.classList.add('is-header-title-closing');
          closeTimer = setTimeout(cancelClose, duration);
        }
      }
      hero.classList.toggle('is-logo-photo-at-top', next);
      previous = next;
    }

    function schedule() {
      if (!pending) pending = requestAnimationFrame(update);
    }
    function scheduleMeasure() {
      needsMeasure = true;
      schedule();
    }

    const resize = new ResizeObserver(scheduleMeasure);
    new Set([hero, frame, copy, closing].filter(Boolean)).forEach(el => resize.observe(el));
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', scheduleMeasure, { passive: true });
    window.addEventListener('pageshow', () => {
      cancelClose();
      previous = null;
      scheduleMeasure();
    });
    document.fonts?.ready.then(scheduleMeasure);
    reduced.addEventListener('change', () => { cancelClose(); scheduleMeasure(); });
    const menu = new MutationObserver(() => {
      if (header.classList.contains('is-menu-mounted')) cancelClose();
    });
    menu.observe(header, { attributes: true, attributeFilter: ['class'] });
    update();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
