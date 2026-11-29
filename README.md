# Abonnements

Application web personnelle pour centraliser tes abonnements et voir ce que tu paies vraiment chaque mois.
100 % locale : aucune connexion bancaire, aucun compte, aucun serveur. Les données restent dans ton navigateur (IndexedDB).

> État : **lots 1 à 3 terminés** (calculs, interface, graphiques et alertes). La PWA (hors ligne, installation) arrive au lot 4.

## Lancer le projet

```bash
npm install
npm run dev        # serveur de développement
npm test           # tests des calculs
npm run e2e        # tests navigateur + accessibilité (Playwright, axe)
npm run typecheck  # vérification TypeScript
npm run build      # version de production dans dist/
```

Node 22 ou plus récent.

## Règles de calcul

| Sujet | Règle |
|---|---|
| Montants | Toujours en centimes entiers. Conversion en euros à l'affichage seulement. |
| Coût mensuel lissé | Somme des coûts annuels ÷ 12, arrondie **une seule fois**. |
| Hebdomadaire | 52,1775 semaines par an (moyenne grégorienne), pas 52 ni « 4 par mois ». |
| Fin de mois | Un abonnement du 31 tombe le 30 ou le 28/29 quand le mois est plus court, puis revient au 31. |
| Années bissextiles | Un annuel du 29 février tombe le 28 février les autres années. |
| Prochaine échéance | Jamais stockée : calculée depuis une date de référence, donc jamais périmée. |
| Essai gratuit | La date de fin d'essai est le jour du premier prélèvement ; rien n'est compté avant. Le coût lissé inclut l'essai (c'est ce qu'il coûtera), sa part est affichée à part. |
| Pause / résiliation | Plus aucun prélèvement à partir de la date de pause. Les prélèvements antérieurs du mois restent comptés. |
| Prélevé ce mois-ci | Mois civil, en deux parts : déjà prélevé (avant aujourd'hui) et à venir (à partir d'aujourd'hui). |

## Import / export

- **JSON** : sauvegarde complète (abonnements + catégories), à réimporter sur un autre appareil.
- **CSV** : séparateur `;`, virgule décimale, BOM UTF-8 → s'ouvre directement dans Excel en français.
  À l'import, les dates `JJ/MM/AAAA` et `AAAA-MM-JJ` sont acceptées, et les séparateurs `;`, `,` ou tabulation détectés.
  Colonnes minimales : `Nom ; Prix ; Périodicité ; Échéance`.
- Deux modes : **fusionner** (même identifiant = mise à jour) ou **remplacer**.
- Les lignes invalides sont ignorées une par une et listées, sans bloquer le reste.

## Interface

- **Accueil** : coût mensuel lissé, coût annuel, prélevé ce mois-ci (déjà / à venir), 30 prochains jours, alerte la plus urgente.
- **Abonnements** : recherche (Ctrl/⌘ K), filtres par statut et catégorie, tri ; fiche détaillée avec pause, résiliation, suppression annulable.
- **Répartition par catégorie** : anneau (5 catégories + « Autres ») et légende chiffrée ; un clic ouvre la liste filtrée.
- **Agenda** : calendrier mensuel (± 12 mois) avec un point par prélèvement, détail d'un jour ou du mois entier.
- **Alertes** : fin d'essai et renouvellement annuel, délais réglables ; panneau sous la cloche.
- **Calendrier (.ics)** : un événement récurrent par abonnement actif (règle RRULE équivalente à nos fins de mois, vérifiée par une bibliothèque indépendante), rappels 9 h avant les fins d'essai et les renouvellements annuels. Comme l'appli n'a pas de serveur, c'est le seul moyen d'avoir de vraies notifications : réexporte après une modification (les événements sont mis à jour grâce à leur identifiant stable).
- **Catégories** : création, renommage, couleur, suppression (les abonnements passent dans « Autre »).
- **Réglages** : thème (auto, clair, sombre), délais d'alerte, export JSON/CSV/ICS, import avec aperçu, protection du stockage.
- Mobile d'abord : barre en bas avec bouton « + » ; barre latérale à partir de 900 px.
- Couleurs des catégories : 8 teintes validées pour le daltonisme et le contraste (un pas dédié au thème sombre), gris réservé à « Autre ».
- Accessibilité : 0 violation axe-core (WCAG 2.1 AA) dans les deux thèmes ; `prefers-reduced-motion` respecté.
- Sécurité : CSP stricte en production (aucun script en ligne), liens de résiliation limités à http(s).

## Structure

```
src/domain/   logique pure (dates, centimes, échéances, coûts, alertes, import/export) — sans React
src/db/       base IndexedDB (Dexie) et opérations
src/features/ écrans (accueil, liste, formulaire, agenda, réglages)
src/ui/       composants partagés (panneau, toast, navigation, icônes)
src/styles/   thèmes et styles
tests/        tests Vitest
e2e/          tests Playwright et accessibilité
```
