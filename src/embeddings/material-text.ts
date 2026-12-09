/** Champs d'une matière utiles à sa description en texte libre (recherche sémantique). */
export interface MaterialTextSource {
  name: string;
  casNumber?: string | null;
  family?: string | null;
  nature?: string | null;
  sensation?: string | null;
  descriptors?: unknown;
  adjacentNote?: string | null;
  freeNote?: string | null;
  visualAspect?: string | null;
  physicochemicalState?: string | null;
  flavor?: string | null;
  allergens?: string | null;
  originCountries?: unknown;
}

/** Facettes notées (> 0), de la plus marquée à la moins marquée. */
function facets(descriptors: unknown): string[] {
  if (!descriptors || typeof descriptors !== 'object' || Array.isArray(descriptors)) return [];
  return Object.entries(descriptors as Record<string, unknown>)
    .filter((entry): entry is [string, number] => typeof entry[1] === 'number' && entry[1] > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([facet, value]) => `${facet} (${value}/10)`);
}

/**
 * Texte qui représente une matière pour le calcul de son vecteur : ce qu'un parfumeur
 * dirait d'elle (odeur, facettes, usage), sans les données de stock ni les identifiants.
 */
export function materialText(m: MaterialTextSource): string {
  const countries = Array.isArray(m.originCountries) ? m.originCountries.filter((c) => typeof c === 'string') : [];
  const parts: [string, string | null | undefined][] = [
    ['Matière première', m.name],
    ['CAS', m.casNumber],
    ['Famille', m.family],
    ['Nature', m.nature],
    ['Odeur', m.sensation],
    ['Facettes', facets(m.descriptors).join(', ')],
    ['Note adjacente', m.adjacentNote],
    ['Aspect', [m.visualAspect, m.physicochemicalState].filter(Boolean).join(', ')],
    ['Arôme', m.flavor],
    ['Allergènes', m.allergens],
    ['Origine', countries.join(', ')],
    ['Notes', m.freeNote],
  ];
  return parts
    .filter(([, value]) => value && value.trim())
    .map(([label, value]) => `${label} : ${value!.trim()}`)
    .join('\n');
}
