import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { SentryGlobalFilter, SentryModule } from '@sentry/nestjs/setup';
import { AppController } from './app.controller.js';
import { AppService } from './app.service.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { MaterialsModule } from './materials/materials.module.js';
import { FormulasModule } from './formulas/formulas.module.js';
import { ClientsModule } from './clients/clients.module.js';
import { ProjectsModule } from './projects/projects.module.js';
import { AiModule } from './ai/ai.module.js';
import { DashboardModule } from './dashboard/dashboard.module.js';
import { AuthModule } from './auth/auth.module.js';
import { TeamsModule } from './teams/teams.module.js';
import { RegulationsModule } from './regulations/regulations.module.js';
import { StabilityModule } from './stability/stability.module.js';
import { LibraryModule } from './library/library.module.js';
import { ScheduleModule } from '@nestjs/schedule';
import { MailModule } from './mail/mail.module.js';
import { EmbeddingsModule } from './embeddings/embeddings.module.js';
import { ApiKeysModule } from './api-keys/api-keys.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { FormulationRequestsModule } from './formulation-requests/formulation-requests.module.js';
import { MaterialColumnsModule } from './material-columns/material-columns.module.js';
import { ExternalContactsModule } from './external-contacts/external-contacts.module.js';

@Module({
  imports: [SentryModule.forRoot(), ScheduleModule.forRoot(), MailModule, PrismaModule, EmbeddingsModule, MaterialsModule, FormulasModule, ClientsModule, ProjectsModule, AiModule, DashboardModule, AuthModule, TeamsModule, RegulationsModule, StabilityModule, LibraryModule, ApiKeysModule, FormulationRequestsModule, NotificationsModule, MaterialColumnsModule, ExternalContactsModule],
  controllers: [AppController],
  // Capture dans Sentry toute exception non gérée par un filtre plus spécifique.
  providers: [{ provide: APP_FILTER, useClass: SentryGlobalFilter }, AppService],
})
export class AppModule {}
