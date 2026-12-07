import { vi } from 'vitest';
import { GlobalExceptionFilter } from './global-exception.filter';
import { AiProviderError } from '../../modules/ai/ai.errors';

describe('GlobalExceptionFilter', () => {
  it('maps provider contract failures to a sanitized 502 response', () => {
    const response = {
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    };
    const host = {
      switchToHttp: () => ({
        getResponse: () => response,
        getRequest: () => ({ url: '/api/ai/chat' }),
      }),
    } as any;

    new GlobalExceptionFilter().catch(
      new AiProviderError('INVALID_RESPONSE', 'AI provider returned no message content'),
      host,
    );

    expect(response.status).toHaveBeenCalledWith(502);
    expect(response.json).toHaveBeenCalledWith(
      expect.objectContaining({
        success: false,
        statusCode: 502,
        message: 'AI provider returned no message content',
        path: '/api/ai/chat',
      }),
    );
  });

  it('uses a path without query secrets in the response envelope', () => {
    const response = { status: vi.fn().mockReturnThis(), json: vi.fn() };
    const host = {
      switchToHttp: () => ({
        getResponse: () => response,
        getRequest: () => ({
          url: '/api/ai/chat?token=hidden',
          path: '/api/ai/chat',
          method: 'POST',
          requestId: 'req-1',
        }),
      }),
    } as any;

    new GlobalExceptionFilter().catch(new Error('Bearer very-secret-token'), host);

    expect(response.status).toHaveBeenCalledWith(500);
    expect(response.json).toHaveBeenCalledWith(expect.objectContaining({ path: '/api/ai/chat' }));
  });
});
