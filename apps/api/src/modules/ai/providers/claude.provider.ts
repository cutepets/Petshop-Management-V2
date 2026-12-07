import type { AiProvider, AiProviderCredentials, AiRequest, AiResponse } from '@petshop/shared';
import { AiProviderError } from '../ai.errors.js';

const DEFAULT_ENDPOINT = 'https://api.anthropic.com/v1/messages';
const DEFAULT_MODEL = 'claude-3-5-sonnet-latest';
const REQUEST_TIMEOUT_MS = 60_000;

export class ClaudeProvider implements AiProvider {
  readonly id = 'claude' as const;
  readonly displayName = 'Anthropic Claude';

  async invoke(request: AiRequest, credentials?: AiProviderCredentials): Promise<AiResponse> {
    const payload = await this.request(request, credentials);
    const blocks = Array.isArray(payload.content) ? payload.content : [];
    const content = blocks
      .filter((block: any) => block.type === 'text' && typeof block.text === 'string')
      .map((block: any) => block.text)
      .join('');
    const toolCalls = blocks
      .filter((block: any) => block.type === 'tool_use' && block.name)
      .map((block: any) => ({
        callId: String(block.id ?? ''),
        toolName: String(block.name),
        arguments: this.parseArguments(block.input),
      }));
    if (!content.trim() && toolCalls.length === 0)
      throw new AiProviderError('INVALID_RESPONSE', 'Claude returned no message content');

    const usage = payload.usage;
    return {
      provider: this.id,
      model: typeof payload.model === 'string' ? payload.model : request.model,
      content,
      toolCalls,
      finishReason:
        payload.stop_reason === 'max_tokens'
          ? 'length'
          : payload.stop_reason === 'tool_use' || toolCalls.length > 0
            ? 'tool_call'
            : 'stop',
      usage:
        usage && typeof usage.input_tokens === 'number' && typeof usage.output_tokens === 'number'
          ? {
              inputTokens: usage.input_tokens,
              outputTokens: usage.output_tokens,
              totalTokens: usage.input_tokens + usage.output_tokens,
            }
          : undefined,
    };
  }

  async validateConnection(credentials: AiProviderCredentials): Promise<void> {
    await this.invoke(
      {
        model: credentials.model || DEFAULT_MODEL,
        messages: [{ role: 'user', content: 'ping' }],
        maxTokens: 16,
      },
      credentials,
    );
  }

  private async request(request: AiRequest, credentials?: AiProviderCredentials): Promise<any> {
    if (!credentials?.apiKey)
      throw new AiProviderError('AUTHENTICATION', 'A Claude API key is required');
    const model = credentials.model || request.model;
    if (!model || model === 'default')
      throw new AiProviderError('PROVIDER_ERROR', 'A Claude model is required');

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await fetch(this.resolveEndpoint(credentials.baseUrl), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': credentials.apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify(this.toPayload(request, model)),
        signal: controller.signal,
      });
      const responseText = await response.text();
      let payload: any = {};
      try {
        payload = responseText ? JSON.parse(responseText) : {};
      } catch {
        payload = {};
      }
      if (!response.ok) {
        const code =
          response.status === 401 || response.status === 403
            ? 'AUTHENTICATION'
            : response.status === 429
              ? 'RATE_LIMIT'
              : 'PROVIDER_ERROR';
        const upstreamMessage =
          typeof payload?.error?.message === 'string' ? `: ${payload.error.message}` : '';
        throw new AiProviderError(
          code,
          `Claude request failed (${response.status})${upstreamMessage}`,
        );
      }
      return payload;
    } catch (error) {
      if (error instanceof AiProviderError) throw error;
      if (error instanceof Error && error.name === 'AbortError')
        throw new AiProviderError('TIMEOUT', 'Claude request timed out');
      throw new AiProviderError('PROVIDER_ERROR', 'Claude request failed');
    } finally {
      clearTimeout(timeout);
    }
  }

  private resolveEndpoint(baseUrl?: string) {
    const url = (baseUrl || DEFAULT_ENDPOINT).replace(/\/+$/, '');
    if (url.endsWith('/messages')) return url;
    if (url.endsWith('/v1')) return `${url}/messages`;
    return `${url}/v1/messages`;
  }

  private toPayload(request: AiRequest, model: string) {
    const system = request.messages
      .filter((message) => message.role === 'system')
      .map((message) => message.content)
      .join('\n\n');
    const messages = request.messages
      .filter((message) => message.role !== 'system')
      .map((message) => ({
        role: message.role === 'assistant' ? 'assistant' : 'user',
        content: message.content,
      }));
    const tools = request.tools?.length
      ? request.tools.map((tool) => ({
          name: tool.name,
          description: tool.description,
          input_schema: tool.inputSchema,
        }))
      : undefined;
    return {
      model,
      max_tokens: request.maxTokens ?? 4096,
      messages,
      ...(system ? { system } : {}),
      ...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
      ...(tools ? { tools } : {}),
    };
  }

  private parseArguments(value: unknown): Record<string, unknown> {
    if (value && typeof value === 'object' && !Array.isArray(value))
      return value as Record<string, unknown>;
    if (typeof value !== 'string') return {};
    try {
      return JSON.parse(value) as Record<string, unknown>;
    } catch {
      return {};
    }
  }
}
