/** Extraction d'une formule depuis un fichier quelconque (tableur, PDF, photo, texte) par l'IA. */

export const DEFAULT_IMPORT_MODEL = 'openai/gpt-5.4-nano';

/** Fichiers envoyés tels quels au modèle (les tableurs arrivent déjà en texte, lus par le navigateur). */
export const IMPORT_MIME_TYPES = ['application/pdf', 'image/png', 'image/jpeg', 'image/webp'] as const;

export interface ExtractedLine {
  material: string;
  cas: string | null;
  ml: number | null;
  percent: number | null;
  /** Concentration (%) de la matière telle qu'utilisée (dilution). */
  concentration: number | null;
}

export interface ExtractedFormula {
  name: string | null;
  ifraCategory: string | null;
  totalVolumeMl: number | null;
  lines: ExtractedLine[];
  /** Ce que le modèle n'a pas pu lire ou a dû interpréter. */
  warnings: string[];
}

const nullable = (type: 'string' | 'number') => ({ type: [type, 'null'] });

export const FORMULA_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['name', 'ifraCategory', 'totalVolumeMl', 'lines', 'warnings'],
  properties: {
    name: nullable('string'),
    ifraCategory: nullable('string'),
    totalVolumeMl: nullable('number'),
    lines: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['material', 'cas', 'ml', 'percent', 'concentration'],
        properties: {
          material: { type: 'string' },
          cas: nullable('string'),
          ml: nullable('number'),
          percent: nullable('number'),
          concentration: nullable('number'),
        },
      },
    },
    warnings: { type: 'array', items: { type: 'string' } },
  },
} as const;

export const EXTRACTION_INSTRUCTIONS = `Tu extrais une formule de parfum d'un document (tableau, fiche, PDF, photo).
Règles :
- Une entrée de "lines" par matière première, avec son nom tel qu'écrit (sans le retraduire) et son numéro CAS s'il figure.
- "ml" : quantité en millilitres si le document la donne. Des grammes (g) sont à reporter tels quels dans "ml" et à signaler dans "warnings".
- "percent" : part de la matière dans la formule, en %, si le document la donne.
- "concentration" : dilution de la matière telle qu'utilisée (ex. « 10 % dans DPG » → 10), sinon null.
- Ignore les lignes de total, de sous-total et les en-têtes.
- "ifraCategory" : code de catégorie IFRA (ex. "4", "5A") s'il est indiqué, sinon null.
- "totalVolumeMl" : volume total en ml s'il est indiqué, sinon null.
- "name" : nom de la formule s'il est indiqué, sinon null.
- N'invente jamais une valeur : mets null quand elle est absente ou illisible, et explique-le brièvement dans "warnings" (en français).`;

const finiteOrNull = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;

const textOrNull = (value: unknown): string | null =>
  typeof value === 'string' && value.trim() ? value.trim() : null;

/** Le schéma strict garantit la forme ; on écarte quand même les valeurs absurdes. */
export function sanitizeExtraction(raw: unknown): ExtractedFormula {
  const data = (raw ?? {}) as Record<string, unknown>;
  const lines = Array.isArray(data.lines) ? data.lines : [];
  return {
    name: textOrNull(data.name),
    ifraCategory: textOrNull(data.ifraCategory),
    totalVolumeMl: finiteOrNull(data.totalVolumeMl),
    lines: lines
      .map((l) => (l ?? {}) as Record<string, unknown>)
      .filter((l) => textOrNull(l.material))
      .map((l) => {
        const concentration = finiteOrNull(l.concentration);
        return {
          material: textOrNull(l.material)!,
          cas: textOrNull(l.cas),
          ml: finiteOrNull(l.ml),
          percent: finiteOrNull(l.percent),
          concentration: concentration !== null && concentration <= 100 ? concentration : null,
        };
      }),
    warnings: Array.isArray(data.warnings)
      ? data.warnings.filter((w): w is string => typeof w === 'string' && !!w.trim())
      : [],
  };
}
