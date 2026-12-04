import { Controller, Get } from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../auth/auth-user.js';
import { TeamsService } from './teams.service.js';

/** Personnes de l'espace Lylo-lab (chat d'une formule, suivi des tests de stabilité…). */
@Controller('teams/current')
export class TeamsController {
  constructor(private readonly teamsService: TeamsService) {}

  @Get()
  current(@CurrentUser() user: AuthUser) {
    return this.teamsService.current(user);
  }
}
