import { Module } from '@nestjs/common';
import { VerdictsController } from './verdicts.controller';

@Module({ controllers: [VerdictsController] })
export class VerdictsModule {}
