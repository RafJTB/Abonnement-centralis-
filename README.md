# Abonnements

Application web personnelle pour centraliser tes abonnements et voir ce que tu paies vraiment chaque mois.
100 % locale : aucune connexion bancaire, aucun compte, aucun serveur. Les données restent dans ton navigateur (IndexedDB).

> État : **lot 1 terminé** (données et calculs). Interface, graphiques et PWA arrivent dans les lots 2 à 4.

## Lancer le projet

```bash
npm install
npm run dev        # serveur de développement
npm test           # tests des calculs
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

## Structure

```
src/domain/   logique pure (dates, centimes, échéances, coûts, alertes, import/export) — sans React
src/db/       base IndexedDB (Dexie) et opérations
tests/        tests Vitest
```
