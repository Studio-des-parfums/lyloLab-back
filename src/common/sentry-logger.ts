import { ConsoleLogger } from '@nestjs/common';
import * as Sentry from '@sentry/nestjs';

// Le Logger NestJS écrit directement sur stdout, sans passer par console.* : Sentry ne le voit pas.
// Ce logger garde l'affichage habituel et transmet en plus les warn/error à Sentry Logs.
export class SentryConsoleLogger extends ConsoleLogger {
  warn(message: unknown, ...params: unknown[]) {
    super.warn(message, ...params);
    Sentry.logger.warn(toText(message), { context: contextOf(params, this.context) });
  }

  error(message: unknown, ...params: unknown[]) {
    super.error(message, ...params);
    Sentry.logger.error(toText(message), { context: contextOf(params, this.context) });
  }
}

function toText(message: unknown): string {
  if (message instanceof Error) return message.message;
  return typeof message === 'string' ? message : JSON.stringify(message);
}

// Nest passe le contexte (nom du service) en dernier paramètre.
function contextOf(params: unknown[], fallback?: string): string | undefined {
  const last = params.at(-1);
  return typeof last === 'string' ? last : fallback;
}
