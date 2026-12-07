export type AiErrorCode =
  | 'TIMEOUT'
  | 'AUTHENTICATION'
  | 'RATE_LIMIT'
  | 'INVALID_RESPONSE'
  | 'PROVIDER_ERROR';

export class AiProviderError extends Error {
  constructor(
    public readonly code: AiErrorCode,
    message: string,
    public readonly cause?: unknown,
  ) {
    super(message);
    this.name = 'AiProviderError';
  }
}

export class AiRunCancelledError extends Error {
  constructor(message = 'AI run cancelled') {
    super(message);
    this.name = 'AiRunCancelledError';
  }
}

export function isAiRunCancelledError(error: unknown): error is AiRunCancelledError {
  return error instanceof AiRunCancelledError;
}

export function normalizeAiError(error: unknown): AiProviderError {
  if (error instanceof AiProviderError) return error;
  if (error instanceof Error && error.name === 'AbortError') {
    return new AiProviderError('TIMEOUT', 'AI provider request timed out', error);
  }
  return new AiProviderError(
    'PROVIDER_ERROR',
    error instanceof Error ? error.message : 'AI provider request failed',
    error,
  );
}
