import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../auth/auth-user.js';
import { FormulasService } from './formulas.service.js';
import { CreateFormulaDto } from './dto/create-formula.dto.js';
import { UpdateFormulaStatusDto } from './dto/update-formula-status.dto.js';
import { UpdateSharingDto } from './dto/update-sharing.dto.js';
import type { FormulaScope } from './formula-access.js';

const SCOPES: FormulaScope[] = ['mine', 'shared', 'team', 'all'];

@Controller('formulas')
export class FormulasController {
  constructor(private readonly formulasService: FormulasService) {}

  @Get()
  findAll(
    @CurrentUser() user: AuthUser,
    @Query('status') status?: 'draft' | 'completed',
    @Query('projectId') projectId?: string,
    @Query('scope') scope?: string,
  ) {
    const validScope = SCOPES.find((s) => s === scope) ?? 'all';
    return this.formulasService.findAll(user, status, projectId, validScope);
  }

  /** Membres du labo, pour la fenêtre de partage. Déclarée avant ':id'. */
  @Get('share-members')
  shareMembers(@CurrentUser() user: AuthUser) {
    return this.formulasService.shareableMembers(user);
  }

  @Get(':id')
  findOne(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.formulasService.findOne(user, id);
  }

  @Put(':id/sharing')
  updateSharing(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateSharingDto,
  ) {
    return this.formulasService.updateSharing(user, id, dto);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateFormulaDto) {
    return this.formulasService.create(user, dto);
  }

  @Put(':id')
  update(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: CreateFormulaDto,
  ) {
    return this.formulasService.update(user, id, dto);
  }

  @Patch(':id/status')
  updateStatus(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: UpdateFormulaStatusDto,
  ) {
    return this.formulasService.updateStatus(user, id, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.formulasService.remove(user, id);
  }

  /** Supprime toute la formule (toutes ses versions) pour tout le monde. */
  @Delete(':id/lineage')
  removeLineage(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.formulasService.removeLineage(user, id);
  }

  /** Retire la formule de mes listes ; les autres la voient toujours. */
  @Post(':id/hide')
  hideForMe(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.formulasService.hideForMe(user, id);
  }

  @Post(':id/convert-to-material')
  convertToMaterial(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.formulasService.convertToMaterial(user, id);
  }
}
