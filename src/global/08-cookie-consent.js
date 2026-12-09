
(() => {
  'use strict';

  function init() {
    const ID = 'G-JSGSC0853N';
    const KEY = 'simonsimon-consent-v1';
    const VERSION = '2026-12-03.1';
    const TTL = 180 * 24 * 60 * 60 * 1000;
    const MOTION = { enter: 650, exit: 180, afterIntro: 180 };
    const DISABLE = 'ga-disable-' + ID;
    const SETTINGS = '[data-cookie-settings="true"]';
    const banner = document.querySelector('[data-cookie-banner]');

    // Sans interface, aucun chargement Analytics. Une seule initialisation par page.
    if (window.sgCookieConsent) return;
    window[DISABLE] = true;
    if (!banner) return;

    const current = banner.querySelector('[data-cookie-current]');
    const closeButton = banner.querySelector('[data-cookie-close]');
    const acceptButton = banner.querySelector('[data-cookie-accept]');
    const refuseButton = banner.querySelector('[data-cookie-refuse]');
    if (!acceptButton || !refuseButton) return;
    // Le lien existant du footer fonctionne aussi avant l'ajout manuel de l'attribut.
    document.querySelectorAll('a[aria-label="Paramètres des cookies"]:not([data-cookie-settings])')
      .forEach(link => link.setAttribute('data-cookie-settings', 'true'));
    let choice = null;
    let storageAvailable = true;
    let started = false;
    let reloading = false;
    let expiryTimer = 0;
    let opener = null;
    let welcomePending = false;
    let welcomeTimer = 0;
    let cancelWelcome = null;
    let entrance = null;
    let departure = null;
    let afterDeparture = null;

    const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    function waitForIntro(done) {
      let disposed = false;
      let observer = null;
      let fontsReady = document.fonts?.status !== 'loading';
      const root = document.documentElement;
      function cancel() {
        disposed = true;
        observer?.disconnect();
        window.removeEventListener('load', check);
        document.removeEventListener('visibilitychange', check);
      }
      function check() {
        if (disposed || document.hidden || !fontsReady || document.readyState !== 'complete') return;
        if (root.classList.contains('sg-home-loading')) {
          if (!observer) {
            observer = new MutationObserver(check);
            observer.observe(root, { attributes: true, attributeFilter: ['class'] });
          }
          return;
        }
        cancel();
        done();
      }
      window.addEventListener('load', check);
      document.addEventListener('visibilitychange', check);
      if (!fontsReady) {
        const ready = () => { fontsReady = true; check(); };
        document.fonts.ready.then(ready, ready);
      }
      check();
      return cancel;
    }

    function cancelInitialAppearance() {
      cancelWelcome?.();
      cancelWelcome = null;
      clearTimeout(welcomeTimer);
      welcomeTimer = 0;
      welcomePending = false;
    }

    function requestInitialAppearance() {
      if (welcomePending || !banner.hidden) return;
      welcomePending = true;
      cancelWelcome = waitForIntro(() => {
        const reveal = () => {
          welcomePending = false;
          if (!choice) open();
        };
        if (!reduceMotion() && typeof banner.animate === 'function') {
          welcomeTimer = setTimeout(reveal, MOTION.afterIntro);
        } else reveal();
      });
    }

    function valid(record) {
      return !!record && record.version === VERSION
        && typeof record.analytics === 'boolean'
        && Number.isFinite(record.savedAt) && Number.isFinite(record.expiresAt)
        && record.savedAt <= Date.now() + 60000
        && record.expiresAt - record.savedAt === TTL
        && record.expiresAt > Date.now();
    }

    function readChoice() {
      // Si le navigateur interdit le stockage, le choix ne vaut que pour cette page.
      if (!storageAvailable) return valid(choice) ? choice : null;
      try {
        const raw = localStorage.getItem(KEY);
        if (!raw) return null;
        let record;
        try { record = JSON.parse(raw); } catch { record = null; }
        if (valid(record)) return record;
        localStorage.removeItem(KEY);
      } catch { storageAvailable = false; }
      return null;
    }

    function clearAnalyticsStorage() {
      // Suppression limitée aux cookies Analytics du site, pas aux cookies de sécurité.
      let names = [];
      try {
        names = document.cookie.split(';').map(value => value.split('=')[0].trim())
          .filter(name => /^_ga(?:_|$)/.test(name));
      } catch { /* Certains contextes intégrés interdisent aussi document.cookie. */ }
      const parts = location.hostname.split('.');
      const domains = [''];
      for (let i = 0; i < parts.length - 1; i++) {
        domains.push('; Domain=' + parts.slice(i).join('.'));
      }
      for (const name of names) {
        for (const domain of domains) {
          document.cookie = name + '=; Max-Age=0; Path=/' + domain;
        }
      }
      try { localStorage.removeItem('_gcl_ls'); } catch { /* Stockage indisponible. */ }
    }

    function startAnalytics() {
      if (started || !valid(choice) || !choice.analytics) return;
      started = true;
      window[DISABLE] = false;
      window.dataLayer = window.dataLayer || [];
      window.gtag = window.gtag || function () { window.dataLayer.push(arguments); };

      // Mode de consentement basique : cette file reste locale jusqu'à l'accord.
      window.gtag('consent', 'default', {
        analytics_storage: 'denied', ad_storage: 'denied',
        ad_user_data: 'denied', ad_personalization: 'denied'
      });
      window.gtag('consent', 'update', { analytics_storage: 'granted' });
      window.gtag('js', new Date());
      window.gtag('config', ID, {
        allow_google_signals: false,
        allow_ad_personalization_signals: false,
        cookie_expires: Math.max(1, Math.floor((choice.expiresAt - Date.now()) / 1000)),
        cookie_update: false
      });
      const script = document.createElement('script');
      script.id = 'sg-google-analytics';
      script.async = true;
      script.src = 'https://www.googletagmanager.com/gtag/js?id=' + ID;
      document.head.appendChild(script);
    }

    function updateInterface() {
      if (departure) return;
      if (current) {
        current.hidden = !choice;
        current.textContent = choice
          ? 'Choix actuel : statistiques ' + (choice.analytics ? 'acceptées.' : 'refusées.')
          : '';
      }
      if (closeButton) closeButton.hidden = !choice;
      document.querySelectorAll(SETTINGS).forEach(link => {
        link.setAttribute('aria-controls', banner.id);
        link.setAttribute('aria-expanded', String(!banner.hidden));
        if (link.tagName === 'A') link.setAttribute('role', 'button');
      });
    }

    function open(source) {
      if (reloading) return;
      cancelInitialAppearance();
      if (departure) finishClose();
      const wasHidden = banner.hidden;
      opener = source || null;
      banner.hidden = false;
      banner.inert = false;
      updateInterface();
      if (wasHidden && !reduceMotion() && typeof banner.animate === 'function') {
        entrance?.cancel();
        const animation = entrance = banner.animate([
          { opacity: 0 }, { opacity: 1 }
        ], { duration: MOTION.enter, easing: 'cubic-bezier(.22, 1, .36, 1)', fill: 'both' });
        animation.finished.then(() => {
          if (entrance !== animation) return;
          entrance = null;
          animation.cancel();
        }, () => {});
      }
      // L'affichage initial ne déplace pas le focus. Le lien du footer, lui, le déplace.
      if (source) banner.focus({ preventScroll: true });
    }

    function finishClose() {
      banner.hidden = true;
      banner.inert = false;
      const animation = departure;
      departure = null;
      animation?.cancel();
      updateInterface();
      if (opener && opener.isConnected) opener.focus({ preventScroll: true });
      opener = null;
      const after = afterDeparture;
      afterDeparture = null;
      after?.();
    }

    function close(after) {
      cancelInitialAppearance();
      if (after) afterDeparture = after;
      if (departure) return;
      const style = typeof getComputedStyle === 'function' ? getComputedStyle(banner) : null;
      const from = { opacity: style?.opacity || '1' };
      entrance?.cancel();
      entrance = null;
      if (banner.hidden || reduceMotion() || typeof banner.animate !== 'function') {
        finishClose();
        return;
      }
      banner.inert = true;
      const animation = departure = banner.animate([
        from, { opacity: 0 }
      ], { duration: MOTION.exit, easing: 'ease-out', fill: 'both' });
      const finish = () => { if (departure === animation) finishClose(); };
      animation.finished.then(finish, finish);
    }

    function synchronize() {
      choice = readChoice();
      if (choice) cancelInitialAppearance();
      window[DISABLE] = !(choice && choice.analytics);
      if (choice && choice.analytics) startAnalytics();
      else {
        clearAnalyticsStorage();
        if (started && !reloading) {
          // Le drapeau bloque les envois. Le rechargement décharge aussi la bibliothèque.
          reloading = true;
          close(() => location.reload());
          return;
        }
      }
      clearTimeout(expiryTimer);
      if (choice) {
        // setTimeout ne peut pas attendre 180 jours en un seul appel.
        expiryTimer = setTimeout(synchronize,
          Math.min(choice.expiresAt - Date.now() + 10, 2147483647));
      } else requestInitialAppearance();
      updateInterface();
    }

    function save(analytics) {
      const now = Date.now();
      choice = { version: VERSION, analytics, savedAt: now, expiresAt: now + TTL };
      try { localStorage.setItem(KEY, JSON.stringify(choice)); }
      catch { storageAvailable = false; }
      close();
      synchronize();
    }

    window.sgCookieConsent = { open: () => open(document.activeElement) };

    // Capture uniquement pour que le lien « # » du footer ne déclenche pas l'ancrage.
    document.addEventListener('click', event => {
      const target = event.target.closest('button, ' + SETTINGS);
      if (!target) return;
      if (target.matches(SETTINGS)) {
        event.preventDefault();
        event.stopPropagation();
        open(target);
      } else if (banner.contains(target)) {
        if (target.hasAttribute('data-cookie-accept')) save(true);
        if (target.hasAttribute('data-cookie-refuse')) save(false);
        if (target.hasAttribute('data-cookie-close')) close();
      }
    }, true);
    document.addEventListener('keydown', event => {
      if (event.key === 'Escape' && !banner.hidden && choice) close();
      const link = event.target.closest(SETTINGS);
      if (event.key === ' ' && link && link.tagName === 'A') {
        event.preventDefault();
        open(link);
      }
    });
    window.addEventListener('storage', event => {
      if (event.key === KEY || event.key === null) synchronize();
    });
    window.addEventListener('pageshow', synchronize);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) synchronize();
    });

    choice = readChoice();
    banner.hidden = true;
    synchronize();
    banner.setAttribute('data-cookie-ready', 'true');
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else init();
})();

