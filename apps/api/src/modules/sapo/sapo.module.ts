import { Module } from '@nestjs/common';
import { SapoService } from './sapo.service.js';
import { SapoController } from './sapo.controller.js';
import { SapoSyncService } from './sapo-sync.service.js';
import { SapoModePolicyService } from './sapo-mode-policy.service.js';
import { SapoWebhookDispatcherService } from './sapo-webhook-dispatcher.service.js';
import { SapoReconciliationService } from './sapo-reconciliation.service.js';
import { SapoGatewayService } from './sapo-gateway.service.js';
import { DatabaseModule } from '../../database/database.module.js';

@Module({
  imports: [DatabaseModule],
  providers: [
    SapoService,
    SapoSyncService,
    SapoModePolicyService,
    SapoWebhookDispatcherService,
    SapoReconciliationService,
    SapoGatewayService,
  ],
  controllers: [SapoController],
  exports: [
    SapoService,
    SapoSyncService,
    SapoModePolicyService,
    SapoWebhookDispatcherService,
    SapoReconciliationService,
    SapoGatewayService,
  ],
})
export class SapoModule {}
