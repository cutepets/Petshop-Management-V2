import { Injectable } from '@nestjs/common';
import type { AiCredentialResolution, AiCredentialUser } from './ai-credentials.types.js';
import { AiCredentialsService } from './ai-credentials.service.js';

@Injectable()
export class AiCredentialResolverService {
  constructor(private readonly credentials: AiCredentialsService) {}

  resolveForDefinition(
    definitionId: string,
    actor: AiCredentialUser,
    provider?: string,
  ): Promise<AiCredentialResolution | undefined> {
    return this.credentials.resolveForDefinition(definitionId, actor, provider);
  }
}
