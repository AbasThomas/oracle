import { Body, Controller, Delete, Get, HttpCode, Patch, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { AuthService } from '../auth/auth.service';
import { CurrentUser } from '../auth/decorators';
import type { AuthenticatedUser } from '../auth/decorators';

@Controller('users')
export class UsersController {
  constructor(private readonly auth: AuthService) {}

  @Get('me')
  me(@CurrentUser() user: AuthenticatedUser) {
    return this.auth.me(user.id);
  }

  @Patch('me')
  update(@CurrentUser() user: AuthenticatedUser, @Body() body: unknown) {
    return this.auth.updateProfile(user.id, body);
  }

  @Post('me/password')
  @HttpCode(200)
  changePassword(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response
  ) {
    return this.auth.changePassword(user.id, body, res);
  }

  @Delete('me')
  @HttpCode(204)
  async remove(
    @CurrentUser() user: AuthenticatedUser,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response
  ) {
    await this.auth.deleteAccount(user.id, body, res);
  }
}
