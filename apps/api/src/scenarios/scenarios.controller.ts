import {
  Body,
  Controller,
  Get,
  Param,
  Post,
} from '@nestjs/common';
import { BadRequestException } from '@nestjs/common';
import { CreateBranchSchema } from '@oracle/contracts';
import { z } from 'zod';
import { CurrentUser, type AuthenticatedUser } from '../auth/decorators';
import { ScenariosService } from './scenarios.service';

@Controller()
export class ScenariosController {
  constructor(private readonly scenarios: ScenariosService) {}

  @Get('analyses/:analysisId/scenarios')
  list(@CurrentUser() user: AuthenticatedUser, @Param('analysisId') analysisId: string) {
    return this.scenarios.listForAnalysis(user.id, analysisId);
  }

  @Get('scenarios/:id')
  get(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.scenarios.detail(user.id, id);
  }

  @Get('scenarios/:id/children')
  children(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.scenarios.children(user.id, id);
  }

  @Post('scenarios/:id/perspectives')
  perspectives(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.scenarios.perspectives(user.id, id);
  }

  /** Opens a scenario into narrower futures. Safe to repeat. */
  @Post('scenarios/:id/grow')
  grow(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.scenarios.grow(user.id, id);
  }

  @Post('scenarios/:id/branches')
  branch(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: unknown
  ) {
    return this.scenarios.createBranch(user.id, id, CreateBranchSchema.parse(body));
  }

  @Post('analyses/:analysisId/compare')
  compare(
    @CurrentUser() user: AuthenticatedUser,
    @Param('analysisId') analysisId: string,
    @Body() body: unknown
  ) {
    const parsed = z
      .object({ scenarioIds: z.array(z.string()).min(2).max(5) })
      .safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException('scenarioIds must contain 2-5 scenario ids');
    }
    return this.scenarios.compare(user.id, analysisId, parsed.data.scenarioIds);
  }
}
