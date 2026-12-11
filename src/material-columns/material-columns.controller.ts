import { Body, Controller, Delete, Get, Param, Patch, Post, Put } from '@nestjs/common';
import { CurrentUser, assertAdmin, type AuthUser } from '../auth/auth-user.js';
import { MaterialColumnsService } from './material-columns.service.js';
import {
  CreateMaterialColumnDto,
  MATERIAL_COLUMN_FIELDS,
  ReorderMaterialColumnsDto,
  UpdateMaterialColumnDto,
} from './material-columns.dto.js';

/** Columns of the raw-materials table: everyone reads them, only an admin changes them. */
@Controller('material-columns')
export class MaterialColumnsController {
  constructor(private readonly columns: MaterialColumnsService) {}

  @Get()
  async list(@CurrentUser() user: AuthUser) {
    return { columns: await this.columns.list(user.teamId), fields: MATERIAL_COLUMN_FIELDS };
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateMaterialColumnDto) {
    assertAdmin(user);
    return this.columns.create(user.teamId, dto);
  }

  @Put('order')
  reorder(@CurrentUser() user: AuthUser, @Body() dto: ReorderMaterialColumnsDto) {
    assertAdmin(user);
    return this.columns.reorder(user.teamId, dto.ids);
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateMaterialColumnDto) {
    assertAdmin(user);
    return this.columns.update(user.teamId, id, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    assertAdmin(user);
    return this.columns.remove(user.teamId, id);
  }
}
