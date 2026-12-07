import type { AiProvider, AiProviderCredentials, AiRequest, AiResponse } from '@petshop/shared';
import { AiProviderError } from '../ai.errors.js';

const DEFAULT_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';
const DEFAULT_MODEL = 'gemini-2.5-flash';
const REQUEST_TIMEOUT_MS = 60_000;

export class GeminiProvider implements AiProvider {
  readonly id = 'gemini' as const;
  readonly displayName = 'Google Gemini';

  async invoke(request: AiRequest, credentials?: AiProviderCredentials): Promise<AiResponse> {
    const payload = await this.request(request, credentials);
    const candidate = payload.candidates?.[0];
    const parts = Array.isArray(candidate?.content?.parts) ? candidate.content.parts : [];
    const content = parts
      .filter((part: any) => typeof part.text === 'string')
      .map((part: any) => part.text)
      .join('');
    const toolCalls = parts
      .filter((part: any) => part.functionCall?.name)
      .map((part: any, index: number) => ({
        callId: `gemini-${index + 1}`,
        toolName: String(part.functionCall.name),
        arguments: this.parseArguments(part.functionCall.args),
      }));
    if (!content.trim() && toolCalls.length === 0)
      throw new AiProviderError('INVALID_RESPONSE', 'Gemini returned no message content');

    const usage = payload.usageMetadata;
    return {
      provider: this.id,
      model: typeof payload.modelVersion === 'string' ? payload.modelVersion : request.model,
      content,
      toolCalls,
      finishReason:
        candidate?.finishReason === 'MAX_TOKENS'
          ? 'length'
          : toolCalls.length > 0
            ? 'tool_call'
            : 'stop',
      usage:
        usage && typeof usage.totalTokenCount === 'number'
          ? {
              inputTokens: Number(usage.promptTokenCount ?? 0),
              outputTokens: Number(usage.candidatesTokenCount ?? 0),
              totalTokens: usage.totalTokenCount,
            }
          : undefined,
    };
  }

  async validateConnection(credentials: AiProviderCredentials): Promise<void> {
    await this.invoke(
      { model: credentials.model || DEFAULT_MODEL, messages: [{ role: 'user', content: 'ping' }] },
      credentials,
    );
  }

  private async request(request: AiRequest, credentials?: AiProviderCredentials): Promise<any> {
    if (!credentials?.apiKey)
      throw new AiProviderError('AUTHENTICATION', 'A Gemini API key is required');
    const model = credentials.model || request.model;
    if (!model || model === 'default')
      throw new AiProviderError('PROVIDER_ERROR', 'A Gemini model is required');

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (credentials.authType === 'OAUTH_ACCESS_TOKEN')
        headers.Authorization = `Bearer ${credentials.apiKey}`;
      else headers['x-goog-api-key'] = credentials.apiKey;
      const response = await fetch(this.resolveEndpoint(credentials.baseUrl, model), {
        method: 'POST',
        headers,
        body: JSON.stringify(this.toPayload(request)),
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
          `Gemini request failed (${response.status})${upstreamMessage}`,
        );
      }
      return payload;
    } catch (error) {
      if (error instanceof AiProviderError) throw error;
      if (error instanceof Error && error.name === 'AbortError')
        throw new AiProviderError('TIMEOUT', 'Gemini request timed out');
      throw new AiProviderError('PROVIDER_ERROR', 'Gemini request failed');
    } finally {
      clearTimeout(timeout);
    }
  }

  private resolveEndpoint(baseUrl: string | undefined, model: string) {
    const url = (baseUrl || DEFAULT_BASE_URL).replace(/\/+$/, '');
    if (url.endsWith('/generateContent')) return url;
    if (url.includes('/models/')) return `${url}:generateContent`;
    return `${url}/models/${encodeURIComponent(model)}:generateContent`;
  }

  private toPayload(request: AiRequest) {
    const system = request.messages
      .filter((message) => message.role === 'system')
      .map((message) => message.content)
      .join('\n\n');
    const contents = request.messages
      .filter((message) => message.role !== 'system')
      .map((message) => ({
        role: message.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: message.content }],
      }));
    const tools = request.tools?.length
      ? [
          {
            functionDeclarations: request.tools.map((tool) => ({
              name: tool.name,
              description: tool.description,
              parameters: tool.inputSchema,
            })),
          },
        ]
      : undefined;
    return {
      ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
      contents,
      ...(tools ? { tools } : {}),
      generationConfig: {
        ...(request.temperature !== undefined ? { temperature: request.temperature } : {}),
        ...(request.maxTokens !== undefined ? { maxOutputTokens: request.maxTokens } : {}),
      },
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
