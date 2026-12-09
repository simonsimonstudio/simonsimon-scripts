
(() => {
  const FOLLOW_TIME = 85;
  // Durées en millisecondes. 0 désactive le shuffle ou son fondu.
  const SHUFFLE_DURATION = 700;
  const SHUFFLE_FADE = 240;
  const SHUFFLE_INTERVAL = 50;
  const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const LOWER_LETTERS = LETTERS.toLowerCase();
  const segmenter = typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter('fr', { granularity: 'grapheme' })
    : null;
  const BUTTON = 'a[href], button, [role="button"], input, select, textarea, summary, [contenteditable="true"]';
  const THEME_ZONE = '[data-cursor-theme="true"]';
  const media = matchMedia('(min-width: 992px) and (any-hover: hover) and (any-pointer: fine) and (prefers-reduced-motion: no-preference)');
  const allowed = () => media.matches && !document.hidden;

  function init() {
    if (document.querySelector('.sg-cursor')) return;
    const cursor = document.createElement('div');
    cursor.className = 'sg-cursor';
    cursor.dataset.variant = 'default';
    cursor.setAttribute('aria-hidden', 'true');
    const shape = document.createElement('div');
    shape.className = 'sg-cursor__shape';
    const label = document.createElement('span');
    label.className = 'sg-cursor__label';
    // Le texte original réserve sa place pendant que le calque visible shuffle.
    const original = document.createElement('span');
    original.className = 'sg-cursor__original';
    const visual = document.createElement('span');
    visual.className = 'sg-cursor__shuffle';
    label.append(original, visual);
    shape.append(label);
    cursor.append(shape);
    document.body.append(cursor);

    let frame = 0, lastTime = 0, active = false, known = false, hitTest = false;
    let x = 0, y = 0, mouseX = 0, mouseY = 0, targetX = 0, targetY = 0;
    let text = '', textWidth = 0, textHeight = 0, offsetX = 16, offsetY = 20;
    let themeZone = null;
    let textOwner = null, shuffle = null, needsMeasure = false;

    function selectTheme(element) {
      // La zone la plus proche gagne. En dehors des zones déclarées, le curseur
      // reprend les couleurs du body (par exemple au-dessus du header clair).
      const zone = element?.closest(THEME_ZONE) || document.body;
      if (zone === themeZone) return;
      themeZone = zone;

      // Une lecture de style à l'entrée dans une zone, aucune mesure de taille
      // et aucune relecture pendant les déplacements à l'intérieur de cette zone.
      const css = getComputedStyle(zone);
      const background = css.getPropertyValue('--_theme-colors---cursor-background').trim();
      const foreground = css.getPropertyValue('--_theme-colors---cursor-text').trim()
        || css.getPropertyValue('--_theme-colors---background').trim();
      for (const [name, value] of [
        ['--_theme-colors---cursor-background', background],
        ['--_theme-colors---cursor-text', foreground],
        // Le libellé utilise le fond et le texte du thème de la zone.
        // Le point et les boutons conservent leurs couleurs cursor-*.
        ['--_theme-colors---background', css.getPropertyValue('--_theme-colors---background').trim()],
        ['--_theme-colors---text', css.getPropertyValue('--_theme-colors---text').trim()]
      ]) {
        if (cursor.style.getPropertyValue(name) === value) continue;
        if (value) cursor.style.setProperty(name, value);
        else cursor.style.removeProperty(name);
      }
    }

    function measureText() {
      const css = getComputedStyle(cursor);
      const number = (name, fallback) => {
        const value = parseFloat(css.getPropertyValue(name));
        return Number.isFinite(value) ? value : fallback;
      };
      offsetX = number('--cursor-offset-x', 16);
      offsetY = number('--cursor-offset-y', 20);

      // Le CSS conserve les sauts de ligne. On mémorise la taille réelle une fois
      // à l'affichage/changement de texte pour éviter les bords du viewport.
      // Aucun calcul de largeur pendant les mouvements de souris.
      const rect = shape.getBoundingClientRect();
      textWidth = rect.width;
      textHeight = rect.height;
      needsMeasure = false;
    }

    function finishShuffle() {
      shuffle = null;
      if (visual.textContent !== text) visual.textContent = text;
      visual.style.opacity = '1';
    }

    function renderShuffle(now) {
      if (!shuffle) return;
      const elapsed = Math.max(0, now - shuffle.start);
      if (elapsed >= SHUFFLE_DURATION) { finishShuffle(); return; }

      const fade = SHUFFLE_FADE > 0 ? Math.min(1, elapsed / SHUFFLE_FADE) : 1;
      visual.style.opacity = String(1 - Math.pow(1 - fade, 3));

      const frame = Math.floor(elapsed / SHUFFLE_INTERVAL);
      if (frame === shuffle.frame) return;
      shuffle.frame = frame;

      // Même courbe de résolution et alphabet que le shuffle des autres textes.
      const p = elapsed / SHUFFLE_DURATION;
      const eased = p < 0.5
        ? Math.pow(2, 20 * p - 10) / 2
        : (2 - Math.pow(2, -20 * p + 10)) / 2;
      const fixed = Math.floor(eased * shuffle.chars.length);
      visual.textContent = shuffle.chars.map((char, index) => {
        // Espaces, retours, ponctuation et parenthèses restent à leur place.
        if (index < fixed || !/[\p{L}\p{N}]/u.test(char)) return char;
        const alphabet = char === char.toLowerCase() ? LOWER_LETTERS : LETTERS;
        return alphabet[Math.floor(Math.random() * alphabet.length)];
      }).join('');
    }

    function setText(value) {
      text = value;
      original.textContent = value;
      visual.textContent = value;
      measureText();

      if (SHUFFLE_DURATION <= 0) { finishShuffle(); return; }
      shuffle = {
        start: performance.now(),
        frame: -1,
        chars: segmenter
          ? Array.from(segmenter.segment(value), part => part.segment)
          : Array.from(value)
      };
      renderShuffle(shuffle.start);
    }

    function destination() {
      if (cursor.dataset.variant !== 'text') {
        targetX = mouseX; targetY = mouseY;
        return;
      }
      targetX = Math.max(8, Math.min(mouseX + offsetX, innerWidth - textWidth - 8));
      targetY = Math.max(8, Math.min(mouseY + offsetY, innerHeight - textHeight - 8));
    }
    function hide() {
      cancelAnimationFrame(frame);
      frame = lastTime = 0;
      active = hitTest = false;
      finishShuffle();
      cursor.classList.remove('is-visible');
    }
    function reset() { known = false; themeZone = textOwner = null; hide(); }
    function select(target) {
      const element = target instanceof Element ? target : null;
      selectTheme(element);
      const owner = element?.closest('[data-cursor-text]');
      const value = (owner?.getAttribute('data-cursor-text') || '')
        .replace(/\\r\\n|\\n|\\r/g, '\n')
        .replace(/\r\n?/g, '\n')
        .replace(/[^\S\n]+/g, ' ')
        .trim();
      let variant = 'text';
      if (!value) {
        const explicit = element?.closest('[data-cursor]')?.getAttribute('data-cursor');
        variant = explicit === 'default' || explicit === 'button'
          ? explicit
          : element?.closest(BUTTON) ? 'button' : 'default';
      }
      const variantChanged = cursor.dataset.variant !== variant;
      if (variantChanged) cursor.dataset.variant = variant;
      // Active les styles du texte avant la mesure, notamment après le point.
      if (value) {
        if (value !== text || variantChanged || owner !== textOwner || !active) setText(value);
        else if (needsMeasure) measureText();
      } else {
        finishShuffle();
      }
      textOwner = owner;
      destination();
      if (!active) {
        x = targetX; y = targetY;
        cursor.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      }
      active = true;
      cursor.classList.add('is-visible');
    }
    function tick(time) {
      frame = 0;
      if (!allowed() || !known) { reset(); return; }
      if (hitTest) {
        hitTest = false;
        select(document.elementFromPoint(mouseX, mouseY));
      }
      if (!active) return;
      renderShuffle(time);
      const dt = lastTime ? Math.min(64, time - lastTime) : 16.667;
      lastTime = time;
      const amount = 1 - Math.exp(-dt / FOLLOW_TIME);
      x += (targetX - x) * amount;
      y += (targetY - y) * amount;
      const settled = Math.abs(targetX - x) < 0.1 && Math.abs(targetY - y) < 0.1;
      if (settled) { x = targetX; y = targetY; }
      cursor.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      if (!settled || shuffle) wake();
      else lastTime = 0;
    }
    function wake() { if (!frame) frame = requestAnimationFrame(tick); }
    function move(event) {
      if (event.pointerType !== 'mouse') { reset(); return; }
      if (!allowed()) { reset(); return; }
      mouseX = event.clientX; mouseY = event.clientY;
      known = true;
      select(event.target);
      if (active) wake();
    }
    function recheck() {
      if (known && allowed()) { hitTest = true; wake(); }
    }
    function fontChange() { needsMeasure = true; recheck(); }

    document.addEventListener('pointermove', move, { passive: true });
    document.addEventListener('pointerover', move, { passive: true });
    document.addEventListener('pointerout', event => { if (!event.relatedTarget) reset(); });
    document.addEventListener('pointercancel', reset);
    document.addEventListener('visibilitychange', reset);
    window.addEventListener('blur', reset);
    window.addEventListener('pagehide', reset);
    window.addEventListener('resize', () => { needsMeasure = true; reset(); }, { passive: true });
    window.addEventListener('scroll', recheck, { passive: true, capture: true });
    media.addEventListener('change', reset);
    document.fonts?.ready.then(fontChange);
    document.fonts?.addEventListener('loadingdone', fontChange);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true });
  else init();
})();
