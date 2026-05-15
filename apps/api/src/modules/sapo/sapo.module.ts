import { Module } from '@nestjs/common';
import { SapoService } from './sapo.service.js';
import { SapoController } from './sapo.controller.js';

@Module({
  providers: [SapoService],
  controllers: [SapoController],
  exports: [SapoService],
})
export class SapoModule {}
