import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  CreateDecisionSchema,
  DecisionListQuerySchema,
  UpdateDecisionSchema,
} from '@oracle/contracts';
import { CurrentUser, type AuthenticatedUser } from '../auth/decorators';
import { DecisionsService } from './decisions.service';

@Controller('decisions')
export class DecisionsController {
  constructor(private readonly decisions: DecisionsService) {}

  @Post('interpret')
  interpret(@Body() body: unknown) {
    return this.decisions.interpret(body);
  }

  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) {
    return this.decisions.create(user.id, CreateDecisionSchema.parse(body));
  }

  @Get()
  list(@CurrentUser() user: AuthenticatedUser, @Query() query: unknown) {
    return this.decisions.list(user.id, DecisionListQuerySchema.parse(query));
  }

  @Get(':id')
  get(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.decisions.get(user.id, id);
  }

  @Patch(':id')
  update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id') id: string,
    @Body() body: unknown
  ) {
    return this.decisions.update(user.id, id, UpdateDecisionSchema.parse(body));
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthenticatedUser, @Param('id') id: string) {
    return this.decisions.remove(user.id, id);
  }
}
