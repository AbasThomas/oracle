import { Controller, Get, Post } from '@nestjs/common';
import { Param } from '@nestjs/common';
import { CurrentUser, type AuthenticatedUser } from '../auth/decorators';
import { ReportsService } from './reports.service';

@Controller('analyses')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get(':analysisId/report')
  get(@CurrentUser() user: AuthenticatedUser, @Param('analysisId') analysisId: string) {
    return this.reports.get(user.id, analysisId);
  }

  @Post(':analysisId/report')
  generate(@CurrentUser() user: AuthenticatedUser, @Param('analysisId') analysisId: string) {
    return this.reports.generate(user.id, analysisId);
  }
}
