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

const WEAK_SECRETS = new Set(['', 'change-me-in-production', 'dev-secret', 'secret', 'changeme']);

function assertSecrets() {
  const secret = process.env.JWT_SECRET ?? '';
  const weak = WEAK_SECRETS.has(secret) || secret.length < 16;
  if (!weak) return;
  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      'JWT_SECRET must be set to a strong random value (>=16 chars) when NODE_ENV=production'
    );
  }
  console.warn(
    '[oracle] JWT_SECRET is unset or weak — auth tokens are insecure. Set a strong JWT_SECRET before deploying.'
  );
}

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
