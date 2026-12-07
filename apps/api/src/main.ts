/**
 * @file        main.ts - NestJS Application Bootstrap
 * @encoding    utf-8
 * @description Bootstraps the Petshop Management API with UTF-8 charset
 *              enforcement on every HTTP response.
 */
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { json, urlencoded } from 'express';
import type { NextFunction, Request, Response } from 'express';
import { randomUUID } from 'node:crypto';
import helmet from 'helmet';
import { join } from 'path';
import { AppModule } from './app.module.js';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter.js';
import { RequestMetricsService } from './common/observability/request-metrics.service.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: ['error', 'warn', 'log'],
    rawBody: true,
  });

  app.set('trust proxy', process.env['TRUST_PROXY'] ?? 'loopback, linklocal, uniquelocal');

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    }),
  );

  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    next();
  });

  app.use((req: Request, res: Response, next: NextFunction) => {
    const rawRequestId = req.headers['x-request-id'];
    const requestId = Array.isArray(rawRequestId) ? rawRequestId[0] : rawRequestId;
    const normalizedRequestId =
      typeof requestId === 'string' && /^[A-Za-z0-9._:-]{1,128}$/.test(requestId.trim())
        ? requestId.trim()
        : randomUUID();
    (req as Request & { requestId?: string }).requestId = normalizedRequestId;
    res.setHeader('x-request-id', normalizedRequestId);
    next();
  });

  app.use(app.get(RequestMetricsService).middleware);

  app.use((req: Request, res: Response, next: NextFunction) => {
    const normalizedPath = req.path.toLowerCase();
    if (
      normalizedPath.startsWith('/uploads/documents/') ||
      normalizedPath.startsWith('/uploads/finance/')
    ) {
      res.status(404).json({
        success: false,
        statusCode: 404,
        message: 'File not found',
      });
      return;
    }
    next();
  });

  app.useStaticAssets(join(process.cwd(), 'uploads'), {
    prefix: '/uploads/',
  });

  app.use(json({ limit: '10mb' }));
  app.use(urlencoded({ extended: true, limit: '10mb' }));

  const port = process.env['API_PORT'] ?? 3001;
  const corsOrigins = (process.env['CORS_ORIGINS'] ?? 'http://localhost:3000')
    .split(',')
    .map((origin: string) => origin.trim())
    .filter(Boolean);
  const isLocalDevOrigin = (origin: string | undefined) => {
    if (process.env['NODE_ENV'] === 'production' || !origin) return false;

    try {
      const url = new URL(origin);
      const hostname = url.hostname.toLowerCase();
      return url.protocol === 'http:' && (hostname === 'localhost' || hostname === '127.0.0.1');
    } catch {
      return false;
    }
  };

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );

  app.useGlobalFilters(new GlobalExceptionFilter());

  app.enableCors({
    origin: (origin, callback) => {
      if (!origin || corsOrigins.includes(origin) || isLocalDevOrigin(origin)) {
        callback(null, true);
        return;
      }
      callback(new Error(`Origin ${origin} is not allowed by CORS`));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });

  app.setGlobalPrefix('api');

  if (process.env['NODE_ENV'] !== 'production') {
    try {
      const config = new DocumentBuilder()
        .setTitle('Petshop Service API')
        .setDescription('API cho hệ thống quản lý cửa hàng')
        .setVersion('2.0')
        .addBearerAuth()
        .build();

      const document = SwaggerModule.createDocument(app, config);
      SwaggerModule.setup('api/docs', app, document);
      console.log(`Swagger: http://localhost:${port}/api/docs`);
    } catch (error) {
      console.warn('Swagger bootstrap skipped:', error);
    }
  }

  await app.listen(port);
  console.log(`Petshop API running on http://localhost:${port}/api`);
}

bootstrap();
