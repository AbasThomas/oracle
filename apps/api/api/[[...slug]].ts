import type { IncomingMessage, ServerResponse } from 'node:http';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { NestFactory } from '@nestjs/core';
import cookieParser from 'cookie-parser';
import { AppModule } from '../src/app.module';
import { API_PREFIX } from '@oracle/shared';
import { GlobalExceptionFilter } from '../src/common/filters';
import { assertSecrets } from '../src/common/assert-secrets';

// Nest app is created once per warm lambda instance and reused across invocations.
let appPromise: Promise<NestExpressApplication> | null = null;

async function getApp(): Promise<NestExpressApplication> {
  if (!appPromise) {
    appPromise = (async () => {
      assertSecrets();
      const app = await NestFactory.create<NestExpressApplication>(AppModule, {
        logger: process.env.NODE_ENV === 'production' ? ['error', 'warn'] : ['log', 'error', 'warn'],
      });
      app.setGlobalPrefix(API_PREFIX);
      app.use(cookieParser());
      app.useGlobalFilters(new GlobalExceptionFilter());
      app.enableCors({
        origin: process.env.WEB_URL ?? 'http://localhost:3000',
        credentials: true,
      });
      await app.init();
      return app;
    })();
  }
  return appPromise;
}

// Disable Vercel's body parsing so Express/body-parser handles the raw stream.
export const config = {
  api: {
    bodyParser: false,
  },
};

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const app = await getApp();
  const instance = app.getHttpAdapter().getInstance();
  return instance(req, res);
}
