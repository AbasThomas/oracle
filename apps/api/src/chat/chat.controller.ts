import { Body, Controller, Param, Post } from '@nestjs/common';
import { CurrentUser, type AuthenticatedUser } from '../auth/decorators';
import { ChatService } from './chat.service';

@Controller('analyses')
export class ChatController {
  constructor(private readonly chat: ChatService) {}

  @Post(':analysisId/chat')
  answer(
    @CurrentUser() user: AuthenticatedUser,
    @Param('analysisId') analysisId: string,
    @Body() body: unknown
  ) {
    return this.chat.answer(user.id, analysisId, body);
  }
}
