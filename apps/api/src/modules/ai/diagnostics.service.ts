import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DatabaseService } from '../../database/database.service.js';
import { QueueService } from '../queue/queue.service.js';
import type { DiagnosticFinding, DiagnosticsReport } from './diagnostics.types.js';

const timestamp = () => new Date().toISOString();

@Injectable()
export class DiagnosticsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly config: ConfigService,
    private readonly queue: QueueService,
  ) {}

  async run(): Promise<DiagnosticsReport> {
    const findings: DiagnosticFinding[] = [];
    const generatedAt = timestamp();

    findings.push(await this.checkDatabase());
    findings.push(this.checkApi());
    findings.push(this.checkEnvironment());
    findings.push(this.checkQueue());
    findings.push(this.checkWebSocket());
    findings.push(this.checkCors());
    findings.push(this.checkMigrations());

    const unhealthy = findings.filter((finding) => finding.status !== 'healthy');
    return {
      status: unhealthy.length ? 'degraded' : 'ok',
      summary: unhealthy.length
        ? `${unhealthy.length} diagnostic checks need attention`
        : 'All diagnostic checks passed',
      findings,
      evidence: [
        { source: 'DiagnosticsService.run', ref: '/api/ai/diagnostics', timestamp: generatedAt },
      ],
      recommendedActions: unhealthy.flatMap((finding) => finding.recommendedActions).slice(0, 10),
      generatedAt,
    };
  }

  private async checkDatabase(): Promise<DiagnosticFinding> {
    const checkedAt = timestamp();
    try {
      await this.db.$queryRaw`SELECT 1`;
      return this.finding(
        'database',
        'data',
        'healthy',
        'Database connection',
        'Database query succeeded',
        checkedAt,
        '/api/health',
      );
    } catch (error) {
      return this.finding(
        'database',
        'data',
        'unavailable',
        'Database connection',
        this.safeError(error),
        checkedAt,
        '/api/health',
        ['Check DATABASE_URL and PostgreSQL availability.'],
      );
    }
  }

  private checkApi() {
    return this.finding(
      'api',
      'backend',
      'healthy',
      'API process',
      'The diagnostics endpoint is responding',
      timestamp(),
      '/api/ai/diagnostics',
    );
  }

  private checkEnvironment() {
    const required = ['DATABASE_URL', 'JWT_SECRET', 'APP_SECRET_ENCRYPTION_KEY'];
    const missing = required.filter((key) => !this.config.get<string>(key));
    return this.finding(
      'environment',
      'infra',
      missing.length ? 'degraded' : 'healthy',
      'Environment variables',
      missing.length
        ? `Missing: ${missing.join(', ')}`
        : 'Required application variables are configured',
      timestamp(),
      '/api/ai/diagnostics',
      missing.length ? ['Configure missing variables before production use.'] : [],
    );
  }

  private checkQueue() {
    const status = this.queue.getDiagnostics();
    return this.finding(
      'queue',
      'infra',
      status.status,
      'Redis / BullMQ',
      status.detail,
      timestamp(),
      '/api/ai/diagnostics',
      status.status === 'degraded'
        ? ['Configure Redis before enabling persistent background jobs.']
        : [],
    );
  }

  private checkWebSocket() {
    const configured = Boolean(this.config.get<string>('WEBSOCKET_URL'));
    return this.finding(
      'websocket',
      'backend',
      configured ? 'healthy' : 'degraded',
      'WebSocket',
      configured
        ? 'WebSocket endpoint is configured'
        : 'No WebSocket endpoint is configured; polling fallback remains available',
      timestamp(),
      '/api/ai/diagnostics',
      configured ? [] : ['Configure WEBSOCKET_URL when realtime diagnostics are enabled.'],
    );
  }

  private checkCors() {
    const configured = Boolean(this.config.get<string>('CORS_ORIGIN'));
    return this.finding(
      'cors',
      'backend',
      configured ? 'healthy' : 'degraded',
      'CORS',
      configured
        ? 'Explicit CORS origin is configured'
        : 'CORS uses the local development allowlist',
      timestamp(),
      '/api/ai/diagnostics',
      configured ? [] : ['Set CORS_ORIGIN explicitly outside local development.'],
    );
  }

  private checkMigrations() {
    const databaseUrl = Boolean(this.config.get<string>('DATABASE_URL'));
    return this.finding(
      'migrations',
      'data',
      databaseUrl ? 'healthy' : 'unavailable',
      'Database migration configuration',
      databaseUrl ? 'DATABASE_URL is available for Prisma migrations' : 'DATABASE_URL is missing',
      timestamp(),
      'packages/database/prisma/migrations',
      databaseUrl ? [] : ['Configure DATABASE_URL and run Prisma migrations.'],
    );
  }

  private finding(
    id: string,
    layer: DiagnosticFinding['layer'],
    status: DiagnosticFinding['status'],
    title: string,
    detail: string,
    checkedAt: string,
    ref: string,
    recommendedActions: string[] = [],
  ): DiagnosticFinding {
    return {
      id,
      layer,
      status,
      title,
      detail,
      evidence: [{ source: 'DiagnosticsService', ref, timestamp: checkedAt }],
      recommendedActions,
    };
  }

  private safeError(error: unknown) {
    return error instanceof Error ? error.message.slice(0, 240) : 'Database check failed';
  }
}
