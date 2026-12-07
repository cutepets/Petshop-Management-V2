import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module.js';
import { WorkspaceLifecycleController } from './workspace-lifecycle.controller.js';
import { WorkspaceLifecycleService } from './workspace-lifecycle.service.js';
import { WorkspaceInviteController } from './workspace-invite.controller.js';
import { WorkspaceInviteService } from './workspace-invite.service.js';

@Module({
  imports: [DatabaseModule],
  controllers: [WorkspaceLifecycleController, WorkspaceInviteController],
  providers: [WorkspaceLifecycleService, WorkspaceInviteService],
})
export class WorkspaceModule {}
