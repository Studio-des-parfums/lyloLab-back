import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AuthUser } from '../auth/auth-user.js';
import { visibleFormulaWhere } from '../formulas/formula-access.js';
import { parseIfraLimitPercent } from '../formulas/ifra-limit.js';
import { sanitizeWidgets, type DashboardWidget } from './dashboard-layout.js';
import { PAGE_LAYOUTS } from './page-layout.js';

const DAY_MS = 24 * 60 * 60 * 1000;
// Formulas ending within this many days show up in the deadlines block.
const DEADLINE_HORIZON_DAYS = 30;
// Most lab bottles hold a few grams (median ≈ 7 g), so "low" is under 10 g.
const LOW_STOCK_GRAMS = 10;
const RECENT_DRAFTS_LIMIT = 6;
const STOCK_ALERTS_LIMIT = 10;
const TOP_MATERIALS_LIMIT = 10;
const REGULATORY_LIMIT = 8;
// Line quantities are rounded percentages: within this margin a line sits at its IFRA limit.
const AT_LIMIT_TOLERANCE = 0.01;
const EMPTY_STOCK_PATTERN = /vide/i;

type StockLevel = 'out' | 'low' | 'missing' | 'ok';

interface ClientNameFields {
  company: string | null;
  contactFirstName: string | null;
  contactLastName: string | null;
}

/** Same rule as getClientDisplayName in the frontend. */
function clientDisplayName(client: ClientNameFields): string {
  if (client.company) return client.company;
  const contactName = `${client.contactFirstName ?? ''} ${client.contactLastName ?? ''}`.trim();
  return contactName || 'Client sans nom';
}

function stockLevelOf(stocks: { stockGrams: number | null; stockNote: string | null }[]): {
  level: StockLevel;
  grams: number | null;
} {
  if (stocks.length === 0) return { level: 'missing', grams: null };
  const known = stocks.map((s) => s.stockGrams).filter((g): g is number => g !== null);
  const grams = known.length > 0 ? known.reduce((a, b) => a + b, 0) : null;
  if (grams !== null && grams > 0) {
    return { level: grams < LOW_STOCK_GRAMS ? 'low' : 'ok', grams };
  }
  const markedEmpty = stocks.some((s) => s.stockNote && EMPTY_STOCK_PATTERN.test(s.stockNote));
  // A free-text note such as "2*500g" means stock is there, just not counted.
  const hasOtherNote = stocks.some((s) => s.stockNote && !EMPTY_STOCK_PATTERN.test(s.stockNote));
  if (grams === 0 || markedEmpty) return { level: hasOtherNote ? 'ok' : 'out', grams: grams ?? 0 };
  return { level: 'ok', grams };
}

/**
 * Line quantities as % of the formula. Formulas made in the builder already
 * sum to 100, but imported accords store parts (e.g. a 724-part Tubéreuse).
 */
function linePercents(lines: { quantity: number }[]): number[] {
  const total = lines.reduce((sum, line) => sum + line.quantity, 0);
  return lines.map((line) => (total > 0 ? (line.quantity / total) * 100 : 0));
}

const distinct = (values: (string | null)[]) => [
  ...new Set(values.map((v) => v?.trim()).filter((v): v is string => Boolean(v))),
];

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getOverview(user: AuthUser) {
    const teamId = user.teamId;
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const horizon = new Date(startOfToday.getTime() + DEADLINE_HORIZON_DAYS * DAY_MS);

    const [formulas, projects, clientCount, materials] = await Promise.all([
      this.prisma.formula.findMany({
        where: visibleFormulaWhere(user),
        orderBy: { createdAt: 'desc' },
        include: {
          project: { include: { client: true } },
          createdBy: { select: { name: true } },
          lines: {
            include: {
              material: { select: { id: true, name: true, regulatory: true } },
            },
          },
        },
      }),
      this.prisma.project.findMany({
        where: { teamId },
        select: { id: true, formulas: { select: { status: true, finalVersionId: true } } },
      }),
      this.prisma.client.count({ where: { teamId } }),
      this.prisma.material.findMany({
        where: { teamId },
        select: {
          id: true,
          name: true,
          sourceFormulaId: true,
          stocks: { select: { stockGrams: true, stockNote: true, location: true, supplier: true } },
        },
      }),
    ]);

    // Formula-derived materials are made on demand, they never have stock.
    const stockById = new Map(
      materials
        .filter((m) => !m.sourceFormulaId)
        .map((m) => [m.id, { material: m, ...stockLevelOf(m.stocks) }]),
    );

    // 1. Key figures
    const kpis = {
      draftFormulas: formulas.filter((f) => f.status === 'draft').length,
      completedFormulas: formulas.filter((f) => f.status === 'completed').length,
      formulasThisMonth: formulas.filter((f) => f.createdAt >= startOfMonth).length,
      // Un projet est actif tant qu'une de ses formules n'a pas de version finale.
      activeProjects: projects.filter((p) => p.formulas.some((f) => !f.finalVersionId)).length,
      clients: clientCount,
      materials: materials.length,
      outOfStockMaterials: [...stockById.values()].filter((s) => s.level === 'out').length,
    };

    // 2. Deadlines: one per formula (all versions share the dates), due within the horizon,
    // or overdue without a final version yet.
    const lineages = new Map<string, typeof formulas>();
    for (const f of formulas) {
      const root = f.rootFormulaId ?? f.id;
      lineages.set(root, [...(lineages.get(root) ?? []), f]);
    }
    const deadlines = [...lineages.values()]
      .map((versions) => {
        const latest = versions.reduce((a, b) => (b.version > a.version ? b : a));
        return { latest, versions };
      })
      .filter(({ latest }) => latest.endDate && latest.endDate <= horizon)
      .map(({ latest, versions }) => ({
        formulaId: latest.id,
        formulaName: latest.name,
        projectId: latest.projectId,
        projectName: latest.project?.name ?? null,
        clientName: latest.project ? clientDisplayName(latest.project.client) : null,
        endDate: latest.endDate!.toISOString(),
        daysLeft: Math.round((latest.endDate!.getTime() - startOfToday.getTime()) / DAY_MS),
        versionCount: versions.length,
        hasFinal: !!latest.finalVersionId,
      }))
      .filter((d) => d.daysLeft >= 0 || !d.hasFinal)
      .sort((a, b) => a.daysLeft - b.daysLeft);

    // 3. Latest drafts (by creation date: formulas carry no modification date).
    const recentDrafts = formulas
      .filter((f) => f.status === 'draft')
      .slice(0, RECENT_DRAFTS_LIMIT)
      .map((f) => ({
        id: f.id,
        name: f.name,
        createdAt: f.createdAt.toISOString(),
        materialCount: f.lines.length,
        author: f.createdBy?.name ?? f.createdByName,
        projectId: f.project?.id ?? null,
        projectName: f.project?.name ?? null,
        clientName: f.project ? clientDisplayName(f.project.client) : null,
      }));

    // Usage of each material across formulas.
    const usage = new Map<string, { name: string; formulaIds: Set<string>; percents: number[] }>();
    for (const formula of formulas) {
      const percents = linePercents(formula.lines);
      formula.lines.forEach((line, i) => {
        const entry = usage.get(line.material.id) ?? {
          name: line.material.name,
          formulaIds: new Set<string>(),
          percents: [],
        };
        entry.formulaIds.add(formula.id);
        entry.percents.push(percents[i]);
        usage.set(line.material.id, entry);
      });
    }

    // 4. Stock alerts on materials actually used in formulas.
    const levelRank: Record<StockLevel, number> = { out: 0, low: 1, missing: 2, ok: 3 };
    const allStockAlerts = [...usage.entries()]
      .map(([materialId, use]) => ({ materialId, use, stock: stockById.get(materialId) }))
      .filter(({ stock }) => stock && stock.level !== 'ok')
      .map(({ materialId, use, stock }) => ({
        materialId,
        name: use.name,
        level: stock!.level as Exclude<StockLevel, 'ok'>,
        stockGrams: stock!.grams,
        locations: distinct(stock!.material.stocks.map((s) => s.location)),
        suppliers: distinct(stock!.material.stocks.map((s) => s.supplier)),
        formulaCount: use.formulaIds.size,
      }))
      .sort(
        (a, b) => levelRank[a.level] - levelRank[b.level] || b.formulaCount - a.formulaCount,
      );

    // 5. Most used materials.
    const topMaterials = [...usage.entries()]
      .map(([materialId, use]) => ({
        materialId,
        name: use.name,
        formulaCount: use.formulaIds.size,
        averagePercent: use.percents.reduce((a, b) => a + b, 0) / use.percents.length,
      }))
      .sort((a, b) => b.formulaCount - a.formulaCount || b.averagePercent - a.averagePercent)
      .slice(0, TOP_MATERIALS_LIMIT);

    // 6. Regulatory review: IFRA bans/excesses/caps and allergens shared by several materials.
    const allRegulatory = formulas
      .map((formula) => {
        const banned: string[] = [];
        const exceeded: string[] = [];
        const capped: string[] = [];
        const allergenOccurrences = new Map<string, number>();
        const percents = linePercents(formula.lines);

        formula.lines.forEach((line, i) => {
          const percent = percents[i];
          const regulatory = (line.material.regulatory ?? {}) as {
            ifraLimit?: string | number;
            allergens?: string[];
          };
          const limit = parseIfraLimitPercent(regulatory.ifraLimit);
          if (limit === 0 && percent > 0) banned.push(line.material.name);
          else if (limit !== null && percent > limit + AT_LIMIT_TOLERANCE) {
            exceeded.push(line.material.name);
          } else if (limit !== null && percent >= limit - AT_LIMIT_TOLERANCE) {
            capped.push(line.material.name);
          }
          for (const allergen of regulatory.allergens ?? []) {
            allergenOccurrences.set(allergen, (allergenOccurrences.get(allergen) ?? 0) + 1);
          }
        });

        const overlappingAllergens = [...allergenOccurrences]
          .filter(([, count]) => count >= 2)
          .map(([allergen]) => allergen);
        const level: 'violation' | 'warning' | null =
          banned.length > 0 || exceeded.length > 0
            ? 'violation'
            : capped.length > 0 || overlappingAllergens.length > 0
              ? 'warning'
              : null;

        return {
          formulaId: formula.id,
          name: formula.name,
          status: formula.status as 'draft' | 'completed',
          projectId: formula.project?.id ?? null,
          projectName: formula.project?.name ?? null,
          clientName: formula.project ? clientDisplayName(formula.project.client) : null,
          level,
          banned,
          exceeded,
          capped,
          overlappingAllergens,
        };
      })
      .filter((f) => f.level !== null)
      .sort((a, b) => (a.level === b.level ? 0 : a.level === 'violation' ? -1 : 1));

    return {
      kpis,
      deadlines,
      recentDrafts,
      stockAlerts: allStockAlerts.slice(0, STOCK_ALERTS_LIMIT),
      stockAlertTotal: allStockAlerts.length,
      lowStockGrams: LOW_STOCK_GRAMS,
      topMaterials,
      regulatory: allRegulatory.slice(0, REGULATORY_LIMIT),
      regulatoryTotal: allRegulatory.length,
    };
  }

  async getLayout(userId: string): Promise<{ widgets: DashboardWidget[] | null }> {
    const layout = await this.prisma.dashboardLayout.findUnique({ where: { userId } });
    return { widgets: layout ? sanitizeWidgets(layout.widgets as unknown[]) : null };
  }

  async saveLayout(userId: string, input: unknown[]): Promise<{ widgets: DashboardWidget[] }> {
    const widgets = sanitizeWidgets(input);
    await this.prisma.dashboardLayout.upsert({
      where: { userId },
      create: { userId, widgets: widgets as unknown as object[] },
      update: { widgets: widgets as unknown as object[] },
    });
    return { widgets };
  }

  /** Disposition d'une page pour l'utilisateur ; `layout: null` tant qu'il n'a rien personnalisé. */
  async getPageLayout(userId: string, page: string): Promise<{ layout: object | null }> {
    const sanitize = this.pageSanitizer(page);
    const row = await this.prisma.pageLayout.findUnique({ where: { userId_page: { userId, page } } });
    return { layout: row ? sanitize(row.data) : null };
  }

  async savePageLayout(userId: string, page: string, input: unknown): Promise<{ layout: object }> {
    const layout = this.pageSanitizer(page)(input);
    if (!layout) throw new BadRequestException('Disposition invalide.');
    await this.prisma.pageLayout.upsert({
      where: { userId_page: { userId, page } },
      create: { userId, page, data: layout },
      update: { data: layout },
    });
    return { layout };
  }

  private pageSanitizer(page: string) {
    const sanitize = PAGE_LAYOUTS[page];
    if (!sanitize) throw new NotFoundException(`Page "${page}" inconnue.`);
    return sanitize;
  }
}
