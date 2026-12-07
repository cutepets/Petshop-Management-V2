import { Injectable } from '@nestjs/common';
import type {
  AiProvider,
  AiProviderCredentials,
  AiProviderId,
  AiRequest,
  AiResponse,
} from '@petshop/shared';
import { AiProviderError } from './ai.errors';

export const AI_PROVIDERS = Symbol('AI_PROVIDERS');

@Injectable()
export class AiProviderService {
  private readonly providers = new Map<string, AiProvider>();

  constructor(providers: AiProvider[] = []) {
    for (const provider of providers) this.register(provider);
  }

  register(provider: AiProvider): void {
    this.providers.set(provider.id, provider);
  }

  get(providerId: AiProviderId | string): AiProvider {
    const provider = this.providers.get(providerId);
    if (!provider)
      throw new AiProviderError('PROVIDER_ERROR', `AI provider is not configured: ${providerId}`);
    return provider;
  }

  list(): Array<Pick<AiProvider, 'id' | 'displayName'>> {
    return [...this.providers.values()].map(({ id, displayName }) => ({ id, displayName }));
  }

  invoke(
    providerId: string,
    request: AiRequest,
    credentials?: AiProviderCredentials,
  ): Promise<AiResponse> {
    return this.get(providerId).invoke(request, credentials);
  }
}
