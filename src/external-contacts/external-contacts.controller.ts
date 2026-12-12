import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../auth/auth-user.js';
import { CreateExternalContactDto, UpdateExternalContactDto } from './external-contacts.dto.js';
import { ExternalContactsService } from './external-contacts.service.js';

/** Répertoire personnel de destinataires externes : chaque route ne touche que les contacts de la personne connectée. */
@Controller('external-contacts')
export class ExternalContactsController {
  constructor(private readonly contacts: ExternalContactsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser) {
    return this.contacts.list(user.id);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateExternalContactDto) {
    return this.contacts.create(user.id, dto);
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateExternalContactDto) {
    return this.contacts.update(user.id, id, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.contacts.remove(user.id, id);
  }
}
