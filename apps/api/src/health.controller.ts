import { Controller, Get, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { HealthService } from './health.service.js';

@ApiTags('Health')
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  health() {
    return { success: true, status: 'ok', message: 'Petshop API is healthy' };
  }

  @Get('ready')
  async ready(@Res() response: Response) {
    const report = await this.healthService.readiness();
    return response.status(report.ready ? 200 : 503).json({ success: report.ready, ...report });
  }

  @Get('metrics')
  metrics() {
    return this.healthService.metricsSnapshot();
  }
}
