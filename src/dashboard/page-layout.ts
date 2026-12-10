/** Dispositions de page enregistrables, et vérification de leur contenu. */

const ID_PATTERN = /^[a-z][a-z0-9-]{0,49}$/;
const ZONES = ['left', 'right', 'bottom'] as const;
type Zone = (typeof ZONES)[number];

/** Page Formulation : blocs répartis en deux colonnes (+ une zone pleine largeur), largeur de la colonne de gauche. */
export interface FormulationLayout {
  /** Largeur de la colonne de gauche, en % (25 à 75). */
  leftWidth: number;
  blocks: { id: string; zone: Zone; visible: boolean }[];
}

const DEFAULT_LEFT_WIDTH = 60;

function sanitizeFormulation(input: unknown): FormulationLayout | null {
  if (!input || typeof input !== 'object') return null;
  const { leftWidth, blocks } = input as Record<string, unknown>;
  if (!Array.isArray(blocks)) return null;
  const width = typeof leftWidth === 'number' && Number.isFinite(leftWidth) ? leftWidth : DEFAULT_LEFT_WIDTH;
  const seen = new Set<string>();
  const clean: FormulationLayout['blocks'] = [];
  for (const raw of blocks.slice(0, 50)) {
    if (!raw || typeof raw !== 'object') continue;
    const { id, zone, visible } = raw as Record<string, unknown>;
    if (typeof id !== 'string' || !ID_PATTERN.test(id) || seen.has(id)) continue;
    seen.add(id);
    // Identifiants inconnus conservés : c'est le front qui connaît la liste des blocs.
    clean.push({ id, zone: ZONES.includes(zone as Zone) ? (zone as Zone) : 'bottom', visible: visible !== false });
  }
  return { leftWidth: Math.min(75, Math.max(25, Math.round(width * 10) / 10)), blocks: clean };
}

export const PAGE_LAYOUTS: Record<string, (input: unknown) => object | null> = {
  formulation: sanitizeFormulation,
};
