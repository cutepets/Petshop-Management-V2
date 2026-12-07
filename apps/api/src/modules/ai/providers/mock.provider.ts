import type { AiProvider, AiProviderCredentials, AiRequest, AiResponse } from '@petshop/shared';
import { AiProviderError } from '../ai.errors';

export class MockAiProvider implements AiProvider {
  readonly id = 'mock' as const;
  readonly displayName = 'Mock provider';

  async invoke(request: AiRequest): Promise<AiResponse> {
    const lastUserMessage = [...request.messages]
      .reverse()
      .find((message) => message.role === 'user');
    if (!lastUserMessage)
      throw new AiProviderError('INVALID_RESPONSE', 'A user message is required');
    return {
      provider: this.id,
      model: request.model,
      content: `Mock response: ${lastUserMessage.content}`,
      toolCalls: [],
      finishReason: 'stop',
      usage: { inputTokens: 0, outputTokens: 0, totalTokens: 0 },
    };
  }

  async validateConnection(credentials: AiProviderCredentials): Promise<void> {
    if (!credentials.apiKey) throw new AiProviderError('AUTHENTICATION', 'An API key is required');
  }
}
