// Sentry : chargé avant l'application (`node --import ./dist/instrument.js`) pour instrumenter
// NestJS, HTTP et Prisma. Erreurs, traces, logs et crons passent par Sentry. Inactif sans SENTRY_DSN.
import 'dotenv/config';
import * as Sentry from '@sentry/nestjs';

if (process.env.SENTRY_DSN) {
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.SENTRY_ENVIRONMENT || process.env.RAILWAY_ENVIRONMENT_NAME || process.env.NODE_ENV || 'development',
    release: process.env.SENTRY_RELEASE || process.env.RAILWAY_GIT_COMMIT_SHA,
    // Échantillonnage des traces ; les erreurs restent envoyées à 100 %.
    tracesSampleRate: Number(process.env.SENTRY_TRACES_SAMPLE_RATE ?? 0.2),
    integrations: [Sentry.prismaIntegration(), Sentry.consoleLoggingIntegration({ levels: ['warn', 'error'] })],
  });
}
