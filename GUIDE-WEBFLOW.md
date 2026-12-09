# Étape 4 — Externaliser le JS custom (staging d'abord)

Les 20 scripts des Embeds et du Footer code sont regroupés dans 3 fichiers minifiés :

| Fichier | Contenu | Poids (gzip) |
|---|---|---|
| `dist/global.min.js` | composant `global-js` (8 scripts) + Lenis + menu mobile | 17,5 Ko |
| `dist/home.min.js` | 7 Embeds de l'accueil + intro de chargement | 13,2 Ko |
| `dist/projet.min.js` | bouton retour Projets + barre projet | 0,9 Ko |

Testé en local sur une copie du staging : mêmes modules initialisés, 17 ScrollTriggers aux mêmes positions sur l'accueil, aucune erreur console, rendu identique.

Changements par rapport au code actuel :
- `ScrollTrigger.refresh()` appelé par 5 scripts → regroupé en un seul recalcul par image (`window.__sgRefresh`).
- `window["ga-disable-…"] = true` supprimé (doublon du script de consentement).
- GSAP figé en 3.15.1 (cache 1 an au lieu de 7 jours) et tout le JS en `defer`.

---

## A. Héberger les fichiers (GitHub + jsDelivr)

1. Crée un dépôt **public** sur GitHub, par exemple `simonsimon-scripts`, et pousse ce dossier (avec `dist/`).
2. Crée une release avec le tag `v1.0.1`.
3. Les fichiers sont alors servis par :
   `https://cdn.jsdelivr.net/gh/simonsimonstudio/simonsimon-scripts@v1.0.1/dist/global.min.js`
4. Ouvre cette URL dans le navigateur pour vérifier qu'elle répond avant de toucher à Webflow.

À chaque modification : `npm run build`, commit, nouveau tag (`v1.0.2`…), puis mise à jour du numéro dans Webflow.

## B. Webflow — à faire dans cet ordre, sur le staging

### 1. Site settings → Custom code → **Footer code**
Remplace **tout** le contenu actuel (GSAP, `<!-- LENIS SCROLL -->` et `<!-- OUVERTURE MENU PANEL MOBILE -->`) par :

```html
<script defer src="https://cdn.jsdelivr.net/npm/gsap@3.15.1/dist/gsap.min.js"></script>
<script defer src="https://cdn.jsdelivr.net/npm/gsap@3.15.1/dist/ScrollTrigger.min.js"></script>
<script defer src="https://cdn.jsdelivr.net/gh/simonsimonstudio/simonsimon-scripts@v1.0.1/dist/global.min.js"></script>
```

Le **Head code** du site ne change pas (CSS Lenis, CSS menu, anti-flash pixel).

### 2. Composant `global-js`
Supprime les 8 Embeds (ou le composant entier s'il ne contient rien d'autre) :
header logo, text reveal, dépixellisation, parallaxe images, curseur, traits de colonnes, parallaxe footer, consentement cookies.

### 3. Composant `global-styles`
- Supprime **uniquement** l'Embed `window["ga-disable-G-JSGSC0853N"] = true;`.
- Garde tous les Embeds CSS et le petit script `sg-text-boot` : ils doivent s'exécuter avant l'affichage.

### 4. Page **Accueil**
- Supprime les 7 Embeds JS placés directement dans `page-wrap` : hero/about, projets plein écran, aperçus vidéo, services intro, process overlap, traits, clients.
- Garde les 2 Embeds CSS (cadres hero, bords des cartes).
- Page settings → **Footer code** : remplace le script `<!-- LOADING INTRO -->` par :

```html
<script defer src="https://cdn.jsdelivr.net/gh/simonsimonstudio/simonsimon-scripts@v1.0.1/dist/home.min.js"></script>
```

- Page settings → **Head code** : rien à changer.

### 5. Template **Projets**
- Dans `global-styles_project-page` : supprime l'Embed « Bouton Projets : retour à la position quittée… ». Garde le CSS et le script `sg-project-nav-boot`.
- Supprime `global-js_project-page` (barre projet).
- Template settings → **Footer code** :

```html
<script defer src="https://cdn.jsdelivr.net/gh/simonsimonstudio/simonsimon-scripts@v1.0.1/dist/projet.min.js"></script>
```

### 6. Publier sur le staging et vérifier
- Console du navigateur : aucune erreur.
- Accueil : intro, dépixellisation, services, process, clients, aperçus vidéo, menu mobile, bandeau cookies.
- Page projet : bouton Projets (retour à la position), barre projet qui sort au footer.
- Relancer PageSpeed sur l'URL de staging.

L'ordre d'exécution est conservé : GSAP → ScrollTrigger → global → page.
