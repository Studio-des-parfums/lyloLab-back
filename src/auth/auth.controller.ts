import { Controller, Get } from '@nestjs/common';
import { CurrentUser, type AuthUser } from './auth-user.js';

/** La connexion se fait sur SDP : il ne reste ici que le profil courant. */
@Controller('auth')
export class AuthController {
  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return { id: user.id, email: user.email, name: user.name, role: user.role };
  }
}
