import {
  ForbiddenException,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
  type CanActivate,
  type ExecutionContext,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { IS_PUBLIC_KEY, type AuthUser } from './auth-user.js';
import { resolveSdpSession, type SdpSession } from './sdp-session.js';
import { WorkspaceService } from './workspace.service.js';

/**
 * Garde globale : chaque route exige un jeton de session SDP valide, d'un utilisateur
 * qui a accès au projet lylo-lab (sauf routes @Public()). L'utilisateur Lylo local est
 * créé à sa première venue : il ne sert qu'à rattacher formules, tests, notes…
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly workspace: WorkspaceService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context
      .switchToHttp()
      .getRequest<{ headers: Record<string, string | undefined>; user?: AuthUser }>();
    const header = request.headers.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (!token) throw new UnauthorizedException('Connexion requise.');

    let session: SdpSession;
    try {
      session = await resolveSdpSession(token);
    } catch {
      throw new ServiceUnavailableException('Impossible de vérifier la session SDP.');
    }
    if (session.status === 'invalid') {
      throw new UnauthorizedException('Session expirée, reconnectez-vous.');
    }
    if (session.status === 'forbidden') {
      throw new ForbiddenException("Vous n'avez pas accès au projet Lylo-lab.");
    }

    request.user = await this.workspace.syncUser(session.identity);
    return true;
  }
}
