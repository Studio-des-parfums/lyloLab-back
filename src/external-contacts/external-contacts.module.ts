import { Module } from '@nestjs/common';
import { ExternalContactsController } from './external-contacts.controller.js';
import { ExternalContactsService } from './external-contacts.service.js';

@Module({
  controllers: [ExternalContactsController],
  providers: [ExternalContactsService],
})
export class ExternalContactsModule {}
