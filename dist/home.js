/* 00-refresh-helper.js */
/* Regroupe les ScrollTrigger.refresh() demandés par plusieurs scripts
   dans un seul recalcul, à l'image suivante. */
window.__sgRefresh = window.__sgRefresh || (() => {
  let frame = 0;
  return () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      window.ScrollTrigger?.refresh();
    });
  };
})();
;

/* 01-hero-about.js */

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
;

/* 02-projects-fullscreen.js */

/*
 * PROJETS PLEIN ÉCRAN — 2 décembre 2026
 * Structure, sticky, hauteur, cadrage et styles : Designer uniquement.
 * Images seules. GSAP + ScrollTrigger doivent déjà être chargés.
 * Remplace __sgProjectsHorizontal ; ne pas garder les deux scripts.
 */
(() => {
  function init() {
    if (window.__sgProjectsFullscreen) return;
    const lists = [...document.querySelectorAll('.section_projects .project_list')];
    if (!lists.length) return;
    if (!window.gsap || !window.ScrollTrigger) {
      console.warn('[projects-fullscreen] Charger GSAP et ScrollTrigger avant ce bloc.');
      return;
    }

    // Même principe que Balance, adapté à la hauteur disponible sous le header.
    const DISTANCE = 0.5; // Départ de la photo : -50 % de la hauteur de la card.
    const END_AFTER = 0.2; // Fin : 20 % de scroll après le calage sous le header.
    const EASE = 'power1.out';

    // Mêmes intensités que les Services desktop.
    const IMAGE_ZOOM = 1.15; // Image entrante : 115 % → 100 % pendant l'arrivée.
    const IMAGE_SHADE = 0.20; // Voile noir sur la photo recouverte : 0 → 20 %, réglage publié.

    gsap.registerPlugin(ScrollTrigger);
    const media = gsap.matchMedia();
    window.__sgProjectsFullscreen = media;

    media.add('(prefers-reduced-motion: no-preference)', () => {
      lists.forEach((list, listIndex) => {
        const cards = [...list.children].filter(el => el.matches('.project_list-item'));
        const shades = cards.map(card => card.querySelector('.projects_card_shade'));
        cards.forEach((card, index) => {
          const image = card.querySelector('.projects_card_img');
          if (!image) return;
          const content = index === cards.length - 1
            ? card.querySelector('.projects_card_content-wrap') : null;
          // Seulement pour le contenu fixe découpé par le masque CSS :
          // sa sortie suit la dernière carte, sur le ScrollTrigger déjà présent.
          const followExit = content && getComputedStyle(card).clipPath !== 'none' &&
            getComputedStyle(content).position === 'fixed';

          // Mesures seulement à l'initialisation et au refresh.
          // Le haut des cartes sticky n'est pas un repère stable : on utilise
          // le début de la liste et les hauteurs des cartes dans le flux.
          function geometry() {
            const height = card.offsetHeight;
            const top = parseFloat(getComputedStyle(card).top) || 0;
            const before = cards.slice(0, index).reduce((sum, el) => sum + el.offsetHeight, 0);
            const naturalTop = list.getBoundingClientRect().top + window.scrollY + before;
            return { height, anchor: naturalTop - top };
          }

          // Un seul ScrollTrigger par card : parallaxe conservée, dézoom
          // et voile de la précédente synchronisés sur le recouvrement.
          const timeline = gsap.timeline({
            scrollTrigger: {
              id: `sg-projects-fullscreen-${listIndex}-${index}`,
              trigger: list,
              start: () => {
                const { height, anchor } = geometry();
                return anchor - height;
              },
              end: () => {
                const { height, anchor } = geometry();
                return anchor + height * (followExit ? 1 : END_AFTER);
              },
              scrub: true,
              invalidateOnRefresh: true,
              refreshPriority: -2
            }
          });

          timeline.fromTo(image, {
            y: () => -card.offsetHeight * DISTANCE
          }, {
            y: 0,
            duration: 1 + END_AFTER,
            ease: EASE
          }, 0);

          timeline.fromTo(image, { scale: IMAGE_ZOOM }, {
            scale: 1,
            duration: 1,
            ease: 'none'
          }, 0);

          if (followExit) {
            // L'entrée reste fixe. À partir du calage de la dernière carte,
            // le contenu repart à la même vitesse qu'elle, sans nouveau masque.
            timeline.fromTo(content, { y: 0, yPercent: -50 }, {
              y: () => -card.offsetHeight,
              yPercent: -50,
              duration: 1,
              ease: 'none'
            }, 1);
          }

          // Le zoom finit au calage de la card sous le header, comme le
          // voile de celle qu'elle recouvre. La parallaxe finit plus tard.
          // La dernière card ne reçoit donc aucun assombrissement de sortie.
          if (index > 0 && shades[index - 1]) {
            timeline.fromTo(shades[index - 1], { opacity: 0 }, {
              opacity: IMAGE_SHADE,
              duration: 1,
              ease: 'none'
            }, 0);
          }
        });
      });
    });
  }

  if (document.readyState === 'complete') init();
  else window.addEventListener('load', init, { once: true });
})();
;

/* 03-project-card-video.js */

/* Petits aperçus vidéo des Project cards.
 * Structure, cadrage, dimensions et fondu : Webflow Designer.
 * Source MP4 demandée au premier survol autorisé, une seule lecture à la fois.
 */
(() => {
  'use strict';
  if (window.__sgProjectCardVideoPreview) return;
  window.__sgProjectCardVideoPreview = true;

  function init() {
    const mode = matchMedia('(min-width: 992px) and (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference)');
    const playingClass = 'is-video-playing';
    const states = new Map();
    let active = null;
    let pointer = null;
    let pendingHit = 0;

    function stop(state) {
      if (!state) return;
      state.version++;
      state.video.classList.remove(playingClass);
      state.video.pause();
      if (state.frame !== null) {
        state.video.cancelVideoFrameCallback(state.frame);
        state.frame = null;
      }
      if (active === state) active = null;
    }

    function current(state, version) {
      return active === state && state.version === version && mode.matches && !document.hidden;
    }

    async function start(state) {
      if (!state || !mode.matches || document.hidden || active === state || !state.host.getClientRects().length) return;
      const source = state.video.getAttribute('data-project-video-src')?.trim();
      if (!source) return;
      stop(active);
      active = state;
      const version = ++state.version;
      const video = state.video;
      video.muted = true;
      video.defaultMuted = true;
      video.playsInline = true;
      video.loop = true;

      try {
        if (video.getAttribute('src') !== source) {
          video.src = source;
          video.load();
        }
        // Même source : reprise à la position conservée par pause().
        if (typeof video.requestVideoFrameCallback === 'function') {
          state.frame = video.requestVideoFrameCallback(() => {
            state.frame = null;
            if (current(state, version) && !video.paused) video.classList.add(playingClass);
          });
        }
        await video.play();
        if (!current(state, version)) {
          // Une ancienne promesse ne doit pas interrompre un nouveau survol du même video.
          if (active !== state) video.pause();
          return;
        }
        if (typeof video.requestVideoFrameCallback !== 'function' && video.readyState >= 2) {
          video.classList.add(playingClass);
        }
      } catch {
        if (current(state, version)) stop(state);
      }
    }

    document.querySelectorAll('.projects_card_link-block').forEach(card => {
      const host = card.querySelector('.projects_card_video-wrap');
      const video = host?.querySelector('video[data-project-video-src]');
      if (!video) return;
      const state = { card, host, video, frame: null, version: 0 };
      states.set(card, state);
      video.preload = 'none';
      video.classList.remove(playingClass);
      video.pause();
      card.addEventListener('pointerenter', event => {
        if (event.pointerType !== 'mouse') return;
        pointer = { x: event.clientX, y: event.clientY };
        start(state);
      });
      card.addEventListener('pointerleave', () => stop(state));
      video.addEventListener('error', () => stop(state));
    });
    if (!states.size) return;

    // Les cartes sticky peuvent se recouvrir sous une souris immobile.
    // Un seul hit-test par frame de scroll ; aucune boucle permanente.
    function scheduleHit() {
      if (pendingHit || !pointer || !mode.matches || document.hidden) return;
      pendingHit = requestAnimationFrame(() => {
        pendingHit = 0;
        if (!pointer || !mode.matches || document.hidden) return;
        const target = document.elementFromPoint(pointer.x, pointer.y);
        const state = states.get(target?.closest('.projects_card_link-block'));
        if (state) start(state);
        else stop(active);
      });
    }
    document.addEventListener('pointermove', event => {
      if (event.pointerType === 'mouse') pointer = { x: event.clientX, y: event.clientY };
    }, { passive: true });
    window.addEventListener('scroll', scheduleHit, { passive: true });
    window.addEventListener('resize', scheduleHit, { passive: true });

    function suspend() {
      pointer = null;
      if (pendingHit) cancelAnimationFrame(pendingHit);
      pendingHit = 0;
      stop(active);
    }
    document.documentElement.addEventListener('pointerleave', suspend);
    document.addEventListener('visibilitychange', () => { if (document.hidden) suspend(); });
    window.addEventListener('blur', suspend);
    window.addEventListener('pagehide', suspend);
    mode.addEventListener('change', () => {
      if (mode.matches) { scheduleHit(); return; }
      suspend();
      states.forEach(state => {
        stop(state);
        if (state.video.hasAttribute('src')) {
          state.video.removeAttribute('src');
          state.video.load();
        }
      });
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
;

/* 04-services-intro.js */

/* Services — une image d’intro : entrée native, plein écran, puis cadre droit.
   Structure, dimensions initiales et distances de scroll : Webflow Designer. */
(() => {
  const IMAGE_TRANSITION = 0.60, IMAGE_SHADE = 0.20, TEXT_SWITCH = 0.50;
  const TEXT_EXIT = 250, TEXT_TITLE_DELAY = 150, TEXT_BODY_DELAY = 330, TEXT_STAGGER = 50;
  const clamp = n => Math.max(0, Math.min(1, n));
  const lerp = (a, b, p) => a + (b - a) * p;
  const smooth = n => { const p = clamp(n); return p * p * (3 - 2 * p); };
  function saveStyle(element, properties) {
    const saved = properties.map(name => [name, element.style.getPropertyValue(name),
      element.style.getPropertyPriority(name)]);
    return () => saved.forEach(([name, value, priority]) => {
      if (value) element.style.setProperty(name, value, priority);
      else element.style.removeProperty(name);
    });
  }

  function pictureSources(img) {
    return img.parentElement?.tagName === 'PICTURE'
      ? [...img.parentElement.querySelectorAll('source')] : [];
  }

  // Les images superposées ont toutes le même rectangle : loading="lazy"
  // seul peut les télécharger ensemble. Conserver les URL du Designer en
  // mémoire jusqu'à leur préparation, avec au plus deux requêtes ordinaires
  // et une place supplémentaire réservée à une arrivée directe/rapide.
  function createProgressiveImages(images, loaded, signal, onReady) {
    const empty = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    const sources = new Map(images.map((img, index) => [img, {
      index, src: img.getAttribute('src'), srcset: img.getAttribute('srcset'), deferred: false,
      alternates: pictureSources(img).map(element => ({ element, srcset: element.getAttribute('srcset') }))
    }]));
    const started = new Set();
    let queue = [], jobs = 0, plan = '', disposed = false;

    for (const [img, source] of sources) {
      if (img.complete && img.naturalWidth > 0 && img.currentSrc !== empty) continue;
      if (!source.src && !source.srcset && !source.alternates.some(item => item.srcset)) continue;
      source.deferred = true;
      img.loading = 'lazy';
      source.alternates.forEach(({ element }) => element.removeAttribute('srcset'));
      img.removeAttribute('srcset');
      img.setAttribute('src', empty);
    }

    function restoreSource(img) {
      const source = sources.get(img);
      if (!source?.deferred) return;
      source.deferred = false;
      // Restaurer les sources du picture avant le repli desktop : le navigateur
      // peut choisir directement le portrait, sans télécharger aussi le paysage.
      source.alternates.forEach(({ element, srcset }) => {
        if (srcset !== null) element.setAttribute('srcset', srcset);
        else element.removeAttribute('srcset');
      });
      if (source.srcset !== null) img.setAttribute('srcset', source.srcset);
      else img.removeAttribute('srcset');
      if (source.src !== null) img.setAttribute('src', source.src);
      else img.removeAttribute('src');
    }

    function request(img) {
      return new Promise(resolve => {
        let settled = false, decoding = false;
        const finish = ok => {
          if (settled) return;
          settled = true;
          img.removeEventListener('load', onLoad);
          img.removeEventListener('error', onError);
          signal.removeEventListener('abort', onAbort);
          resolve(ok);
        };
        const onError = () => finish(false);
        const onAbort = () => finish(false);
        const onLoad = async () => {
          if (settled || decoding || img.currentSrc === empty) return;
          if (!img.naturalWidth) { finish(false); return; }
          decoding = true;
          try { await img.decode(); } catch { /* Repli sur l'image native chargée. */ }
          finish(!signal.aborted && img.naturalWidth > 0 && img.currentSrc !== empty);
        };
        if (signal.aborted) { finish(false); return; }
        img.addEventListener('load', onLoad);
        img.addEventListener('error', onError);
        signal.addEventListener('abort', onAbort, { once: true });
        img.loading = 'eager';
        restoreSource(img);
        // Laisser le navigateur sélectionner la bonne variante après les URL.
        queueMicrotask(() => { if (!settled && img.complete) onLoad(); });
      });
    }

    function pump() {
      while (!disposed && !signal.aborted && queue.length) {
        const next = queue[0];
        if (started.has(next.img)) { queue.shift(); continue; }
        if (jobs >= (next.urgent ? 3 : 2)) return;
        queue.shift();
        started.add(next.img);
        jobs++;
        request(next.img).then(ok => {
          jobs--;
          if (disposed || signal.aborted) return;
          if (ok) loaded.add(next.img);
          onReady(next.img, ok);
          pump();
        });
      }
    }

    return {
      activeSource(img) {
        return sources.get(img)?.alternates.find(({ element, srcset }) => {
          const query = element.getAttribute('media');
          return srcset?.trim() && (!query || window.matchMedia(query).matches);
        })?.element;
      },
      prepare(wanted) {
        if (disposed || signal.aborted) return;
        const unique = [...new Set(wanted.filter(img => sources.has(img)))];
        const key = unique.map(img => sources.get(img).index).join(',');
        if (key === plan) return;
        plan = key;
        queue = unique.filter(img => !started.has(img))
          .map(img => ({ img, urgent: img === unique[0] }));
        pump();
      },
      destroy() {
        disposed = true;
        queue = [];
        sources.forEach((_, img) => restoreSource(img));
      }
    };
  }

/* Intro Services simplifiée. Ce corps est assemblé avec les helpers d'images
   de la version actuelle dans service-simple.js, le fichier à installer. */
  function setupParagraph(section) {
    const intro = section.querySelector('.service-sticky_intro');
    const copy = section.querySelector('.service-sticky_intro_paragraph-wrap');
    const paragraph = section.querySelector('.service-sticky_intro_paragraph');
    const stage = section.querySelector('.service-sticky_stage');
    if (!intro || !copy || !paragraph) return;
    const restore = saveStyle(copy, ['transform']);
    const tween = gsap.fromTo(copy, {
      y: () => -Math.min(copy.offsetHeight, stage?.offsetHeight || copy.offsetHeight) * 0.25
    }, {
      y: 0, ease: 'none',
      scrollTrigger: {
        id: 'sg-service-simple-copy', trigger: intro,
        start: 'top bottom',
        end: () => 'top+=' + (copy.offsetTop +
          paragraph.getBoundingClientRect().top - copy.getBoundingClientRect().top) + 'px center',
        scrub: true, invalidateOnRefresh: true, refreshPriority: -1
      }
    });
    return () => { tween.scrollTrigger?.kill(); tween.kill(); restore(); };
  }

  function setupNativeAnchor(section) {
    const anchor = section.querySelector('.service-sticky_services-anchor');
    const heading = section.querySelector('.is-service-heading');
    if (!anchor || !heading) return;
    const restore = saveStyle(anchor, ['top']);
    function measure() {
      restore();
      const top = parseFloat(getComputedStyle(anchor).top) || 0;
      anchor.style.top = (top + heading.getBoundingClientRect().top -
        anchor.getBoundingClientRect().top) + 'px';
    }
    // Liste native : aucun stage à mesurer ni média à déplacer ou préparer.
    ScrollTrigger.addEventListener('refresh', measure);
    measure();
    const frame = requestAnimationFrame(measure);
    return () => {
      cancelAnimationFrame(frame);
      ScrollTrigger.removeEventListener('refresh', measure);
      restore();
    };
  }

  function setup(section, desktop) {
    const find = name => section.querySelector('.service-sticky_' + name);
    const track = find('track'), stage = find('stage'), frame = find('media');
    const introVisual = find('intro-visual'), layout = find('layout');
    const introBlock = find('intro'), copy = find('intro_paragraph-wrap');
    const paragraph = find('intro_paragraph');
    const introLines = section.querySelector('.service-sticky_intro-area > [data-column-lines="true"]');
    const left = find('left'), target = find('target');
    const heading = left?.querySelector('.is-service-heading');
    const anchor = find('services-anchor');
    const introImage = introVisual?.querySelector('img');
    const names = ['grow', 'hold', 'dock', 'text', 'services'];
    const spaces = names.map(name => find(name + '-space'));
    const items = [...section.querySelectorAll('[data-service-sticky-item]')];
    const panels = [...section.querySelectorAll('[data-service-sticky-media]')];
    const services = items.map(item => {
      const panel = panels.find(el =>
        el.dataset.serviceStickyMedia === item.dataset.serviceStickyItem);
      return { item, panel, img: panel?.querySelector('img'),
        visual: panel?.querySelector('.service-sticky_img-layer'),
        shade: panel?.querySelector('.service-sticky_media-shade') };
    });
    const required = { track, stage, media: frame, 'intro-visual': introVisual,
      intro: introBlock, 'intro_paragraph-wrap': copy, intro_paragraph: paragraph,
      'intro-img': introImage, layout, left, target, 'is-service-heading': heading };
    names.forEach((name, i) => { required[name + '-space'] = spaces[i]; });
    const missing = Object.entries(required).filter(([, element]) => !element).map(([name]) => name);
    if (missing.length) {
      console.warn('[Services — intro simple] Élément(s) manquant(s) : ' + missing.join(', '));
      return;
    }
    if (
      section.querySelectorAll('.service-sticky_intro-visual').length !== 1 ||
      !services.length || services.some(pair => !pair.panel || !pair.img || !pair.visual) ||
      new Set(services.map(pair => pair.panel)).size !== services.length) {
      console.warn('[Services — intro simple] Vérifier la structure et conserver une seule image d’intro.');
      return;
    }

    const homes = desktop ? [layout, ...services.map(pair => pair.panel)].map(element =>
      ({ element, parent: element.parentNode, next: element.nextSibling })) : [];
    if (desktop) {
      stage.append(layout);
      services.forEach(pair => frame.append(pair.panel));
    }
    const controller = new AbortController();
    const restores = [];
    const preserve = (element, properties) => {
      const restore = saveStyle(element, properties);
      restores.push(restore);
      return restore;
    };
    const restoreFrame = preserve(frame, ['left', 'top', 'width', 'height', 'transform']);
    const restoreStage = preserve(stage, ['margin-top']);
    if (introLines) preserve(introLines, ['height', 'visibility']);
    const restoreLeft = desktop ? preserve(left, ['transform', 'visibility']) : () => {};
    if (anchor) preserve(anchor, ['top']);
    const intro = { panel: introVisual, img: introImage };
    const sequence = [intro, ...services];
    if (desktop) sequence.forEach(pair => {
      preserve(pair.panel, ['transform', 'visibility', 'z-index']);
      if (pair.visual) preserve(pair.visual, ['transform']);
      if (pair.shade) preserve(pair.shade, ['opacity']);
    });
    const states = desktop ? [...items, ...panels].map(el => ({
      el, active: el.classList.contains('is-active'),
      aria: el.getAttribute('aria-hidden'), inert: el.inert
    })) : [];
    const allImages = desktop ? [introImage, ...services.map(pair => pair.img)] : [introImage];
    const sizedElements = allImages.flatMap(img => [img, ...pictureSources(img)]);
    const sizes = sizedElements.map(el => el.getAttribute('sizes'));
    const serviceLoading = services.map(pair => pair.img.getAttribute('loading'));
    const loaded = new Set();
    let geometry, trigger, progressive;
    let active = -2, disposed = false, near = false, direction = 1;
    let previousDistance, frameKey = '', leftKey = '', linesHidden, resizeTimer, refreshFrame;
    let fadeTween, restoreFade;
    // Le moteur global précède ce bloc : sa classe reste présente jusqu'à la
    // fin de la dépixelisation, y compris pendant le chargement de la photo.
    let introRevealPending = introImage.classList.contains('sg-pixel-waiting');
    let growStartRatio = 0, revealFrame = 0;
    const bounds = new Map();

    function finishIntroReveal() {
      if (!introRevealPending) return;
      introRevealPending = false;
      if (!trigger || !geometry?.ends) return;
      const distance = trigger.scroll() - trigger.start;
      // Garder le petit cadre à sa taille actuelle lorsque les pixels finissent,
      // puis utiliser tout le scroll restant jusqu'au même repère de plein écran.
      growStartRatio = distance < geometry.growDistance
        ? clamp(distance / Math.max(1, geometry.growDistance)) : 0;
      revealFrame = requestAnimationFrame(() => {
        revealFrame = 0;
        if (!disposed) render(trigger, true);
      });
    }
    introImage.addEventListener('sg-pixel-complete', finishIntroReveal);

    function sourceFor(img) {
      return pictureSources(img).find(source => {
        const query = source.getAttribute('media');
        return source.getAttribute('srcset')?.trim() &&
          (!query || matchMedia(query).matches);
      }) || img;
    }
    function updateSize(img) {
      const box = bounds.get(img);
      if (!box) return;
      const source = progressive?.activeSource(img) || sourceFor(img);
      const width = Number(source.getAttribute('width'));
      const height = Number(source.getAttribute('height'));
      const ratio = width > 0 && height > 0 ? width / height :
        loaded.has(img) && img.naturalWidth && img.naturalHeight
          ? img.naturalWidth / img.naturalHeight : box.ratio;
      const value = Math.max(1, Math.ceil(Math.max(box.w, box.h * ratio))) + 'px';
      sizedElementsFor(img).forEach(el => {
        if (el.getAttribute('sizes') !== value) el.setAttribute('sizes', value);
      });
    }
    function sizedElementsFor(img) { return [img, ...pictureSources(img)]; }

    // L'intro conserve son vrai src et le Lazy natif. Aucun GIF d'attente :
    // le moteur global de dépixelisation doit toujours dessiner la vraie photo.
    function introReady() {
      if (disposed || !introImage.complete || !introImage.naturalWidth) return;
      loaded.add(introImage);
      updateSize(introImage);
      if (trigger) render(trigger, true);
    }
    introImage.addEventListener('load', introReady);
    introReady();
    if (desktop) {
      progressive = createProgressiveImages(services.map(pair => pair.img), loaded,
        controller.signal, (img, ok) => {
          if (disposed) return;
          if (ok) updateSize(img);
          if (trigger) render(trigger, trigger.progress <= 0 || trigger.progress >= 1);
        });
    }

    function resetText(item) {
      item.dispatchEvent(new Event('sg-text-reset', { bubbles: true }));
    }
    function cancelFade() {
      fadeTween?.kill();
      fadeTween = null;
      restoreFade?.();
      restoreFade = null;
    }
    function commit(index, animate) {
      if (active === index) return;
      cancelFade();
      const outgoing = animate ? services[active]?.item : null;
      if (outgoing) {
        outgoing.querySelectorAll('[data-text-reveal]')
          .forEach(el => window.sgTextReveal?.pause?.(el));
        restoreFade = saveStyle(outgoing, ['opacity']);
        outgoing.style.opacity = getComputedStyle(outgoing).opacity;
        fadeTween = gsap.to(outgoing, { opacity: 0, duration: TEXT_EXIT / 1000,
          ease: 'power2.out', onComplete: () => { cancelFade(); resetText(outgoing); } });
      }
      services.forEach(({ item, panel }, i) => {
        if (item !== outgoing) resetText(item);
        [item, panel].forEach(el => {
          el.classList.toggle('is-active', i === index);
          el.setAttribute('aria-hidden', String(i !== index));
          el.inert = i !== index;
        });
      });
      active = index;
      if (index < 0 || !animate || document.hidden) return;
      services[index].item.querySelectorAll('[data-text-reveal]').forEach(el => {
        const title = el.matches('.service-sticky_item_title, .service-sticky_item_number');
        window.sgTextReveal?.play(el, { mode: 'lines',
          delay: title ? TEXT_TITLE_DELAY : TEXT_BODY_DELAY,
          defaultStagger: TEXT_STAGGER });
      });
    }

    function drawServices(position) {
      const slot = Math.min(sequence.length - 1, Math.floor(position));
      let base = slot;
      while (base > 0 && !loaded.has(sequence[base].img)) base--;
      if (!loaded.has(sequence[base].img)) {
        const ready = sequence.findIndex(pair => loaded.has(pair.img));
        if (ready >= 0) base = ready;
      }
      const mix = base === slot && slot < sequence.length - 1 &&
        loaded.has(sequence[slot + 1].img)
        ? clamp((position - slot) / IMAGE_TRANSITION) : 0;
      sequence.forEach((pair, i) => {
        const incoming = i === base + 1 && mix > 0;
        const visible = i === base || incoming;
        const offset = incoming ? (1 - mix) * 100 : 0;
        const dark = i === base ? mix * IMAGE_SHADE : 0;
        const key = visible + ',' + offset.toFixed(3) + ',' + dark.toFixed(3);
        if (pair.key === key) return;
        pair.panel.style.visibility = visible ? 'visible' : 'hidden';
        pair.panel.style.zIndex = String(10 + i);
        pair.panel.style.transform = 'translateY(' + offset + '%)';
        // Déplacer le calque parent garde le canvas de dépixelisation avec l'image.
        if (pair.visual) pair.visual.style.transform = 'translateY(' + (-offset) + '%)';
        if (pair.shade) pair.shade.style.opacity = String(dark);
        pair.key = key;
      });
      return mix >= TEXT_SWITCH ? base : base - 1;
    }

    function prepareServices(distance) {
      if (!progressive) return;
      if (!near || distance < geometry.ends[1] - geometry.h) {
        progressive.prepare([]);
        return;
      }
      const position = Math.max(0, (distance - geometry.firstService) / geometry.unit);
      const index = Math.min(services.length - 1, Math.floor(position) - 1);
      const wanted = [services[Math.max(0, index)], services[index + 1], services[index + 2]];
      if (direction < 0 && index > 0) wanted.push(services[index - 1]);
      progressive.prepare(wanted.filter(Boolean).map(pair => pair.img));
    }

    function measure() {
      restoreFrame();
      restoreStage();
      restoreLeft();
      const s = stage.getBoundingClientRect();
      const f = frame.getBoundingClientRect();
      const heights = spaces.map(space => space.offsetHeight);
      const naturalEnds = [];
      heights.reduce((sum, height, i) => (naturalEnds[i] = sum + height), 0);
      const top = parseFloat(getComputedStyle(stage).top) || 0;
      const padding = parseFloat(getComputedStyle(track).paddingTop) || 0;
      const from = { x: f.left - s.left, y: f.top - s.top, w: f.width, h: f.height };
      // L'espace Designer précède la photo visible, pas la zone vide au-dessus
      // d'un petit cadre centré dans un stage de hauteur viewport.
      const trackTop = track.getBoundingClientRect().top + window.scrollY;
      const pinStart = trackTop + padding - from.y - top;
      let to;
      let crossing = 1;
      if (desktop) {
        const t = target.getBoundingClientRect();
        to = { x: t.left - s.left, y: t.top - s.top, w: t.width, h: t.height };
        const offset = heading.getBoundingClientRect().top - left.getBoundingClientRect().top;
        crossing = clamp((s.height + offset - s.height / 2) / Math.max(1, s.height));
      }
      stage.style.marginTop = -from.y + 'px';
      geometry = { w: s.width, h: s.height, top, heights, naturalEnds, to, from,
        padding, pinStart, crossing };
      if (introLines) geometry.linesTop = introLines.parentElement.getBoundingClientRect().top + window.scrollY;
      bounds.set(introImage, { w: Math.max(s.width, to?.w || 0),
        h: Math.max(s.height, to?.h || 0), ratio: f.width / Math.max(1, f.height) });
      if (desktop) services.forEach(pair =>
        bounds.set(pair.img, { w: to.w, h: to.h, ratio: 1 }));
      allImages.forEach(updateSize);
      frame.style.transform = 'none';
      frameKey = leftKey = '';
    }

    function measureEntrance(self) {
      const g = geometry;
      // ScrollTrigger mesure l'entrée dans le viewport visible. La hauteur du
      // cadre reste celle du stage CSS : aucun dvh ni hauteur JS dynamique.
      g.entrance = Math.max(0, g.pinStart - self.start);
      g.ends = g.naturalEnds.map(end => end + g.entrance);
      g.growDistance = g.heights[0] + g.entrance;
      g.firstService = desktop ? Math.max(g.ends[2],
        g.ends[1] + (g.heights[2] + g.heights[3]) * g.crossing) : g.ends[3];
      g.unit = Math.max(1, (g.ends[4] - g.firstService) / services.length);
      // Couvrir tout le fond visible jusqu'au plein écran, sans prolonger les
      // traits sur les longues distances réservées aux cinq Services.
      if (introLines) introLines.style.height = Math.max(0,
        g.pinStart + g.heights[0] + g.top + g.h - g.linesTop) + 'px';
      if (anchor) anchor.style.top = (g.padding - g.from.y + (desktop
        ? Math.max(g.ends[3], g.firstService) - g.entrance
        : g.h + g.naturalEnds[1])) + 'px';
    }

    function render(self, refresh = false) {
      if (!geometry?.ends || disposed) return;
      const g = geometry, distance = self.scroll() - self.start;
      if (previousDistance !== undefined && previousDistance !== distance)
        direction = distance < previousDistance ? -1 : 1;
      previousDistance = distance;
      if (introRevealPending) {
        // Ne pas retenir une arrivée directe via l'ancre ni un scroll qui a
        // presque atteint le plein écran. Le canvas est retiré avant de grandir.
        const remaining = g.growDistance - distance;
        if (distance > 0 && remaining <= Math.min(160, g.growDistance * 0.25) &&
            introImage.classList.contains('sg-pixel-waiting')) {
          introImage.dispatchEvent(new Event('sg-pixel-finish', { bubbles: true }));
        }
        if (!introImage.classList.contains('sg-pixel-waiting')) {
          finishIntroReveal();
        }
      }
      const growStart = growStartRatio * g.growDistance;
      const growProgress = introRevealPending ? 0 :
        clamp((distance - growStart) / Math.max(1, g.growDistance - growStart));
      const grow = growProgress * (2 - growProgress);
      const hideLines = growProgress >= 1;
      if (introLines && hideLines !== linesHidden) {
        // Le changement est masqué par la photo plein écran. Rendu réversible
        // au scroll, sans ajouter de ScrollTrigger ni de boucle d'animation.
        introLines.style.visibility = hideLines ? 'hidden' : 'visible';
        linesHidden = hideLines;
      }
      const dock = desktop ? smooth((distance - g.ends[1]) / Math.max(1, g.heights[2])) : 0;
      const rect = {};
      for (const key of ['x', 'y', 'w', 'h']) {
        const full = key === 'w' ? g.w : key === 'h' ? g.h : 0;
        rect[key] = lerp(g.from[key], full, grow);
        if (desktop) rect[key] = lerp(rect[key], g.to[key], dock);
      }
      const signature = Object.values(rect).map(n => n.toFixed(2)).join(',');
      if (signature !== frameKey) {
        Object.assign(frame.style, { left: rect.x + 'px', top: rect.y + 'px',
          width: rect.w + 'px', height: rect.h + 'px' });
        frameKey = signature;
      }
      if (desktop) {
        const travel = Math.max(1, g.heights[2] + g.heights[3]);
        const slide = clamp((distance - g.ends[1]) / travel);
        const key = slide.toFixed(5);
        if (key !== leftKey) {
          left.style.transform = 'translateY(' + (1 - slide) * g.h + 'px)';
          left.style.visibility = slide > 0 ? 'visible' : 'hidden';
          leftKey = key;
        }
        prepareServices(distance);
        // L'intro et le premier Service utilisent le même visuel : aucun
        // nouveau recouvrement à leur jonction. Les suivants se recouvrent.
        const position = distance < g.firstService ? 0 :
          Math.min(services.length, 1 + Math.max(0,
            (distance - g.firstService) / g.unit - 1));
        const index = drawServices(position);
        commit(index, !refresh && distance >= g.firstService);
      }
    }

    const preload = new IntersectionObserver(entries => {
      near = entries.some(entry => entry.isIntersecting);
      if (trigger) prepareServices(trigger.scroll() - trigger.start);
    }, { rootMargin: '100% 0px' });
    if (desktop) { preload.observe(stage); commit(-1, false); }
    measure();
    trigger = ScrollTrigger.create({
      id: desktop ? 'sg-service-simple-desktop' : 'sg-service-simple-mobile',
      trigger: track,
      start: () => 'top+=' + geometry.padding + 'px bottom',
      end: () => 'bottom ' + (geometry.top + geometry.h) + 'px',
      onRefreshInit: measure,
      onRefresh: self => { measureEntrance(self); render(self, true); },
      onUpdate: self => render(self)
    });
    measureEntrance(trigger);
    render(trigger, true);
    const dimensions = new WeakMap();
    const resize = new ResizeObserver(entries => {
      let changed = false;
      entries.forEach(({ target, contentRect }) => {
        const size = contentRect.width + ':' + contentRect.height;
        if (dimensions.has(target) && dimensions.get(target) !== size) changed = true;
        dimensions.set(target, size);
      });
      if (changed) {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => { if (!disposed) window.__sgRefresh(); }, 150);
      }
    });
    [copy, stage, target, heading, ...spaces].forEach(el => resize.observe(el));
    refreshFrame = requestAnimationFrame(() => { if (!disposed) window.__sgRefresh(); });

    return () => {
      disposed = true;
      controller.abort();
      introImage.removeEventListener('load', introReady);
      introImage.removeEventListener('sg-pixel-complete', finishIntroReveal);
      resize.disconnect();
      preload.disconnect();
      clearTimeout(resizeTimer);
      cancelAnimationFrame(refreshFrame);
      cancelAnimationFrame(revealFrame);
      trigger.kill();
      cancelFade();
      if (desktop) services.forEach(pair => resetText(pair.item));
      restores.forEach(restore => restore());
      [...homes].reverse().forEach(({ element, parent, next }) =>
        parent.insertBefore(element, next?.parentNode === parent ? next : null));
      progressive?.destroy();
      sizedElements.forEach((el, i) => {
        if (sizes[i] === null) el.removeAttribute('sizes');
        else el.setAttribute('sizes', sizes[i]);
      });
      if (desktop) services.forEach((pair, i) => {
        if (serviceLoading[i] === null) pair.img.removeAttribute('loading');
        else pair.img.setAttribute('loading', serviceLoading[i]);
      });
      states.forEach(({ el, active, aria, inert }) => {
        el.classList.toggle('is-active', active);
        el.inert = inert;
        if (aria === null) el.removeAttribute('aria-hidden');
        else el.setAttribute('aria-hidden', aria);
      });
    };
  }

  async function init() {
    if (window.__sgServiceSticky || window.__sgServiceSimple) return;
    if (!window.gsap || !window.ScrollTrigger) {
      console.warn('[Services — intro simple] Charger GSAP et ScrollTrigger avant ce bloc.');
      return;
    }
    window.__sgServiceSimple = true;
    await document.fonts?.ready;
    gsap.registerPlugin(ScrollTrigger);
    gsap.matchMedia().add({ desktop: '(min-width: 992px)',
      mobile: '(max-width: 991px)', motion: '(prefers-reduced-motion: no-preference)' },
    context => {
      const { desktop, motion } = context.conditions;
      const cleanups = [];
      document.querySelectorAll('[data-service-simple="true"]').forEach(section => {
        if (motion) cleanups.push(setupParagraph(section));
        // L'image d'intro et la scène animée ne sont montées qu'en desktop.
        // Les petits écrans conservent uniquement le paragraphe et la liste.
        cleanups.push(desktop && motion ? setup(section, true) : setupNativeAnchor(section));
      });
      return () => cleanups.reverse().forEach(cleanup => cleanup?.());
    });
  }
  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();

})();
;

/* 05-process-overlap.js */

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
;

/* 06-line-reveal.js */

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
;

/* 07-clients-directory.js */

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
;

/* 08-home-intro.js */

(() => {
  const intro = window.__sgHomeIntro;
  if (!intro || intro.bound) return;
  intro.bound = true;

  const PHOTO_SCALE = 1.05;
  const COPY_RISE = 'clamp(80px, 15vh, 150px)';
  const LOADER_EASE = 'cubic-bezier(.65, .01, .05, .99)';
  const LOADER_BAND_EASE = 'expo.inOut';
  const TIMING = {
    loaderFill: 500,
    loaderLogoOut: 300,
    loaderOpen: 850,
    loaderBandStagger: 35,
    photoBeforeEnd: 500, // Millisecondes d'avance sur la fin du dernier bandeau. 0 = après le volet.
    copyRise: 0.9, // Remontée du logo et de la baseline uniquement, en secondes.
    pixel: 600, // Entrée courte uniquement : retour sur Home ou rechargement.
    logo: 1.0,
    header: 0.85,
    copyAfter: 0,
    zoom: 1.4,
    shuffle: 0.9,
    shuffleFade: 0.4,
    baseline: 0.85,
    stagger: 45,
  };

  if (intro.boot?.active) play(intro.boot);
  window.addEventListener('pageshow', event => {
    if (!event.persisted) return;
    requestAnimationFrame(() => {
      const boot = intro.arm(true);
      if (boot) play(boot);
    });
  });

  function play(boot) {
    const { gsap, sgTextReveal: text } = window;
    const root = document.documentElement;
    const source = document.querySelector('.section_hero [data-hero-photo="source"]');
    const photo = source?.querySelector('.hero_img');
    const copy = document.querySelector('.section_hero .hero_brand-wrap');
    const header = document.querySelector('.header .header_wrap');
    const logo = document.querySelector('.section_hero .hero_brand_logo');
    const mission = document.querySelector('.section_hero .hero_mission_text');
    if (!gsap || !text || !photo || !header || !logo || !mission || scrollY > 1) {
      boot.finish();
      return;
    }
    // Le volet et l'entrée courte partagent le même état de session existant.
    const pixelatePhoto = !boot.showCurtain;

    // La baseline porte maintenant elle-même ses attributs de révélation.
    const loadSelector = '[data-text-reveal][data-text-trigger~="load"]';
    const loadTargets = group => [
      ...(group.matches(loadSelector) ? [group] : []),
      ...group.querySelectorAll(loadSelector),
    ];
    const copyText = [...loadTargets(header), ...loadTargets(mission)];
    const restoreAttributes = [
      [header, 'data-text-trigger', 'manual'],
      [mission, 'data-text-trigger', 'manual'],
    ].map(([element, name, temporary]) => {
      const saved = element.getAttribute(name);
      if (temporary === null) element.removeAttribute(name);
      else element.setAttribute(name, temporary);
      return () => {
        if (saved === null) element.removeAttribute(name);
        else element.setAttribute(name, saved);
      };
    });

    const style = {
      '--sg-home-photo-scale': PHOTO_SCALE,
      '--sg-home-hero-logo-travel': `${Math.ceil(logo.getBoundingClientRect().height)}px`,
      '--sg-home-header-time': `${TIMING.header}s`,
      '--sg-home-logo-time': `${TIMING.logo}s`,
      '--sg-home-zoom-time': `${TIMING.zoom}s`,
    };
    for (const [name, value] of Object.entries(style)) root.style.setProperty(name, value);

    const controller = new AbortController();
    const options = { signal: controller.signal };
    const played = [];
    let timeline;
    let curtain;
    let curtainBands = [];
    let curtainTween;
    let copyMotion;
    let photoCue;
    let photoStarted = false;
    let textDelay = 0;

    function hideCurtain() {
      root.classList.remove('sg-home-curtain');
      curtainTween?.kill();
      curtainTween = null;
      if (curtainBands.length) gsap.set(curtainBands, { clearProps: 'transform' });
      curtainBands = [];
      if (!curtain) return;
      curtain.getAnimations({ subtree: true }).forEach(animation => animation.cancel());
      curtain.querySelectorAll('.home-intro_logo > svg').forEach(svg => svg.remove());
      curtain = null;
    }

    function settleCopy() {
      copyMotion?.cancel();
      copyMotion = null;
    }

    function prepareCopyMotion() {
      if (!copy) return;
      const motion = copyMotion = copy.animate([
        { translate: `0 ${COPY_RISE}` }, { translate: '0 0' },
      ], { duration: TIMING.copyRise * 1000, easing: LOADER_EASE, fill: 'both' });
      // Garder le même déplacement du texte sans déplacer le cadre de la photo.
      motion.pause();
      motion.currentTime = 0;
      motion.finished.then(() => {
        if (copyMotion === motion) settleCopy();
      }, () => {}); // L'interruption de l'intro annule aussi ce mouvement.
    }

    function finish(completed = false) {
      if (!boot.active) return;
      controller.abort();
      timeline?.kill();
      photoCue?.kill();
      photoCue = null;
      hideCurtain();
      if (pixelatePhoto) photo.dispatchEvent(new Event('sg-pixel-reset', { bubbles: true }));
      restoreAttributes.forEach(restore => restore());
      if (!completed) played.forEach(el => text.stop(el));
      root.classList.remove('sg-home-photo', 'sg-home-logo', 'sg-home-copy');
      boot.finish();
      Object.keys(style).forEach(name => root.style.removeProperty(name));
      settleCopy();
    }

    boot.skip = () => finish();
    window.addEventListener('wheel', boot.skip, { ...options, capture: true, passive: true });
    window.addEventListener('pointerdown', boot.skip, { ...options, capture: true, passive: true });
    window.addEventListener('keydown', boot.skip, { ...options, capture: true });
    window.addEventListener('scroll', () => { if (scrollY > 1) finish(); }, { ...options, passive: true });
    const width = innerWidth;
    window.addEventListener('resize', () => {
      if (width >= 992 || innerWidth !== width) finish();
    }, { ...options, passive: true });
    window.addEventListener('pagehide', boot.skip, options);
    document.addEventListener('visibilitychange', () => { if (document.hidden) finish(); }, options);
    boot.motion.addEventListener('change', boot.skip, options);

    async function prepareCurtain(ready) {
      const loader = boot.showCurtain ? document.querySelector('.home-intro_loader-wrap .home-intro_loader') : null;
      const logoWrap = loader?.querySelector('.home-intro_logo-wrap');
      const base = logoWrap?.querySelector('.home-intro_logo:not(.is-fill)');
      const fill = logoWrap?.querySelector('.home-intro_logo.is-fill');
      // Le volet conserve SimonSimon(studio), indépendamment du logo du hero.
      const footerBrand = document.querySelector('.footer .hero_brand_logo-wrap.is-footer');
      const marks = footerBrand?.querySelectorAll('.hero_brand_logo > svg, .hero_brand_studio > svg');
      if (!base || !fill || !marks?.length) {
        hideCurtain();
        await ready;
        return null;
      }

      curtain = loader;
      // La grille et les panneaux masqués par breakpoint restent dans le Designer.
      curtainBands = [...loader.querySelectorAll('.home-intro_loader-band')]
        .filter(band => band.getClientRects().length);
      for (const mark of marks) {
        base.append(mark.cloneNode(true));
        fill.append(mark.cloneNode(true));
      }
      intro.rememberCurtain();

      const loaded = fill.animate([
        { clipPath: 'inset(0 100% 0 0)' },
        { clipPath: 'inset(0 0% 0 0)' },
      ], { duration: TIMING.loaderFill, easing: LOADER_EASE, fill: 'forwards' });
      await Promise.all([ready, loaded.finished]);
      return logoWrap;
    }

    function revealContent() {
      // Les textes gardent leur départ commun avec la photo pendant l’ouverture.
      if (!boot.active || timeline) return;

      root.classList.add('sg-home-logo');

      timeline = gsap.timeline();
      timeline.call(() => {
        root.classList.add('sg-home-copy');
        for (const el of copyText) {
          const seconds = el.dataset.textReveal === 'lines' ? TIMING.baseline : TIMING.shuffle;
          if (text.play(el, { duration: seconds * 1000, stagger: TIMING.stagger,
            delay: textDelay, observeVisibility: false,
            fadeDuration: TIMING.shuffleFade * 1000 })) played.push(el);
        }
      }, [], TIMING.copyAfter);
      const end = Math.max(TIMING.header, TIMING.copyAfter + textDelay / 1000 + Math.max(
        TIMING.logo, TIMING.zoom, TIMING.shuffle, TIMING.baseline
      ));
      timeline.call(() => finish(true), [], end);
    }

    function startPhoto() {
      if (!boot.active || photoStarted) return;
      if (scrollY > 1) { finish(); return; }
      photoStarted = true;
      photoCue?.kill();
      photoCue = null;
      // Seuls le grand logo et la baseline remontent ; la photo reste en place.
      copyMotion?.play();

      if (pixelatePhoto) {
        const savedDuration = photo.getAttribute('data-image-duration');
        photo.dataset.imageDuration = TIMING.pixel;
        try {
          photo.dispatchEvent(new Event('sg-pixel-replay', { bubbles: true }));
        } finally {
          if (savedDuration === null) photo.removeAttribute('data-image-duration');
          else photo.setAttribute('data-image-duration', savedDuration);
        }
      }
      root.classList.add('sg-home-photo');
      revealContent();
    }

    async function start() {
      try {
        const loaderLogo = await prepareCurtain(Promise.all([photo.decode(), document.fonts?.ready]));
        if (!boot.active) return;
        const waitForCurtain = Boolean(curtain);

        loaderLogo?.animate([{ opacity: 1 }, { opacity: 0 }], {
          duration: TIMING.loaderLogoOut, easing: LOADER_EASE, fill: 'forwards',
        });
        const bandSpread = Math.max(0, curtainBands.length - 1) * TIMING.loaderBandStagger;
        const opening = { duration: TIMING.loaderOpen + bandSpread, easing: LOADER_EASE, fill: 'both' };
        let curtainFinished;
        if (curtainBands.length) {
          gsap.set(curtainBands, { scaleY: 1 });
          curtainFinished = new Promise(resolve => {
            curtainTween = gsap.to(curtainBands, {
              scaleY: 0,
              duration: TIMING.loaderOpen / 1000,
              stagger: { each: TIMING.loaderBandStagger / 1000, from: 'end' },
              ease: LOADER_BAND_EASE,
              onComplete: resolve,
              onInterrupt: resolve,
            });
          });
        } else {
          // Repli pendant l'intégration, si la nouvelle structure n'est pas encore ajoutée.
          curtainFinished = curtain?.animate([
            { translate: '0 0' }, { translate: '0 -101%' },
          ], opening).finished;
        }
        prepareCopyMotion();
        // Réglage d'avance commun aux six/quatre bandeaux, sur l'horloge GSAP.
        const photoLead = Math.max(0, Math.min(opening.duration, Number(TIMING.photoBeforeEnd) || 0));
        // Avec volet : attendre son ouverture. Sans volet : attendre la fin
        // de la remontée, pour que la photo ne masque plus le paragraphe.
        // Logo et photo gardent leur départ actuel.
        textDelay = waitForCurtain ? photoLead : TIMING.copyRise * 1000;
        if (waitForCurtain && photoLead > 0) {
          photoCue = gsap.delayedCall((opening.duration - photoLead) / 1000, startPhoto);
        }
        // Sans volet au retour sur Home, la photo garde son départ immédiat.
        if (!waitForCurtain) startPhoto();
        if (!boot.active) return;

        // Le volet disparaît à la fin des bandes ; seuls les textes remontent.
        await curtainFinished;
        if (!boot.active) return;
        hideCurtain();
        // Avec une avance nulle, partir après le dernier bandeau ; sinon, ne pas rejouer.
        if (waitForCurtain) startPhoto();
      } catch (error) {
        if (!boot.active) return;
        finish();
        console.error('[Intro accueil]', error);
      }
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { ...options, once: true });
    else start();
  }
})();
;
