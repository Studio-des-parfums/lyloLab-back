import type { MaterialNature } from '../dto/update-material.dto.js';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { AiService } from '../../ai/ai.service.js';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service.js';
import { EmbeddingsService } from '../../embeddings/embeddings.service.js';
import { RegulationsService } from '../../regulations/regulations.service.js';
import { readTables, type Table } from './file-readers.js';
import { FACETS } from '../../ai/formula-changes.js';
import {
  MEANING_NAME_MIN,
  MEANING_THRESHOLD,
  bestMatch,
  nameSimilarity,
  sameNumbers,
  type MatchReason,
} from './name-matching.js';
import {
  DESCRIPTOR_MAX,
  IMPORT_FIELDS,
  columnTarget,
  normalizeHeader,
  targetCode,
  targetFromCode,
  type ColumnTarget,
  type CustomColumn,
  type ImportFieldKey,
} from './import-format.js';

const IMPORT_SOURCE = 'import';
// Title rows above the header are common in lab spreadsheets.
const HEADER_SEARCH_ROWS = 15;

type TextField = Exclude<
  ImportFieldKey,
  'name' | 'nature' | 'subjectivePower' | 'ifraLimit' | 'allergens' | 'supplier' | 'location' | 'stock' | 'pricePerKg' | 'batchNumber' | 'waterBase'
>;
const TEXT_FIELDS: TextField[] = [
  'mpNumber',
  'casNumber',
  'femaNumber',
  'family',
  'sensation',
  'adjacentNote',
  'regulation',
  'freeNote',
  'visualAspect',
  'flashPoint',
  'physicochemicalState',
];

interface ImportedStock {
  supplier: string | null;
  location: string | null;
  stockGrams: number | null;
  stockNote: string | null;
  pricePerKg: number | null;
  batchNumber: string | null;
}

/** One material read from the file; only the fields present in the file are set. */
interface ImportedMaterial {
  name: string;
  text: Partial<Record<TextField, string>>;
  nature?: MaterialNature;
  subjectivePower?: number;
  descriptors: Record<string, number>;
  ifraLimit?: string;
  allergens?: string[];
  waterBase?: boolean;
  stocks: ImportedStock[];
  /** Values of the team's free columns, by column id. */
  custom: Record<string, string>;
  refs: string[];
  warnings: string[];
}

interface SheetReport {
  name: string;
  headerRow: number | null;
  columns: {
    header: string;
    label: string | null;
    /** Where the column goes: "field:…", "facet:…", "custom:<id>" or "ignore". */
    target: string;
    /** "ai" when the target was suggested by the AI, to be checked. */
    suggestedBy?: 'ai';
    /** A few values of the column, to help choosing its target. */
    samples: string[];
  }[];
  materialRows: number;
  skippedReason?: string;
}

export interface ImportColumnReport {
  header: string;
  label: string | null;
  /** "field:…", "facet:…", "facets", "custom:<id>" or "ignore". */
  target: string;
  /** "ai" when the target was suggested by the AI, to be checked. */
  suggestedBy?: 'ai';
  samples: string[];
}

/** One information that differs between the file and the material we have. */
export interface ImportChange {
  /** Our material (the change is validated by id: a rename must not lose it). */
  materialId: string;
  name: string;
  /** "casNumber", "nature", "facets", "stocks", "custom:<id>"… */
  field: string;
  label: string;
  /** What we have; null when empty (the file brings something new). */
  current: string | null;
  incoming: string;
}

export interface ImportReport {
  fileName: string;
  applied: boolean;
  /** Every column of the file, once, with where it goes. */
  columns: ImportColumnReport[];
  /** Sheets without a "Nom" column, with why. */
  skippedSheets: { name: string; reason: string }[];
  /**
   * Materials the file brings that we don't have. `candidate`: one of ours that is
   * probably the same material under another name, to confirm.
   */
  creates: {
    name: string;
    fields: string[];
    candidate?: { id: string; name: string; reason: MatchReason };
  }[];
  /** Materials we have, field by field, only where the file differs. */
  changes: ImportChange[];
  /** Materials we have whose data is identical in the file. */
  unchanged: number;
  warnings: { name: string; messages: string[] }[];
  errors: { ref: string; message: string }[];
  /** After apply: what was written. */
  done?: { created: number; updatedFields: number };
  /** False when no AI is configured: unknown columns stay ignored unless chosen by hand. */
  aiAvailable: boolean;
}

/** What the user validated: new materials (by name) and changes (name + field). */
export interface ImportAcceptance {
  creates: string[];
  changes: { materialId: string; field: string }[];
}

/**
 * File material name (any case) → id of ours it is ("<id>:rename" to take the file's
 * name), or "new" when the user said it is not.
 */
export type MaterialAliases = Record<string, string>;

/** Above this many new materials, the vector index is not asked (one request each). */
const MAX_MEANING_LOOKUPS = 60;

/** Header (normalized) → target code chosen in the preview. */
export type ColumnMapping = Record<string, string>;

interface ExtractOptions {
  customColumns?: CustomColumn[];
  mapping?: ColumnMapping;
  suggested?: Set<string>;
}

const SAMPLE_VALUES = 3;

const FIELD_LABEL = new Map(IMPORT_FIELDS.map((field) => [field.key, field.label]));

function cleanText(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toLocaleDateString('fr-FR');
  const text = String(value).replace(/\s+/g, ' ').trim();
  return text.length > 0 && text !== '?' && text !== '-' ? text : null;
}

function parseNumber(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  const text = cleanText(value);
  if (!text) return null;
  const number = Number(text.replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(number) ? number : null;
}

const nameKey = (name: string) => name.replace(/\s+/g, ' ').trim().toLowerCase();

function formatPercent(value: number): string {
  return `${Number(value.toFixed(4)).toString().replace('.', ',')} %`;
}

/** Same vocabulary as the regulatory cleanup: "0,6 %", "Interdite", "Aucune limite". */
function parseIfraLimit(value: unknown, warnings: string[]): string | undefined {
  if (typeof value === 'number') return formatPercent(value);
  const text = cleanText(value);
  if (!text) return undefined;
  if (/interdit|prohib|banned/i.test(text)) return 'Interdite';
  if (/aucune|non restreint|no limit|sans limite/i.test(text)) return 'Aucune limite';
  const percent = /^(\d+(?:[.,]\d+)?)\s*%?$/.exec(text);
  if (percent) return formatPercent(Number(percent[1].replace(',', '.')));
  if (!/\d+(?:[.,]\d+)?\s*%/.test(text)) {
    warnings.push(`Limite IFRA « ${text} » sans pourcentage : elle ne sera pas appliquée aux formules.`);
  }
  return text;
}

export function parseNature(value: unknown, warnings: string[]): MaterialNature | undefined {
  const text = cleanText(value);
  if (!text) return undefined;
  // Dans cet ordre : « naturidentique » contient « nat », « bio » peut accompagner « naturel ».
  if (/identi/i.test(text)) return 'nature_identical';
  if (/\bbio|organi/i.test(text)) return 'organic';
  if (/synth/i.test(text)) return 'synthetic';
  if (/nat/i.test(text)) return 'natural';
  warnings.push(
    `Nature « ${text} » non reconnue (attendu : Naturelle, Bio, Naturidentique ou Synthétique).`,
  );
  return undefined;
}

function parseYesNo(value: unknown, warnings: string[]): boolean | undefined {
  if (typeof value === 'boolean') return value;
  const text = cleanText(value)?.toLowerCase();
  if (!text) return undefined;
  if (['oui', 'yes', 'o', 'y', 'x', '1', 'vrai', 'true'].includes(text)) return true;
  if (['non', 'no', 'n', '0', 'faux', 'false'].includes(text)) return false;
  warnings.push(`Water base « ${text} » non reconnu (attendu : Oui ou Non).`);
  return undefined;
}

/** « 12,5 », « 12,50 € », « 12.5 €/kg » → 12.5 ; négatif ou illisible → null. */
function parsePrice(value: unknown): number | null {
  if (typeof value === 'number') return value >= 0 ? value : null;
  const text = cleanText(value)?.replace(/€|\/\s*kg|eur/gi, '').replace(/\s/g, '').replace(',', '.');
  if (!text) return null;
  const n = Number(text);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function parseStock(value: unknown): { stockGrams: number | null; stockNote: string | null } {
  if (typeof value === 'number') return { stockGrams: value, stockNote: null };
  const text = cleanText(value);
  if (!text) return { stockGrams: null, stockNote: null };
  const match = /^(\d+(?:[.,]\d+)?)\s*(kg|g|gr|mg)?$/i.exec(text);
  if (!match) return { stockGrams: null, stockNote: text };
  const amount = Number(match[1].replace(',', '.'));
  const unit = match[2]?.toLowerCase();
  const factor = unit === 'kg' ? 1000 : unit === 'mg' ? 0.001 : 1;
  return { stockGrams: amount * factor, stockNote: null };
}

function resolveTarget(header: string, options: ExtractOptions): ColumnTarget | null {
  const chosen = options.mapping?.[normalizeHeader(header)];
  if (chosen !== undefined) {
    const target = targetFromCode(chosen, options.customColumns ?? []);
    if (target !== undefined) return target;
  }
  return columnTarget(header, options.customColumns);
}

function findHeader(table: Table, options: ExtractOptions): { index: number; targets: (ColumnTarget | null)[] } | null {
  for (let index = 0; index < Math.min(table.rows.length, HEADER_SEARCH_ROWS); index++) {
    const targets = table.rows[index].map((cell) => {
      const header = cleanText(cell);
      return header ? resolveTarget(header, options) : null;
    });
    if (targets.some((target) => target?.kind === 'field' && target.key === 'name')) {
      return { index, targets };
    }
  }
  return null;
}

/** Reads every sheet that has a "Nom" column; rows of the same material are merged. */
export function extractMaterials(tables: Table[], options: ExtractOptions = {}) {
  const sheets: SheetReport[] = [];
  const errors: { ref: string; message: string }[] = [];
  const byName = new Map<string, ImportedMaterial>();
  const multipleSheets = tables.length > 1;

  for (const table of tables) {
    const header = findHeader(table, options);
    if (!header) {
      if (table.rows.some((row) => row.some((cell) => cleanText(cell)))) {
        sheets.push({
          name: table.name,
          headerRow: null,
          columns: [],
          materialRows: 0,
          skippedReason: 'Aucune colonne « Nom » trouvée dans les premières lignes.',
        });
      }
      continue;
    }

    const headerCells = table.rows[header.index];
    const dataRows = table.rows.slice(header.index + 1);
    const columns = header.targets.map((target, i) => {
      const headerText = cleanText(headerCells[i]) ?? `Colonne ${i + 1}`;
      return {
        header: headerText,
        label: !target
          ? null
          : target.kind === 'facet'
            ? `Facette ${target.facet}`
            : target.kind === 'facets'
              ? 'Facettes'
              : target.kind === 'custom'
              ? target.label
              : (FIELD_LABEL.get(target.key) ?? null),
        target: targetCode(target),
        ...(options.suggested?.has(normalizeHeader(headerText)) ? { suggestedBy: 'ai' as const } : {}),
        samples: dataRows
          .map((row) => cleanText(row[i]))
          .filter((v): v is string => v !== null)
          .slice(0, SAMPLE_VALUES)
          .map((v) => v.slice(0, 80)),
      };
    });
    const report: SheetReport = {
      name: table.name,
      headerRow: header.index + 1,
      columns: columns.filter((column, i) => cleanText(headerCells[i]) !== null || column.label),
      materialRows: 0,
    };
    sheets.push(report);

    for (let r = header.index + 1; r < table.rows.length; r++) {
      const cells = table.rows[r];
      const ref = multipleSheets ? `${table.name}, ligne ${r + 1}` : `Ligne ${r + 1}`;
      const value = (key: ImportFieldKey) => {
        const i = header.targets.findIndex((t) => t?.kind === 'field' && t.key === key);
        return i === -1 ? null : cells[i];
      };

      const name = cleanText(value('name'));
      if (!name) {
        if (cells.some((cell) => cleanText(cell))) {
          errors.push({ ref, message: 'Ligne ignorée : le nom de la matière est vide.' });
        }
        continue;
      }
      report.materialRows++;

      const key = nameKey(name);
      const material: ImportedMaterial = byName.get(key) ?? {
        name,
        text: {},
        descriptors: {},
        stocks: [],
        custom: {},
        refs: [],
        warnings: [],
      };
      material.refs.push(ref);
      const warnings = material.warnings;

      for (const field of TEXT_FIELDS) {
        const text = cleanText(value(field));
        if (text) material.text[field] = text;
      }
      const nature = parseNature(value('nature'), warnings);
      if (nature) material.nature = nature;
      const power = parseNumber(value('subjectivePower'));
      if (power !== null) material.subjectivePower = power;
      const ifraLimit = parseIfraLimit(value('ifraLimit'), warnings);
      if (ifraLimit) material.ifraLimit = ifraLimit;
      const allergens = cleanText(value('allergens'));
      if (allergens) {
        material.allergens = allergens
          .split(/[,;/]/)
          .map((a) => a.trim())
          .filter(Boolean);
      }
      const waterBase = parseYesNo(value('waterBase'), warnings);
      if (waterBase !== undefined) material.waterBase = waterBase;

      header.targets.forEach((target, i) => {
        if (target?.kind === 'custom') {
          const text = cleanText(cells[i]);
          if (text) material.custom[target.id] = text.slice(0, 2000);
          return;
        }
        if (target?.kind === 'facets') {
          const lines = String(cells[i] ?? '').split(/\r?\n|;/);
          for (const line of lines) {
            const m = /^\s*(.+?)\s*[:=]\s*(-?\d+(?:[.,]\d+)?)\s*$/.exec(line);
            if (!m) {
              if (line.trim()) warnings.push(`Facettes : « ${line.trim()} » ignoré (attendu « Floral : 7 »).`);
              continue;
            }
            const facet = FACETS.find((f) => normalizeHeader(f) === normalizeHeader(m[1]));
            if (!facet) {
              warnings.push(`Facette « ${m[1]} » inconnue, ignorée.`);
              continue;
            }
            const score = Number(m[2].replace(',', '.'));
            material.descriptors[facet] = Math.min(Math.max(score, 0), DESCRIPTOR_MAX);
          }
          return;
        }
        if (target?.kind !== 'facet') return;
        const raw = cells[i];
        if (cleanText(raw) === null) return;
        const score = parseNumber(raw);
        if (score === null) {
          warnings.push(`Facette ${target.facet} : « ${cleanText(raw)} » n'est pas un nombre.`);
        } else if (score < 0 || score > DESCRIPTOR_MAX) {
          warnings.push(`Facette ${target.facet} : ${score} ramené entre 0 et ${DESCRIPTOR_MAX}.`);
          material.descriptors[target.facet] = Math.min(Math.max(score, 0), DESCRIPTOR_MAX);
        } else {
          material.descriptors[target.facet] = score;
        }
      });

      // Several stocks in one row (export): one per line, same order in each stock column.
      const lines = (key: ImportFieldKey) => {
        const raw = value(key);
        return typeof raw === 'string' && /\r?\n/.test(raw) ? raw.split(/\r?\n/) : [raw];
      };
      const suppliers = lines('supplier');
      const locations = lines('location');
      const amounts = lines('stock');
      const prices = lines('pricePerKg');
      const batches = lines('batchNumber');
      const count = Math.max(suppliers.length, locations.length, amounts.length, prices.length, batches.length);
      for (let k = 0; k < count; k++) {
        const stock: ImportedStock = {
          supplier: cleanText(suppliers[k]),
          location: cleanText(locations[k]),
          ...parseStock(amounts[k]),
          pricePerKg: parsePrice(prices[k]),
          batchNumber: cleanText(batches[k]),
        };
        if (Object.values(stock).some((v) => v !== null)) material.stocks.push(stock);
      }

      byName.set(key, material);
    }
  }

  for (const material of byName.values()) {
    if (material.refs.length > 1) {
      material.warnings.unshift(
        `Présente ${material.refs.length} fois (${material.refs.join(' ; ')}) : informations fusionnées.`,
      );
    }
  }
  return { sheets, errors, materials: [...byName.values()] };
}

function fieldsOf(material: ImportedMaterial, customLabels: Map<string, string>): string[] {
  const fields = Object.keys(material.text).map((k) => FIELD_LABEL.get(k as ImportFieldKey)!);
  if (material.nature) fields.push('Nature');
  if (material.subjectivePower !== undefined) fields.push('Puissance');
  if (Object.keys(material.descriptors).length > 0) fields.push('Facettes');
  if (material.ifraLimit) fields.push('Limite IFRA');
  if (material.allergens) fields.push('Allergènes');
  if (material.waterBase !== undefined) fields.push('Water base');
  if (material.stocks.length > 0) fields.push('Stock');
  for (const id of Object.keys(material.custom)) fields.push(customLabels.get(id) ?? 'Colonne');
  return fields;
}

const NATURE_LABELS: Record<string, string> = {
  natural: 'Naturelle',
  organic: 'Bio',
  nature_identical: 'Naturidentique',
  synthetic: 'Synthétique',
};

type StockLike = { supplier: string | null; location: string | null; stockGrams: number | null; stockNote: string | null; pricePerKg: number | null; batchNumber: string | null };

function stockText(s: StockLike): string {
  const amount = s.stockGrams != null ? `${Number(s.stockGrams.toFixed(3))} g` : s.stockNote;
  const price = s.pricePerKg != null ? `${s.pricePerKg} €/kg` : null;
  const batch = s.batchNumber ? `lot ${s.batchNumber}` : null;
  return [s.supplier, batch, price, s.location, amount].filter(Boolean).join(' · ') || 'Stock sans détail';
}

const stocksText = (stocks: StockLike[]) => stocks.map(stockText).sort().join('\n');

interface ExistingMaterial {
  id: string;
  name: string;
  mpNumber: string | null;
  casNumber: string | null;
  femaNumber: string | null;
  family: string | null;
  sensation: string | null;
  nature: string | null;
  subjectivePower: number | null;
  ifraCat4: string | null;
  allergens: string | null;
  adjacentNote: string | null;
  regulation: string | null;
  freeNote: string | null;
  visualAspect: string | null;
  flashPoint: string | null;
  physicochemicalState: string | null;
  waterBase: boolean | null;
  regulatory: unknown;
  descriptors: unknown;
  customFields: unknown;
  stocks: StockLike[];
}

const same = (a: string | null, b: string | null) =>
  (a ?? '').replace(/\s+/g, ' ').trim().toLowerCase() === (b ?? '').replace(/\s+/g, ' ').trim().toLowerCase();

/** Field by field, what the file would change on a material we already have. */
export function diffMaterial(
  incoming: ImportedMaterial,
  current: ExistingMaterial,
  customLabels: Map<string, string>,
): ImportChange[] {
  const changes: ImportChange[] = [];
  const push = (field: string, label: string, now: string | null, next: string | null | undefined) => {
    if (next == null || next === '' || same(now, next)) return;
    changes.push({ materialId: current.id, name: current.name, field, label, current: now && now.trim() ? now : null, incoming: next });
  };
  for (const [key, value] of Object.entries(incoming.text) as [TextField, string][]) {
    push(key, FIELD_LABEL.get(key)!, current[key] as string | null, value);
  }
  if (incoming.nature) {
    push('nature', 'Nature', current.nature ? (NATURE_LABELS[current.nature] ?? current.nature) : null, NATURE_LABELS[incoming.nature]);
  }
  if (incoming.subjectivePower !== undefined) {
    push('subjectivePower', 'Puissance', current.subjectivePower?.toString() ?? null, String(incoming.subjectivePower));
  }
  const regulatory = (current.regulatory ?? {}) as { ifraLimit?: unknown; allergens?: unknown };
  if (incoming.ifraLimit) {
    const now = typeof regulatory.ifraLimit === 'string' ? regulatory.ifraLimit : current.ifraCat4;
    push('ifraLimit', 'Limite IFRA Cat. 4', now, incoming.ifraLimit);
  }
  if (incoming.allergens) {
    const now = Array.isArray(regulatory.allergens) ? regulatory.allergens.join(', ') : current.allergens;
    push('allergens', 'Allergènes', now, incoming.allergens.join(', '));
  }
  if (incoming.waterBase !== undefined) {
    push('waterBase', 'Water base', current.waterBase == null ? null : current.waterBase ? 'Oui' : 'Non', incoming.waterBase ? 'Oui' : 'Non');
  }
  const descriptors = (current.descriptors ?? {}) as Record<string, number>;
  const facetChanges = Object.entries(incoming.descriptors).filter(([facet, v]) => (descriptors[facet] ?? 0) !== v);
  if (facetChanges.length > 0) {
    changes.push({
      materialId: current.id,
      name: current.name,
      field: 'facets',
      label: 'Facettes',
      current: facetChanges.map(([f]) => `${f} : ${descriptors[f] ?? 0}`).join('\n'),
      incoming: facetChanges.map(([f, v]) => `${f} : ${v}`).join('\n'),
    });
  }
  if (incoming.stocks.length > 0) {
    const now = stocksText(current.stocks);
    push('stocks', 'Stock', now || null, stocksText(incoming.stocks));
  }
  const custom = (current.customFields ?? {}) as Record<string, string>;
  for (const [id, value] of Object.entries(incoming.custom)) {
    push(`custom:${id}`, customLabels.get(id) ?? 'Colonne', custom[id] ?? null, value);
  }
  return changes;
}

/** Keeps only what was validated for a material we already have. */
function acceptedPart(material: ImportedMaterial, fields: Set<string>): ImportedMaterial {
  return {
    ...material,
    text: Object.fromEntries(Object.entries(material.text).filter(([k]) => fields.has(k))),
    nature: fields.has('nature') ? material.nature : undefined,
    subjectivePower: fields.has('subjectivePower') ? material.subjectivePower : undefined,
    ifraLimit: fields.has('ifraLimit') ? material.ifraLimit : undefined,
    allergens: fields.has('allergens') ? material.allergens : undefined,
    waterBase: fields.has('waterBase') ? material.waterBase : undefined,
    descriptors: fields.has('facets') ? material.descriptors : {},
    stocks: fields.has('stocks') ? material.stocks : [],
    custom: Object.fromEntries(Object.entries(material.custom).filter(([id]) => fields.has(`custom:${id}`))),
  };
}

@Injectable()
export class MaterialsImportService {
  private readonly logger = new Logger(MaterialsImportService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly regulations: RegulationsService,
    // Optionnels : absents des tests unitaires.
    @Optional() private readonly embeddings?: EmbeddingsService,
    @Optional() private readonly ai?: AiService,
  ) {}

  /**
   * Preview (accept = null): where each column goes and, material by material, what
   * would change. Apply (accept given): writes only what the user validated.
   * `mapping` forces columns; in the preview, unknown columns are suggested by the AI.
   */
  async import(
    teamId: string,
    fileName: string,
    buffer: Buffer,
    accept: ImportAcceptance | null,
    mapping: ColumnMapping = {},
    aliases: MaterialAliases = {},
  ): Promise<ImportReport> {
    const apply = accept !== null;
    const tables = await readTables(fileName, buffer);
    const customColumns: CustomColumn[] = await this.prisma.materialColumn.findMany({
      where: { teamId, kind: 'custom' },
      select: { id: true, label: true, description: true },
    });
    const descriptions = await this.prisma.materialColumn.findMany({
      where: { teamId, kind: 'field' },
      select: { field: true, description: true },
    });
    const options: ExtractOptions = { customColumns, mapping: { ...mapping } };
    let extracted = extractMaterials(tables, options);

    const aiAvailable = !!this.ai?.enabled();
    if (!apply && aiAvailable) {
      const unknown = extracted.sheets
        .flatMap((sheet) => sheet.columns)
        .filter((c) => c.target === 'ignore' && !(normalizeHeader(c.header) in mapping) && c.samples.length > 0);
      if (unknown.length > 0) {
        const suggestions = await this.suggest(unknown, customColumns, descriptions);
        if (suggestions.size > 0) {
          for (const [header, code] of suggestions) options.mapping![header] = code;
          options.suggested = new Set(suggestions.keys());
          extracted = extractMaterials(tables, options);
        }
      }
    }
    const { sheets, errors, materials } = extracted;

    const existing: ExistingMaterial[] = await this.prisma.material.findMany({
      where: { teamId },
      select: {
        id: true, name: true, mpNumber: true, casNumber: true, femaNumber: true, family: true, sensation: true, nature: true, subjectivePower: true,
        ifraCat4: true, allergens: true, adjacentNote: true, regulation: true, freeNote: true, visualAspect: true,
        flashPoint: true, physicochemicalState: true, waterBase: true, regulatory: true, descriptors: true,
        customFields: true,
        stocks: { select: { supplier: true, location: true, stockGrams: true, stockNote: true, pricePerKg: true, batchNumber: true } },
      },
    });
    const existingByName = new Map(existing.map((m) => [nameKey(m.name), m]));
    const existingById = new Map(existing.map((m) => [m.id, m]));
    const existingByNumber = new Map(
      existing.filter((m) => m.mpNumber).map((m) => [m.mpNumber!.trim().toLowerCase(), m]),
    );
    const customLabels = new Map(customColumns.map((c) => [c.id, c.label]));
    const aliasOf = new Map(Object.entries(aliases).map(([name, id]) => [nameKey(name), id]));
    /** Ours for a material of the file: confirmed alias, then same name. */
    const matchOf = (material: ImportedMaterial) => {
      const alias = aliasOf.get(nameKey(material.name));
      if (alias === 'new') return undefined;
      return (
        (alias ? existingById.get(alias.split(':')[0]) : undefined) ??
        // Same MP number: same material, even under another name.
        (material.text.mpNumber ? existingByNumber.get(material.text.mpNumber.trim().toLowerCase()) : undefined) ??
        existingByName.get(nameKey(material.name))
      );
    };
    const renames = (material: ImportedMaterial) => aliasOf.get(nameKey(material.name))?.endsWith(':rename') ?? false;

    const creates: ImportReport['creates'] = [];
    const changes: ImportChange[] = [];
    let unchanged = 0;
    for (const material of materials) {
      const match = matchOf(material);
      if (!match) {
        creates.push({ name: material.name, fields: fieldsOf(material, customLabels) });
        continue;
      }
      const diff = diffMaterial(material, match, customLabels);
      // Same material under another name, and the user keeps the file's name.
      if (renames(material) && material.name !== match.name) {
        diff.unshift({ materialId: match.id, name: match.name, field: 'name', label: 'Nom', current: match.name, incoming: material.name });
      }
      if (diff.length === 0) unchanged++;
      changes.push(...diff);
    }

    if (!apply) await this.findCandidates(teamId, creates, materials, existing, aliasOf);

    // Same column met in several sheets: shown once.
    const columns = new Map<string, ImportColumnReport>();
    for (const sheet of sheets) for (const c of sheet.columns) if (!columns.has(normalizeHeader(c.header))) columns.set(normalizeHeader(c.header), c);

    let done: ImportReport['done'];
    if (apply) {
      const createNames = new Set(accept.creates.map(nameKey));
      const fieldsByName = new Map<string, Set<string>>();
      for (const c of accept.changes) {
        fieldsByName.set(c.materialId, (fieldsByName.get(c.materialId) ?? new Set()).add(c.field));
      }
      done = { created: 0, updatedFields: 0 };
      for (const material of materials) {
        const match = matchOf(material);
        // Changes are named after our material; new ones after the file.
        const fields = match ? fieldsByName.get(match.id) : undefined;
        if (match ? !fields : !createNames.has(nameKey(material.name))) continue;
        try {
          if (match) {
            const skipped = await this.save(teamId, acceptedPart(material, fields!), match, fields!.has('name') ? material.name : undefined);
            if (skipped) errors.push({ ref: material.refs[0], message: skipped });
            done.updatedFields += fields!.size;
          } else {
            const skipped = await this.save(teamId, material, undefined);
            if (skipped) errors.push({ ref: material.refs[0], message: skipped });
            done.created++;
          }
        } catch (err) {
          errors.push({
            ref: material.refs[0],
            message: `« ${material.name} » n'a pas pu être enregistrée : ${err instanceof Error ? err.message : String(err)}`,
          });
        }
      }
      await this.regulations.sync(teamId);
      this.embeddings?.requestSync(teamId);
    }

    return {
      fileName,
      applied: apply,
      columns: [...columns.values()],
      skippedSheets: sheets.filter((s) => s.skippedReason).map((s) => ({ name: s.name, reason: s.skippedReason! })),
      creates,
      changes,
      unchanged,
      warnings: materials.filter((m) => m.warnings.length > 0).map((m) => ({ name: m.name, messages: m.warnings })),
      errors,
      ...(done ? { done } : {}),
      aiAvailable,
    };
  }

  /**
   * For each new material, one of ours that is probably the same: same CAS, very
   * close name, or very close in the vector index while the name still looks alike.
   * A material the user already answered for (aliases) is not proposed again.
   */
  private async findCandidates(
    teamId: string,
    creates: ImportReport['creates'],
    materials: ImportedMaterial[],
    existing: { id: string; name: string; casNumber: string | null }[],
    aliasOf: Map<string, string>,
  ) {
    const byName = new Map(materials.map((m) => [nameKey(m.name), m]));
    const taken = new Set<string>();
    const pending: ImportReport['creates'] = [];
    for (const create of creates) {
      if (aliasOf.get(nameKey(create.name)) === 'new') continue;
      const material = byName.get(nameKey(create.name))!;
      const found = bestMatch({ name: create.name, casNumber: material.text.casNumber }, existing);
      if (found && !taken.has(found.candidate.id)) {
        taken.add(found.candidate.id);
        create.candidate = { id: found.candidate.id, name: found.candidate.name, reason: found.reason };
      } else {
        pending.push(create);
      }
    }
    if (!this.embeddings?.enabled || pending.length === 0 || pending.length > MAX_MEANING_LOOKUPS) return;
    const names = new Map(existing.map((m) => [m.id, m.name]));
    for (const create of pending) {
      const material = byName.get(nameKey(create.name))!;
      const query = [create.name, material.text.casNumber, material.text.sensation].filter(Boolean).join(' · ');
      try {
        const hits = await this.embeddings.search(teamId, query, ['material'], 3);
        const hit = hits.find((h) => {
          const name = names.get(h.sourceId);
          return (
            name &&
            !taken.has(h.sourceId) &&
            h.score >= MEANING_THRESHOLD &&
            sameNumbers(create.name, name) &&
            nameSimilarity(create.name, name) >= MEANING_NAME_MIN
          );
        });
        if (hit) {
          taken.add(hit.sourceId);
          create.candidate = { id: hit.sourceId, name: names.get(hit.sourceId)!, reason: 'meaning' };
        }
      } catch (err) {
        this.logger.warn(`Rapprochement par le sens impossible : ${err instanceof Error ? err.message : err}`);
        return;
      }
    }
  }

  /** Asks the AI where the unknown columns go; any failure just leaves them ignored. */
  private async suggest(
    columns: { header: string; samples: string[] }[],
    customColumns: CustomColumn[],
    fieldDescriptions: { field: string | null; description: string | null }[],
  ): Promise<Map<string, string>> {
    const targets = [
      ...IMPORT_FIELDS.filter((f) => f.key !== 'name').map((f) => ({
        code: `field:${f.key}`,
        label: f.label,
        description: [f.hint, fieldDescriptions.find((d) => d.field && d.description && d.field === f.key)?.description]
          .filter(Boolean)
          .join(' · ') || null,
      })),
      ...customColumns.map((c) => ({ code: `custom:${c.id}`, label: c.label, description: c.description })),
    ];
    try {
      const answer = await this.ai!.suggestImportColumns(columns, targets);
      const valid = new Set(targets.map((t) => t.code));
      return new Map(
        answer
          .filter((a) => a.target && valid.has(a.target))
          .map((a) => [normalizeHeader(a.header), a.target!] as [string, string]),
      );
    } catch (err) {
      this.logger.warn(`Suggestion IA des colonnes impossible : ${err instanceof Error ? err.message : err}`);
      return new Map();
    }
  }

  private async save(
    teamId: string,
    material: ImportedMaterial,
    match: { id: string; descriptors: unknown; regulatory: unknown; customFields: unknown } | undefined,
    rename?: string,
  ): Promise<string | null> {
    let skipped: string | null = null;
    const regulatory: Record<string, unknown> = { ...((match?.regulatory as object | null) ?? {}) };
    if (material.ifraLimit) regulatory.ifraLimit = material.ifraLimit;
    if (material.allergens) {
      regulatory.allergens = material.allergens;
      regulatory.isAllergen = material.allergens.length > 0;
    }
    const hasRegulatory = Object.keys(regulatory).length > 0;
    const hasCustom = Object.keys(material.custom).length > 0;

    // An MP number already given to another material is left out, not an error.
    const text = { ...material.text };
    if (text.mpNumber) {
      const owner = await this.prisma.material.findFirst({
        where: { teamId, mpNumber: text.mpNumber, ...(match ? { id: { not: match.id } } : {}) },
        select: { name: true },
      });
      if (owner) {
        delete text.mpNumber;
        skipped = `N° MP ${material.text.mpNumber} déjà utilisé par « ${owner.name} » : numéro non repris pour « ${material.name} ».`;
      }
    }

    // Fields missing from the file never erase what is already known.
    const data = {
      ...text,
      ...(material.nature ? { nature: material.nature } : {}),
      ...(material.subjectivePower !== undefined ? { subjectivePower: material.subjectivePower } : {}),
      ...(material.waterBase !== undefined ? { waterBase: material.waterBase } : {}),
      ...(hasRegulatory && (material.ifraLimit || material.allergens)
        ? { regulatory: regulatory as Prisma.InputJsonValue }
        : {}),
      ...(hasCustom
        ? { customFields: { ...((match?.customFields as Record<string, string> | null) ?? {}), ...material.custom } }
        : {}),
    };

    const stocks = material.stocks.map((stock) => ({
      label: material.name,
      ...stock,
      source: IMPORT_SOURCE,
    }));

    if (match) {
      const descriptors = { ...((match.descriptors as Record<string, number>) ?? {}), ...material.descriptors };
      await this.prisma.$transaction([
        this.prisma.material.update({
          where: { id: match.id },
          data: { ...data, descriptors, ...(rename ? { name: rename } : {}) },
        }),
        // Stock change validated in the preview: the file's stock replaces ours.
        ...(stocks.length > 0
          ? [
              this.prisma.materialStock.deleteMany({ where: { materialId: match.id } }),
              this.prisma.materialStock.createMany({
                data: stocks.map((stock) => ({ ...stock, materialId: match.id })),
              }),
            ]
          : []),
      ]);
    } else {
      await this.prisma.material.create({
        data: {
          ...data,
          teamId,
          name: material.name,
          source: IMPORT_SOURCE,
          descriptors: material.descriptors,
          stocks: { create: stocks },
        },
      });
    }
    return skipped;
  }
}
