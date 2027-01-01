import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { AdminController, HealthController } from './admin.controller.js';
import { AiController, AiGate } from './ai.controller.js';
import { AuthController } from './auth.controller.js';
import { CmsController, MediaController, PublicContentController } from './cms.controller.js';
import { Core } from './core.js';
import { CrmController, SupportController } from './crm.controller.js';
import { DomainsController } from './domains.controller.js';
import { AppGuard, ErrorFilter } from './http.js';
import { MarketingController, MetricsController } from './marketing.controller.js';
import { BillingController, BillingService } from './payments/billing.controller.js';

@Module({
  controllers: [HealthController, AuthController, DomainsController, AiController, CrmController, SupportController, CmsController, PublicContentController, MediaController, MarketingController, MetricsController, BillingController, AdminController],
  providers: [Core, AiGate, BillingService, { provide: APP_GUARD, useClass: AppGuard }, { provide: APP_FILTER, useClass: ErrorFilter }],
})
export class AppModule {}

export async function createApp(opts: { quiet?: boolean } = {}): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { rawBody: true, ...(opts.quiet ? { logger: ['error'] as const as never } : {}) });
  app.setGlobalPrefix('api');
  app.set('trust proxy', Number(process.env.TRUST_PROXY ?? 1));
  app.disable('x-powered-by');
  app.useBodyParser('json', { limit: '1500kb' });
  app.use(helmet({ contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } }, crossOriginResourcePolicy: { policy: 'same-site' } }));
  app.use((_q: unknown, res: { setHeader(k: string, v: string): void }, next: () => void) => { res.setHeader('cache-control', 'no-store'); next(); });
  const origins = (process.env.CORS_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  app.enableCors({ origin: origins, credentials: false, allowedHeaders: ['authorization', 'content-type', 'x-search-it-client'], maxAge: 600 });
  app.enableShutdownHooks();
  return app;
}
export function openApi(app: NestExpressApplication) {
  return SwaggerModule.createDocument(app, new DocumentBuilder().setTitle('Search-it API').setVersion('0.1.0').setDescription('Domain verification, monitoring and business tools.').addBearerAuth().addCookieAuth('sit_session').build());
}
