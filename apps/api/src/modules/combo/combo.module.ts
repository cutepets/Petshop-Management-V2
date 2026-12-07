import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module.js';
import { ComboController } from './combo.controller.js';
import { ComboService } from './combo.service.js';

@Module({
  imports: [DatabaseModule],
  controllers: [ComboController],
  providers: [ComboService],
  exports: [ComboService],
})
export class ComboModule {}
