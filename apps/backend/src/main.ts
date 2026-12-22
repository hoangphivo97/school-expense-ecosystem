import { INestApplication, Logger, ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { GlobalExceptionFilter } from './filters/global-exception.filter';

interface HealthResponse {
  status(code: number): { json(body: Record<string, string>): void };
}

function getAllowedCorsOrigins(): string[] {
  const defaultOrigins = [
    'https://expense-tracker-web-app-7c1d1.web.app',
    'https://expense-tracker-web-app-7c1d1.firebaseapp.com',
    'https://expense-tracker-remote-react.firebaseapp.com',
    'http://localhost:4200',
  ];

  const raw = process.env['CORS_ORIGINS'];
  if (!raw) {
    return defaultOrigins;
  }

  const parsed = raw
    .split(',')
    .map((origin) => origin.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  return parsed.length > 0 ? parsed : defaultOrigins;
}

function registerHealthProbe(app: INestApplication): void {
  const httpAdapter = app.getHttpAdapter();
  // Register before Nest init so it runs ahead of global guards (Throttler, AppCheck, JWT, DemoSandbox)
  httpAdapter.get('/api/health', (_req: unknown, res: HealthResponse) => {
    res.status(200).json({
      status: 'ok',
      timestamp: new Date().toISOString(),
    });
  });
}

function configureNestApp(app: NestExpressApplication): void {
  // Trust Render's reverse proxy so rate limiting reads the real client IP
  app.set('trust proxy', 1);

  app.enableCors({
    origin: getAllowedCorsOrigins(),
    credentials: true,
    maxAge: 86400,
  });

  app.setGlobalPrefix('api');
  app.useGlobalFilters(new GlobalExceptionFilter());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    })
  );
  app.enableShutdownHooks();

  registerHealthProbe(app);
}

function registerLocalColdStartDelay(app: {
  use: (
    handler: (
      req: { method: string; path: string },
      res: unknown,
      next: () => void
    ) => void
  ) => void;
}): void {
  if (process.env['NODE_ENV'] === 'production') {
    return;
  }

  const delayMs = Number(30000);
  if (!Number.isFinite(delayMs) || delayMs <= 0) {
    return;
  }

  const targetPaths = new Set([
    '/api/health',
    '/api/auth/login',
    '/api/auth/google-login',
  ]);

  app.use((req, _res, next) => {
    if (req.method !== 'OPTIONS' && targetPaths.has(req.path)) {
      setTimeout(next, delayMs);
      return;
    }
    next();
  });
}

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  registerLocalColdStartDelay(app);
  configureNestApp(app);

  // Render injects PORT dynamically; bind 0.0.0.0 to accept external container traffic
  const port = Number(process.env['PORT'] ?? 3000);
  await app.listen(port, '0.0.0.0');

  Logger.log(`Backend listening on http://0.0.0.0:${port}/api`);
}

bootstrap().catch((err: unknown) => {
  Logger.error('Failed to bootstrap backend server', err);
  process.exit(1);
});