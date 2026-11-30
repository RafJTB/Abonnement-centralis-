import type { FoodCategory } from './model';

/**
 * Classement automatique d'une ligne de ticket dans un rayon.
 * Les tickets abrègent beaucoup (« POM GOLDEN », « YAOUR NAT », « PDT ») : on compare le
 * début des mots, et le mot-clé le plus long l'emporte (« SAUCE TOMATE » → épicerie).
 */
const KEYWORDS: Record<Exclude<FoodCategory, 'autre'>, string[]> = {
  'fruits-legumes': [
    'POMME', 'POM ', 'BANANE', 'BAN ', 'ORANGE', 'CITRON', 'CLEMENTINE', 'MANDARINE', 'KIWI', 'POIRE', 'RAISIN', 'FRAISE',
    'FRAMBOISE', 'MYRTILLE', 'CERISE', 'ABRICOT', 'PECHE', 'NECTARINE', 'PRUNE', 'MELON', 'PASTEQUE', 'ANANAS', 'MANGUE',
    'AVOCAT', 'TOMATE', 'TOM ', 'CAROTTE', 'CAROT', 'COURGETTE', 'AUBERGINE', 'POIVRON', 'CONCOMBRE', 'SALADE', 'LAITUE',
    'MACHE', 'EPINARD', 'BROCOLI', 'CHOU', 'POIREAU', 'OIGNON', 'ECHALOTE', 'AIL ', 'POMME DE TERRE', 'POMMES DE TERRE',
    'PDT', 'PATATE', 'HARICOT VERT', 'HARICOTS VERTS', 'CHAMPIGNON', 'CHAMP ', 'RADIS', 'BETTERAVE', 'NAVET', 'CELERI',
    'FENOUIL', 'PERSIL', 'CIBOULETTE', 'BASILIC', 'CORIANDRE', 'MENTHE', 'FRUIT', 'LEGUME', 'POTIRON', 'COURGE',
  ],
  'viande-poisson': [
    'POULET', 'DINDE', 'CANARD', 'BOEUF', 'BOEUF', 'STEAK', 'HACHE', 'JAMBON', 'LARDON', 'SAUCISSE', 'SAUCISS', 'PORC',
    'VEAU', 'AGNEAU', 'CHIPOLATA', 'CHIPO', 'MERGUEZ', 'ESCALOPE', 'CORDON BLEU', 'ROTI', 'BACON', 'CHORIZO', 'SALAMI',
    'SAUCISSON', 'RILLETTE', 'BLANC DE POULET', 'NUGGET', 'SAUMON', 'THON', 'CABILLAUD', 'COLIN', 'MERLU', 'CREVETTE',
    'POISSON', 'SURIMI', 'SARDINE', 'MAQUEREAU', 'TRUITE', 'MOULE', 'BAR ', 'DORADE', 'VIANDE', 'VOLAILLE', 'FILET DE',
  ],
  cremerie: [
    'LAIT', 'YAOURT', 'YAOUR', 'YOG', 'FROMAGE', 'FROM ', 'FROM.', 'EMMENTAL', 'EMMENT', 'COMTE', 'CAMEMBERT', 'MOZZA',
    'MOZZARELLA', 'BEURRE', 'CREME', 'OEUF', 'OEUFS', 'SKYR', 'PETIT SUISSE', 'PETITS SUISSES', 'FROMAGE BLANC',
    'RACLETTE', 'CHEVRE', 'PARMESAN', 'PARMIG', 'GRUYERE', 'BRIE', 'ROQUEFORT', 'FETA', 'RICOTTA', 'MASCARPONE',
    'REBLOCHON', 'MUNSTER', 'CANTAL', 'TOMME', 'COULOMMIERS', 'FAISSELLE', 'BRASSE', 'KEFIR',
  ],
  boulangerie: [
    'PAIN', 'BAGUETTE', 'BAG ', 'CROISSANT', 'BRIOCHE', 'VIENNOIS', 'PAIN DE MIE', 'TRADITION', 'CHOCOLATINE',
    'PAIN AU CHOC', 'PAIN CHOC', 'BURGER BUN', 'WRAP', 'TORTILLA', 'BISCOTTE', 'PAIN DE CAMPAGNE', 'FICELLE', 'PAIN AU LAIT',
  ],
  epicerie: [
    'PATES', 'PATE ', 'SPAGHETTI', 'TAGLIATELLE', 'PENNE', 'FUSILLI', 'COQUILLETTE', 'RAVIOLI', 'LASAGNE', 'GNOCCHI',
    'RIZ', 'FARINE', 'HUILE', 'VINAIGRE', 'VINAIGRETTE', 'SEL ', 'POIVRE', 'SAUCE', 'SAUCE TOMATE', 'KETCHUP', 'MAYO',
    'MAYONNAISE', 'MOUTARDE', 'CONSERVE', 'SOUPE', 'VELOUTE', 'CHIPS', 'LENTILLE', 'POIS CHICHE', 'HARICOT ROUGE',
    'THE ', 'CAFE', 'CAPSULE', 'DOSETTE', 'TOMATE PELEE', 'TOMATES PELEES', 'CONCENTRE', 'COULIS', 'EPICE', 'CURRY',
    'BOUILLON', 'SEMOULE', 'QUINOA', 'BOULGOUR', 'MAIS', 'THON NATUREL', 'OLIVE', 'CORNICHON', 'CACAHUETE', 'AMANDE',
    'NOIX', 'PISTACHE', 'APERITIF', 'CRACKER', 'PIZZA', 'QUICHE', 'TABOULE', 'SANDWICH', 'PLAT CUISINE', 'SUSHI',
  ],
  sucre: [
    'CHOCOLAT', 'CHOCO', 'BISCUIT', 'BISC ', 'GATEAU', 'COOKIE', 'BONBON', 'CONFITURE', 'CONFIT ', 'NUTELLA',
    'PATE A TARTINER', 'CEREALE', 'CEREALES', 'MADELEINE', 'SUCRE', 'MIEL', 'COMPOTE', 'DESSERT', 'TABLETTE', 'KINDER',
    'PRINCE', 'OREO', 'BARRE', 'MUESLI', 'GRANOLA', 'CREME DESSERT', 'FLAN', 'MOUSSE', 'TARTE', 'GAUFRE', 'CREPE',
    'PALMIER', 'BROWNIE', 'MUFFIN', 'CARAMEL', 'HARIBO', 'M&M',
  ],
  boissons: [
    'EAU ', 'EAU MIN', 'EAU GAZ', 'CRISTALINE', 'EVIAN', 'VOLVIC', 'VITTEL', 'CONTREX', 'HEPAR', 'JUS', 'NECTAR',
    'SODA', 'COCA', 'PEPSI', 'ORANGINA', 'FANTA', 'SPRITE', 'BIERE', 'VIN ', 'VIN ROUGE', 'VIN BLANC', 'ROSE ',
    'SIROP', 'LIMONADE', 'ICE TEA', 'ICETEA', 'RED BULL', 'MONSTER', 'CHAMPAGNE', 'CIDRE', 'PERRIER', 'BADOIT',
    'SAN PELLEGRINO', 'SCHWEPPES', 'OASIS', 'TROPICANA', 'WHISKY', 'RHUM', 'VODKA', 'PASTIS', 'APERITIF ANIS', 'KOMBUCHA',
  ],
  surgeles: [
    'SURG', 'SURGELE', 'SURGELES', 'GLACE', 'GLACES', 'SORBET', 'BATONNET', 'CONE', 'FRITES', 'POELEE',
    'POISSON PANE', 'PIZZA SURG', 'LEGUMES SURG', 'CRISTAUX',
  ],
  maison: [
    'PAPIER TOILETTE', 'PAP TOIL', 'PQ ', 'ESSUIE', 'SOPALIN', 'LESSIVE', 'LIQUIDE VAISSELLE', 'LIQ VAISS', 'VAISSELLE',
    'TABLETTE LAVE', 'LAVE VAISSELLE', 'DENTIFRICE', 'BROSSE A DENT', 'SHAMPOING', 'SHAMPOO', 'APRES SHAMPOING',
    'GEL DOUCHE', 'DOUCHE', 'SAVON', 'DEODORANT', 'DEO ', 'EPONGE', 'SAC POUBELLE', 'SACS POUBELLE', 'POUBELLE',
    'MOUCHOIR', 'COTON', 'RASOIR', 'JAVEL', 'NETTOYANT', 'DESINFECTANT', 'PAPIER ALU', 'ALUMINIUM', 'FILM ALIM',
    'COUCHE', 'LINGETTE', 'ADOUCISSANT', 'PILE', 'AMPOULE', 'SERVIETTE', 'TAMPON', 'PROTEGE', 'CREME MAIN',
    'CREME HYDRA', 'LAQUE', 'CROQUETTE', 'PATEE', 'LITIERE', 'SAC CONGEL', 'BOUGIE', 'ALLUME',
  ],
};

/** Texte en majuscules, sans accents, ponctuation réduite à des espaces. */
export function normalizeLabel(s: string): string {
  return ` ${s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/Œ/g, 'OE')
    .replace(/[^A-Z0-9&.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()} `;
}

// Mots-clés triés du plus long au plus court : la correspondance la plus précise gagne
// Un mot-clé terminé par une espace (« POM ») doit être un mot entier ; sinon c'est un début de mot.
const ENTRIES: [string, FoodCategory][] = (Object.entries(KEYWORDS) as [FoodCategory, string[]][])
  .flatMap(([cat, words]) =>
    words.map((w) => [` ${normalizeLabel(w).trim()}${w.endsWith(' ') ? ' ' : ''}`, cat] as [string, FoodCategory]),
  )
  .sort((a, b) => b[0].trim().length - a[0].trim().length);

export function categorize(label: string): FoodCategory {
  const text = normalizeLabel(label);
  for (const [needle, cat] of ENTRIES) {
    // Début de mot : « EAU » ne doit pas trouver « GATEAU » ni « POIREAU »
    if (text.includes(needle)) return cat;
  }
  return 'autre';
}
