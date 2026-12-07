import type { AiRequest, AiResponse, AiToolDefinition } from './ai.types';

export const AI_REQUEST_SCHEMA = {
  type: 'object',
  required: ['model', 'messages'],
  properties: {
    model: { type: 'string', minLength: 1 },
    messages: { type: 'array', minItems: 1 },
    tools: { type: 'array' },
    temperature: { type: 'number', minimum: 0, maximum: 2 },
    maxTokens: { type: 'integer', minimum: 1 },
    timeoutMs: { type: 'integer', minimum: 100, maximum: 120000 },
  },
} as const;

export function isAiRequest(value: unknown): value is AiRequest {
  if (!value || typeof value !== 'object') return false;
  const request = value as Partial<AiRequest>;
  return (
    typeof request.model === 'string' &&
    request.model.trim().length > 0 &&
    Array.isArray(request.messages) &&
    request.messages.length > 0 &&
    request.messages.every(
      (message) =>
        Boolean(message) &&
        typeof message === 'object' &&
        ['system', 'user', 'assistant', 'tool'].includes(
          (message as { role?: string }).role ?? '',
        ) &&
        typeof (message as { content?: unknown }).content === 'string',
    )
  );
}

export function isAiResponse(value: unknown): value is AiResponse {
  if (!value || typeof value !== 'object') return false;
  const response = value as Partial<AiResponse>;
  return (
    typeof response.provider === 'string' &&
    typeof response.model === 'string' &&
    typeof response.content === 'string' &&
    Array.isArray(response.toolCalls)
  );
}

export function isAiToolDefinition(value: unknown): value is AiToolDefinition {
  if (!value || typeof value !== 'object') return false;
  const tool = value as Partial<AiToolDefinition>;
  return (
    typeof tool.name === 'string' &&
    typeof tool.description === 'string' &&
    typeof tool.permission === 'string' &&
    typeof tool.inputSchema === 'object' &&
    tool.inputSchema !== null
  );
}
