import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { CurrentUser, type AuthUser } from '../auth/auth-user.js';
import { MaterialsService } from './materials.service.js';
import { EmbeddingsService } from '../embeddings/embeddings.service.js';
import { MaterialsImportService, type ImportAcceptance } from './import/materials-import.service.js';
import { MAX_IMPORT_BYTES, importFormat } from './import/import-format.js';
import { buildMaterialsCsv, buildMaterialsWorkbook } from './import/materials-export.js';
import { MaterialsShareService } from './materials-share.service.js';
import { MAX_SHARED_FILE_BYTES, parseStringList } from '../mail/share-file.js';

interface UploadedImportFile {
  originalname: string;
  buffer: Buffer;
}
import { UpdateMaterialDto } from './dto/update-material.dto.js';
import { CreateMinimalMaterialsDto } from './dto/create-minimal-materials.dto.js';
import {
  CreateMaterialStockDto,
  UpdateMaterialStockDto,
} from './dto/material-stock.dto.js';

@Controller('materials')
export class MaterialsController {
  constructor(
    private readonly materialsService: MaterialsService,
    private readonly importService: MaterialsImportService,
    private readonly share: MaterialsShareService,
    private readonly embeddings: EmbeddingsService,
  ) {}

  @Get('import/format')
  importFormat() {
    return importFormat();
  }

  /** Previews the file's materials; with ?apply=true, also creates or updates them. */
  @Post('import')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_IMPORT_BYTES } }))
  importFile(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: UploadedImportFile | undefined,
    @Query('apply') apply?: string,
    @Body('mapping') mappingJson?: string,
    @Body('accept') acceptJson?: string,
    @Body('aliases') aliasesJson?: string,
  ) {
    if (!file) throw new BadRequestException('Aucun fichier reçu.');
    let mapping: Record<string, string> = {};
    if (mappingJson) {
      try {
        const parsed: unknown = JSON.parse(mappingJson);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          mapping = Object.fromEntries(
            Object.entries(parsed).filter((e): e is [string, string] => typeof e[1] === 'string'),
          );
        }
      } catch {
        throw new BadRequestException('Correspondance des colonnes illisible.');
      }
    }
    // Multer reads the file name as latin1; browsers send it as UTF-8.
    const fileName = Buffer.from(file.originalname, 'latin1').toString('utf8');
    let accept: ImportAcceptance | null = null;
    if (apply === 'true') {
      try {
        const parsed = JSON.parse(acceptJson ?? '{}') as Partial<ImportAcceptance>;
        accept = {
          creates: Array.isArray(parsed.creates) ? parsed.creates.filter((n): n is string => typeof n === 'string') : [],
          changes: Array.isArray(parsed.changes)
            ? parsed.changes.filter((c): c is { materialId: string; field: string } => typeof c?.materialId === 'string' && typeof c?.field === 'string')
            : [],
        };
      } catch {
        throw new BadRequestException('Validation illisible.');
      }
    }
    let aliases: Record<string, string> = {};
    if (aliasesJson) {
      try {
        const parsed: unknown = JSON.parse(aliasesJson);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          aliases = Object.fromEntries(Object.entries(parsed).filter((e): e is [string, string] => typeof e[1] === 'string'));
        }
      } catch {
        throw new BadRequestException('Rapprochements illisibles.');
      }
    }
    return this.importService.import(user.teamId, fileName, file.buffer, accept, mapping, aliases);
  }

  /**
   * Export of the chosen materials (all when `ids` is empty), with the chosen columns, one material per row.
   * format : xlsx (default, re-importable), csv, or table (JSON, for the PDF made by the dashboard).
   */
  @Post('export')
  async exportFile(
    @CurrentUser() user: AuthUser,
    @Body() body: { ids?: unknown; columns?: unknown; format?: unknown },
    @Res() res: Response,
  ) {
    const ids = Array.isArray(body?.ids) ? body.ids.filter((v): v is string => typeof v === 'string') : [];
    const columns = Array.isArray(body?.columns) ? body.columns.filter((v): v is string => typeof v === 'string').slice(0, 200) : [];
    const table = await this.materialsService.exportTable(user.teamId, ids, columns);
    if (body?.format === 'table') {
      res.json(table);
      return;
    }
    if (body?.format === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="matieres-premieres.csv"');
      res.send(buildMaterialsCsv(table));
      return;
    }
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="matieres-premieres.xlsx"');
    res.send(await buildMaterialsWorkbook(table));
  }

  /** Envoi par email d'un export (PDF, CSV ou Excel) généré par le dashboard. */
  @Post('send-file')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_SHARED_FILE_BYTES } }))
  sendFile(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: { buffer: Buffer; originalname: string } | undefined,
    @Body('materialIds') materialIdsJson?: string,
    @Body('userIds') userIdsJson?: string,
    @Body('emails') emailsJson?: string,
    @Body('message') message?: string,
  ) {
    if (!file) throw new BadRequestException('Aucun fichier reçu.');
    return this.share.sendFile(user, parseStringList(materialIdsJson), parseStringList(userIdsJson), parseStringList(emailsJson), file, message);
  }

  /** Crée des MP avec leur nom seul ; une MP du même nom déjà présente est réutilisée. */
  @Post('minimal')
  createMinimal(@CurrentUser() user: AuthUser, @Body() dto: CreateMinimalMaterialsDto) {
    return this.materialsService.createMinimal(user.teamId, dto.materials);
  }

  /**
   * Recherche par le sens (« un boisé crémeux, alternative au santal ») : identifiants des MP
   * du labo les plus proches, avec leur score de similarité (0 à 1), les plus proches d'abord.
   */
  @Get('semantic-search')
  async semanticSearch(@CurrentUser() user: AuthUser, @Query('q') q?: string, @Query('limit') limit?: string) {
    const query = q?.trim() ?? '';
    if (!query) return [];
    if (query.length > 500) throw new BadRequestException('Recherche trop longue (500 caractères maximum).');
    const max = Math.min(Math.max(Number(limit) || 30, 1), 100);
    const hits = await this.embeddings.search(user.teamId, query, ['material'], max);
    return hits.map((h) => ({ id: h.sourceId, score: Math.round(h.score * 1000) / 1000 }));
  }

  @Get()
  findAll(@CurrentUser() user: AuthUser, @Query('search') search?: string) {
    return this.materialsService.findAll(user.teamId, search);
  }

  @Get(':id')
  findOne(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.materialsService.findOne(user.teamId, id);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateMaterialDto,
  ) {
    return this.materialsService.update(user.teamId, id, dto);
  }

  @Post(':id/stocks')
  createStock(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: CreateMaterialStockDto,
  ) {
    return this.materialsService.createStock(user.teamId, id, dto);
  }

  @Patch(':id/stocks/:stockId')
  updateStock(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('stockId', ParseIntPipe) stockId: number,
    @Body() dto: UpdateMaterialStockDto,
  ) {
    return this.materialsService.updateStock(user.teamId, id, stockId, dto);
  }

  @Delete(':id/stocks/:stockId')
  deleteStock(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('stockId', ParseIntPipe) stockId: number,
  ) {
    return this.materialsService.deleteStock(user.teamId, id, stockId);
  }
}
