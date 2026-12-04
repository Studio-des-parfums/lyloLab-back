import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module.js';
import { assertAuthConfigured } from './auth/sdp-session.js';
import { applyMigrations, loadMigrations, prismaMigrationConnection } from './migrations/migrations.js';
import { PrismaService } from './prisma/prisma.service.js';

async function bootstrap() {
  assertAuthConfigured();
  const app = await NestFactory.create(AppModule);
  // Schéma à jour avant d'accepter des requêtes.
  const applied = await applyMigrations(prismaMigrationConnection(app.get(PrismaService)), loadMigrations());
  if (applied.length > 0) console.log(`Migrations appliquées : ${applied.join(', ')}`);
  app.enableCors();
  app.setGlobalPrefix('api');
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
