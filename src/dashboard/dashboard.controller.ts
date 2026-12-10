import { Body, Controller, Get, Param, Put } from '@nestjs/common';
import { CurrentUser, type AuthUser } from '../auth/auth-user.js';
import { DashboardService } from './dashboard.service.js';
import { SaveLayoutDto, SavePageLayoutDto } from './dto/save-layout.dto.js';

@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboardService: DashboardService) {}

  @Get()
  getOverview(@CurrentUser() user: AuthUser) {
    return this.dashboardService.getOverview(user);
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

  /** Disposition d'une autre page (ex. formulation), propre à l'utilisateur connecté. */
  @Get('layouts/:page')
  getPageLayout(@CurrentUser() user: AuthUser, @Param('page') page: string) {
    return this.dashboardService.getPageLayout(user.id, page);
  }

  @Put('layouts/:page')
  savePageLayout(@CurrentUser() user: AuthUser, @Param('page') page: string, @Body() dto: SavePageLayoutDto) {
    return this.dashboardService.savePageLayout(user.id, page, dto.layout);
  }
}
