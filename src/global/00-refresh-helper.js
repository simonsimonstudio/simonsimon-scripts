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
