
(() => {
  const ACTIVATION = 0.5;
  const mobile = matchMedia('(max-width: 991px)');

  function mount(directory) {
    const list = directory.querySelector('[data-clients-list]');
    const preview = directory.querySelector('[data-clients-preview]');
    const image = preview?.querySelector('[data-clients-preview-image]');
    const captions = directory.querySelectorAll('[data-clients-preview-sector]');
    const rows = Array.from(list?.querySelectorAll('[data-client-item]') || []);
    if (!list || !image || !captions.length || !rows.length) return;

    const items = rows.map(row => {
      const source = row.querySelector('[data-client-image]');
      return {
        row,
        src: source?.getAttribute('src') || '',
        srcset: source?.getAttribute('srcset') || '',
        alt: source?.getAttribute('alt') || '',
        sector: row.querySelector('[data-client-sector]')?.textContent.trim() || '',
      };
    });

    let centers = [];
    let desktopItem = items[0];
    let imageWidth = 0;
    let active = null;
    let requested = null;
    let requestVersion = 0;
    let displayedKey = null;
    let frame = 0;
    let inView = false;
    let needsMeasure = true;

    async function select(item) {
      if (item === requested) return;
      requested = item;
      const version = ++requestVersion;
      const key = JSON.stringify([item.src, item.srcset, item.srcset ? imageWidth : 0]);

      if (key !== displayedKey) {
        let url = '';
        if (item.src) {
          const next = new Image();
          next.sizes = `${imageWidth}px`;
          if (item.srcset) next.srcset = item.srcset;
          next.src = item.src;
          try {
            await next.decode();
            url = next.currentSrc || next.src;
          } catch {
            // Le cadre conserve sa taille si le visuel est indisponible.
          }
        }
        if (version !== requestVersion) return;

        image.removeAttribute('srcset');
        image.removeAttribute('sizes');
        if (url) image.src = url;
        else image.removeAttribute('src');
        displayedKey = url ? key : null;
      }

      if (active !== item) {
        active?.row.classList.remove('is-active');
        item.row.classList.add('is-active');
        active = item;
      }
      image.alt = item.alt;
      captions.forEach(caption => { caption.textContent = item.sector; });
    }

    function measure() {
      const viewportHeight = window.innerHeight;
      const panel = preview.getBoundingClientRect();
      directory.style.setProperty('--clients-sticky-top', `${(viewportHeight - panel.height) / 2}px`);

      const width = Math.max(1, Math.ceil(panel.width));
      if (width !== imageWidth) {
        imageWidth = width;
        requested = null;
        ++requestVersion;
      }

      if (!mobile.matches) return;

      const listTop = list.getBoundingClientRect().top;
      centers = rows.map(row => {
        const rect = row.getBoundingClientRect();
        return rect.top - listTop + rect.height / 2;
      });
    }

    function update() {
      frame = 0;
      if (needsMeasure) {
        needsMeasure = false;
        measure();
      }
      if (!inView) return;
      if (!mobile.matches) {
        void select(desktopItem);
        return;
      }

      const target = window.innerHeight * ACTIVATION - list.getBoundingClientRect().top;
      let nearest = 0;
      for (let i = 1; i < centers.length; i++) {
        if (Math.abs(centers[i] - target) < Math.abs(centers[nearest] - target)) nearest = i;
      }
      void select(items[nearest]);
    }

    function schedule() {
      if (!frame) frame = requestAnimationFrame(update);
    }

    function scheduleMeasure() {
      needsMeasure = true;
      schedule();
    }

    const visibility = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      if (inView) scheduleMeasure();
    }, { rootMargin: '100px 0px' });
    visibility.observe(directory);

    const resize = new ResizeObserver(scheduleMeasure);
    resize.observe(list);
    resize.observe(preview);

    items.forEach(item => {
      item.row.addEventListener('pointerenter', event => {
        if (mobile.matches || event.pointerType === 'touch') return;
        desktopItem = item;
        schedule();
      });
    });

    mobile.addEventListener('change', () => {
      if (!mobile.matches) desktopItem = requested ?? active ?? items[0];
      scheduleMeasure();
    });
    window.addEventListener('scroll', () => {
      if (mobile.matches && inView) schedule();
    }, { passive: true });
    window.addEventListener('resize', scheduleMeasure, { passive: true });
    document.fonts?.ready.then(scheduleMeasure);
    scheduleMeasure();
  }

  function init() {
    if (window.__sgClientsSticky) return;
    window.__sgClientsSticky = true;
    document.querySelectorAll('[data-clients-directory]').forEach(mount);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
