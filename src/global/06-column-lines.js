
/* Une entrée par section ; plusieurs fonds peuvent partager un même départ.
   Transitions CSS sur les traits, sans boucle d'animation JavaScript. */
(() => {
  function init() {
    if (window.__sgColumnLines) return;
    const roots = [...document.querySelectorAll('[data-column-lines="true"]')];
    if (!roots.length) return;
    window.__sgColumnLines = true;

    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const groups = new Map();
    const visible = new Set();
    let scheduled = 0;
    let width = document.documentElement.clientWidth;

    function number(root, section, name, fallback) {
      const raw = root.getAttribute(name) ?? section.getAttribute(name);
      const value = raw === null || raw.trim() === '' ? fallback : Number(raw);
      return Number.isFinite(value) ? value : fallback;
    }
    function set(el, name, value) {
      if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value);
    }
    function prepare(root, section) {
      const cols = [...root.querySelectorAll(':scope > .column-lines_col')]
        .filter(col => getComputedStyle(col).display !== 'none');
      const count = cols.length + 1;
      const total = Math.min(5000, Math.max(200,
        number(root, section, 'data-column-lines-duration', 1400)));
      const stagger = Math.min(total * 0.6 / Math.max(1, count - 1), Math.max(0,
        number(root, section, 'data-column-lines-stagger', 24)));
      set(root, '--sg-column-lines-time', `${total - stagger * (count - 1)}ms`);
      set(root, '--sg-column-lines-stagger', `${stagger}ms`);
      cols.forEach((col, i) => set(col, '--sg-column-order', String(i)));
    }
    for (const root of roots) {
      const section = root.closest('[data-column-lines-section="true"]') || root;
      let group = groups.get(section);
      if (!group) {
        let cover = null;
        const selector = section.getAttribute('data-column-lines-cover');
        if (selector) {
          try { cover = document.querySelector(selector); }
          catch { console.warn('[Colonnes] Sélecteur de recouvrement invalide.', selector); }
        }
        group = { section, cover, roots: [] };
        groups.set(section, group);
      }
      group.roots.push(root);
      prepare(root, section);
    }

    function reveal(group) {
      group.roots.forEach(root => root.classList.add('is-column-lines-visible'));
      observer.unobserve(group.section);
      groups.delete(group.section);
      visible.delete(group.section);
      if (!groups.size) {
        observer.disconnect();
        window.removeEventListener('scroll', schedule);
        window.removeEventListener('resize', resize);
        window.removeEventListener('pageshow', resize);
      }
    }
    function check() {
      scheduled = 0;
      for (const section of [...visible]) {
        const group = groups.get(section);
        if (!group || getComputedStyle(section).visibility === 'hidden') continue;
        const rect = section.getBoundingClientRect();
        let top = Math.max(0, rect.top);
        const bottom = Math.min(document.documentElement.clientHeight, rect.bottom);
        if (group.cover) {
          const cover = group.cover.getBoundingClientRect();
          // L'intro est sous le dernier projet : attendre le premier fond
          // réellement découvert au lieu de lancer l'effet sous la carte.
          if (cover.width && cover.height && cover.right > rect.left && cover.left < rect.right &&
              cover.top < bottom && cover.bottom > top) top = Math.max(top, cover.bottom);
        }
        if (bottom - top >= Math.min(24, rect.height)) reveal(group);
      }
    }
    function schedule() {
      if (groups.size && visible.size && !scheduled) scheduled = requestAnimationFrame(check);
    }
    function resize() {
      const next = document.documentElement.clientWidth;
      if (width !== next) {
        width = next;
        groups.forEach(group => group.roots.forEach(root => prepare(root, group.section)));
      }
      schedule();
    }
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting) visible.add(entry.target);
        else visible.delete(entry.target);
      }
      schedule();
    });
    function settle() { [...groups.values()].forEach(reveal); }
    reduced.addEventListener('change', () => { if (reduced.matches) settle(); });
    if (reduced.matches) { settle(); return; }
    groups.forEach(group => observer.observe(group.section));
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', resize, { passive: true });
    window.addEventListener('pageshow', resize);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
