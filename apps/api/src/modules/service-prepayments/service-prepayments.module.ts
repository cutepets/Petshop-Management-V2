import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module.js';
import { ServicePrepaymentsController } from './service-prepayments.controller.js';
import { ServicePrepaymentsService } from './service-prepayments.service.js';

@Module({
  imports: [DatabaseModule],
  controllers: [ServicePrepaymentsController],
  providers: [ServicePrepaymentsService],
  exports: [ServicePrepaymentsService],
})
export class ServicePrepaymentsModule {}
