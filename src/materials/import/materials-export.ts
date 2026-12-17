import ExcelJS from 'exceljs';
import { IMPORT_FIELDS, type ImportFieldKey } from './import-format.js';

/** A column of the export: "field:<key>", "facets" or "custom:<column id>". "Nom" is always first. */
export type ExportColumn = string;

export interface ExportMaterial {
  name: string;
  mpNumber: string | null;
  casNumber: string | null;
  femaNumber: string | null;
  family: string | null;
  nature: string | null;
  sensation: string | null;
  subjectivePower: number | null;
  ifraCat4: string | null;
  allergens: string | null;
  regulatory: unknown;
  adjacentNote: string | null;
  regulation: string | null;
  freeNote: string | null;
  visualAspect: string | null;
  flashPoint: string | null;
  physicochemicalState: string | null;
  waterBase: boolean | null;
  descriptors: unknown;
  customFields: unknown;
  stocks: { supplier: string | null; location: string | null; stockGrams: number | null; stockNote: string | null; pricePerKg: number | null; batchNumber: string | null }[];
}

const NATURE_LABELS: Record<string, string> = {
  natural: 'Naturelle',
  organic: 'Bio',
  nature_identical: 'Naturidentique',
  synthetic: 'Synthétique',
};

const FIELD_LABEL = new Map(IMPORT_FIELDS.map((f) => [f.key, f.label]));

/** Several stocks: one line per stock inside the cell, in the same order in every stock column. */
const stockLines = (m: ExportMaterial, pick: (s: ExportMaterial['stocks'][number]) => string) =>
  m.stocks.length === 0 ? '' : m.stocks.map(pick).join('\n');

function fieldValue(m: ExportMaterial, key: ImportFieldKey): string | number {
  const regulatory = (m.regulatory ?? {}) as { ifraLimit?: unknown; allergens?: unknown };
  switch (key) {
    case 'name':
      return m.name;
    case 'nature':
      return m.nature ? (NATURE_LABELS[m.nature] ?? m.nature) : '';
    case 'subjectivePower':
      return m.subjectivePower ?? '';
    case 'ifraLimit':
      return (typeof regulatory.ifraLimit === 'string' ? regulatory.ifraLimit : null) ?? m.ifraCat4 ?? '';
    case 'allergens':
      return Array.isArray(regulatory.allergens) ? regulatory.allergens.join(', ') : (m.allergens ?? '');
    case 'waterBase':
      return m.waterBase == null ? '' : m.waterBase ? 'Oui' : 'Non';
    case 'supplier':
      return stockLines(m, (s) => s.supplier ?? '');
    case 'location':
      return stockLines(m, (s) => s.location ?? '');
    case 'stock':
      return stockLines(m, (s) => (s.stockGrams != null ? `${s.stockGrams} g` : (s.stockNote ?? '')));
    case 'pricePerKg':
      return stockLines(m, (s) => (s.pricePerKg != null ? String(s.pricePerKg).replace('.', ',') : ''));
    case 'batchNumber':
      return stockLines(m, (s) => s.batchNumber ?? '');
    default:
      return (m[key as keyof ExportMaterial] as string | null) ?? '';
  }
}

/** "Floral : 7", one facet per line, strongest first; zeros left out. */
export function facetsText(descriptors: unknown): string {
  return Object.entries((descriptors ?? {}) as Record<string, number>)
    .filter(([, v]) => typeof v === 'number' && v > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([facet, v]) => `${facet} : ${v}`)
    .join('\n');
}

/**
 * Excel file, one row per material, one column per chosen information. Readable by
 * the import: same headers, facets and stocks one per line inside their cell.
 */
/** Tableau d'export : « Nom » puis les colonnes choisies, une matière par ligne. */
export interface MaterialsTable {
  columns: { header: string; width: number }[];
  rows: (string | number)[][];
}

export function buildMaterialsTable(
  materials: ExportMaterial[],
  columns: ExportColumn[],
  customLabels: Map<string, string>,
): MaterialsTable {
  const resolved = columns
    .map((code) => {
      if (code === 'facets') return { header: 'Facettes', width: 22, value: (m: ExportMaterial) => facetsText(m.descriptors) };
      const [kind, ...rest] = code.split(':');
      const id = rest.join(':');
      if (kind === 'field' && id !== 'name' && FIELD_LABEL.has(id as ImportFieldKey)) {
        const key = id as ImportFieldKey;
        const long = ['sensation', 'adjacentNote', 'regulation', 'freeNote'].includes(key);
        return { header: FIELD_LABEL.get(key)!, width: long ? 45 : 18, value: (m: ExportMaterial) => fieldValue(m, key) };
      }
      if (kind === 'custom' && customLabels.has(id)) {
        return {
          header: customLabels.get(id)!,
          width: 18,
          value: (m: ExportMaterial) => ((m.customFields ?? {}) as Record<string, string>)[id] ?? '',
        };
      }
      return null;
    })
    .filter((c): c is NonNullable<typeof c> => c !== null);
  const all = [{ header: 'Nom', width: 32, value: (m: ExportMaterial) => m.name }, ...resolved];
  return {
    columns: all.map(({ header, width }) => ({ header, width })),
    rows: materials.map((m) => all.map((c) => c.value(m))),
  };
}

export async function buildMaterialsWorkbook(table: MaterialsTable): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Matières premières', { views: [{ state: 'frozen', ySplit: 1, xSplit: 1 }] });
  sheet.columns = table.columns.map((c) => ({ header: c.header, width: c.width }));
  for (const row of table.rows) sheet.addRow(row);

  const header = sheet.getRow(1);
  header.font = { bold: true };
  header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF0F6' } };
  header.alignment = { vertical: 'middle' };
  sheet.eachRow((row, index) => {
    if (index > 1) row.alignment = { vertical: 'top', wrapText: true };
  });
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: table.columns.length } };

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

/** CSV : une matière par ligne ; « ; », virgule décimale et BOM pour Excel en français. */
export function buildMaterialsCsv(table: MaterialsTable): Buffer {
  const cell = (v: string | number) => {
    const text = typeof v === 'number' ? String(v).replace('.', ',') : v;
    return /[;"\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const lines = [table.columns.map((c) => cell(c.header)), ...table.rows.map((r) => r.map(cell))].map((r) => r.join(';'));
  return Buffer.from('\uFEFF' + lines.join('\r\n'), 'utf8');
}
