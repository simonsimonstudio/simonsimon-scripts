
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
