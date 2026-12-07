import { Module } from '@nestjs/common';
import { CustomerModule } from '../customer/customer.module.js';
import { InventoryModule } from '../inventory/inventory.module.js';
import { OrdersModule } from '../orders/orders.module.js';
import { ReportsModule } from '../reports/reports.module.js';
import { SapoModule } from '../sapo/sapo.module.js';
import { PetModule } from '../pet/pet.module.js';
import { AiProviderService, AI_PROVIDERS } from './ai-provider.service';
import { AiService } from './ai.service';
import { MockAiProvider } from './providers/mock.provider';
import { OpenAiCompatibleProvider } from './providers/openai-compatible.provider.js';
import { GeminiProvider } from './providers/gemini.provider.js';
import { ClaudeProvider } from './providers/claude.provider.js';
import { DatabaseModule } from '../../database/database.module.js';
import { AiCredentialsService } from './ai-credentials.service.js';
import { AiCredentialResolverService } from './ai-credential-resolver.service.js';
import { AiCredentialsController } from './ai-credentials.controller.js';
import { AiController } from './ai.controller.js';
import { AiToolRegistryService } from './ai-tool-registry.service.js';
import { DiagnosticsService } from './diagnostics.service.js';
import { QueueModule } from '../queue/queue.module.js';
import { AiMutationService } from './ai-mutation.service.js';
import { AiDefinitionService } from './ai-definition.service.js';
import { AiDefinitionsController } from './ai-definitions.controller.js';
import { AiAssignmentService } from './ai-assignment.service.js';
import { AiAssignmentsController } from './ai-assignments.controller.js';
import { AiOAuthService } from './ai-oauth.service.js';
import { AiOAuthController } from './ai-oauth.controller.js';
import { GeminiOAuthAdapter } from './providers/gemini-oauth.adapter.js';

@Module({
  imports: [
    DatabaseModule,
    CustomerModule,
    InventoryModule,
    OrdersModule,
    ReportsModule,
    SapoModule,
    PetModule,
    QueueModule,
  ],
  controllers: [
    AiCredentialsController,
    AiController,
    AiDefinitionsController,
    AiAssignmentsController,
    AiOAuthController,
  ],
  providers: [
    MockAiProvider,
    OpenAiCompatibleProvider,
    GeminiProvider,
    ClaudeProvider,
    GeminiOAuthAdapter,
    {
      provide: AI_PROVIDERS,
      inject: [MockAiProvider, OpenAiCompatibleProvider, GeminiProvider, ClaudeProvider],
      useFactory: (
        mockProvider: MockAiProvider,
        openAiProvider: OpenAiCompatibleProvider,
        geminiProvider: GeminiProvider,
        claudeProvider: ClaudeProvider,
      ) => [mockProvider, openAiProvider, geminiProvider, claudeProvider],
    },
    {
      provide: AiProviderService,
      inject: [AI_PROVIDERS],
      useFactory: (providers: ConstructorParameters<typeof AiProviderService>[0]) =>
        new AiProviderService(providers),
    },
    AiService,
    AiCredentialsService,
    AiCredentialResolverService,
    AiToolRegistryService,
    DiagnosticsService,
    AiMutationService,
    AiDefinitionService,
    AiAssignmentService,
    AiOAuthService,
  ],
  exports: [AiProviderService, AiService],
})
export class AiModule {}
