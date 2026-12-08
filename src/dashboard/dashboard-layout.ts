/** Un bloc du tableau de bord, tel que l'utilisateur l'a disposé. */
export interface DashboardWidget {
  id: string;
  visible: boolean;
  wide: boolean;
}

const ID_PATTERN = /^[a-z][a-z0-9-]{0,49}$/;

/**
 * Ne garde que des blocs bien formés, sans doublon. Les identifiants inconnus sont conservés :
 * c'est le front qui connaît la liste des blocs et ignore ceux qui n'existent plus.
 */
export function sanitizeWidgets(input: unknown[]): DashboardWidget[] {
  const seen = new Set<string>();
  const widgets: DashboardWidget[] = [];
  for (const raw of input) {
    if (!raw || typeof raw !== 'object') continue;
    const { id, visible, wide } = raw as Record<string, unknown>;
    if (typeof id !== 'string' || !ID_PATTERN.test(id) || seen.has(id)) continue;
    seen.add(id);
    widgets.push({ id, visible: visible !== false, wide: wide === true });
  }
  return widgets;
}
