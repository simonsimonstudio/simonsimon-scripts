
(() => {
  const ANIMATION = {
    bandDuration: 1,
    bandStagger: 0.055,
    bandEase: 'expo.inOut',
    textGap: -0.30,      // Négatif : les textes commencent avant la fin du dernier bandeau.
    textDuration: 0.32,
    textStagger: 0.065,
    textEase: 'power2.out',
    closeTextDuration: 0.14,
    closeBandDuration: 0.50,
    closeBandStagger: 0.035
  };

  function init() {
    const toggle = document.querySelector('[data-menu-toggle="true"]');
    const panel = document.getElementById(toggle?.getAttribute('aria-controls'));
    const header = toggle?.closest('.header');
    if (!toggle || !panel || !header || header.dataset.sgMenuReady) return;
    header.dataset.sgMenuReady = 'true';
    const mobile = matchMedia('(max-width: 991px)');
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const gsap = window.gsap;
    const bands = [...panel.querySelectorAll('.menu_panel_band')];
    const content = [...panel.querySelectorAll('[data-menu-reveal]')]
      .filter(el => !el.parentElement?.closest('[data-menu-reveal]'));
    const photos = [...panel.querySelectorAll('.menu_panel_photo')];
    const textSelector = '[data-text-reveal]';
    // Surcharges facultatives dans Settings → Custom attributes de menu_panel.
    const animation = Object.fromEntries(Object.entries(ANIMATION).map(([key, fallback]) => {
      const name = key.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`);
      const raw = panel.getAttribute(`data-menu-${name}`);
      const value = Number(raw);
      return [key, typeof fallback === 'number' && raw !== null && Number.isFinite(value)
        ? Math.max(key === 'textGap' ? -5 : 0, Math.min(5, value)) : fallback];
    }));
    const label = toggle.getAttribute('aria-label') || 'Menu';
    let opened = false, mounted = false, timeline = null, destination = null;
    let touchY = null, inertElements = [];
    const emit = (name, target = panel, detail) =>
      target.dispatchEvent(new CustomEvent(name, {bubbles:true, detail}));

    panel.inert = true;
    panel.setAttribute('aria-hidden', 'true');
    panel.setAttribute('data-lenis-prevent', '');
    toggle.setAttribute('aria-expanded', 'false');

    // Bloque uniquement les gestes qui feraient défiler la page derrière.
    // Le panneau conserve le scroll natif lorsqu'il déborde, y compris iOS.
    function canScrollPanel(target, delta) {
      if (!opened || !panel.contains(target)) return false;
      const max = panel.scrollHeight - panel.clientHeight;
      if (max <= 1) return false;
      return delta > 0 ? panel.scrollTop < max - 1
        : delta < 0 ? panel.scrollTop > 1 : true;
    }
    function touchStart(event) {
      touchY = event.touches.length === 1 ? event.touches[0].clientY : null;
    }
    function touchMove(event) {
      // Conserve le zoom à deux doigts.
      if (event.touches.length !== 1 || touchY === null) return;
      const y = event.touches[0].clientY;
      const delta = touchY - y;
      touchY = y;
      if (event.cancelable && !canScrollPanel(event.target, delta)) event.preventDefault();
    }
    function wheel(event) {
      if (!event.ctrlKey && event.cancelable && !canScrollPanel(event.target, event.deltaY)) {
        event.preventDefault();
      }
    }
    function lockPage() {
      touchY = null;
      document.addEventListener('touchstart', touchStart, {capture:true, passive:true});
      document.addEventListener('touchmove', touchMove, {capture:true, passive:false});
      document.addEventListener('wheel', wheel, {capture:true, passive:false});
      const body = document.body;
      // Isole le contenu derrière le menu, y compris si le header est dans un wrapper.
      let branch = header;
      while (branch.parentElement) {
        for (const sibling of branch.parentElement.children) {
          if (sibling !== branch && !sibling.inert && !/^(SCRIPT|STYLE|LINK)$/.test(sibling.tagName)) {
            sibling.inert = true;
            inertElements.push(sibling);
          }
        }
        if (branch.parentElement === body) break;
        branch = branch.parentElement;
      }
    }
    function unlockPage() {
      document.removeEventListener('touchstart', touchStart, true);
      document.removeEventListener('touchmove', touchMove, true);
      document.removeEventListener('wheel', wheel, true);
      touchY = null;
      for (const el of inertElements) el.inert = false;
      inertElements = [];
    }
    function goToAnchor(link) {
      let target;
      try { target = document.getElementById(decodeURIComponent(link.hash.slice(1))); } catch { return; }
      if (!target) return;
      // Confie le scroll au moteur d'ancres déjà chargé par Webflow.
      // Un lien temporaire hors du panneau évite de relancer sa fermeture.
      const $ = window.jQuery;
      if ($ && window.Webflow?.require?.('scroll')) {
        const anchor = document.createElement('a');
        anchor.href = link.href;
        anchor.hidden = true;
        anchor.tabIndex = -1;
        anchor.setAttribute('aria-hidden', 'true');
        document.body.append(anchor);
        const event = $.Event('click.wf-scroll');
        try { $(anchor).trigger(event); }
        finally { anchor.remove(); }
        if (event.isDefaultPrevented()) return;
      }
      // Repli si le module Webflow n'est pas disponible.
      // Restaure d'abord la page, puis déplace le focus et le viewport vers la section.
      if (!target.hasAttribute('tabindex')) {
        target.setAttribute('tabindex','-1');
        target.addEventListener('blur', () => target.removeAttribute('tabindex'), {once:true});
      }
      target.focus({preventScroll:true});
      const top = Math.max(0, target.getBoundingClientRect().top + scrollY - header.offsetHeight);
      if (location.hash !== link.hash) history.pushState(null,'',link.hash);
      window.scrollTo({top, behavior:reduced.matches ? 'instant' : 'smooth'});
    }
    function stopAnimation() {
      timeline?.kill();
      timeline = null;
    }
    function resetEffects() {
      emit('sg-menu-reset');
      for (const img of photos) emit('sg-pixel-reset', img);
    }
    function clearAnimationStyles() {
      if (!gsap) return;
      if (bands.length) gsap.set(bands, {clearProps:'transform'});
      if (content.length) gsap.set(content, {clearProps:'opacity,visibility'});
    }
    function replayContent(el) {
      if (!opened || reduced.matches) return;
      const texts = el.matches(textSelector) ? [el] : [...el.querySelectorAll(textSelector)];
      for (const text of texts) {
        const parent = text.parentElement?.closest(textSelector);
        // Le moteur parcourt déjà les descendants d'un texte marqué.
        if (parent && el.contains(parent)) continue;
        const hover = (text.dataset.textTrigger || '').trim().split(/\s+/).includes('hover');
        emit('sg-text-replay', text, hover ? {mode:'lines'} : undefined);
      }
      for (const img of photos) {
        if (el === img || el.contains(img)) emit('sg-pixel-replay', img);
      }
    }
    function showImmediately() {
      stopAnimation();
      resetEffects();
      panel.classList.add('is-revealed');
      clearAnimationStyles();
    }
    function finishClose() {
      stopAnimation();
      header.classList.remove('is-menu-mounted');
      panel.classList.remove('is-revealed');
      resetEffects();
      clearAnimationStyles();
      mounted = false;
      unlockPage();
      const link = destination;
      destination = null;
      if (link) goToAnchor(link);
    }
    function open() {
      if (!mobile.matches || opened) return;
      stopAnimation();
      destination = null;
      const fresh = !mounted;
      if (fresh) {
        lockPage();
        mounted = true;
        header.classList.add('is-menu-mounted');
        panel.scrollTop = 0;
      }
      resetEffects();
      panel.classList.remove('is-revealed');
      panel.inert = false;
      panel.setAttribute('aria-hidden','false');
      opened = true;
      header.classList.add('is-menu-open');
      toggle.setAttribute('aria-expanded','true');
      toggle.setAttribute('aria-label','Fermer le menu');
      toggle.focus({preventScroll:true});

      // Une lecture à l'ouverture. Le nombre de colonnes suit le Designer.
      const visibleBands = bands.filter(el => el.getClientRects().length);
      const visibleContent = content.filter(el => el.getClientRects().length);
      if (!gsap || reduced.matches || !visibleBands.length) {
        showImmediately();
        return;
      }
      if (fresh) gsap.set(bands, {scaleY:0});
      if (content.length) gsap.set(content, {autoAlpha:0});
      const textStart = Math.max(0, animation.bandDuration +
        (visibleBands.length - 1) * animation.bandStagger + animation.textGap);
      timeline = gsap.timeline({onComplete:() => { timeline = null; }});
      timeline.to(visibleBands, {
        scaleY:1, duration:animation.bandDuration,
        stagger:animation.bandStagger, ease:animation.bandEase
      }, 0);
      timeline.call(() => panel.classList.add('is-revealed'), [], textStart);
      visibleContent.forEach((el, index) => {
        timeline.to(el, {
          autoAlpha:1, duration:animation.textDuration, ease:animation.textEase,
          onStart:() => replayContent(el)
        }, textStart + index * animation.textStagger);
      });
    }
    function close(link = null, immediate = false, focus = true) {
      if (!mounted) return;
      stopAnimation();
      destination = link;
      opened = false;
      if (focus) toggle.focus({preventScroll:true});
      panel.inert = true;
      panel.setAttribute('aria-hidden','true');
      header.classList.remove('is-menu-open');
      toggle.setAttribute('aria-expanded','false');
      toggle.setAttribute('aria-label',label);
      if (immediate || !gsap || reduced.matches || !bands.length) {
        finishClose();
        return;
      }
      const visibleBands = bands.filter(el => el.getClientRects().length).reverse();
      timeline = gsap.timeline({onComplete:finishClose});
      if (content.length) timeline.to(content, {
        autoAlpha:0, duration:animation.closeTextDuration, ease:'power1.out'
      }, 0);
      timeline.call(resetEffects, [], animation.closeTextDuration);
      timeline.to(visibleBands, {
        scaleY:0, duration:animation.closeBandDuration,
        stagger:animation.closeBandStagger, ease:animation.bandEase
      }, animation.closeTextDuration);
    }
    // Le focus reste disponible ; seul son contour est masqué après un tap/clic.
    toggle.addEventListener('pointerdown', () => toggle.setAttribute('data-menu-pointer-focus', ''), {passive:true});
    toggle.addEventListener('click', () => opened ? close() : open());
    panel.addEventListener('click', event => {
      const a = event.target.closest('a[href]');
      if (!a || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (a.target && a.target !== '_self' || a.hasAttribute('download')) return;
      const url = new URL(a.href,location.href);
      if (url.origin === location.origin && url.pathname === location.pathname && url.search === location.search && a.getAttribute('href').includes('#')) {
        event.preventDefault();
        event.stopPropagation(); // Évite une seconde navigation par le smooth-scroll Webflow.
        close(url.hash.length > 1 ? url : null);
      } else close();
    });
    document.addEventListener('keydown', event => {
      toggle.removeAttribute('data-menu-pointer-focus');
      if (!mounted) return;
      if (event.key === 'Escape') { event.preventDefault(); close(); }
      // Flèches / PageDown / espace ne doivent pas déplacer l'arrière-plan.
      // L'espace conserve son rôle d'activation sur le bouton Menu.
      const delta = {ArrowDown:1, PageDown:1, End:1, ArrowUp:-1, PageUp:-1, Home:-1,
        ' ':event.shiftKey ? -1 : 1}[event.key];
      const activatesButton = event.key === ' ' && event.target.closest('button,[role="button"]');
      const editsText = event.target.closest('input,textarea,select,[contenteditable="true"]');
      if (delta && !activatesButton && !editsText && !canScrollPanel(event.target, delta)) {
        event.preventDefault();
      }
      if (event.key !== 'Tab') return;
      const items = [...header.querySelectorAll('a[href],button,[tabindex]')]
        .filter(el => el.tabIndex >= 0 && !el.disabled && !el.closest('[inert]') && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden');
      const first = items[0], last = items[items.length - 1];
      if (!first) return;
      if (event.shiftKey && (document.activeElement === first || !items.includes(document.activeElement))) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !items.includes(document.activeElement))) {
        event.preventDefault(); first.focus();
      }
    });
    mobile.addEventListener('change', () => {
      if (!mobile.matches) {
        const needsFocus = header.contains(document.activeElement);
        close(null,true,false);
        if (needsFocus) header.querySelector('.header_logo-link-block')?.focus({preventScroll:true});
      }
    });
    // Pas d'écouteur resize : les barres du navigateur ne relancent rien.
    reduced.addEventListener('change', () => {
      if (!reduced.matches || !mounted) return;
      if (opened) showImmediately(); else finishClose();
    });
    window.addEventListener('pagehide', () => close(null,true,false));
    document.addEventListener('visibilitychange', () => { if (document.hidden) close(null,true,false); });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',init,{once:true});
  else init();
})();
