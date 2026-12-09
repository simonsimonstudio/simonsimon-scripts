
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
