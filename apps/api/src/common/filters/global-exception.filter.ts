import {
  ExceptionFilter,
  Catch,
  ArgumentsHost,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response, Request } from 'express';
import { structuredLog } from '../observability/structured-log.util.js';

@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(GlobalExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const actor = (
      request as Request & { user?: { userId?: string; workspaceId?: string; branchId?: string } }
    ).user;

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Internal server error';
    let errors: Record<string, string[]> | undefined;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const res = exception.getResponse();

      if (typeof res === 'string') {
        message = res;
      } else if (typeof res === 'object' && res !== null) {
        const r = res as { message?: string | string[]; error?: string };
        if (Array.isArray(r.message)) {
          // Validation errors from class-validator
          message = 'Dữ liệu không hợp lệ';
          errors = { validation: r.message };
        } else {
          message = r.message ?? r.error ?? message;
        }
      }
    } else if (exception instanceof Error) {
      message = exception.message;
      if (exception.name === 'AiProviderError') {
        const code = (exception as Error & { code?: string }).code;
        status = HttpStatus.BAD_GATEWAY;
        this.logger.warn(
          structuredLog('ai.provider.error', {
            code,
            message: exception.message,
            requestId: (request as Request & { requestId?: string }).requestId,
            userId: actor?.userId,
            workspaceId: actor?.workspaceId,
            branchId: actor?.branchId,
            method: request.method,
            path: request.path ?? request.url,
          }),
        );
      } else if (status === HttpStatus.INTERNAL_SERVER_ERROR) {
        this.logger.error(
          structuredLog('http.error', {
            message: exception.message,
            stack: exception.stack,
            requestId: (request as Request & { requestId?: string }).requestId,
            userId: actor?.userId,
            workspaceId: actor?.workspaceId,
            branchId: actor?.branchId,
            method: request.method,
            path: request.path ?? request.url,
          }),
        );
      }
    }

    if (status >= 400 && status < 500) {
      this.logger.warn(
        structuredLog('http.client_error', {
          status,
          requestId: (request as Request & { requestId?: string }).requestId,
          userId: actor?.userId,
          workspaceId: actor?.workspaceId,
          branchId: actor?.branchId,
          method: request.method,
          path: request.path ?? request.url,
        }),
      );
    }

    response.status(status).json({
      success: false,
      statusCode: status,
      message,
      ...(errors && { errors }),
      timestamp: new Date().toISOString(),
      path: request.path ?? request.url,
    });
  }
}
