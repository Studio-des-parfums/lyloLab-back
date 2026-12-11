/** One line of an accord's source formula. */
export interface AccordLine {
  materialId: string;
  quantity: number;
  /** Concentration (%) of the material as used; null = pure. */
  concentration: number | null;
}

export interface AccordComponent {
  materialId: string;
  /** Share (0..1) of the pure material in the accord. */
  fraction: number;
}

/**
 * Explodes accords (materials made from a formula) into the pure materials
 * they contain, nested accords included. A material's share in an accord is
 * its quantity over the formula total, times its concentration; a nested
 * accord passes its own composition down, scaled by its share. An accord
 * reached again through its own ingredients (cycle) is counted as a plain
 * material, so the recursion always ends.
 */
export function explodeAccords(
  accords: Map<string, AccordLine[]>,
): Map<string, AccordComponent[]> {
  const result = new Map<string, AccordComponent[]>();

  const explode = (accordId: string, path: Set<string>): AccordComponent[] => {
    const cached = result.get(accordId);
    if (cached) return cached;
    const lines = accords.get(accordId) ?? [];
    const total = lines.reduce((sum, line) => sum + Math.max(line.quantity, 0), 0);
    const totals = new Map<string, number>();
    const add = (materialId: string, fraction: number) =>
      totals.set(materialId, (totals.get(materialId) ?? 0) + fraction);
    if (total > 0) {
      for (const line of lines) {
        if (line.quantity <= 0) continue;
        const share = (line.quantity / total) * ((line.concentration ?? 100) / 100);
        if (accords.has(line.materialId) && !path.has(line.materialId)) {
          const nested = explode(line.materialId, new Set([...path, line.materialId]));
          for (const component of nested) add(component.materialId, component.fraction * share);
        } else {
          add(line.materialId, share);
        }
      }
    }
    const components = [...totals].map(([materialId, fraction]) => ({ materialId, fraction }));
    result.set(accordId, components);
    return components;
  };

  for (const accordId of accords.keys()) explode(accordId, new Set([accordId]));
  return result;
}
