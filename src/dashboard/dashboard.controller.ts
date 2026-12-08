import { Body, Controller, Get, Put } from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../auth/auth-user.js';
import { DashboardService } from './dashboard.service.js';
import { SaveLayoutDto } from './dto/save-layout.dto.js';

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get()
  getOverview(@CurrentUser() user: AuthUser) {
    return this.dashboardService.getOverview(user.teamId);
  }

  /** Disposition propre à l'utilisateur connecté ; `widgets: null` tant qu'il n'a rien personnalisé. */
  @Get('layout')
  getLayout(@CurrentUser() user: AuthUser) {
    return this.dashboardService.getLayout(user.id);
  }

  @Put('layout')
  saveLayout(@CurrentUser() user: AuthUser, @Body() dto: SaveLayoutDto) {
    return this.dashboardService.saveLayout(user.id, dto.widgets);
  }
}
