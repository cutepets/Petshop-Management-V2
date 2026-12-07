import { Injectable } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';

type RequestMetric = {
  requests: number;
  errors: number;
  totalDurationMs: number;
  durationsMs: number[];
};

@Injectable()
export class RequestMetricsService {
  private readonly metrics = new Map<string, RequestMetric>();

  middleware = (request: Request, response: Response, next: NextFunction) => {
    const startedAt = Date.now();
    response.once('finish', () => {
      const route =
        (request as Request & { route?: { path?: string } }).route?.path ?? request.path;
      const key = `${request.method} ${route}`;
      const current = this.metrics.get(key) ?? {
        requests: 0,
        errors: 0,
        totalDurationMs: 0,
        durationsMs: [],
      };
      const durationMs = Date.now() - startedAt;
      current.requests += 1;
      current.errors += response.statusCode >= 400 ? 1 : 0;
      current.totalDurationMs += durationMs;
      current.durationsMs.push(durationMs);
      if (current.durationsMs.length > 200) current.durationsMs.shift();
      this.metrics.set(key, current);
    });
    next();
  };

  snapshot() {
    const endpoints = [...this.metrics.entries()]
      .map(([route, metric]) => ({
        route,
        requests: metric.requests,
        errors: metric.errors,
        averageLatencyMs: Number((metric.totalDurationMs / metric.requests).toFixed(2)),
        p95LatencyMs: percentile(metric.durationsMs, 0.95),
      }))
      .sort((left, right) => right.requests - left.requests);

    return {
      generatedAt: new Date().toISOString(),
      requests: endpoints.reduce((total, endpoint) => total + endpoint.requests, 0),
      errors: endpoints.reduce((total, endpoint) => total + endpoint.errors, 0),
      endpoints: endpoints.slice(0, 100),
    };
  }
}

function percentile(values: number[], ratio: number) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * ratio) - 1)] ?? 0;
}
