import 'reflect-metadata';
import { config as loadEnv } from 'dotenv';
import { resolve } from 'path';

loadEnv();
loadEnv({ path: resolve(process.cwd(), '../../.env') });
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import { AppModule } from './app.module';
import { API_PREFIX } from '@oracle/shared';
import { GlobalExceptionFilter } from './common/filters';
import { assertSecrets } from './common/assert-secrets';

async function bootstrap() {
  assertSecrets();
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix(API_PREFIX);
  app.use(cookieParser());
  app.useGlobalFilters(new GlobalExceptionFilter());
  app.enableCors({
    origin: process.env.WEB_URL ?? 'http://localhost:3000',
    credentials: true,
  });
  app.enableShutdownHooks();
  const port = Number(process.env.PORT ?? process.env.API_PORT ?? 8080);
  await app.listen(port);
}
void bootstrap();
