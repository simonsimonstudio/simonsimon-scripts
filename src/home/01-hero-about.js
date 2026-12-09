
(() => {
  if (window.__sgHeroAbout) return;
  window.__sgHeroAbout = true;

  const ARRIVAL_VIEWPORT = 0.3; // Fin du calage : haut du grand paragraphe à 30 % de l'écran.
  const FULLSCREEN_HOLD = 0.12; // Distance de scroll en plein format : 12 % de la hauteur d'écran.
  // Progression du trajet de réduction, après le passage en plein format.
  const SWAP_START = 0.43, SWAP_MIDDLE = 0.72, SWAP_END = 1;
  const PIXEL_STEPS = [8, 16, 32, 48, 96, 128];

  function init() {
    const source = document.querySelector('[data-hero-photo="source"]');
    const target = document.querySelector('[data-hero-photo="target"]');
    const img = source?.querySelector('img');
    const corners = source?.querySelector(':scope > .img-angle_wrap');
    if (!img || !target || !window.gsap || !window.ScrollTrigger) return;
    const endMarker = target.closest('.section_about')
      ?.querySelector('.about_big-paragraph') || target;
    const { gsap, ScrollTrigger } = window;
    gsap.registerPlugin(ScrollTrigger);
    const media = gsap.matchMedia();

    // En mobile, source est le calque agrandi de parallaxe. Les angles doivent
    // rester sur la fenêtre visible, sinon ses bords coupent les quatre coins.
    media.add('(max-width: 991px)', () => {
      const frame = source.closest('.hero_expand-slot');
      if (!corners || !frame) return;
      const parent = corners.parentNode;
      const next = corners.nextSibling;
      frame.append(corners);
      return () => parent.insertBefore(corners, next?.parentNode === parent ? next : null);
    });

    // Le signal anti-flash disparaît dès le premier dessin pixelisé.
    // On attend AUSSI le retrait du canvas et de sg-pixel-waiting : fin réelle.
    const waiting = new MutationObserver(ready);
    waiting.observe(source, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    waiting.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    img.addEventListener('load', ready);
    img.addEventListener('error', stopWaiting, { once: true });
    ready();

    function stopWaiting() {
      waiting.disconnect();
      img.removeEventListener('load', ready);
      img.removeEventListener('error', stopWaiting);
    }
    function ready() {
      if (!img.complete) return;
      if (!img.naturalWidth) { stopWaiting(); return; }
      if (document.documentElement.classList.contains('sg-pixel-pending') ||
          img.classList.contains('sg-pixel-waiting') || source.querySelector('.sg-pixel-canvas')) return;
      stopWaiting();
      media.add('(min-width: 992px) and (prefers-reduced-motion: no-preference)', setup);
    }

    function setup() {
      const flight = document.createElement('div');
      flight.className = 'sg-hero-photo-flight';
      document.body.append(flight);
      const picture = img.parentElement?.tagName === 'PICTURE' ? img.parentElement : null;
      // L'image About existe dans le HTML et reste indépendante du menu.
      const about = target.querySelector(':scope > img[data-hero-photo="about-image"]');
      const aboutOriginal = about && {
        visibility: about.style.getPropertyValue('visibility'),
        priority: about.style.getPropertyPriority('visibility'),
        sizes: about.getAttribute('sizes'), loading: about.getAttribute('loading'),
        addedClasses: ['sg-hero-photo-image', 'sg-hero-about-image'].filter(name => !about.classList.contains(name))
      };
      const heroVisibility = img.style.getPropertyValue('visibility');
      const heroVisibilityPriority = img.style.getPropertyPriority('visibility');
      const heroPosition = getComputedStyle(img).objectPosition;
      const aboutPosition = about ? getComputedStyle(about).objectPosition : '';
      if (about) {
        about.classList.add(...aboutOriginal.addedClasses);
        about.style.setProperty('visibility', 'hidden', aboutOriginal.priority);
      }
      function restoreAbout() {
        if (!about) return;
        for (const name of aboutOriginal.addedClasses) about.classList.remove(name);
        // Restaurer Lazy avant sizes pour ne pas forcer une nouvelle variante hors écran.
        for (const name of ['loading', 'sizes']) {
          const value = aboutOriginal[name];
          if (value === null) about.removeAttribute(name);
          else about.setAttribute(name, value);
        }
        if (aboutOriginal.visibility) about.style.setProperty('visibility', aboutOriginal.visibility, aboutOriginal.priority);
        else about.style.removeProperty('visibility');
      }
      const moving = [picture || img, about, corners].filter(Boolean);
      const homes = moving.map(element => ({ element, parent: element.parentNode, next: element.nextSibling }));
      // L'instance du hero accompagne le cadre. Garder celle d'About en réserve
      // évite de doubler les angles à l'arrivée, sans changer le composant.
      const targetCorners = corners ? [...target.querySelectorAll(':scope > .img-angle_wrap')]
        .map(element => ({ element, value: element.style.getPropertyValue('visibility'),
          priority: element.style.getPropertyPriority('visibility') })) : [];
      targetCorners.forEach(({ element }) => { element.style.visibility = 'hidden'; });
      function restoreTargetCorners() {
        targetCorners.forEach(({ element, value, priority }) => {
          if (value) element.style.setProperty('visibility', value, priority);
          else element.style.removeProperty('visibility');
        });
      }
      img.classList.add('sg-hero-photo-image');

      let geometry, place = source, refreshing = false, refreshTimer = 0;
      let disposed = false, requested = false, aboutReady = false;
      let canvas = null, context = null, drawn = '';
      let nativePhoto = -1;
      const state = { progress: 0 };
      const mix = (a, b, p) => a + (b - a) * p;
      const ease = p => p * p * (3 - 2 * p);

      function measure() {
        const a = source.getBoundingClientRect();
        const b = target.getBoundingClientRect();
        const scroll = window.scrollY;
        // top est résolu par le CSS : la variable peut être en rem ou en calc().
        const header = parseFloat(getComputedStyle(flight).top) || 0;
        // Position des cadres dans le document, indépendante du scroll courant.
        const naturalTop = (el, rect = el.getBoundingClientRect()) => rect.top + scroll;
        const top = naturalTop(source, a);
        const targetTop = naturalTop(target, b);
        const markerTop = naturalTop(endMarker);
        const viewportHeight = window.innerHeight;
        // L'agrandissement commence au premier scroll. Son bord supérieur
        // suit le marquee jusqu'à atteindre le dessous du header.
        const start = 0;
        const full = Math.max(start + 1, top - header);
        const end = Math.max(full + 1, markerTop - viewportHeight * ARRIVAL_VIEWPORT);
        // Garder l'essentiel du parcours restant pour rejoindre About.
        const shrink = full + Math.min(
          viewportHeight * Math.max(0, FULLSCREEN_HOLD),
          (end - full) * 0.2
        );
        geometry = {
          a: { x: a.left, y: top, w: a.width, h: a.height },
          b: { x: b.left, y: targetTop, w: b.width, h: b.height },
          header, start, end,
          width: document.documentElement.clientWidth,
          height: Math.max(1, viewportHeight - header),
          full: (full - start) / (end - start),
          shrink: (shrink - start) / (end - start)
        };
        if (about) about.sizes = `${Math.ceil(b.width)}px`;
      }

      function preloadAbout() {
        if (!about || requested) return;
        requested = true;
        // Le navigateur a déjà découvert le src/srcset dans le HTML.
        // Préparer l'image Lazy dès le début du trajet, à la taille du cadre final.
        about.sizes = `${Math.ceil(geometry.b.w)}px`;
        about.addEventListener('load', onAboutLoad);
        about.loading = 'eager';
        if (about.complete && about.naturalWidth) onAboutLoad();
      }

      async function onAboutLoad() {
        try { await about.decode?.(); } catch { /* L'image native chargée reste utilisable. */ }
        if (disposed || !about.complete || !about.naturalWidth) return;
        aboutReady = true;
        render();
      }

      function removeCanvas() {
        canvas?.remove();
        canvas = context = null;
        drawn = '';
      }

      function showNative(useAbout) {
        const next = useAbout ? 1 : 0;
        if (nativePhoto === next) return;
        nativePhoto = next;
        if (useAbout) img.style.setProperty('visibility', 'hidden', heroVisibilityPriority);
        else if (heroVisibility) img.style.setProperty('visibility', heroVisibility, heroVisibilityPriority);
        else img.style.removeProperty('visibility');
        if (about) {
          if (useAbout && aboutOriginal.visibility) about.style.setProperty('visibility', aboutOriginal.visibility, aboutOriginal.priority);
          else if (useAbout) about.style.removeProperty('visibility');
          else about.style.setProperty('visibility', 'hidden', aboutOriginal.priority);
        }
      }

      function paintPixels(image, step, width, height) {
        const key = [image.currentSrc, step, width, height].join('|');
        if (key === drawn) return;
        const size = PIXEL_STEPS[step];
        canvas.width = Math.max(1, Math.round(size * width / Math.max(width, height)));
        canvas.height = Math.max(1, Math.round(size * height / Math.max(width, height)));
        const scale = Math.max(canvas.width / image.naturalWidth, canvas.height / image.naturalHeight);
        const w = image.naturalWidth * scale, h = image.naturalHeight * scale;
        const position = (image === img ? heroPosition : aboutPosition).trim().split(/\s+/);
        const offset = (value, space) => {
          if (/^-?[\d.]+%$/.test(value)) return space * parseFloat(value) / 100;
          if (value === 'left' || value === 'top') return 0;
          if (value === 'right' || value === 'bottom') return space;
          return space / 2;
        };
        context.drawImage(image, offset(position[0], canvas.width - w),
          offset(position[1] || '50%', canvas.height - h), w, h);
        drawn = key;
      }

      function renderSwap(phase, width, height) {
        if (!about) return;
        if (phase > 0) preloadAbout();
        const useAbout = aboutReady && phase >= SWAP_MIDDLE;
        if (!aboutReady || phase <= SWAP_START || phase >= SWAP_END) {
          removeCanvas();
          showNative(useAbout);
          return;
        }
        try {
          if (!canvas) {
            canvas = document.createElement('canvas');
            canvas.className = 'sg-hero-swap-canvas';
            canvas.setAttribute('aria-hidden', 'true');
            Object.assign(canvas.style, { position: 'absolute', inset: '0', width: '100%',
              height: '100%', imageRendering: 'pixelated', pointerEvents: 'none' });
            context = canvas.getContext('2d');
            if (!context) throw new Error('Canvas indisponible');
            flight.insertBefore(canvas, corners?.parentNode === flight ? corners : null);
          }
          // Aller : net → gros pixels → nouvelle photo → net. Retour : l'inverse.
          const fine = useAbout
            ? (phase - SWAP_MIDDLE) / (SWAP_END - SWAP_MIDDLE)
            : 1 - (phase - SWAP_START) / (SWAP_MIDDLE - SWAP_START);
          const step = Math.max(0, Math.min(PIXEL_STEPS.length - 1,
            Math.round(fine * (PIXEL_STEPS.length - 1))));
          paintPixels(useAbout ? about : img, step, width, height);
          img.style.setProperty('visibility', 'hidden', heroVisibilityPriority);
          about.style.setProperty('visibility', 'hidden', aboutOriginal.priority);
          nativePhoto = -1;
        } catch {
          removeCanvas();
          showNative(useAbout);
        }
      }

      function moveTo(parent) {
        if (place === parent) return;
        if (parent === source) {
          [...homes].reverse().forEach(({ element, parent: home, next }) =>
            home.insertBefore(element, next?.parentNode === home ? next : null));
        } else parent.append(...moving);
        place = parent;
        target.classList.toggle('sg-hero-photo-arrived', parent === target);
        flight.style.display = parent === flight ? 'block' : 'none';
      }

      function render() {
        if (!geometry || refreshing) return;
        const p = state.progress;
        const g = geometry;
        if (p <= 0.000001) { renderSwap(0, g.a.w, g.a.h); moveTo(source); return; }
        if (p >= 0.999999) { renderSwap(1, g.b.w, g.b.h); moveTo(target); return; }
        let x, y, w, h;
        let phase = 0;
        if (p < g.full) {
          const q = ease(p / g.full);
          x = mix(g.a.x, 0, q);
          // Ne pas centrer l'agrandissement verticalement : le haut continue
          // son scroll normal, donc l'écart avec le marquee reste identique.
          y = g.a.y - window.scrollY - g.header;
          w = mix(g.a.w, g.width, q);
          h = mix(g.a.h, g.height, q);
        } else if (p <= g.shrink) {
          x = 0;
          y = 0;
          w = g.width;
          h = g.height;
        } else {
          phase = (p - g.shrink) / (1 - g.shrink);
          const q = ease(phase);
          x = mix(0, g.b.x, q);
          y = mix(0, g.b.y - window.scrollY - g.header, q);
          w = mix(g.width, g.b.w, q);
          h = mix(g.height, g.b.h, q);
        }
        // Lecture des cadres uniquement lors d'un refresh. Seul ce calque
        // isolé change de dimensions ; les deux cadres du site restent stables.
        flight.style.width = w + 'px';
        flight.style.height = h + 'px';
        flight.style.transform = `translate3d(${x}px, ${y}px, 0)`;
        moveTo(flight);
        renderSwap(phase, w, h);
      }

      measure();
      if (!geometry.a.w || !geometry.a.h || !geometry.b.w || !geometry.b.h) {
        restoreTargetCorners();
        img.classList.remove('sg-hero-photo-image');
        restoreAbout();
        flight.remove();
        return;
      }
      const tween = gsap.fromTo(state, { progress: 0 }, {
        progress: 1, duration: 1, ease: 'none', paused: true, onUpdate: render
      });
      const trigger = ScrollTrigger.create({
        id: 'sg-hero-about',
        trigger: source,
        animation: tween,
        start: () => geometry.start,
        end: () => geometry.end,
        // Suivre le scroll (y compris son lissage Lenis), sans retard ajouté
        // qui repousserait l'arrivée après le passage du paragraphe au repère.
        scrub: true,
        refreshPriority: 1,
        onRefreshInit() { refreshing = true; measure(); },
        onRefresh() { refreshing = false; render(); }
      });
      // Une arrivée directe au milieu de la page doit être immédiatement juste.
      tween.progress(trigger.progress);
      render();

      const sizes = new WeakMap();
      const resize = new ResizeObserver(entries => {
        let changed = false;
        for (const entry of entries) {
          const size = [entry.contentRect.width, entry.contentRect.height];
          const old = sizes.get(entry.target);
          if (old && (Math.abs(old[0] - size[0]) > 1 || Math.abs(old[1] - size[1]) > 1)) changed = true;
          sizes.set(entry.target, size);
        }
        if (!changed) return;
        clearTimeout(refreshTimer);
        refreshTimer = setTimeout(() => window.__sgRefresh(), 120);
      });
      new Set([source, source.parentElement, target, target.parentElement,
        endMarker, endMarker.parentElement,
        document.querySelector('header')]).forEach(el => { if (el) resize.observe(el); });

      return () => {
        disposed = true;
        clearTimeout(refreshTimer);
        about?.removeEventListener('load', onAboutLoad);
        removeCanvas();
        resize.disconnect();
        trigger.kill();
        tween.kill();
        moveTo(source);
        restoreTargetCorners();
        target.classList.remove('sg-hero-photo-arrived');
        img.classList.remove('sg-hero-photo-image');
        showNative(false);
        restoreAbout();
        flight.remove();
      };
    }
  }

  // Les Embeds peuvent précéder GSAP dans le HTML Webflow.
  function loaded() {
    if (document.fonts) document.fonts.ready.then(init);
    else init();
  }
  if (document.readyState === 'complete') loaded();
  else window.addEventListener('load', loaded, { once: true });
})();
