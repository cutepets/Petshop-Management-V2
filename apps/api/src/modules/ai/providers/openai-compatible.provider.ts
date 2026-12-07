import type { AiProvider, AiProviderCredentials, AiRequest, AiResponse } from '@petshop/shared';
import { AiProviderError } from '../ai.errors.js';

const DEFAULT_ENDPOINT = 'https://api.openai.com/v1/chat/completions';
const REQUEST_TIMEOUT_MS = 60_000;

export class OpenAiCompatibleProvider implements AiProvider {
  readonly id = 'openai' as const;
  readonly displayName = 'OpenAI-compatible provider';

  async invoke(request: AiRequest, credentials?: AiProviderCredentials): Promise<AiResponse> {
    const responsePayload = await this.request(request, credentials);
    const payload = this.unwrapResponse(responsePayload);
    const choice = payload.choices?.[0];
    const content = this.extractContent(payload);
    const toolCalls = this.extractToolCalls(payload);
    if (!content.trim() && toolCalls.length === 0) {
      const keys = Object.keys(payload).slice(0, 12).join(', ');
      throw new AiProviderError(
        'INVALID_RESPONSE',
        `AI provider returned no message content${keys ? ` (response fields: ${keys})` : ''}`,
      );
    }
    const usage = this.extractUsage(payload.usage);
    return {
      provider: this.id,
      model: typeof payload.model === 'string' ? payload.model : request.model,
      content,
      toolCalls,
      finishReason: this.finishReason(choice?.finish_reason, toolCalls.length),
      usage,
    };
  }

  async validateConnection(credentials: AiProviderCredentials): Promise<void> {
    await this.request(
      { model: credentials.model ?? 'default', messages: [{ role: 'user', content: 'ping' }] },
      credentials,
    );
  }

  private async request(request: AiRequest, credentials?: AiProviderCredentials): Promise<any> {
    if (!credentials?.apiKey) throw new AiProviderError('AUTHENTICATION', 'An API key is required');
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const endpoint = this.resolveEndpoint(credentials.baseUrl);
      const tools = request.tools?.map((tool) =>
        this.toProviderTool(tool, this.isResponsesEndpoint(endpoint)),
      );
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${credentials.apiKey}`,
        },
        body: JSON.stringify(
          this.isResponsesEndpoint(endpoint)
            ? {
                model: credentials.model || request.model,
                input: request.messages.map((message) => ({
                  role: message.role,
                  content: [{ type: 'input_text', text: message.content }],
                })),
                tools,
                temperature: request.temperature,
                max_output_tokens: request.maxTokens,
              }
            : {
                model: credentials.model || request.model,
                messages: request.messages,
                tools,
                temperature: request.temperature,
                max_tokens: request.maxTokens,
              },
        ),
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
          typeof payload?.error?.message === 'string'
            ? `: ${payload.error.message}`
            : responseText.trim()
              ? `: ${responseText.trim().slice(0, 300)}`
              : '';
        throw new AiProviderError(
          code,
          `AI provider request failed (${response.status})${upstreamMessage}`,
        );
      }
      return payload;
    } catch (error) {
      if (error instanceof AiProviderError) throw error;
      if (error instanceof Error && error.name === 'AbortError')
        throw new AiProviderError('TIMEOUT', 'AI provider request timed out');
      throw new AiProviderError('PROVIDER_ERROR', 'AI provider request failed');
    } finally {
      clearTimeout(timeout);
    }
  }

  private resolveEndpoint(baseUrl?: string) {
    const url = (baseUrl || DEFAULT_ENDPOINT).replace(/\/+$/, '');
    const endpoint = url.endsWith('/text-chat')
      ? `${url}/responses`
      : url.endsWith('/responses') || url.endsWith('/chat/completions')
        ? url
        : url.includes('://you-box.com/')
          ? `${url}/responses`
          : url.endsWith('/v1')
            ? `${url}/chat/completions`
            : url;
    this.assertSafeEndpoint(endpoint);
    return endpoint;
  }

  private assertSafeEndpoint(endpoint: string) {
    let parsed: URL;
    try {
      parsed = new URL(endpoint);
    } catch {
      throw new AiProviderError('PROVIDER_ERROR', 'AI provider endpoint is invalid');
    }
    if (parsed.protocol !== 'https:' && process.env['AI_ALLOW_INSECURE_PROVIDER_URLS'] !== 'true') {
      throw new AiProviderError('PROVIDER_ERROR', 'AI provider endpoint must use HTTPS');
    }
    const hostname = parsed.hostname.toLowerCase();
    const privateHost =
      hostname === 'localhost' ||
      hostname === '::1' ||
      hostname === '0.0.0.0' ||
      hostname === '169.254.169.254' ||
      hostname.endsWith('.local') ||
      hostname.endsWith('.internal') ||
      /^10\./.test(hostname) ||
      /^192\.168\./.test(hostname) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(hostname);
    if (privateHost)
      throw new AiProviderError(
        'PROVIDER_ERROR',
        'AI provider endpoint resolves to a private network',
      );
  }

  private isResponsesEndpoint(endpoint: string) {
    return endpoint.endsWith('/responses');
  }

  private unwrapResponse(payload: any) {
    if (payload?.response && typeof payload.response === 'object') return payload.response;
    return payload;
  }

  private extractContent(payload: any): string {
    const direct = [
      payload.output_text,
      payload.choices?.[0]?.message?.content,
      payload.choices?.[0]?.text,
      payload.content,
    ];
    for (const value of direct) {
      const text = this.textFromValue(value);
      if (text) return text;
    }

    if (Array.isArray(payload.output)) {
      const text = payload.output
        .map((item: any) => this.textFromValue(item))
        .find((value: string) => value.length > 0);
      if (text) return text;
    }
    return '';
  }

  private textFromValue(value: unknown): string {
    if (typeof value === 'string') return value;
    if (Array.isArray(value)) {
      return value
        .map((item) => this.textFromValue(item))
        .filter(Boolean)
        .join('');
    }
    if (!value || typeof value !== 'object') return '';
    const item = value as Record<string, unknown>;
    for (const candidate of [item.text, item.output_text, item.content, item.message]) {
      const text = this.textFromValue(candidate);
      if (text) return text;
    }
    return '';
  }

  private extractToolCalls(payload: any) {
    const chatToolCalls = payload.choices?.[0]?.message?.tool_calls;
    if (Array.isArray(chatToolCalls)) {
      return chatToolCalls
        .map((call: any) => ({
          callId: String(call.id ?? call.call_id ?? ''),
          toolName: String(call.function?.name ?? call.name ?? ''),
          arguments: this.parseArguments(call.function?.arguments ?? call.arguments),
        }))
        .filter((call: { callId: string; toolName: string }) => call.toolName);
    }

    if (!Array.isArray(payload.output)) return [];
    return payload.output
      .filter((item: any) => item?.type === 'function_call' || item?.type === 'tool_call')
      .map((call: any) => ({
        callId: String(call.call_id ?? call.id ?? ''),
        toolName: String(call.name ?? call.function?.name ?? ''),
        arguments: this.parseArguments(call.arguments ?? call.function?.arguments),
      }))
      .filter((call: { callId: string; toolName: string }) => call.toolName);
  }

  private finishReason(value: unknown, toolCallCount: number): AiResponse['finishReason'] {
    if (value === 'length' || value === 'max_tokens') return 'length';
    if (value === 'content_filter') return 'content_filter';
    if (value === 'tool_calls' || value === 'function_call' || toolCallCount > 0)
      return 'tool_call';
    if (value === 'stop' || value === 'completed' || value === undefined) return 'stop';
    return 'unknown';
  }

  private extractUsage(value: any): AiResponse['usage'] {
    if (!value || typeof value !== 'object' || typeof value.total_tokens !== 'number') {
      if (!value || typeof value !== 'object' || typeof value.totalTokens !== 'number')
        return undefined;
      return {
        inputTokens: Number(value.inputTokens ?? 0),
        outputTokens: Number(value.outputTokens ?? 0),
        totalTokens: value.totalTokens,
      };
    }
    return {
      inputTokens: Number(value.prompt_tokens ?? value.input_tokens ?? 0),
      outputTokens: Number(value.completion_tokens ?? value.output_tokens ?? 0),
      totalTokens: value.total_tokens,
    };
  }

  private toProviderTool(tool: NonNullable<AiRequest['tools']>[number], responses: boolean) {
    const definition = {
      name: tool.name,
      description: tool.description,
      parameters: tool.inputSchema,
    };
    return responses
      ? { type: 'function', ...definition }
      : { type: 'function', function: definition };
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
