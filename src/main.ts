import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module.js';
import { SentryConsoleLogger } from './common/sentry-logger.js';
import { assertAuthConfigured } from './auth/sdp-session.js';
import { applyMigrations, loadMigrations, prismaMigrationConnection } from './migrations/migrations.js';
import { PrismaService } from './prisma/prisma.service.js';
import { syncOfficialRegulations } from './regulations/regulation-sync.js';

async function bootstrap() {
  assertAuthConfigured();
  const app = await NestFactory.create(AppModule, { logger: new SentryConsoleLogger() });
  // Schéma à jour avant d'accepter des requêtes.
  const applied = await applyMigrations(prismaMigrationConnection(app.get(PrismaService)), loadMigrations());
  if (applied.length > 0) console.log(`Migrations appliquées : ${applied.join(', ')}`);
  // Nouveaux Standards IFRA chargés : on rattache tout de suite les matières de chaque équipe.
  if (applied.some((name) => /_ifra_\d+_standards$/.test(name))) {
    const prisma = app.get(PrismaService);
    for (const team of await prisma.team.findMany({ select: { id: true } })) {
      await syncOfficialRegulations(prisma, team.id);
    }
    console.log('Réglementations officielles resynchronisées (Standards IFRA).');
  }
  app.enableCors();
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
