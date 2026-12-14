import ExcelJS from 'exceljs';
import { readTables } from './file-readers.js';
import { diffMaterial, extractMaterials } from './materials-import.service.js';
import { IMPORT_FIELDS, columnTarget } from './import-format.js';
import { FACETS } from '../../ai/formula-changes.js';

async function extract(fileName: string, content: Buffer | string) {
  const buffer = typeof content === 'string' ? Buffer.from(content, 'utf8') : content;
  return extractMaterials(await readTables(fileName, buffer));
}

describe('material import', () => {
  it('reads an Excel sheet with a title row, percentage cells and facets', async () => {
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Inventaire');
    sheet.addRow(['Inventaire labo 2026']);
    sheet.addRow(['Matière première', 'N° CAS', 'Limite IFRA Cat.4', 'Floral', 'Boisé', 'Stock', 'Colonne inconnue']);
    sheet.addRow(['Linalol', '78-70-6', 0.006, 7, 1, '1,5 kg', 'x']);
    sheet.getCell('C3').numFmt = '0.0%';
    sheet.addRow([]);
    sheet.addRow(['Hédione', '24851-98-7', 'Aucune limite', 12, null, 250]);
    const buffer = Buffer.from(await workbook.xlsx.writeBuffer());

    const { sheets, materials } = await extract('stock.xlsx', buffer);
    expect(sheets[0]).toMatchObject({ name: 'Inventaire', headerRow: 2, materialRows: 2 });
    expect(sheets[0].columns.find((c) => c.header === 'Colonne inconnue')?.label).toBeNull();

    const [linalol, hedione] = materials;
    expect(linalol).toMatchObject({
      name: 'Linalol',
      text: { casNumber: '78-70-6' },
      ifraLimit: '0,6 %',
      descriptors: { Floral: 7, Boisé: 1 },
    });
    expect(linalol.stocks[0].stockGrams).toBe(1500);
    expect(hedione.ifraLimit).toBe('Aucune limite');
    expect(hedione.descriptors.Floral).toBe(9);
    expect(hedione.warnings[0]).toContain('ramené entre 0 et 9');
  });

  it('reads a Windows-1252 CSV with semicolons, quotes and merged duplicates', async () => {
    const csv =
      'Nom;Fournisseur;Emplacement;Stock;Note libre;Water base\r\n' +
      'Coumarine;"MPE; Paris";A1;100;"Cristaux\nblancs";oui\r\n' +
      'coumarine;BLH;B2;"2*500g";;peut-être\r\n' +
      ';;;;;\r\n' +
      ';Orphelin;C3;;;\r\n';
    const { materials, errors } = await extract('mp.csv', Buffer.from(csv, 'latin1'));

    expect(materials).toHaveLength(1);
    const [coumarine] = materials;
    expect(coumarine.text.freeNote).toBe('Cristaux blancs');
    expect(coumarine.waterBase).toBe(true);
    expect(coumarine.stocks).toEqual([
      { supplier: 'MPE; Paris', location: 'A1', stockGrams: 100, stockNote: null, pricePerKg: null, batchNumber: null },
      { supplier: 'BLH', location: 'B2', stockGrams: null, stockNote: '2*500g', pricePerKg: null, batchNumber: null },
    ]);
    expect(coumarine.warnings.some((w) => w.includes('2 fois'))).toBe(true);
    expect(coumarine.warnings.some((w) => w.includes('Water base'))).toBe(true);
    expect(errors).toEqual([{ ref: 'Ligne 5', message: 'Ligne ignorée : le nom de la matière est vide.' }]);
  });

  it('reads JSON lists with nested descriptors', async () => {
    const json = JSON.stringify({
      materials: [
        { name: 'Vanilline', nature: 'Synthétique', descriptors: { Gourmand: 8 }, allergens: ['Coumarin'] },
        { name: 'Bergamote', nature: 'bof' },
      ],
    });
    const { materials } = await extract('export.json', json);
    expect(materials[0]).toMatchObject({
      nature: 'synthetic',
      descriptors: { Gourmand: 8 },
      allergens: ['Coumarin'],
    });
    expect(materials[1].nature).toBeUndefined();
    expect(materials[1].warnings[0]).toContain('Nature « bof »');
  });

  it('recognises every header of the downloadable template (field labels and facets)', () => {
    for (const field of IMPORT_FIELDS) {
      expect(columnTarget(field.label)).toEqual({ kind: 'field', key: field.key });
    }
    for (const facet of FACETS) {
      expect(columnTarget(facet)).toEqual({ kind: 'facet', facet });
    }
  });

  it('rejects unsupported formats with a helpful message', async () => {
    await expect(extract('vieux.xls', 'x')).rejects.toThrow('.xlsx');
    await expect(extract('notes.pdf', 'x')).rejects.toThrow('Formats acceptés');
  });

  it("fills the team's free columns, by their name or by the chosen mapping", async () => {
    const csv = 'Nom;Prix;Tarif fournisseur;Divers\nLinalol;12 €/kg;10;x\n';
    const customColumns = [
      { id: 'col-prix', label: 'Prix', description: 'Prix au kilo' },
      { id: 'col-tarif', label: 'Tarif', description: null },
    ];
    const byName = extractMaterials(await readTables('m.csv', Buffer.from(csv)), { customColumns });
    expect(byName.materials[0].custom).toEqual({ 'col-prix': '12 €/kg' });
    expect(byName.sheets[0].columns.find((c) => c.header === 'Prix')).toMatchObject({ target: 'custom:col-prix', label: 'Prix' });
    expect(byName.sheets[0].columns.find((c) => c.header === 'Tarif fournisseur')).toMatchObject({ target: 'ignore', samples: ['10'] });

    const mapped = extractMaterials(await readTables('m.csv', Buffer.from(csv)), {
      customColumns,
      mapping: { 'tarif fournisseur': 'custom:col-tarif', prix: 'ignore', divers: 'custom:unknown' },
      suggested: new Set(['tarif fournisseur']),
    });
    expect(mapped.materials[0].custom).toEqual({ 'col-tarif': '10' });
    expect(mapped.sheets[0].columns.find((c) => c.header === 'Tarif fournisseur')?.suggestedBy).toBe('ai');
    expect(mapped.sheets[0].columns.find((c) => c.header === 'Divers')?.target).toBe('ignore');
  });

  it('exports CSV with one material per row, French decimals and quoted cells', async () => {
    const { buildMaterialsCsv } = await import('./materials-export.js');
    const csv = buildMaterialsCsv({
      columns: [{ header: 'Nom', width: 32 }, { header: 'Prix', width: 18 }],
      rows: [['Linalol; pur', 84.5], ['Iso E', '']],
    }).toString('utf8');
    expect(csv).toBe('\uFEFFNom;Prix\r\n"Linalol; pur";84,5\r\nIso E;');
  });

  it('reads back its own export: facets and stocks one per line in a cell', async () => {
    const { buildMaterialsTable, buildMaterialsWorkbook } = await import('./materials-export.js');
    const buffer = await buildMaterialsWorkbook(buildMaterialsTable(
      [
        {
          name: 'Linalol', casNumber: '78-70-6', family: null, nature: 'synthetic', sensation: null, subjectivePower: null,
          ifraCat4: null, allergens: null, regulatory: null, adjacentNote: null, regulation: null, freeNote: null,
          visualAspect: null, flashPoint: null, physicochemicalState: null, waterBase: null,
          descriptors: { Floral: 7, Boisé: 2, Vert: 0 }, customFields: { 'col-prix': '12 €' },
          stocks: [
            { supplier: 'MPE', location: 'A1', stockGrams: 250, stockNote: null, pricePerKg: 84.5, batchNumber: 'L2301' },
            { supplier: 'Bulkaroma', location: 'B2', stockGrams: null, stockNote: 'Vide', pricePerKg: null, batchNumber: null },
          ],
        },
      ],
      ['field:casNumber', 'field:nature', 'facets', 'field:supplier', 'field:location', 'field:stock', 'field:pricePerKg', 'field:batchNumber', 'custom:col-prix'],
      new Map([['col-prix', 'Prix']]),
    ));
    const { materials } = extractMaterials(await readTables('export.xlsx', buffer), {
      customColumns: [{ id: 'col-prix', label: 'Prix', description: null }],
    });
    expect(materials[0]).toMatchObject({
      name: 'Linalol',
      nature: 'synthetic',
      descriptors: { Floral: 7, Boisé: 2 },
      custom: { 'col-prix': '12 €' },
      stocks: [
        { supplier: 'MPE', location: 'A1', stockGrams: 250, stockNote: null, pricePerKg: 84.5, batchNumber: 'L2301' },
        { supplier: 'Bulkaroma', location: 'B2', stockGrams: null, stockNote: 'Vide', pricePerKg: null, batchNumber: null },
      ],
    });
  });

  it('reads stock price (€/kg) and batch number, one per stock', async () => {
    const csv = 'Nom;Fournisseur;Prix (€/kg);N° de lot\nLinalol;MPE;"12,50 €/kg";L-01\n';
    const { materials } = extractMaterials(await readTables('m.csv', Buffer.from(csv)), {});
    expect(materials[0].stocks).toEqual([
      { supplier: 'MPE', location: null, stockGrams: null, stockNote: null, pricePerKg: 12.5, batchNumber: 'L-01' },
    ]);
  });

  it('lists only what differs between the file and the material we have', async () => {
    const csv = 'Nom;N° CAS;Nature;Prix;Fournisseur;Stock\nLinalol;78-70-6;Synthétique;12 €;MPE;300\n';
    const { materials } = extractMaterials(await readTables('m.csv', Buffer.from(csv)), {
      customColumns: [{ id: 'col-prix', label: 'Prix', description: null }],
    });
    const changes = diffMaterial(
      materials[0],
      {
        id: 'm1', name: 'Linalol', casNumber: '78-70-6', family: null, sensation: null, nature: 'synthetic',
        subjectivePower: null, ifraCat4: null, allergens: null, adjacentNote: null, regulation: null, freeNote: null,
        visualAspect: null, flashPoint: null, physicochemicalState: null, waterBase: null, regulatory: null,
        descriptors: {}, customFields: {},
        stocks: [{ supplier: 'MPE', location: null, stockGrams: 250, stockNote: null, pricePerKg: null, batchNumber: null }],
      },
      new Map([['col-prix', 'Prix']]),
    );
    expect(changes).toEqual([
      { materialId: 'm1', name: 'Linalol', field: 'stocks', label: 'Stock', current: 'MPE · 250 g', incoming: 'MPE · 300 g' },
      { materialId: 'm1', name: 'Linalol', field: 'custom:col-prix', label: 'Prix', current: null, incoming: '12 €' },
    ]);
  });
});
