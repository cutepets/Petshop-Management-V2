import {
  Controller,
  Delete,
  Get,
  Param,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { WorkspaceMembershipGuard } from '../../common/guards/workspace-membership.guard.js';
import { getActorContext, type RequestWithActor } from '../../common/security/actor-context.js';
import { JwtGuard } from '../auth/guards/jwt.guard.js';
import { AcceptWorkspaceInviteDto, CreateWorkspaceInviteDto } from './workspace-invite.types.js';
import { WorkspaceInviteService } from './workspace-invite.service.js';
import { Body } from '@nestjs/common';

@ApiTags('Workspace invites')
@ApiBearerAuth()
@Controller('workspace/invites')
export class WorkspaceInviteController {
  constructor(private readonly inviteService: WorkspaceInviteService) {}

  @Post()
  @UseGuards(JwtGuard, WorkspaceMembershipGuard)
  @ApiOperation({ summary: 'Create a one-time workspace invite' })
  create(@Req() req: Request & RequestWithActor, @Body() dto: CreateWorkspaceInviteDto) {
    return this.inviteService.create(getActorContext(req), dto);
  }

  @Get()
  @UseGuards(JwtGuard, WorkspaceMembershipGuard)
  @ApiOperation({ summary: 'List workspace invites without token material' })
  list(@Req() req: Request & RequestWithActor) {
    return this.inviteService.list(getActorContext(req));
  }

  @Delete(':id')
  @UseGuards(JwtGuard, WorkspaceMembershipGuard)
  @ApiOperation({ summary: 'Revoke a workspace invite' })
  revoke(@Req() req: Request & RequestWithActor, @Param('id') id: string) {
    return this.inviteService.revoke(getActorContext(req), id);
  }

  @Post('accept')
  @UseGuards(JwtGuard)
  @ApiOperation({ summary: 'Accept a workspace invite for the signed-in user' })
  accept(@Req() req: Request & RequestWithActor, @Body() dto: AcceptWorkspaceInviteDto) {
    const userId = req.user?.userId;
    if (!userId) throw new UnauthorizedException('Authenticated user is required');
    return this.inviteService.accept(userId, dto);
  }
}
