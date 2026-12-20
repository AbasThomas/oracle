import { Module } from '@nestjs/common';
import { DebateController } from './debate.controller';

@Module({ controllers: [DebateController] })
export class DebateModule {}
