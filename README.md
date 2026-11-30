# Abonnements

Application web personnelle pour centraliser tes abonnements et voir ce que tu paies vraiment chaque mois.

- **Locale d'abord** : aucune connexion bancaire, aucun serveur. Les données restent dans le navigateur de l'appareil (IndexedDB).
- **Synchronisation optionnelle** entre tes appareils via ton propre Google Drive (dossier caché de l'appli).
- **PWA** : s'installe sur iPhone, iPad, Android et ordinateur, et fonctionne hors ligne.
- **Gratuite** : aucun service payant, hébergement statique gratuit.

## Sommaire

1. [Lancer le projet](#lancer-le-projet)
2. [Mettre en ligne gratuitement](#mettre-en-ligne-gratuitement)
3. [Installer l'appli](#installer-lappli)
4. [Fonctionnalités](#fonctionnalités)
5. [Règles de calcul](#règles-de-calcul)
6. [Sauvegarde, import, calendrier](#sauvegarde-import-calendrier)
7. [Synchronisation entre appareils (Google Drive)](#synchronisation-entre-appareils-google-drive)
8. [Qualité et tests](#qualité-et-tests)
9. [Structure du code](#structure-du-code)
10. [Limites connues](#limites-connues)

---

## Lancer le projet

Prérequis : **Node.js 22** ou plus récent.

```bash
npm install
npm run dev        # serveur de développement → http://localhost:5173
npm test           # tests des calculs (Vitest)
npm run e2e        # tests navigateur + accessibilité (Playwright, axe) — build compris
npm run typecheck  # vérification TypeScript
npm run build      # version de production dans dist/
npm run preview    # sert dist/ → http://localhost:4173 (PWA et hors-ligne testables)
```

> Le mode hors ligne ne s'active qu'avec `build` + `preview` (ou en ligne), pas avec `dev`.

Pour `npm run e2e` la première fois : `npx playwright install chromium`.

---

## Mettre en ligne gratuitement

L'appli est un site statique : le dossier `dist/` suffit. Trois hébergeurs gratuits, du plus simple au plus souple :

### Option 1 — GitHub Pages (automatique, déjà configuré)

Le workflow `.github/workflows/deploy.yml` construit et publie l'appli à chaque push sur `main`.

1. Sur GitHub : **Settings → Pages → Build and deployment → Source : « GitHub Actions »**.
2. Fusionne la branche de travail dans `main` (ou lance le workflow à la main : **Actions → Déploiement GitHub Pages → Run workflow**).
3. L'appli est disponible sur `https://<ton-compte>.github.io/<nom-du-dépôt>/`.

> ⚠️ **Dépôt privé** : avec un compte GitHub gratuit, GitHub Pages ne publie que les dépôts **publics**. Si ton dépôt est privé, utilise Cloudflare Pages (option 2), ou rends le dépôt public : le code ne contient aucune donnée personnelle, tes abonnements restent dans ton navigateur.

### Option 2 — Cloudflare Pages (dépôts privés acceptés)

1. [dash.cloudflare.com](https://dash.cloudflare.com) → **Workers & Pages → Create → Pages → Connect to Git**, choisis le dépôt.
2. Réglages de build :
   - Framework preset : **Vite** (ou *None*)
   - Build command : `npm run build`
   - Output directory : `dist`
   - Variable d'environnement : `NODE_VERSION` = `22`
3. Chaque push sur `main` redéploie ; chaque branche a une adresse de prévisualisation.

### Option 3 — Netlify (glisser-déposer)

`npm run build`, puis dépose le dossier `dist/` sur [app.netlify.com/drop](https://app.netlify.com/drop). Pour un déploiement automatique, connecte le dépôt avec la commande `npm run build` et le dossier `dist`.

### Sous-dossier ou domaine

- À la racine d'un domaine (Cloudflare, Netlify, domaine perso) : rien à faire.
- Dans un sous-dossier : construire avec `BASE_PATH=/sous-dossier/ npm run build` (le workflow GitHub Pages le fait tout seul).
- **HTTPS obligatoire** pour la PWA (fourni d'office par les trois hébergeurs).

---

## Installer l'appli

| Appareil | Comment |
|---|---|
| **iPhone / iPad** | Ouvre l'adresse dans **Safari** → bouton **Partager** → **Sur l'écran d'accueil**. |
| **Android** | Chrome propose « Installer l'application » ; sinon menu ⋮ → **Installer l'application**. |
| **Ordinateur** | Chrome ou Edge : icône d'installation dans la barre d'adresse, ou **Réglages de l'appli → Installer l'appli**. |

Pourquoi installer : plein écran, icône, fonctionnement hors ligne, et surtout **iOS conserve durablement les données** d'une appli installée (Safari peut effacer celles d'un site peu visité).

**Mises à jour** : l'appli vérifie les nouvelles versions à chaque retour au premier plan et toutes les heures. Quand une version est prête, un message « Nouvelle version disponible → Mettre à jour » apparaît : rien ne se recharge sans ton accord, donc aucune saisie n'est perdue.

---

## Fonctionnalités

| Écran | Contenu |
|---|---|
| **Accueil** | Coût mensuel lissé, coût annuel, prélevé ce mois-ci (déjà / à venir), 30 prochains jours, alerte la plus urgente, prochains prélèvements, répartition par catégorie (anneau, légende cliquable) |
| **Abonnements** | Recherche sans accents (Ctrl/⌘ K), filtres par statut et catégorie, 4 tris ; fiche détaillée : modifier, mettre en pause, réactiver, marquer résilié, supprimer (annulable), ouvrir le lien de résiliation |
| **Agenda** | Calendrier mensuel (± 12 mois), un point par prélèvement, détail d'un jour ou du mois |
| **Alertes** | Fin d'essai gratuit et renouvellement annuel, délais réglables, panneau sous la cloche |
| **Réglages** | Thème (auto / clair / sombre), délais d'alerte, export calendrier, catégories, sauvegarde et import, stockage, installation |

Champs d'un abonnement : nom, prix, périodicité (semaine, mois, trimestre, an, ou « tous les N … »), prochaine échéance, catégorie, moyen de paiement (**libellé seul** : un numéro de carte est refusé), fin d'essai gratuit, lien de résiliation (http/https uniquement), note.

---

## Règles de calcul

| Sujet | Règle |
|---|---|
| Montants | Toujours en **centimes entiers**. Conversion en euros à l'affichage seulement. |
| Coût mensuel lissé | Somme des coûts annuels ÷ 12, arrondie **une seule fois** (pas de cumul d'arrondis). |
| Hebdomadaire | 52,1775 semaines par an (moyenne grégorienne), pas 52 ni « 4 par mois ». |
| Fin de mois | Un abonnement du 31 tombe le 30 ou le 28/29 quand le mois est plus court, puis **revient au 31**. |
| Années bissextiles | Un annuel du 29 février tombe le 28 février les autres années. |
| Prochaine échéance | Jamais stockée : calculée depuis une date de référence, donc jamais périmée. |
| Essai gratuit | La fin d'essai est le jour du premier prélèvement ; rien n'est compté avant. Le coût lissé inclut l'essai (c'est ce qu'il coûtera), sa part est affichée à part. |
| Pause / résiliation | Plus aucun prélèvement à partir de la date de pause. Les prélèvements antérieurs du mois restent comptés. |
| Prélevé ce mois-ci | Mois civil, en deux parts : déjà prélevé (avant aujourd'hui) et à venir (à partir d'aujourd'hui). |

---

## Sauvegarde, import, calendrier

- **Sauvegarde JSON** : tout (abonnements + catégories), à réimporter sur un autre appareil. L'appli rappelle la date de la dernière sauvegarde.
- **CSV** : séparateur `;`, virgule décimale, BOM UTF-8 → s'ouvre directement dans Excel en français. À l'import : dates `JJ/MM/AAAA` ou `AAAA-MM-JJ`, séparateurs `;` `,` ou tabulation détectés, colonnes minimales `Nom ; Prix ; Périodicité ; Échéance`. Les cellules qui ressemblent à des formules sont neutralisées.
- **Import** : aperçu avant validation, deux modes (**garder** = fusion par identifiant, **remplacer**), lignes invalides ignorées une par une et listées, tout ou rien en cas d'erreur.
- **Calendrier (.ics)** : un événement récurrent par abonnement actif (règle RRULE équivalente aux fins de mois de l'appli, vérifiée par une bibliothèque indépendante), avec rappels à 9 h avant les fins d'essai et les renouvellements annuels. Comme l'appli n'a pas de serveur, c'est le moyen d'avoir **de vraies notifications**. Réexporte après une modification : les événements sont mis à jour grâce à leur identifiant stable.

---

## Synchronisation entre appareils (Google Drive)

**Réglages → Synchronisation → Se connecter avec Google.** À faire une fois sur chaque appareil, avec le même compte Google.

### Comment ça marche

- Chaque appareil garde **sa copie complète** et fonctionne hors ligne.
- Sont synchronisés : abonnements, catégories, délais d'alerte et **tickets de caisse** (onglet Courses). Le thème et la clé d'IA restent propres à chaque appareil.
- Un seul fichier, `abonnements-sync.json`, est rangé dans le **dossier caché de l'appli** sur ton Google Drive (`appDataFolder`). L'appli n'a accès **à aucun autre fichier** du Drive, et ce dossier n'apparaît pas dans l'interface de Drive.
- La synchro se lance à l'ouverture, au retour sur l'appli, au retour du réseau, toutes les 5 minutes, et 2,5 s après chaque modification.
- **Fusion** : pour chaque abonnement ou catégorie, la modification la plus récente gagne. Les suppressions laissent une trace pour ne pas « revenir » depuis un autre appareil. Un « Annuler » après suppression gagne aussi partout.
- **Non synchronisés** : le thème (propre à chaque appareil) et les exemples de démonstration.
- Un fichier distant illisible n'est **jamais écrasé** : la synchro s'arrête avec un message.

### Connexion sans serveur

L'appli utilise le flux OAuth « côté navigateur » de Google, par redirection (compatible avec les applis installées sur iPhone/iPad). Sans serveur, Google ne délivre qu'un accès d'environ 1 h : à l'ouverture suivante, l'appli le renouvelle par un aller-retour silencieux (`prompt=none`), sans rien à saisir si ta session Google est ouverte. Sinon, « Se reconnecter » apparaît.

### Configuration (une fois, dans Google Cloud)

1. Projet Google Cloud → **API et services → Bibliothèque** → activer **Google Drive API**.
2. **Google Auth Platform → Accès aux données** → ajouter le champ d'application `https://www.googleapis.com/auth/drive.appdata`.
3. **Google Auth Platform → Audience** → mode *Test*, ajouter ton adresse Gmail aux utilisateurs test.
4. **Google Auth Platform → Clients → Créer un client** → *Application Web* :
   - origines JavaScript : `https://<compte>.github.io`, `http://localhost:5173`, `http://localhost:4173` ;
   - URI de redirection : `https://<compte>.github.io/<dépôt>/`, `http://localhost:5173/`, `http://localhost:4173/`.
5. Mettre l'ID client dans `.env.production` (et `.env.local` pour le développement) :
   ```
   VITE_GOOGLE_CLIENT_ID=123456-abc.apps.googleusercontent.com
   ```
   L'ID client est **public par conception** (il est visible dans toute appli web) : il peut être versionné. Le *code secret du client* n'est **pas** utilisé et ne doit jamais être ajouté.

Sans ID client, la section Synchronisation n'apparaît pas et l'appli reste 100 % locale.

### Vie privée

Tes abonnements (noms, prix, dates, notes — jamais de numéro de carte) sont stockés sur **ton** Google Drive. Option envisagée : chiffrement par phrase secrète, pour que Google ne voie qu'un fichier illisible.

---

## Qualité et tests

- **Tests unitaires** (Vitest) : conversions de périodicités, fins de mois, bissextiles, pauses, essais, arrondis, import/export, validation, migration de base, équivalence RRULE.
- **Tests navigateur** (Playwright, mobile + bureau) : parcours complets, persistance, import/export, hors ligne, manifeste, CSP.
- **Accessibilité** : axe-core WCAG 2.1 AA, **0 violation** sur chaque écran et panneau, thèmes clair et sombre ; `prefers-reduced-motion` respecté.
- **Lighthouse** (local) : Performance 94 mobile / 100 bureau, Accessibilité 100, Bonnes pratiques 100.
- **Couleurs des catégories** : 8 teintes validées pour le daltonisme et le contraste, avec un pas dédié au thème sombre ; gris réservé à « Autre ».
- **Sécurité** : CSP stricte en production (aucun script en ligne), liens limités à http(s), aucun secret, aucune donnée envoyée.
- **CI** : `.github/workflows/ci.yml` lance typecheck, tests, build et tests navigateur à chaque push.

---

## Structure du code

```
src/domain/    logique pure, sans React : dates, centimes, échéances, coûts, alertes,
               validation, palette, import/export (JSON, CSV, ICS)
src/db/        base IndexedDB (Dexie) : schéma, migrations, opérations
src/features/  écrans : accueil, abonnements, agenda, réglages
src/hooks/     données en direct, thème, navigation, PWA
src/ui/        composants partagés : panneau, toast, navigation, icônes
src/styles/    thèmes (tokens) et styles
tests/         tests Vitest
e2e/           tests Playwright et accessibilité
public/        icônes, robots.txt, script de thème (anti-flash)
```

---

## Limites connues

- **Alertes dans l'appli** : affichées à l'ouverture uniquement. Pour des notifications, exporter le calendrier.
- **Une seule devise** (euro) et pas d'historique des changements de prix.
- **Données liées au navigateur** : vider les données du site efface les abonnements de cet appareil. Active la synchronisation ou exporte régulièrement ; installe l'appli sur iOS.
- **Synchronisation** : reconnexion silencieuse à Google environ toutes les heures (pas de serveur) ; pas de chiffrement de bout en bout pour l'instant.
