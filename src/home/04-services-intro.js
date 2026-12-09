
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
